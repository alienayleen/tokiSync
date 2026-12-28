/**
 * tokiSync v1.21.0 - Persistent Multi-Queue Batch Core
 * 영속성 디스크 큐 및 이벤트 기반 세마포어 스케줄러 엔진
 */

import { EventBus, EVT } from './EventBus.js';
import { startSilentAudio, stopSilentAudio } from './anti_sleep.js';
import { getConfig } from './config.js';
import { getEpisodeGapMs, getPacingWait, getEffectiveMaxWorkers, getRetryAt, reportSoftFailure } from './pacing.js';

export const WORKER_STAGE = {
  INIT: 'STAGE_INIT',             // 초기화 및 Handshake 대기 중
  DOM_READY: 'STAGE_DOM_READY',   // 콘텐츠 DOM 렌더링 및 안정화 대기 중
  SCROLLING: 'STAGE_SCROLLING',   // 지연 로딩 극복을 위한 강제 스크롤 중
  PARSING: 'STAGE_PARSING',       // 미디어 분석 및 복호화 처리 중
  DOWNLOADING: 'STAGE_DOWNLOADING',// XHR 이미지 다운로드 중
  UPLOADING: 'STAGE_UPLOADING',   // 부모 탭으로 전달·파일 조립·저장 중
  COMPLETED: 'STAGE_COMPLETED',   // 전체 태스크 성공 완료
  FAILED: 'STAGE_FAILED'          // 예외 및 수집 실패
};

const STORAGE_KEY = 'TOKI_DOWNLOAD_QUEUE';
export const TAB_ID = 'tab_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);

/**
 * [v1.27.0] 동시 수집 팝업 창 수 (설정값 TOKI_MAX_WORKERS, 1~3, 기본 1)
 * 기존 MAX_CONCURRENCY 상수는 선언만 되고 사용되지 않았으며 스케줄러는 1로 하드코딩되어 있었습니다.
 */
export const getMaxWorkers = () => {
  try {
    const n = getConfig().maxWorkers;
    return Math.min(3, Math.max(1, parseInt(n, 10) || 1));
  } catch (e) {
    return 1;
  }
};

// 임시 팝업 창 참조 보관용 맵 (Liveness check 및 재활용 루프 대비)
export const activeWorkers = new Map();
const closedCounts = new Map(); // Track closed counts for liveness check independently to avoid polluting activeWorkers window references

// handleBatchSuccess 진행 중인 아이템 추적 (팝업은 닫혔지만 CBZ/업로드 진행 중)
export const _activeProcessing = new Set();

// Tampermonkey 환경 및 Node.js/일반 브라우저 환경 간의 영속성 호환 래퍼
const readStoredQueue = () => {
  try {
    if (typeof GM_getValue !== 'undefined') {
      return GM_getValue(STORAGE_KEY, []);
    }
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(STORAGE_KEY);
      return val ? JSON.parse(val) : [];
    }
  } catch (e) {
    console.error('[TokiSync Queue] Failed to read queue from storage:', e);
  }
  return [];
};

// [v1.27.0] 이미지 1장·로그 1줄마다 대기열 전체를 저장하던 병목 제거:
//   진행률과 마지막 활동 시각은 이 탭의 메모리에만 두고, 저장소에는 5초에 한 번(또는 단계·상태가 바뀔 때) 씁니다.
const liveProgress = new Map(); // id -> { progressPercent?, lastActivity }
const PROGRESS_FLUSH_MS = 5000;
let lastQueueSaveAt = 0;

const getRawQueue = () => {
  const queue = readStoredQueue();
  if (liveProgress.size === 0) return queue;
  return queue.map(item => {
    const live = liveProgress.get(item.id);
    if (!live || item.status !== 'processing' || (item.ownerTabId && item.ownerTabId !== TAB_ID) || live.lastActivity < (item.lastActivity || 0)) return item;
    return { ...item, ...live };
  });
};

const saveRawQueue = (queue) => {
  // 저장하는 내용에 메모리 진행률이 이미 합쳐져 있으므로 비움
  liveProgress.clear();
  lastQueueSaveAt = Date.now();
  try {
    if (typeof GM_setValue !== 'undefined') {
      GM_setValue(STORAGE_KEY, queue);
    } else if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
    }
    EventBus.emit(EVT.UPDATE_PROGRESS);
  } catch (e) {
    console.error('[TokiSync Queue] Failed to save queue to storage:', e);
  }
};

/**
 * 진행률·활동 시각만 갱신 (상태가 바뀌지 않는 잦은 신호용). 저장소 쓰기는 5초에 한 번으로 줄임
 * @param {{ progressPercent?: number, stage?: string }} updates
 */
export const touchQueueItem = (id, updates = {}) => {
  const item = getRawQueue().find(i => i.id === id);
  if (!item || item.status !== 'processing') return false;
  const now = Date.now();
  if ((updates.stage && updates.stage !== item.stage) || now - lastQueueSaveAt >= PROGRESS_FLUSH_MS) {
    return updateQueueItem(id, { ...updates, lastActivity: now });
  }
  liveProgress.set(id, { progressPercent: updates.progressPercent ?? item.progressPercent, lastActivity: now });
  EventBus.emit(EVT.UPDATE_PROGRESS);
  return true;
};

// [v1.27.0] 파서 규칙·작품 정보(약 3KB)를 회차마다 복사하지 않고 작품당 한 번만 저장하고, 회차에는 열쇠만 둡니다.
const SHARED_KEY = 'TOKI_QUEUE_SHARED';
const SHARED_KEEP_MS = 24 * 60 * 60 * 1000;

const storeShared = (episodes, queue) => {
  const all = gmGet(SHARED_KEY, {}) || {};
  const now = Date.now();
  const used = new Set(queue.map(i => i.sharedKey).filter(Boolean));
  let changed = false;
  for (const key of Object.keys(all)) {
    if (!used.has(key) && now - (all[key].at || 0) > SHARED_KEEP_MS) { delete all[key]; changed = true; }
  }
  const keys = episodes.map(ep => {
    const data = { matchedRule: ep.matchedRule || {}, seriesMetadata: ep.seriesMetadata || {} };
    const key = tokiHash(JSON.stringify(data));
    if (!all[key] || now - (all[key].at || 0) > SHARED_KEEP_MS / 2) { all[key] = { ...data, at: now }; changed = true; }
    return key;
  });
  if (changed) gmSet(SHARED_KEY, all);
  return keys;
};

/** 회차 항목에 공용 정보(파서 규칙·작품 정보)를 다시 붙여 돌려줌 (이전 버전이 저장한 항목은 그대로) */
export const withSharedData = (item) => {
  if (!item || !item.sharedKey) return item;
  const shared = (gmGet(SHARED_KEY, {}) || {})[item.sharedKey] || {};
  return { ...item, matchedRule: shared.matchedRule || {}, seriesMetadata: shared.seriesMetadata || {} };
};

// 32비트 FNV-1a 해시를 36진수 아스키 문자열로 변환하여 한글 유실 없는 고유 아스키 ID 보장
function tokiHash(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash).toString(36);
}

/**
 * 작품명과 회차번호 기반의 고유 FNV 해시 ID 생성 헬퍼
 */
export const getQueueItemId = (title, episodeNum) => {
  const hashPart = tokiHash(`${title}_${episodeNum}`);
  return `toki_${hashPart}`;
};


/**
 * 대기열 전체 목록 조회
 */
export const getQueue = () => {
  return getRawQueue();
};

/**
 * 에피소드 대기열 다중 추가
 */
export const addEpisodesToQueue = (episodes, novelTitle, options = {}) => {
  const queue = getRawQueue();
  let addedCount = 0;
  const sharedKeys = storeShared(episodes, queue);

  episodes.forEach((ep, epIdx) => {
    // FNV 해시를 적용하여 작품명 한글 유실을 차단하고 100% 안전한 고유 아스키 식별자 생성
    const hashPart = tokiHash(`${novelTitle}_${ep.episodeNum}`);
    const id = `toki_${hashPart}`;
    const newItem = {
      id,
      title: novelTitle,
      episodeTitle: ep.title,
      episodeUrl: ep.url,
      episodeNum: String(ep.episodeNum ?? ''),
      category: ep.category || 'Manga',       // 파서 룰 카테고리 (워커 targetType 판별용)
      rootFolder: ep.rootFolder || '',
      destination: ep.destination || 'local',
      novelFormat: ep.novelFormat || 'epub',
      sharedKey: sharedKeys[epIdx],            // 파서 규칙·작품 정보 (withSharedData로 읽음)
      protocolDomain: ep.protocolDomain || '',
      ownerTabId: ep.ownerTabId || options.ownerTabId || TAB_ID,
      isSingleVolume: Boolean(ep.isSingleVolume ?? options.isSingleVolume),
      mergeSessionId: ep.mergeSessionId || options.mergeSessionId || '', // [v1.27.0] 합본 세션 소속 (빈 값이면 개별 저장)
      chainId: ep.chainId || '',          // [v1.27.0] 순차 연속 받기 체인 소속
      chainSeq: ep.chainSeq || 0,
      status: 'pending',
      progressPercent: 0,
      stage: WORKER_STAGE.INIT,
      retryCount: 0,
      nextRetryAt: 0,
      addedAt: Date.now()
    };

    // 이미 존재하는지 중복성 검사 (완료/실패 상태인 구 항목이 남아있으면 새 작업으로 갱신)
    const existingIdx = queue.findIndex(item => item.id === id);
    if (existingIdx === -1) {
      queue.push(newItem);
      addedCount++;
    } else if (queue[existingIdx].status === 'completed' || queue[existingIdx].status === 'failed') {
      queue[existingIdx] = newItem;
      addedCount++;
    }
  });

  if (addedCount > 0) {
    saveRawQueue(queue);
  }
  return addedCount;
};

/**
 * 특정 큐 아이템 상태 및 정보 갱신
 */
export const updateQueueItem = (id, updates) => {
  const queue = getRawQueue();
  const index = queue.findIndex(item => item.id === id);

  if (index !== -1) {
    const currentItem = queue[index];
    const isAlreadyStopped = currentItem.status === 'failed' && currentItem.errorMsg?.includes('중단');
    if (isAlreadyStopped) {
      console.log(`[Queue] 🛡️ 강제 중단된 큐 아이템에 대한 비동기 업데이트 거부: ${currentItem.episodeTitle}`);
      return false;
    }

    // [v1.27.0] 재시도 백오프: 실패 후 pending으로 되돌릴 때 즉시 재요청하지 않고 30초→2분→5분 뒤에 다시 시도
    const prevRetry = currentItem.retryCount || 0;
    if (updates.retryCount !== undefined && updates.retryCount > prevRetry) {
      try { reportSoftFailure(); } catch (e) {}
      if (updates.status === 'pending' && updates.nextRetryAt === undefined) {
        updates = { ...updates, nextRetryAt: getRetryAt(updates.retryCount) };
      }
    }

    const hasStateChange = updates.status && updates.status !== queue[index].status;
    const hasStageChange = updates.stage && updates.stage !== queue[index].stage;
    const hasProgressChange = updates.progressPercent !== undefined && updates.progressPercent !== queue[index].progressPercent;
    queue[index] = {
      ...queue[index],
      ...updates,
      completedAt: updates.status === 'completed' ? Date.now() : queue[index].completedAt,
      lastActivity: (hasStateChange || hasStageChange || hasProgressChange) ? Date.now() : (updates.lastActivity !== undefined ? updates.lastActivity : queue[index].lastActivity)
    };
    saveRawQueue(queue);
    return true;
  }
  return false;
};



/**
 * 대기열 전체 초기화
 */
export const clearQueue = () => {
  saveRawQueue([]);
};

/**
 * 특정 작품(seriesTitle)에 속한 완료/대기 항목들을 큐에서 정리하고,
 * 만약 남은 진행 중(pending/processing) 작업이 하나도 없다면 큐를 깔끔히 비워 UI 잔상을 제거합니다.
 */
export const removeSeriesFromQueue = (seriesTitle) => {
  const queue = getRawQueue();
  const remaining = queue.filter(item => item.title !== seriesTitle && (item.status === 'pending' || item.status === 'processing'));
  saveRawQueue(remaining);
};

// [Top-level H1] 단일 합본(Single Volume) 모드에서도 진행 상태가 즉시 반영되도록 모듈 로드 시점에 리스너 상시 등록
EventBus.on(EVT.QUEUE_ITEM_UPDATE, ({ id, updates }) => {
  updateQueueItem(id, updates);
});


/**
 * 특정 큐 아이템을 대기열에서 개별 제거
 * 만약 진행 중인(processing) 아이템이라면 활성 자식 팝업을 강제 폐쇄 처리
 */
export const removeQueueItem = (id) => {
  const queue = getRawQueue();
  const index = queue.findIndex(item => item.id === id);
  if (index !== -1) {
    const item = queue[index];
    // 진행 중인 워커인 경우 팝업 즉시 강제 폐쇄 및 맵에서 삭제
    if (item.status === 'processing') {
      const popupRef = activeWorkers.get(id);
      try {
        if (popupRef && !popupRef.closed) {
          popupRef.close();
        }
      } catch (e) {
        console.warn(`[Queue] 개별 삭제 중 자식 팝업 close 실패: ${id}`, e);
      }
      activeWorkers.delete(id);
      closedCounts.delete(id);
    }
    
    const filtered = queue.filter(q => q.id !== id);
    saveRawQueue(filtered);
    return true;
  }
  return false;
};

/**
 * 완료(completed) 및 실패(failed) 항목들 일괄 삭제 (큐 청소)
 */
export const removeCompletedAndFailedItems = (options = {}) => {
  const { keepMergeItems = false } = options;
  const queue = getRawQueue();
  // keepMergeItems: 합본 세션 소속 실패 항목은 "실패 회차 재시도" 판단을 위해 보존
  const filtered = queue.filter(item => (item.status !== 'completed' && item.status !== 'failed') || (keepMergeItems && item.mergeSessionId && item.status === 'failed'));
  saveRawQueue(filtered);
};

// =============================================================
// 💓 [v1.27.0] 탭 생존 신호(Heartbeat) 및 고아(Orphan) 대기열 회수
// - 대기열 항목은 ownerTabId 탭만 처리합니다. 그런데 탭을 새로고침/종료하면 TAB_ID가 바뀌어
//   pending/processing 항목이 영구히 방치되었습니다. 탭별 생존 신호로 고아 항목을 식별합니다.
// =============================================================
const HB_PREFIX = 'TOKI_TAB_HB_';
const HB_INTERVAL_MS = 10000;
export const HB_STALE_MS = 180000; // 백그라운드 타이머 지연(최대 1분 간격)을 감안한 3분 유예
let heartbeatTimer = null;

const gmGet = (key, def) => {
  try {
    if (typeof GM_getValue !== 'undefined') return GM_getValue(key, def);
    if (typeof localStorage !== 'undefined') {
      const v = localStorage.getItem(key);
      return v === null ? def : JSON.parse(v);
    }
  } catch (e) {}
  return def;
};
const gmSet = (key, val) => {
  try {
    if (typeof GM_setValue !== 'undefined') return GM_setValue(key, val);
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {}
};
const gmDel = (key) => {
  try {
    if (typeof GM_deleteValue !== 'undefined') return GM_deleteValue(key);
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch (e) {}
};

export const touchTabHeartbeat = () => gmSet(HB_PREFIX + TAB_ID, Date.now());

/**
 * 현재 탭의 생존 신호를 주기적으로 기록합니다. (페이지 이탈 시 즉시 삭제하여 다른 탭이 바로 이어받을 수 있게 함)
 */
export const startTabHeartbeat = () => {
  if (heartbeatTimer) return;
  // [v1.27.0 이어받기 수정] 새로고침 직전 pagehide에서 GM 삭제가 끝나지 않으면 이전 탭이 최대 3분간 "살아 있는" 것으로
  // 보여 이어받기 버튼이 나타나지 않았습니다. 같은 탭의 이전 TAB_ID를 sessionStorage에 남겨 두었다가 즉시 사망 처리합니다.
  try {
    if (typeof sessionStorage !== 'undefined') {
      const prev = sessionStorage.getItem('tokisync_tab_id');
      if (prev && prev !== TAB_ID) gmDel(HB_PREFIX + prev);
      sessionStorage.setItem('tokisync_tab_id', TAB_ID);
    }
  } catch (e) {}
  touchTabHeartbeat();
  heartbeatTimer = setInterval(touchTabHeartbeat, HB_INTERVAL_MS);
  try {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', () => gmDel(HB_PREFIX + TAB_ID));
    }
  } catch (e) {}
};

export const isTabAlive = (tabId, now = Date.now()) => {
  if (!tabId || tabId === TAB_ID) return true;
  const ts = gmGet(HB_PREFIX + tabId, 0);
  return typeof ts === 'number' && ts > 0 && (now - ts) < HB_STALE_MS;
};

/**
 * 소유 탭이 사라진 pending/processing 항목 목록
 */
export const getOrphanItems = () => {
  const now = Date.now();
  const aliveCache = new Map();
  return getRawQueue().filter(item => {
    if (item.status !== 'pending' && item.status !== 'processing') return false;
    const owner = item.ownerTabId;
    if (!owner || owner === TAB_ID) return false;
    if (!aliveCache.has(owner)) aliveCache.set(owner, isTabAlive(owner, now));
    return !aliveCache.get(owner);
  });
};

/**
 * 원래 도메인과 현재 도메인이 다르면 회차 URL의 origin을 현재 도메인으로 교체합니다. (토끼 계열 미러 도메인 변경 대응)
 */
/**
 * 숫자만 다른 미러 도메인인지 판별 (newtoki468.com ↔ newtoki469.com: 같음 / booktoki ↔ newtoki: 다름)
 */
export const isSameSiteFamily = (hostA, hostB) => {
  const norm = (h) => String(h || '').toLowerCase().replace(/^www\./, '').replace(/\d+/g, '');
  return !!hostA && !!hostB && norm(hostA) === norm(hostB);
};

/**
 * 회차 주소의 도메인 교체 (경로·쿼리는 유지)
 * @param {{ force?: boolean }} options force=true면 사용자가 직접 고른 다른 계열 도메인으로도 교체
 */
export const rewriteUrlOrigin = (url, targetOrigin, options = {}) => {
  if (!url || !targetOrigin) return url;
  try {
    const u = new URL(url);
    const t = new URL(targetOrigin);
    if (u.origin === t.origin) return url;
    // [v1.27.0 이어받기 수정] 다른 사이트(예: 북토끼 작업을 뉴토끼 탭에서 이어받기)로 회차 주소를 바꾸지 않음
    if (!options.force && !isSameSiteFamily(u.hostname, t.hostname)) return url;
    return `${t.origin}${u.pathname}${u.search}${u.hash}`;
  } catch (e) {
    return url;
  }
};

/**
 * 고아 항목(또는 지정 항목)을 현재 탭 소유로 이어받습니다.
 * @param {{ ids?: string[], targetOrigin?: string }} options
 * @returns {number} 이어받은 항목 수
 */
export const reclaimOrphanItems = (options = {}) => {
  const { ids = null, targetOrigin = null, includeFailed = false, forceOrigin = false } = options;
  const orphanIds = new Set((ids && ids.length) ? ids : getOrphanItems().map(i => i.id));
  if (orphanIds.size === 0) return 0;
  const deadTabs = new Set();
  const queue = getRawQueue();
  let count = 0;
  queue.forEach(item => {
    if (!orphanIds.has(item.id)) return;
    const isActive = item.status === 'pending' || item.status === 'processing';
    if (!isActive && !(includeFailed && item.status === 'failed')) return;
    if (item.status === 'failed') {
      item.retryCount = 0;
      item.errorMsg = '';
    }
    item.nextRetryAt = 0;
    // 현재 탭이 실제로 열어 둔 팝업이 있는 항목은 건드리지 않음
    if (item.status === 'processing' && item.ownerTabId === TAB_ID && activeWorkers.has(item.id)) return;
    if (item.ownerTabId && item.ownerTabId !== TAB_ID && !isTabAlive(item.ownerTabId)) deadTabs.add(item.ownerTabId);
    item.ownerTabId = TAB_ID;
    item.status = 'pending';
    item.stage = WORKER_STAGE.INIT;
    item.progressPercent = 0;
    item.lastActivity = Date.now();
    if (targetOrigin) {
      item.episodeUrl = rewriteUrlOrigin(item.episodeUrl, targetOrigin, { force: forceOrigin });
      if (item.protocolDomain) item.protocolDomain = rewriteUrlOrigin(item.protocolDomain, targetOrigin, { force: forceOrigin }).replace(/\/$/, '');
    }
    count++;
  });
  if (count > 0) {
    saveRawQueue(queue);
    deadTabs.forEach(t => gmDel(HB_PREFIX + t));
  }
  return count;
};

/**
 * 고아 항목을 대기열에서 제거합니다.
 */
export const discardOrphanItems = (ids = null) => {
  const target = new Set((ids && ids.length) ? ids : getOrphanItems().map(i => i.id));
  if (target.size === 0) return 0;
  const queue = getRawQueue();
  const remaining = queue.filter(i => !target.has(i.id));
  saveRawQueue(remaining);
  return queue.length - remaining.length;
};

// =============================================================
// 🚦 [2단계] 백그라운드 세마포어 및 이벤트 기반 스케줄러 구현
// =============================================================

const PAUSED_KEY = 'TOKI_QUEUE_PAUSED';

/**
 * 전역 큐 일시 정지 상태 조회 (GM 스토리지 연동으로 멀티 탭 실시간 공유)
 */
export const getQueuePaused = () => {
  try {
    if (typeof GM_getValue !== 'undefined') {
      return GM_getValue(PAUSED_KEY, false);
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(PAUSED_KEY) === 'true';
    }
  } catch (e) {}
  return false;
};

/**
 * 전역 큐 일시 정지 상태 설정
 */
export const setQueuePaused = (paused) => {
  try {
    if (typeof GM_setValue !== 'undefined') {
      GM_setValue(PAUSED_KEY, paused);
    } else if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PAUSED_KEY, String(paused));
    }

    // [H8] 일시 정지 해제(재개) 시, 현재 수집 중(processing)인 모든 워커의 lastActivity를 리셋하여 타임아웃 오작동 원천 차단
    if (!paused) {
      const queue = getRawQueue();
      let updated = false;
      queue.forEach(item => {
        if (item.status === 'processing') {
          item.lastActivity = Date.now();
          updated = true;
        }
      });
      if (updated) {
        saveRawQueue(queue);
      }
    }
  } catch (e) {}
};

/**
 * 모든 자식 팝업을 강제 폐쇄하고 큐를 중단 청소하는 완전 정지
 */
export const stopAllWorkers = (shouldClear = false) => {
  console.log(`[Queue] ⏹️ 모든 활성 자식 팝업 강제 폐쇄 및 수집 중단 집행... (초기화 여부: ${shouldClear})`);
  
  // 1. 모든 팝업 창 닫기 (EMERGENCY_STOP 전파 후 100ms 대기)
  for (const [id, popupRef] of activeWorkers.entries()) {
    try {
      if (popupRef && !popupRef.closed) {
        const actualRef = popupRef.ref || popupRef;
        if (actualRef && typeof actualRef.postMessage === 'function') {
          actualRef.postMessage({ type: 'EMERGENCY_STOP', payload: { queueId: id } }, '*');
        }
        setTimeout(() => {
          try {
            if (!popupRef.closed) popupRef.close();
          } catch (e) {}
        }, 100);
      }
    } catch (e) {
      console.warn(`[Queue] 팝업 close 오류: ${id}`, e);
    }
  }
  activeWorkers.clear();
  closedCounts.clear();

  // 2. 큐 대기열 전체 청소 및 중단 마킹 (1회성 트랜잭션 병합으로 레이스 컨디션 제거)
  if (shouldClear) {
    saveRawQueue([]);
  } else {
    const queue = getRawQueue();
    const updatedQueue = queue.map(item => {
      if (item.status === 'pending' || item.status === 'processing') {
        return {
          ...item,
          status: 'failed',
          stage: WORKER_STAGE.FAILED,
          errorMsg: '사용자에 의해 수집이 강제로 중단되었습니다.'
        };
      }
      return item;
    });
    saveRawQueue(updatedQueue);
  }

  EventBus.emit(EVT.QUEUE_STOP_ALL); // 대기리스트 자동 진행 중지 등

  // 3. 일시 정지 해제 및 크로스 탭 정지 동기화 트리거
  setQueuePaused(false);
  try {
    if (typeof GM_setValue !== 'undefined') {
      GM_setValue('tokisync_queue_stopped_trigger', Date.now());
    } else if (typeof localStorage !== 'undefined') {
      localStorage.setItem('tokisync_queue_stopped_trigger', String(Date.now()));
    }
  } catch (e) {}
};

let isSchedulerRunning = false;
let lastPopupBlockedNoticeAt = 0;
let rerunRequested = false;

// [v1.27.0] 쿨다운/재시도 대기 후 스케줄러를 다시 깨우는 단일 타이머
let wakeTimer = null;
let wakeAt = 0;
const scheduleWake = (delayMs) => {
  const target = Date.now() + delayMs;
  if (wakeTimer && wakeAt <= target) return; // 이미 더 이른 기상 예약이 있음
  if (wakeTimer) clearTimeout(wakeTimer);
  wakeAt = target;
  wakeTimer = setTimeout(() => {
    wakeTimer = null;
    wakeAt = 0;
    runSchedulerOnce();
  }, delayMs);
};

/**
 * 1회성 스케줄링 기동 검사 (세마포어 알고리즘)
 */
export const runSchedulerOnce = async () => {
  if (getQueuePaused()) {
    isSchedulerRunning = false;
    return;
  }
  if (isSchedulerRunning) {
    // [v1.27.0] 실행 중 유입된 트리거가 유실되지 않도록 종료 후 1회 재검사를 예약합니다.
    rerunRequested = true;
    return;
  }
  isSchedulerRunning = true;
  rerunRequested = false;
  let launchedThisRun = false;
  console.log(`[Queue Scheduler] 🔍 runSchedulerOnce 진입 (activeWorkers=${activeWorkers.size}, _activeProcessing=${_activeProcessing.size})`);

  try {
    const queue = getRawQueue();
    
    // Liveness Check: 실제 열려있는 팝업 중 닫힌 팝업이 있는지 감지하여 failed 전이
    for (const [id, popupRef] of activeWorkers.entries()) {
      if (popupRef && popupRef.closed) {
        // 일시적인 closed 레이스 컨디션 방지를 위한 유예 카운트 (연속 3회 감지 시 강제 폐쇄 확정)
        const closedCount = (closedCounts.get(id) || 0) + 1;
        closedCounts.set(id, closedCount);

        if (closedCount >= 3) {
          console.warn(`[Queue Scheduler] ⚠️ 자식 팝업 비정상 종료 확정 (연속 3회 감지): ${id}`);
          activeWorkers.delete(id);
          closedCounts.delete(id);
          const item = queue.find(i => i.id === id);
          if (item && item.status === 'processing') {
            const nextRetry = item.retryCount + 1;
            updateQueueItem(id, { 
              status: nextRetry >= 3 ? 'failed' : 'pending', 
              retryCount: nextRetry,
              errorMsg: '자식 팝업 창이 비정상적으로 강제 종료되었습니다.' 
            });
          }
        } else {
          console.log(`[Queue Scheduler] 🛡️ 자식 팝업 일시적 closed 감지 유예 중 (${closedCount}/3): ${id}`);
        }
      } else {
        // 정상 기동 확인 시 유예 카운터 즉시 리셋
        closedCounts.set(id, 0);
      }
    }

    // 1. 동시 수집 한도 제약 (설정값 maxWorkers)
    //    [v1.27.0] 팝업이 닫힌 뒤 파일 조립/저장(_activeProcessing) 중인 회차는 다음 회차 수집을 막지 않도록,
    //    조립 대기 한도를 maxWorkers만큼 별도로 허용합니다. (기존: 조립이 끝나야 다음 팝업 기동)
    const maxWorkers = getEffectiveMaxWorkers(getMaxWorkers());
    if (activeWorkers.size >= maxWorkers || _activeProcessing.size > maxWorkers) {
      isSchedulerRunning = false;
      return;
    }

    // 현재 탭이 담당하는 배치 아이템 판별 (단행본 합본 루프 아이템 및 타 탭 전용 아이템은 침범하지 않음)
    const isMyBatchItem = (item) => !item.isSingleVolume && (!item.ownerTabId || item.ownerTabId === TAB_ID);

    // 2. 현재 탭에서 진행 중인 배치 세션이 최대 허용 한계(3개) 이상이면 리소스 가드를 위해 차단
    const currentProcessing = queue.filter(item => item.status === 'processing' && isMyBatchItem(item));
    if (currentProcessing.length >= maxWorkers * 2 + 1) {
      isSchedulerRunning = false;
      return;
    }

    // [v1.27.0] 사이트 제한 신호 쿨다운 또는 장기 휴식 중이면 새 회차를 기동하지 않고 끝나는 시각에 다시 깨어남
    const pacingWait = getPacingWait();
    if (pacingWait.waitMs > 0 && queue.some(item => item.status === 'pending' && isMyBatchItem(item))) {
      console.log(`[Queue Scheduler] ⏳ 자동 속도 조절 대기 (${Math.ceil(pacingWait.waitMs / 1000)}초): ${pacingWait.reason}`);
      scheduleWake(pacingWait.waitMs + 500);
      isSchedulerRunning = false;
      return;
    }

    // 3. 현재 탭 소속의 pending(대기 중) 상태 중 재시도 대기 시각이 지난 첫 번째 배치 에피소드 추출
    const nowTs = Date.now();
    const myPending = queue.filter(item => item.status === 'pending' && isMyBatchItem(item));
    const nextItem = myPending.find(item => !item.nextRetryAt || item.nextRetryAt <= nowTs);
    if (!nextItem && myPending.length > 0) {
      // 모두 재시도 대기 중 → 가장 빠른 재시도 시각에 다시 깨어남
      const soonest = Math.min(...myPending.map(item => item.nextRetryAt || nowTs));
      scheduleWake(Math.max(500, soonest - nowTs + 200));
      isSchedulerRunning = false;
      return;
    }
    if (!nextItem) {
      // 대기 중인 작업도 없고 현재 진행 중인 활성 작업도 없다면 안티 슬립 오디오를 정지시킵니다.
      if (currentProcessing.length === 0) {
        try {
          stopSilentAudio();
        } catch (e) {}
        // [배치 완료 자동 정리] completed/failed 항목이 대기열에 무한정 누적되어
        // 진행상황 목록이 지저분해지고, 사용자가 이를 실패로 오인하는 문제를 방지하기 위해
        // 세션이 완전히 종료된 시점에 한해 결과가 확정된 항목을 자동 청소한다.
        // (saveRawQueue가 내부적으로 EVT.UPDATE_PROGRESS를 이미 발생시키므로 별도 emit 불필요.
        //  변경사항이 없을 때는 굳이 다시 쓰지 않아 리스너 재발화를 방지한다.)
        if (queue.some(item => item.status === 'completed' || item.status === 'failed')) {
          const failed = queue.filter(item => item.status === 'failed');
          if (failed.length > 0) EventBus.emit(EVT.QUEUE_FAILED_CLEARED, { items: failed });
          removeCompletedAndFailedItems();
        }
      }
      isSchedulerRunning = false;
      return;
    }

    // [v1.21.4] 안전 장치: 이미 activeWorkers가 점유하고 있는 아이템이라면 중복 기동 방지 스킵
    if (activeWorkers.has(nextItem.id)) {
      console.log(`[Queue Scheduler] 🛡️ 중복 기동 우회: activeWorkers에 이미 점유된 에피소드 스킵: ${nextItem.episodeTitle}`);
      isSchedulerRunning = false;
      return;
    }

    // 4. 인간 행동 모사를 위한 2.0초~4.0초 랜덤 지연 완충
    console.log(`[Queue Scheduler] 🛡️ 안전 지연 대기 시작 (Target: ${nextItem.episodeTitle})`);
    
    // 배치 수집 기동을 위해 안티 슬립 기동
    try {
      startSilentAudio();
    } catch (e) {}

    // [v1.27.0] 회차 사이 대기: 자동 속도 단계에 따라 1.5초~30초 (기존 고정 2~4초)
    const gapMs = getEpisodeGapMs();
    await new Promise(resolve => setTimeout(resolve, gapMs));

    // [v1.21.8] 대기 지터 완료 후 사용자의 정지/일시정지 클릭 및 상태 정합성 재검증
    const freshQueue = getRawQueue();
    const freshItem = freshQueue.find(item => item.id === nextItem.id);
    if (!freshItem || freshItem.status !== 'pending' || getQueuePaused() || getPacingWait().waitMs > 0) {
      console.log(`[Queue Scheduler] ⏹️ 지터 대기 중 중단/일시정지 또는 상태 변경 감지 -> 기동 취소: ${nextItem.episodeTitle}`);
      isSchedulerRunning = false;
      return;
    }

    // 5. 최종 가드: 아직 처리 중인 작업이 있거나 활성 팝업이 있으면 기동 취소
    if (_activeProcessing.size > maxWorkers || activeWorkers.size >= maxWorkers) {
      console.log(`[Queue Scheduler] 🛡️ 활성 처리/팝업 감지로 기동 취소: ${nextItem.episodeTitle} (activeProcessing=${_activeProcessing.size}, activeWorkers=${activeWorkers.size})`);
      isSchedulerRunning = false;
      return;
    }

    // 6. 팝업 실행 및 상태 갱신
    console.log(`[Queue Scheduler] 🚀 1회성 신규 팝업 기동: ${nextItem.episodeTitle} (${nextItem.episodeUrl}), 현재 activeWorkers=${activeWorkers.size}, _activeProcessing=${_activeProcessing.size}`);
    updateQueueItem(nextItem.id, { status: 'processing', startedAt: Date.now() });
    
    const popupRef = openEpisodePopup(nextItem.episodeUrl, nextItem.id, activeWorkers.size);
    if (popupRef) {
        activeWorkers.set(nextItem.id, popupRef);
        launchedThisRun = true;
        console.log(`[Queue Scheduler] ✅ 팝업 등록 완료: ${nextItem.episodeTitle} (activeWorkers=${activeWorkers.size})`);
    } else {
        // [v1.27.0] 팝업 차단 시 영구 실패 대신 30초 뒤 재시도로 두고 사용자에게 안내 (이어받기 중 차단되어도 작업이 사라지지 않게)
        updateQueueItem(nextItem.id, {
            status: 'pending',
            nextRetryAt: Date.now() + 30000,
            errorMsg: '브라우저 팝업 차단막에 의해 창 생성에 실패했습니다. 팝업을 허용하면 자동으로 다시 시도합니다.'
        });
        if (Date.now() - lastPopupBlockedNoticeAt > 60000) {
          lastPopupBlockedNoticeAt = Date.now();
          EventBus.emit(EVT.NOTIFY_ERROR, { urgent: true, msg: '브라우저가 수집 창(팝업)을 차단했습니다.\n주소창의 팝업 차단 아이콘에서 이 사이트의 팝업을 "항상 허용"으로 바꾸면 30초 안에 자동으로 다시 시도합니다.' });
        }
        scheduleWake(30500);
    }

  } catch (err) {
    console.error('[Queue Scheduler] Error in scheduling loop:', err);
  } finally {
    isSchedulerRunning = false;
    // [v1.27.0] 동시 수집 슬롯이 남아 있으면 즉시 다음 슬롯을 채웁니다.
    if ((launchedThisRun && activeWorkers.size < getEffectiveMaxWorkers(getMaxWorkers())) || rerunRequested) {
      rerunRequested = false;
      setTimeout(() => runSchedulerOnce(), 0);
    }
  }
};

// 팝업 기동 가교 (window.open 래퍼)
const openEpisodePopup = (url, id, slotIndex = 0) => {
  try {
    // Node.js 테스트 환경 등 윈도우 객체가 실존하지 않는 환경에서의 안전 예외처리
    if (typeof window === 'undefined' || typeof window.open === 'undefined') {
      // 가상 Mocking 반환
      return { closed: false };
    }
    
    // 봇 감지 회피 절충안 규격 (400x600, right-aligned)
    const width = 400;
    const height = 600;
    const left = window.screen.width - width - 50 - (slotIndex * 60);
    const top = 100 + (slotIndex * 60);
    
    const popupRef = window.open(
      url, 
      `tokisync_novel_worker_${id}`.replace(/[^a-zA-Z0-9_]/g, ''), 
      `width=${width},height=${height},left=${left},top=${top},noopener=false,scrollbars=yes,resizable=yes`
    );
    return popupRef;
  } catch (e) {
    console.error('[Queue Scheduler] Popup launch failed:', e);
    return null;
  }
};

let isQueueSchedulerInitialized = false;

/**
 * 이벤트 기반 백그라운드 세마포어 스케줄러 등록
 */
export const initQueueScheduler = () => {
  if (isQueueSchedulerInitialized) {
    console.log('[Queue] 🚦 스케줄러가 이미 초기화되었습니다. 중복 기동을 차단합니다.');
    return;
  }
  isQueueSchedulerInitialized = true;
  // 1. Tampermonkey 네이티브 비동기 스토리지 리스너 감시 활성화
  if (typeof GM_addValueChangeListener !== 'undefined') {
    GM_addValueChangeListener(STORAGE_KEY, (key, oldValue, newValue, remote) => {
      // 대기열 변동 이벤트가 오면 1회성 스케줄러 즉시 발동
      const pendingCount = (Array.isArray(newValue) ? newValue.filter(i => i.status === 'pending').length : 0);
      runSchedulerOnce();
      console.log(`[Queue Scheduler] 📡 GM_setValue 트리거 → runSchedulerOnce 호출 (pending=${pendingCount}, remote=${remote})`);
    });
    // [v1.21.8] 크로스 탭 정지 동기화 감지기 추가
    GM_addValueChangeListener('tokisync_queue_stopped_trigger', (key, oldValue, newValue, remote) => {
      if (remote) {
        console.log('[Queue] ⏹️ 타 탭의 중단 신호 감지 -> 현재 탭의 자식 워커 강제 폐쇄 및 클린업');
        for (const [id, popupRef] of activeWorkers.entries()) {
          try {
            if (popupRef && !popupRef.closed) {
              const actualRef = popupRef.ref || popupRef;
              if (actualRef && typeof actualRef.postMessage === 'function') {
                actualRef.postMessage({ type: 'EMERGENCY_STOP', payload: { queueId: id } }, '*');
              }
              popupRef.close();
            }
          } catch (e) {}
        }
        activeWorkers.clear();
        closedCounts.clear();
      }
    });
    console.log('[TokiSync Queue] 🚦 이벤트 기반(Event-Driven) 고성능 스케줄러가 활성화되었습니다.');
  } else {
    // Fallback: GM API가 없는 가상 유닛 테스트/샌드박스 환경에서는 2초 주기 폴링 작동
    setInterval(() => {
      runSchedulerOnce();
    }, 2000);
    // Fallback: LocalStorage를 사용하는 멀티 탭 정지 감시
    let lastStoppedTrigger = localStorage.getItem('tokisync_queue_stopped_trigger') || '0';
    setInterval(() => {
      const currentTrigger = localStorage.getItem('tokisync_queue_stopped_trigger') || '0';
      if (currentTrigger !== lastStoppedTrigger) {
        lastStoppedTrigger = currentTrigger;
        console.log('[Queue] ⏹️ 타 탭의 중단 신호 감지(Fallback) -> 현재 탭의 자식 워커 강제 폐쇄 및 클린업');
        for (const [id, popupRef] of activeWorkers.entries()) {
          try {
            if (popupRef && !popupRef.closed) {
              const actualRef = popupRef.ref || popupRef;
              if (actualRef && typeof actualRef.postMessage === 'function') {
                actualRef.postMessage({ type: 'EMERGENCY_STOP', payload: { queueId: id } }, '*');
              }
              popupRef.close();
            }
          } catch (e) {}
        }
        activeWorkers.clear();
        closedCounts.clear();
      }
    }, 1000);
    console.warn('[TokiSync Queue] ⚠️ GM_addValueChangeListener 미지원 환경. 2초 폴링 스케줄러로 기동합니다.');
  }

  // 초기 기동 시에도 즉시 1회 검사
  runSchedulerOnce();



};
