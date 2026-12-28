// ==UserScript==
// @name         TokiSync (Link to Drive)
// @namespace    http://tampermonkey.net/
// @version      1.27.2
// @description  웹툰·웹소설을 회차별 또는 합본 파일(EPUB/CBZ/ZIP)로 저장합니다
// @author       alienayleen (원작: pray4skylark)
// @updateURL    https://alienayleen.github.io/tokiSync/tokiSync.user.js
// @downloadURL  https://alienayleen.github.io/tokiSync/tokiSync.user.js
// @match        *://*/*webtoon/*
// @match        *://*/*novel/*
// @match        *://*/*manhwa/*
// @match        *://*/*manga/*
// @match        *://*/*comic/*
// @match        *://*/*toon/*
// @include      *://*toki*/*
// @include      *://*toon*/*
// @include      *://*sbxh*/*
// @include      *://*ntk*/*
// @match        https://*.github.io/tokiSync/*
// @match        https://alienayleen.github.io/tokiSync/*
// @include      http://localhost:*/*
// @include      http://127.0.0.1:*/*
// @icon         https://github.com/user-attachments/assets/99f5bb36-4ef8-40cc-8ae5-e3bf1c7952ad
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_download
// @connect      api.github.com
// @connect      raw.githubusercontent.com
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @connect      alienayleen.github.io
// @connect      127.0.0.1
// @connect      localhost
// @connect      *
// @require      https://cdnjs.cloudflare.com/ajax/libs/jszip/3.7.1/jszip.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/jszip-utils/0.1.0/jszip-utils.js
// @run-at       document-start
// @noframes
// @license      MIT
// ==/UserScript==

/******/ (function() { // webpackBootstrap
/******/ 	"use strict";
/******/ 	var __webpack_modules__ = ({

/***/ 31:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   c: function() { return /* binding */ EVT; },
/* harmony export */   l: function() { return /* binding */ EventBus; }
/* harmony export */ });
const _listeners = {};

const EventBus = {
    emit(event, payload = {}) {
        (_listeners[event] || []).forEach(fn => {
            try { fn(payload); } catch (e) {
                console.error(`[EventBus] Listener error on "${event}":`, e);
            }
        });
    },
    on(event, fn) {
        if (!_listeners[event]) _listeners[event] = [];
        if (_listeners[event].length >= 20) {
            console.warn(`[EventBus] Warning: "${event}" has ${_listeners[event].length + 1} listeners — possible leak`);
        }
        if (_listeners[event].length >= 50) {
            console.error(`[EventBus] Rejecting listener: "${event}" has ${_listeners[event].length} listeners — hard cap reached`);
            return () => {}; // no-op unsubscribe
        }
        if (!_listeners[event].includes(fn)) {
            _listeners[event].push(fn);
        }
        // 등록 해제 함수를 반환하여 메모리 누수 방지
        return () => this.off(event, fn);
    },
    off(event, fn) {
        _listeners[event] = (_listeners[event] || []).filter(f => f !== fn);
    },
    async request(event, payload = {}, timeoutMs = 8000) {
        const requestId = Math.random().toString(36).substring(2, 11);
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                cleanup();
                reject(new Error(`[EventBus Timeout] ${timeoutMs / 1000}초 동안 응답이 없어 요청이 중단되었습니다. (Event: ${event})`));
            }, timeoutMs);

            const unsubscribe = this.on(`${event}:response:${requestId}`, (res) => {
                cleanup();
                if (res.ok) resolve(res.data);
                else reject(new Error(res.error || '알 수 없는 오류'));
            });

            function cleanup() {
                clearTimeout(timer);
                unsubscribe();
            }

            this.emit(event, { ...payload, _requestId: requestId });
        });
    },
    respond(event, requestId, responsePayload = { ok: true, data: {} }) {
        this.emit(`${event}:response:${requestId}`, responsePayload);
    }
};

// ── 표준 이벤트 상수 ─────────────────────────────────────────
// Service → UI 방향
const EVT = {
    LOG:            'log',            // { msg, level, tag } → LogBox에 출력
    NOTIFY_ERROR:   'notify:error',   // { msg } → alert() 대체
    UPDATE_PROGRESS: 'update:progress', // UI 진행 상황 강제 업데이트 신호
    OPEN_DASHBOARD: 'ui:open_dashboard',     // 대시보드 팝업 열기 요청
    CLOSE_DASHBOARD: 'ui:close_dashboard',   // 대시보드 팝업 닫기 요청
    TOGGLE_DASHBOARD: 'ui:toggle_dashboard', // 대시보드 팝업 토글 요청

    // ── Queue → Core 방향 ─────────────────────────────────
    QUEUE_TOGGLE_PAUSE: 'queue:toggle_pause', // 일시정지/재개
    QUEUE_STOP_ALL:     'queue:stop_all',    // 전체 중단
    QUEUE_FAILED_CLEARED: 'queue:failed-cleared', // { items } 모두 끝난 뒤 자동 정리되는 실패 회차
    QUEUE_CLEAR:        'queue:clear',      // 완료 항목 정리
    QUEUE_RESET:        'queue:reset',      // 대기열 전체 초기화
    QUEUE_REMOVE_ITEM:  'queue:remove_item', // 개별 항목 제거
    QUEUE_ITEM_UPDATE:  'queue:item_update', // 큐 아이템 상태 갱신 (Write Monopoly 준수)

    // ── FormEditor → Core/Parser 방향 ─────────────────────
    PARSE_VERIFY:       'parse:verify',     // 셀렉터 검증 요청
    PARSE_TEST:         'parse:test',       // 추출 테스트 요청
    RULE_CACHE_CLEAR:   'rule:cache_clear', // 파서 캐시 무효화
};


/***/ }),

/***/ 209:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Cv: function() { return /* binding */ stopSilentAudio; },
/* harmony export */   DY: function() { return /* binding */ getAntiSleepState; },
/* harmony export */   yS: function() { return /* binding */ startSilentAudio; }
/* harmony export */ });
/* unused harmony export isAudioRunning */
/* harmony import */ var _EventBus_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(31);
/**
 * Anti-Sleep Module
 * Prevents browser tab throttling by playing silent audio
 */



let audioContext = null;
let audioEl = null;
let oscillator = null;

// [v1.27.0] 실제 재생 상태 추적: 'off' | 'starting' | 'running' | 'blocked'
let antiSleepState = 'off';
let gestureRetryBound = false;

function setState(next) {
    if (antiSleepState === next) return;
    antiSleepState = next;
    try { _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.UPDATE_PROGRESS); } catch (e) {}
}

/**
 * 현재 Anti-Sleep(무음 오디오) 상태 조회
 * @returns {'off'|'starting'|'running'|'blocked'}
 */
function getAntiSleepState() {
    return antiSleepState;
}

/**
 * 자동재생이 차단된 경우, 사용자의 다음 클릭/키 입력 시 1회 재시도하도록 리스너를 등록합니다.
 */
function bindGestureRetry() {
    if (gestureRetryBound || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    gestureRetryBound = true;
    const retry = () => {
        document.removeEventListener('pointerdown', retry, true);
        document.removeEventListener('keydown', retry, true);
        gestureRetryBound = false;
        if (antiSleepState === 'blocked') {
            startSilentAudio();
        }
    };
    document.addEventListener('pointerdown', retry, true);
    document.addEventListener('keydown', retry, true);
}

/**
 * 무음 오디오를 재생하여 탭 백그라운드 스로틀링을 완화합니다.
 * - 비동기 재생 실패(자동재생 차단)도 예외를 던지지 않고 false로 resolve 합니다.
 *   (기존 구현은 .catch 안에서 다시 throw하여 호출부 try/catch가 잡지 못하고 거짓 성공 로그가 출력되었습니다)
 * @returns {Promise<boolean>} 실제 재생 성공 여부
 */
function startSilentAudio() {
    if (audioContext && audioContext.state === 'running' && antiSleepState === 'running') {
        return Promise.resolve(true);
    }
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return Promise.resolve(false);
    }

    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) {
            setState('blocked');
            return Promise.resolve(false);
        }
        setState('starting');
        if (!audioContext) {
            audioContext = new Ctx();
        }
        const resumePromise = (audioContext.state === 'suspended' && typeof audioContext.resume === 'function')
            ? audioContext.resume().catch(() => {})
            : Promise.resolve();

        const dest = audioContext.createMediaStreamDestination();
        const gain = audioContext.createGain();

        if (oscillator) {
            try { oscillator.stop(); oscillator.disconnect(); } catch (e) {}
        }
        oscillator = audioContext.createOscillator();
        oscillator.frequency.value = 1; // 1Hz (Inaudible)
        oscillator.type = 'sine';
        gain.gain.value = 0.001; // Near silence

        oscillator.connect(gain);
        gain.connect(dest);
        oscillator.start();

        if (!audioEl) {
            audioEl = document.createElement('audio');
            audioEl.classList.add('toki-hidden');
            (document.body || document.documentElement).appendChild(audioEl);
        }
        audioEl.srcObject = dest.stream;

        return resumePromise
            .then(() => audioEl.play())
            .then(() => {
                const ok = !!audioContext && audioContext.state === 'running';
                setState(ok ? 'running' : 'blocked');
                if (ok) {
                    console.log('🔊 [Anti-Sleep] Audio started successfully');
                } else {
                    console.warn('🚫 [Anti-Sleep] AudioContext가 running 상태가 아닙니다 (사용자 상호작용 필요)');
                    bindGestureRetry();
                }
                return ok;
            })
            .catch(e => {
                console.warn('🚫 [Anti-Sleep] Autoplay blocked:', e);
                setState('blocked');
                bindGestureRetry();
                return false;
            });
    } catch (e) {
        console.error('[Anti-Sleep] Failed to start:', e);
        setState('blocked');
        bindGestureRetry();
        return Promise.resolve(false);
    }
}

function stopSilentAudio() {
    try {
        if (oscillator) {
            oscillator.stop();
            oscillator.disconnect();
            oscillator = null;
        }
        
        if (audioEl) {
            audioEl.pause();
            audioEl.srcObject = null;
        }
        
        setState('off');
        if (audioContext) {
            const ctx = audioContext;
            audioContext = null;
            ctx.close().then(() => {
                console.log('🔇 [Anti-Sleep] Audio stopped');
            }).catch(e => {
                console.warn('[Anti-Sleep] close error:', e);
            });
        }
    } catch (e) {
        console.error('[Anti-Sleep] Failed to stop:', e);
    }
}

function isAudioRunning() {
    return audioContext && audioContext.state === 'running';
}


/***/ }),

/***/ 302:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   $8: function() { return /* binding */ initQueueScheduler; },
/* harmony export */   EB: function() { return /* binding */ setQueuePaused; },
/* harmony export */   G7: function() { return /* binding */ reclaimOrphanItems; },
/* harmony export */   G8: function() { return /* binding */ getQueueItemId; },
/* harmony export */   Gg: function() { return /* binding */ updateQueueItem; },
/* harmony export */   HO: function() { return /* binding */ stopAllWorkers; },
/* harmony export */   IS: function() { return /* binding */ getQueue; },
/* harmony export */   Ly: function() { return /* binding */ removeSeriesFromQueue; },
/* harmony export */   Oj: function() { return /* binding */ getMaxWorkers; },
/* harmony export */   Os: function() { return /* binding */ TAB_ID; },
/* harmony export */   US: function() { return /* binding */ removeCompletedAndFailedItems; },
/* harmony export */   Vl: function() { return /* binding */ getOrphanItems; },
/* harmony export */   WB: function() { return /* binding */ WORKER_STAGE; },
/* harmony export */   Wv: function() { return /* binding */ rewriteUrlOrigin; },
/* harmony export */   YQ: function() { return /* binding */ startTabHeartbeat; },
/* harmony export */   Yv: function() { return /* binding */ touchQueueItem; },
/* harmony export */   a4: function() { return /* binding */ withSharedData; },
/* harmony export */   d$: function() { return /* binding */ removeQueueItem; },
/* harmony export */   fb: function() { return /* binding */ discardOrphanItems; },
/* harmony export */   gi: function() { return /* binding */ runSchedulerOnce; },
/* harmony export */   id: function() { return /* binding */ addEpisodesToQueue; },
/* harmony export */   ie: function() { return /* binding */ isSameSiteFamily; },
/* harmony export */   kZ: function() { return /* binding */ getQueuePaused; },
/* harmony export */   mR: function() { return /* binding */ activeWorkers; },
/* harmony export */   xx: function() { return /* binding */ _activeProcessing; },
/* harmony export */   zf: function() { return /* binding */ isTabAlive; }
/* harmony export */ });
/* unused harmony exports clearQueue, HB_STALE_MS, touchTabHeartbeat */
/* harmony import */ var _EventBus_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(31);
/* harmony import */ var _anti_sleep_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(209);
/* harmony import */ var _config_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(899);
/* harmony import */ var _pacing_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(665);
/**
 * tokiSync v1.21.0 - Persistent Multi-Queue Batch Core
 * 영속성 디스크 큐 및 이벤트 기반 세마포어 스케줄러 엔진
 */






const WORKER_STAGE = {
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
const TAB_ID = 'tab_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);

/**
 * [v1.27.0] 동시 수집 팝업 창 수 (설정값 TOKI_MAX_WORKERS, 1~3, 기본 1)
 * 기존 MAX_CONCURRENCY 상수는 선언만 되고 사용되지 않았으며 스케줄러는 1로 하드코딩되어 있었습니다.
 */
const getMaxWorkers = () => {
  try {
    const n = (0,_config_js__WEBPACK_IMPORTED_MODULE_2__/* .getConfig */ .zj)().maxWorkers;
    return Math.min(3, Math.max(1, parseInt(n, 10) || 1));
  } catch (e) {
    return 1;
  }
};

// 임시 팝업 창 참조 보관용 맵 (Liveness check 및 재활용 루프 대비)
const activeWorkers = new Map();
const closedCounts = new Map(); // Track closed counts for liveness check independently to avoid polluting activeWorkers window references

// handleBatchSuccess 진행 중인 아이템 추적 (팝업은 닫혔지만 CBZ/업로드 진행 중)
const _activeProcessing = new Set();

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
    _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.UPDATE_PROGRESS);
  } catch (e) {
    console.error('[TokiSync Queue] Failed to save queue to storage:', e);
  }
};

/**
 * 진행률·활동 시각만 갱신 (상태가 바뀌지 않는 잦은 신호용). 저장소 쓰기는 5초에 한 번으로 줄임
 * @param {{ progressPercent?: number, stage?: string }} updates
 */
const touchQueueItem = (id, updates = {}) => {
  const item = getRawQueue().find(i => i.id === id);
  if (!item || item.status !== 'processing') return false;
  const now = Date.now();
  if ((updates.stage && updates.stage !== item.stage) || now - lastQueueSaveAt >= PROGRESS_FLUSH_MS) {
    return updateQueueItem(id, { ...updates, lastActivity: now });
  }
  liveProgress.set(id, { progressPercent: updates.progressPercent ?? item.progressPercent, lastActivity: now });
  _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.UPDATE_PROGRESS);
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
const withSharedData = (item) => {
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
const getQueueItemId = (title, episodeNum) => {
  const hashPart = tokiHash(`${title}_${episodeNum}`);
  return `toki_${hashPart}`;
};


/**
 * 대기열 전체 목록 조회
 */
const getQueue = () => {
  return getRawQueue();
};

/**
 * 에피소드 대기열 다중 추가
 */
const addEpisodesToQueue = (episodes, novelTitle, options = {}) => {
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
const updateQueueItem = (id, updates) => {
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
      try { (0,_pacing_js__WEBPACK_IMPORTED_MODULE_3__/* .reportSoftFailure */ .B7)(); } catch (e) {}
      if (updates.status === 'pending' && updates.nextRetryAt === undefined) {
        updates = { ...updates, nextRetryAt: (0,_pacing_js__WEBPACK_IMPORTED_MODULE_3__/* .getRetryAt */ .qj)(updates.retryCount) };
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
const clearQueue = () => {
  saveRawQueue([]);
};

/**
 * 특정 작품(seriesTitle)에 속한 완료/대기 항목들을 큐에서 정리하고,
 * 만약 남은 진행 중(pending/processing) 작업이 하나도 없다면 큐를 깔끔히 비워 UI 잔상을 제거합니다.
 */
const removeSeriesFromQueue = (seriesTitle) => {
  const queue = getRawQueue();
  const remaining = queue.filter(item => item.title !== seriesTitle && (item.status === 'pending' || item.status === 'processing'));
  saveRawQueue(remaining);
};

// [Top-level H1] 단일 합본(Single Volume) 모드에서도 진행 상태가 즉시 반영되도록 모듈 로드 시점에 리스너 상시 등록
_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.on(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.QUEUE_ITEM_UPDATE, ({ id, updates }) => {
  updateQueueItem(id, updates);
});


/**
 * 특정 큐 아이템을 대기열에서 개별 제거
 * 만약 진행 중인(processing) 아이템이라면 활성 자식 팝업을 강제 폐쇄 처리
 */
const removeQueueItem = (id) => {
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
const removeCompletedAndFailedItems = (options = {}) => {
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
const HB_STALE_MS = 180000; // 백그라운드 타이머 지연(최대 1분 간격)을 감안한 3분 유예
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

const touchTabHeartbeat = () => gmSet(HB_PREFIX + TAB_ID, Date.now());

/**
 * 현재 탭의 생존 신호를 주기적으로 기록합니다. (페이지 이탈 시 즉시 삭제하여 다른 탭이 바로 이어받을 수 있게 함)
 */
const startTabHeartbeat = () => {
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

const isTabAlive = (tabId, now = Date.now()) => {
  if (!tabId || tabId === TAB_ID) return true;
  const ts = gmGet(HB_PREFIX + tabId, 0);
  return typeof ts === 'number' && ts > 0 && (now - ts) < HB_STALE_MS;
};

/**
 * 소유 탭이 사라진 pending/processing 항목 목록
 */
const getOrphanItems = () => {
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
const isSameSiteFamily = (hostA, hostB) => {
  const norm = (h) => String(h || '').toLowerCase().replace(/^www\./, '').replace(/\d+/g, '');
  return !!hostA && !!hostB && norm(hostA) === norm(hostB);
};

/**
 * 회차 주소의 도메인 교체 (경로·쿼리는 유지)
 * @param {{ force?: boolean }} options force=true면 사용자가 직접 고른 다른 계열 도메인으로도 교체
 */
const rewriteUrlOrigin = (url, targetOrigin, options = {}) => {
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
const reclaimOrphanItems = (options = {}) => {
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
const discardOrphanItems = (ids = null) => {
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
const getQueuePaused = () => {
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
const setQueuePaused = (paused) => {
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
const stopAllWorkers = (shouldClear = false) => {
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

  _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.QUEUE_STOP_ALL); // 대기리스트 자동 진행 중지 등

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
const runSchedulerOnce = async () => {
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
    const maxWorkers = (0,_pacing_js__WEBPACK_IMPORTED_MODULE_3__/* .getEffectiveMaxWorkers */ .xM)(getMaxWorkers());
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
    const pacingWait = (0,_pacing_js__WEBPACK_IMPORTED_MODULE_3__/* .getPacingWait */ .qf)();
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
          (0,_anti_sleep_js__WEBPACK_IMPORTED_MODULE_1__/* .stopSilentAudio */ .Cv)();
        } catch (e) {}
        // [배치 완료 자동 정리] completed/failed 항목이 대기열에 무한정 누적되어
        // 진행상황 목록이 지저분해지고, 사용자가 이를 실패로 오인하는 문제를 방지하기 위해
        // 세션이 완전히 종료된 시점에 한해 결과가 확정된 항목을 자동 청소한다.
        // (saveRawQueue가 내부적으로 EVT.UPDATE_PROGRESS를 이미 발생시키므로 별도 emit 불필요.
        //  변경사항이 없을 때는 굳이 다시 쓰지 않아 리스너 재발화를 방지한다.)
        if (queue.some(item => item.status === 'completed' || item.status === 'failed')) {
          const failed = queue.filter(item => item.status === 'failed');
          if (failed.length > 0) _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.QUEUE_FAILED_CLEARED, { items: failed });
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
      (0,_anti_sleep_js__WEBPACK_IMPORTED_MODULE_1__/* .startSilentAudio */ .yS)();
    } catch (e) {}

    // [v1.27.0] 회차 사이 대기: 자동 속도 단계에 따라 1.5초~30초 (기존 고정 2~4초)
    const gapMs = (0,_pacing_js__WEBPACK_IMPORTED_MODULE_3__/* .getEpisodeGapMs */ .Yf)();
    await new Promise(resolve => setTimeout(resolve, gapMs));

    // [v1.21.8] 대기 지터 완료 후 사용자의 정지/일시정지 클릭 및 상태 정합성 재검증
    const freshQueue = getRawQueue();
    const freshItem = freshQueue.find(item => item.id === nextItem.id);
    if (!freshItem || freshItem.status !== 'pending' || getQueuePaused() || (0,_pacing_js__WEBPACK_IMPORTED_MODULE_3__/* .getPacingWait */ .qf)().waitMs > 0) {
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
          _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.NOTIFY_ERROR, { urgent: true, msg: '브라우저가 수집 창(팝업)을 차단했습니다.\n주소창의 팝업 차단 아이콘에서 이 사이트의 팝업을 "항상 허용"으로 바꾸면 30초 안에 자동으로 다시 시도합니다.' });
        }
        scheduleWake(30500);
    }

  } catch (err) {
    console.error('[Queue Scheduler] Error in scheduling loop:', err);
  } finally {
    isSchedulerRunning = false;
    // [v1.27.0] 동시 수집 슬롯이 남아 있으면 즉시 다음 슬롯을 채웁니다.
    if ((launchedThisRun && activeWorkers.size < (0,_pacing_js__WEBPACK_IMPORTED_MODULE_3__/* .getEffectiveMaxWorkers */ .xM)(getMaxWorkers())) || rerunRequested) {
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
const initQueueScheduler = () => {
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


/***/ }),

/***/ 330:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   v: function() { return /* binding */ SubscriptionManager; }
/* harmony export */ });
/* harmony import */ var _RuleManager_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(543);
/* harmony import */ var _config_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(899);
/**
 * SubscriptionManager for TokiSync
 * Manages remote parser rule subscriptions stored in GM storage.
 * Subscribed rules are merged into TOKI_PARSER_RULES with _subscribed marker.
 */




const CHECK_INTERVAL = 24 * 60 * 60 * 1000; // 24h

class SubscriptionManager {

    static getSubscriptions() {
        if (typeof GM_getValue === 'undefined') return [];
        const raw = GM_getValue(_config_js__WEBPACK_IMPORTED_MODULE_1__/* .CFG_RULE_SUBSCRIPTIONS */ .NY, '[]');
        try { return JSON.parse(raw) || []; } catch (e) { return []; }
    }

    static saveSubscriptions(subs) {
        if (typeof GM_setValue === 'undefined') return;
        GM_setValue(_config_js__WEBPACK_IMPORTED_MODULE_1__/* .CFG_RULE_SUBSCRIPTIONS */ .NY, JSON.stringify(subs, null, 2));
    }

    static addSubscription(url, name) {
        const subs = this.getSubscriptions();
        if (subs.some(s => s.url === url)) return { ok: false, reason: '이미 등록된 URL입니다' };
        subs.push({ url, name, enabled: true, lastFetched: null, etag: null, lastModified: null });
        this.saveSubscriptions(subs);
        return { ok: true };
    }

    static removeSubscription(url) {
        const subs = this.getSubscriptions().filter(s => s.url !== url);
        this.saveSubscriptions(subs);
        // Remove rules that came from this subscription
        const rules = _RuleManager_js__WEBPACK_IMPORTED_MODULE_0__/* .RuleManager */ .u.getParserRules();
        const filtered = rules.filter(r => r._subscribed !== url);
        _RuleManager_js__WEBPACK_IMPORTED_MODULE_0__/* .RuleManager */ .u.saveParserRules(filtered);
    }

    static async fetchSingle(sub) {
        const url = sub.url;
        return new Promise((resolve, reject) => {
            const headers = {};
            if (sub.etag) headers['If-None-Match'] = sub.etag;
            if (sub.lastModified) headers['If-Modified-Since'] = sub.lastModified;

            GM_xmlhttpRequest({
                method: 'GET',
                url,
                headers,
                timeout: 15000,
                onload: (res) => {
                    if (res.status === 304) {
                        resolve({ status: 'unchanged' });
                        return;
                    }
                    if (res.status < 200 || res.status >= 300) {
                        reject(new Error(`HTTP ${res.status}`));
                        return;
                    }
                    try {
                        const parsed = JSON.parse(res.responseText);
                        const rules = Array.isArray(parsed) ? parsed : (parsed.rules || []);
                        if (!Array.isArray(rules) || rules.length === 0) {
                            reject(new Error('유효한 규칙이 없습니다'));
                            return;
                        }
                        // Get response headers for caching
                        const etag = (res.responseHeaders.match(/etag:\s*([^\r\n]+)/i) || [])[1]?.trim() || null;
                        const lastModified = (res.responseHeaders.match(/last-modified:\s*([^\r\n]+)/i) || [])[1]?.trim() || null;

                        resolve({ status: 'updated', rules, etag, lastModified });
                    } catch (e) {
                        reject(new Error('JSON 파싱 실패'));
                    }
                },
                onerror: () => reject(new Error('네트워크 오류')),
                ontimeout: () => reject(new Error('타임아웃'))
            });
        });
    }

    static async checkAll() {
        const subs = this.getSubscriptions();
        const results = [];

        for (const sub of subs) {
            if (!sub.enabled) continue;

            // Skip if checked within 24h
            if (sub.lastFetched && (Date.now() - sub.lastFetched) < CHECK_INTERVAL) {
                results.push({ url: sub.url, status: 'skipped' });
                continue;
            }

            try {
                const result = await this.fetchSingle(sub);

                if (result.status === 'unchanged') {
                    sub.lastFetched = Date.now();
                    results.push({ url: sub.url, status: 'unchanged' });
                } else {
                    // Merge into TOKI_PARSER_RULES
                    this.mergeRules(result.rules, sub.url);
                    sub.lastFetched = Date.now();
                    sub.etag = result.etag || sub.etag;
                    sub.lastModified = result.lastModified || sub.lastModified;
                    results.push({ url: sub.url, status: 'updated', count: result.rules.length });
                }
            } catch (err) {
                sub.lastFetched = Date.now() - 86400000 + 300000; // 5min cooldown instead of 24h
                results.push({ url: sub.url, status: 'error', error: err.message });
            }
        }

        this.saveSubscriptions(subs);
        return results;
    }

    static mergeRules(remoteRules, sourceUrl) {
        const current = _RuleManager_js__WEBPACK_IMPORTED_MODULE_0__/* .RuleManager */ .u.getParserRules();
        const version = _RuleManager_js__WEBPACK_IMPORTED_MODULE_0__/* .RuleManager */ .u._version;
        let added = 0, updated = 0, skipped = 0;

        const builtInIds = new Set(['blacktoon_webtoon', 'blacktoon_manhwa', 'blacktoon_novel', 'toki_common']);
        remoteRules.forEach(remote => {
            if (!remote.id) { skipped++; return; }
            if (builtInIds.has(remote.id) && remote._version !== version) {
                skipped++;
                return;
            }
            if (!remote._version) remote._version = version;
            remote._subscribed = sourceUrl;

            const idx = current.findIndex(r => r.id === remote.id);
            if (idx === -1) {
                current.push(remote);
                added++;
            } else {
                const existing = current[idx];
                if (existing._subscribed === sourceUrl || !existing._subscribed) {
                    current[idx] = remote;
                    updated++;
                } else {
                    skipped++;
                }
            }
        });

        _RuleManager_js__WEBPACK_IMPORTED_MODULE_0__/* .RuleManager */ .u.saveParserRules(current);
        return { added, updated, skipped };
    }

    static async checkOnce() {
        // Called on page load — runs silently in background
        try {
            const results = await this.checkAll();
            const updated = results.filter(r => r.status === 'updated');
            const errors = results.filter(r => r.status === 'error');
            if (updated.length > 0) {
                console.log(`[Subscription] ${updated.length}개 구독 업데이트 완료`);
            }
            if (errors.length > 0) {
                console.warn(`[Subscription] ${errors.length}개 구독 실패:`, errors.map(e => e.error));
            }
        } catch (e) {
            console.warn('[Subscription] 체크 중 오류:', e);
        }
    }
}


/***/ }),

/***/ 443:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  GenericParser: function() { return /* binding */ GenericParser; }
});

// EXTERNAL MODULE: ./src/core/author.js
var author = __webpack_require__(550);
// EXTERNAL MODULE: ./src/core/episode-num.js
var episode_num = __webpack_require__(953);
;// ./src/core/parsers/BaseParser.js
/**
 * BaseParser (Abstract)
 * Provides common logic and defines interface for site-specific parsers.
 */
class BaseParser {
    constructor(protocolDomain) {
        this.protocolDomain = protocolDomain;
    }

    /**
     * Common: Dummy image detection
     */
    isDummyUrl(url) {
        if (!url) return true;
        if (url.startsWith('data:image')) return true;
        const lower = url.toLowerCase();

        // 알려진 더미 파일명 패턴
        const dummyFilenames = [
            'blank.gif', 'loading.gif', 'loading-image.gif',
            'pixel.gif', 'spacer.gif', 'transparent.gif',
            '1x1.gif', 'dot.gif',
        ];
        if (dummyFilenames.some(p => lower.includes(p))) return true;

        // 경로 기반 패턴: /img/loading*, /img/placeholder*
        if (/\/img\/loading/.test(lower)) return true;
        if (/\/img\/placeholder/.test(lower)) return true;

        return false;
    }

    /**
     * Common: Ensure URL is absolute
     */
    getAbsoluteUrl(url) {
        if (!url) return "";
        if (url.startsWith('http')) return url;
        if (url.startsWith('//')) return `https:${url}`;
        if (url.startsWith('/')) return `${this.protocolDomain}${url}`;
        try {
            const base = (this._doc && this._doc.URL) || this.protocolDomain || (typeof window !== 'undefined' && window.location ? window.location.href : '');
            if (base) return new URL(url, base).href;
        } catch (e) {}
        return url;
    }

    /**
     * Helper: Wait for a selector to appear in the DOM
     */
    async waitForSelector(selector, timeout = 5000) {
        return new Promise((resolve) => {
            const el = document.querySelector(selector);
            if (el) return resolve(el);

            const observer = new MutationObserver(() => {
                const el = document.querySelector(selector);
                if (el) {
                    observer.disconnect();
                    resolve(el);
                }
            });

            observer.observe(document.body, { childList: true, subtree: true });

            setTimeout(() => {
                observer.disconnect();
                resolve(document.querySelector(selector));
            }, timeout);
        });
    }

    /**
     * Interface: Extract list elements (li or similar)
     * @returns {HTMLElement[]}
     */
    getListItems() {
        throw new Error('getListItems() must be implemented');
    }

    /**
     * Interface: Parse single list item into normalized object
     * @param {HTMLElement} element 
     * @returns {Object} { num, title, src, element }
     */
    parseListItem(element) {
        throw new Error('parseListItem() must be implemented');
    }

    /**
     * Interface: Extract novel content from iframe
     */
    getNovelContent(iframeDocument) {
        throw new Error('getNovelContent() must be implemented');
    }

    /**
     * Interface: Extract image list for webtoon/manga
     */
    getImageList(iframeDocument) {
        throw new Error('getImageList() must be implemented');
    }

    /**
     * Interface: Extract thumbnail URL
     */
    getThumbnailUrl() {
        throw new Error('getThumbnailUrl() must be implemented');
    }

    /**
     * Interface: Extract series title
     */
    getSeriesTitle() {
        throw new Error('getSeriesTitle() must be implemented');
    }

    /**
     * Interface: Extract series metadata
     */
    getSeriesMetadata() {
        throw new Error('getSeriesMetadata() must be implemented');
    }
    /**
     * Common: Generate unified folder name / series title
     * @param {string} seriesId - Unique ID from URL
     * @param {string} firstTitle - Title of first episode in list
     * @param {string} lastTitle - Title of last episode in list
     * @param {function} getCommonPrefixFn - Callback to calculate prefix
     * @returns {string} "[ID] Title"
     */
    getFormattedTitle(seriesId, firstTitle, lastTitle, getCommonPrefixFn) {
        let seriesTitle = this.getSeriesTitle();
        let formatted = "";

        if (seriesTitle) {
            formatted = `[${seriesId}] ${seriesTitle}`;
        } else {
            // Fallback Logic
            let listPrefixTitle = "";
            if (firstTitle && lastTitle && getCommonPrefixFn) {
                listPrefixTitle = getCommonPrefixFn(firstTitle, lastTitle);
            }

            // 공통 접두사가 2글자 이상이고 단순 챕터 부제('은원 (', '제1장' 등)가 아닐 때만 채택
            const cleanPrefix = (listPrefixTitle || '').replace(/[(\[\-_:\s]+$/, '').trim();
            if (cleanPrefix && cleanPrefix.length >= 2 && firstTitle !== lastTitle) {
                formatted = `[${seriesId}] ${cleanPrefix}`;
            } else if (firstTitle && /\s+\d+\s*(?:화|회|편|권)/.test(firstTitle.trim())) {
                // '전설급 영웅은 아카데미 우등생 111화'처럼 앞에 작품명이 있고 뒤에 N화가 붙은 경우에만 작품명 추출
                const cleanTitle = firstTitle.replace(/\s*\d+\s*(?:화|회|편|권).*$/, '').trim();
                formatted = cleanTitle ? `[${seriesId}] ${cleanTitle}` : `[${seriesId}] UnknownSeries`;
            } else {
                formatted = `[${seriesId}] UnknownSeries`;
            }
        }

        // Final cleanup for filesystem compatibility
        return formatted.replace(/[<>:"/\\|?*]/g, '').trim();
    }
}

// EXTERNAL MODULE: ./src/core/utils.js
var utils = __webpack_require__(924);
// EXTERNAL MODULE: ./src/core/title-clean.js
var title_clean = __webpack_require__(781);
;// ./src/core/parsers/GenericParser.js






/**
 * GenericParser
 * A dynamic parser that uses JSON rules (and smart fallbacks) to extract data from the DOM.
 */
class GenericParser extends BaseParser {
    /**
     * @param {string} protocolDomain 
     * @param {Object} rule - The matched JSON rule object
     * @param {Document} doc - Document context (defaults to global document)
     */
    constructor(protocolDomain, rule, doc = document) {
        super(protocolDomain);
        this.rule = rule;
        this._doc = doc;
    }

    /**
     * Helper to extract value from DOM based on rule config (String, Object { selector, attr, regex }, or Array of configs)
     * @private
     */
    _extractValue(root, config, cleanBadges = false) {
        if (!config || !root) return null;

        if (Array.isArray(config)) {
            for (const subCfg of config) {
                const val = this._extractValue(root, subCfg, cleanBadges);
                if (val) return val;
            }
            return null;
        }

        const rawSelector = typeof config === 'string' ? config : config.selector;
        const attr = typeof config === 'object' ? config.attr : null;
        const regexStr = typeof config === 'object' ? config.regex : null;

        // 쉼표(,)로 구분된 복수 셀렉터의 경우 선언된 우선순위대로 탐색
        let el = null;
        if (rawSelector) {
            const selectors = rawSelector.split(',').map(s => s.trim()).filter(Boolean);
            for (const sel of selectors) {
                try {
                    const candidate = root.matches?.(sel) ? root : root.querySelector(sel);
                    if (candidate) {
                        if (attr && candidate.getAttribute?.(attr)) {
                            el = candidate;
                            break;
                        } else if (!attr && (candidate.innerText?.trim() || candidate.textContent?.trim())) {
                            el = candidate;
                            break;
                        }
                        if (!el) el = candidate;
                    }
                } catch (e) {}
            }
        } else {
            el = root;
        }

        if (!el) return null;

        let val = null;
        if (attr) {
            val = el.getAttribute?.(attr)?.trim() || null;
        } else {
            if (cleanBadges && typeof el.cloneNode === 'function') {
                try {
                    const clone = el.cloneNode(true);
                    if (typeof clone.querySelectorAll === 'function') {
                        clone.querySelectorAll('.count, .orangered, .wr-icon, .ep-badge-new, .ep-badge-ready, .sound_only, .pg_only, .sub, .item-details, .ep-row-v2-no, .ep-row-v2-date, .ep-row-v2-meta, .ep-row-v2-arrow, .ne-num, .ne-date').forEach(n => n.remove());
                    }
                    val = clone.innerText?.trim() || clone.textContent?.trim() || null;
                } catch (e) {
                    val = el.innerText?.trim() || el.textContent?.trim() || null;
                }
            } else {
                val = el.innerText?.trim() || el.textContent?.trim() || null;
            }
        }

        if (val && regexStr) {
            try {
                const regex = new RegExp(regexStr, 'i');
                const match = val.match(regex);
                if (match) {
                    val = match[1] || match[0];
                } else {
                    val = null;
                }
            } catch (e) {
                console.warn(`[GenericParser] Invalid regex pattern: ${regexStr}`, e);
            }
        }

        return val ? val.replace(/\s+/g, ' ').trim() : null;
    }

    /**
     * [v1.8.1] 동적 레이지 키 탐지 (Toki 등 보안 우회용)
     * @private
     */
    _detectDynamicKey(doc, config) {
        if (!config || !config.regex) return null;
        
        try {
            const scripts = doc.querySelectorAll('script');
            const regex = new RegExp(config.regex, 'i');
            
            for (const script of scripts) {
                const match = (script.textContent || "").match(regex);
                if (match) {
                    const key = match[1] || match[0];
                    console.log(`[GenericParser] 스크립트 내 동적 키 탐지 성공: ${key}`);
                    return key;
                }
            }
            
            const html = doc.documentElement.innerHTML || "";
            const match = html.match(regex);
            if (match) {
                const key = match[1] || match[0];
                console.log(`[GenericParser] HTML 내 동적 키 탐지 성공: ${key}`);
                return key;
            }
        } catch (e) {
            console.warn('[GenericParser] 동적 키 탐지 중 오류 발생:', e);
        }
        return null;
    }

    /**
     * Extracts the Series ID based on JSON rule, with a robust fallback.
     */
    getSeriesId() {
        const ext = this.rule.idExtraction;
        if (ext) {
            if (ext.source === 'url' && ext.regex) {
                try {
                    const regex = new RegExp(ext.regex, 'i');
                    const match = (this._doc?.URL || '').match(regex);
                    if (match) return match[1] || match[0];
                } catch(e) {
                    console.warn('[GenericParser] Invalid idExtraction regex', e);
                }
            } else if (ext.source === 'query' && ext.param) {
                const win = this._doc.defaultView || window;
                const params = new URLSearchParams(win.location.search);
                const val = params.get(ext.param);
                if (val) return val;
            } else if (ext.source === 'dom' && ext.selector) {
                const el = this._doc.querySelector(ext.selector);
                if (el) {
                    return ext.attr ? el.getAttribute(ext.attr) : el.innerText?.trim();
                }
            }
        }
        
        const category = (this.rule.category || 'webtoon').toLowerCase();
        const categorySynonyms = {
            manga: ['manga', 'manhwa', 'comic', 'toon'],
            webtoon: ['webtoon', 'toon', 'comic', 'manga', 'manhwa'],
            novel: ['novel', 'book']
        };
        const targetWords = categorySynonyms[category] || [category];
        const dynamicPattern = new RegExp(`\\/(${targetWords.join('|')})\\/([a-zA-Z0-9_\\-]+)`, 'i');
        const idMatch = (this._doc?.URL || '').match(dynamicPattern);
        let seriesId = idMatch ? idMatch[2] : null;
        if (!seriesId) {
            const win = this._doc.defaultView || window;
            const params = new URLSearchParams(win.location?.search || '');
            seriesId = params.get('id') || params.get('no') || params.get('comic_id') || params.get('toon');
        }
        return seriesId || "0000";
    }

    /**
     * 단일 Document 객체에서 회차 목록 아이템 추출 (복수 컨테이너/아이템 셀렉터 우선순위 지원)
     * @private
     */
    _extractItemsFromDoc(doc, listCfg) {
        if (!doc || typeof doc.querySelectorAll !== 'function' || !listCfg.container) return [];
        const containerSelectors = String(listCfg.container).split(',').map(s => s.trim()).filter(Boolean);
        const itemSelectors = String(listCfg.item || 'li').split(',').map(s => s.trim()).filter(Boolean);

        for (const cSel of containerSelectors) {
            let containers = [];
            try {
                containers = Array.from(doc.querySelectorAll(cSel));
            } catch (e) {}
            for (const cont of containers) {
                for (const iSel of itemSelectors) {
                    try {
                        const items = Array.from(cont.querySelectorAll(iSel));
                        if (items.length > 0) return items;
                    } catch (e) {}
                }
            }
        }
        return [];
    }

    /**
     * Base64 URL-safe 디코딩 헬퍼 (newtoki1.org /__q/<base64> 대응)
     * @private
     */
    _decodeBase64Query(b64Str) {
        try {
            const normalized = b64Str.replace(/-/g, '+').replace(/_/g, '/');
            const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
            return atob(normalized + pad);
        } catch (e) {
            return null;
        }
    }

    /**
     * Base64 인코딩 헬퍼 (원본 패딩 스타일 유지)
     * @private
     */
    _encodeBase64Query(queryStr, keepPadding = false) {
        try {
            const encoded = btoa(queryStr);
            return keepPadding ? encoded : encoded.replace(/=+$/, '');
        } catch (e) {
            return '';
        }
    }

    /**
     * 페이지 내 표시된 총 회차 수(예: "총 1,307회차", "최신화 934화") 및 현재 페이지 회차 번호를 기반으로 예상 최대 페이지 수 추정
     * @private
     */
    _estimateMaxPagesFromTotalCount(doc, perPageCount, currentPageItems = []) {
        if (!doc || typeof doc.querySelector !== 'function' || !perPageCount || perPageCount < 5) return 1;
        let maxTotal = 0;
        const countSelectors = ['.ep-section-count', '.stat-num', '.page-desc', '.view-content', '.view-info', 'main', 'body'];
        for (const sel of countSelectors) {
            try {
                const el = doc.querySelector(sel);
                const txt = el?.textContent || '';
                const m = txt.match(/총\s*([0-9,]+)\s*(?:회차|화|편)/) ||
                          txt.match(/최신화\s*:?\s*([0-9,]+)\s*(?:회차|화|편)/) ||
                          (sel === '.ep-section-count' ? txt.match(/([0-9,]+)/) : null);
                if (m) {
                    const parsed = parseInt(m[1].replace(/,/g, ''), 10);
                    if (parsed > maxTotal && parsed <= 20000) maxTotal = parsed;
                    if (maxTotal > perPageCount) break;
                }
            } catch (e) {}
        }

        // 현재 페이지 첫/끝 에피소드 번호 기반 역산 (예: 1페이지가 934~834화이면 최소 ceil(934/100)=10페이지)
        if (Array.isArray(currentPageItems) && currentPageItems.length >= 10) {
            try {
                const firstParsed = this.parseListItem(currentPageItems[0]);
                const lastParsed = this.parseListItem(currentPageItems[currentPageItems.length - 1]);
                const n1 = parseInt(firstParsed.num, 10) || 0;
                const n2 = parseInt(lastParsed.num, 10) || 0;
                const highestNum = Math.max(n1, n2);
                const lowestNum = Math.min(n1, n2);
                if (highestNum > perPageCount && lowestNum > 1 && highestNum <= 20000) {
                    if (highestNum > maxTotal) maxTotal = highestNum;
                }
            } catch (e) {}
        }

        if (maxTotal > perPageCount && maxTotal <= 20000) {
            return Math.ceil(maxTotal / perPageCount);
        }
        return 1;
    }

    /**
     * 페이지네이션 컨테이너 내부의 말단(leaf) 컨트롤 요소들을 태그에 구애받지 않고 추출
     * - button, a, strong, span, em, b, li, div 등 모든 태그 지원 (현재1페이지 strong/span 및 sbxh9의 듀얼 페이지네이션 대응)
     * @private
     */
    _getLeafPaginationControls(root, listEl = null) {
        if (!root || typeof root.querySelectorAll !== 'function') return [];
        const rawEls = Array.from(root.querySelectorAll('button, a, [role="button"], strong, span, em, b, li, div'));
        return rawEls.filter(el => {
            if (listEl && (el === listEl || (typeof listEl.contains === 'function' && listEl.contains(el)) || (typeof el.contains === 'function' && el.contains(listEl)))) {
                return false;
            }
            if (el.closest?.('ul.ep-list-v2, ul.novel-eps, .list-body, #toon_list, li.ep-row-v2, li.list-item')) return false;
            if (el.closest?.('#bo_vc, #bo_v_cmt, .view-comment, #comment, #comments, [class*="comment" i], [id*="comment" i], [class*="cmt" i], [id*="cmt" i]')) return false;

            const tag = (el.tagName || '').toUpperCase();
            // <button>이나 <a> 내부의 자식 <span>/<strong> 등은 부모 <button>/<a>가 컨트롤이므로 건너뜀
            const parentBtnOrLink = el.closest?.('button, a');
            if (parentBtnOrLink && parentBtnOrLink !== el) return false;

            const rawTxt = (el.textContent || '').trim();
            if (!rawTxt || rawTxt.length > 24) return false;

            // <button> 또는 <a> 태그는 내부에 다른 <button>/<a>만 없으면 자식 <span> 개수와 무관하게 단일 컨트롤로 인정
            if (tag === 'BUTTON' || tag === 'A' || el.getAttribute?.('role') === 'button') {
                if (typeof el.querySelector === 'function' && el.querySelector('button, a')) return false;
                return true;
            }

            const cleanTxt = rawTxt.replace(/현재|열린|페이지|쪽|\s+/g, '').replace(/^\[|\]$/g, '').trim();
            const isPageToken = /^\d{1,3}$/.test(cleanTxt) || /^(?:›|>|다음|«|<<|처음|»|>>|맨끝|끝)$/.test(cleanTxt);

            const children = Array.from(el.children || []).filter(ch => !/pg_only|sound_only|sr-only|blind/i.test(ch.className || ''));
            if (children.length > 0) {
                if (typeof el.querySelector === 'function' && el.querySelector('button, a')) return false;
                if (children.some(ch => (ch.textContent || '').trim() === rawTxt)) return false;
                // <strong class="pg_current"><span>현재</span>1<span>페이지</span></strong> 형태 허용
                if (!isPageToken || children.length > 3) return false;
            }
            return true;
        });
    }

    /**
     * 회차 목록 섹션 내의 페이지네이션 바(컨테이너)를 클래스명/태그에 구애받지 않고 탐색
     * @private
     */
    _findPaginationRoot(listCfg, doc = this._doc) {
        if (!doc || typeof doc.querySelectorAll !== 'function') return null;

        const containerSelectors = String(listCfg?.container || '').split(',').map(s => s.trim()).filter(Boolean);
        let listEl = null;
        for (const sel of containerSelectors) {
            try {
                const found = doc.querySelector(sel);
                if (found) { listEl = found; break; }
            } catch (e) {}
        }

        const hasPageControls = (el) => {
            if (!el || typeof el.querySelectorAll !== 'function') return false;
            if (el.closest?.('#bo_vc, #bo_v_cmt, .view-comment, #comment, #comments, [class*="comment" i], [id*="comment" i], [class*="cmt" i], [id*="cmt" i]')) return false;
            const controls = this._getLeafPaginationControls(el, listEl);
            const nums = new Set();
            let hasInteractive = false;
            for (const c of controls) {
                const t = (c.textContent || '').replace(/현재|열린|페이지|쪽|\s+/g, '').replace(/^\[|\]$/g, '').trim();
                if (/^\d+$/.test(t)) {
                    const n = parseInt(t, 10);
                    if (n >= 1 && n <= 500) {
                        nums.add(n);
                        const tag = (c.tagName || '').toUpperCase();
                        if (tag === 'A' || tag === 'BUTTON' || c.getAttribute?.('role') === 'button' || typeof c.onclick === 'function' || c.style?.cursor === 'pointer' || n >= 2) {
                            hasInteractive = true;
                        }
                    }
                }
            }
            if (!hasInteractive || nums.size < 2) return false;
            for (const n of nums) {
                if (nums.has(n + 1)) return true;
            }
            return nums.has(1) && nums.size >= 2;
        };

        // 1. 에피소드 리스트 컨테이너로부터 최대 4단계 상위 조상까지 올라가며 가장 가까운 섹션 탐색
        // (단, pc/mobile 듀얼 페이지네이션 바가 형제로 공존하는 경우를 모두 포괄하기 위해 조상 섹션 자체를 우선 반환)
        let anc = listEl ? listEl.parentElement : null;
        for (let depth = 0; depth < 4 && anc && anc !== doc.body && anc !== doc.documentElement; depth++, anc = anc.parentElement) {
            if (hasPageControls(anc)) {
                return anc;
            }
            const siblings = Array.from(anc.children || []);
            for (const sib of siblings) {
                if (sib === listEl || (listEl && typeof sib.contains === 'function' && sib.contains(listEl))) continue;
                if (hasPageControls(sib)) return anc;
            }
        }

        // 2. 문서 전체에서 알려진 페이지네이션 컨테이너 탐색 (댓글 영역 제외)
        const candidates = Array.from(doc.querySelectorAll(
            '.ep-pagination, .ep-page, .ep-pages, .pagination, .paging, .pg_wrap, .page-box, .list-page, .write-pages, .page-nav, [class*="pagin" i], [class*="pager" i], nav[aria-label*="page" i]'
        ));
        for (const cand of candidates) {
            if (hasPageControls(cand)) return cand.parentElement && hasPageControls(cand.parentElement) ? cand.parentElement : cand;
        }

        // 3. '2페이지', '3페이지' 텍스트를 가진 앵커/버튼 역추적 (newtoki1.org 등 클래스명이 달라도 100% 포착)
        try {
            const allLinks = Array.from(doc.querySelectorAll('a, button, span, strong'));
            for (const node of allLinks) {
                if (node.closest?.('#bo_vc, #bo_v_cmt, .view-comment, #comment, #comments, [class*="comment" i], [id*="comment" i]')) continue;
                const txt = (node.textContent || '').trim();
                if (/^(?:현재|열린)?\s*2\s*페이지$/.test(txt) && node.parentElement) {
                    const p = node.parentElement.parentElement && hasPageControls(node.parentElement.parentElement)
                        ? node.parentElement.parentElement
                        : node.parentElement;
                    if (hasPageControls(p)) return p;
                }
            }
        } catch (e) {}

        // 4. DOM 순서 기반 폴백: 에피소드 리스트 이후 ~ 댓글 영역 이전에 페이지 컨트롤이 존재하면 상위 컨테이너 반환
        if (listEl && doc.body && hasPageControls(doc.body)) {
            return doc.body;
        }

        return null;
    }

    /**
     * 단일 URL 문자열에서 페이지 번호와 템플릿 유형을 추출하는 헬퍼
     * @private
     */
    _extractPageNumFromUrl(u, cleanBasePath) {
        // 1) /__q/<base64>
        const qMatch = u.pathname.match(/^(.*)\/__q\/([A-Za-z0-9+/=_-]+)\/?$/);
        if (qMatch) {
            const rawB64 = qMatch[2];
            const decoded = this._decodeBase64Query(rawB64);
            if (decoded) {
                const sp = new URLSearchParams(decoded);
                for (const key of ['spage', 'ep_page', 'page', 'p', 'pg']) {
                    const val = sp.get(key);
                    if (val && /^\d+$/.test(val)) {
                        return {
                            num: parseInt(val, 10),
                            type: 'b64_query',
                            paramName: key,
                            b64PrefixPath: qMatch[1].replace(/\/+$/, ''),
                            b64TemplateQuery: decoded,
                            b64KeepPadding: rawB64.endsWith('=')
                        };
                    }
                }
            }
        }
        // 2) Query parameter (?spage=2, ?ep_page=2, ?page=2, ?p=2, ?pg=2)
        for (const paramName of ['spage', 'ep_page', 'page', 'p', 'pg']) {
            const val = u.searchParams.get(paramName);
            if (val && /^\d+$/.test(val)) {
                return {
                    num: parseInt(val, 10),
                    type: 'query',
                    paramName,
                    templateUrl: u.href
                };
            }
        }
        // 3) Path segment (/page/2, /p/2, /p2)
        const pathMatch = u.pathname.match(/^(.*)\/(page|p)\/(\d+)\/?$/i);
        if (pathMatch) {
            return {
                num: parseInt(pathMatch[3], 10),
                type: 'path',
                pathPrefix: pathMatch[1].replace(/\/+$/, ''),
                pathWord: pathMatch[2]
            };
        }
        return null;
    }

    /**
     * 현재 문서에서 페이지네이션(1, 2, 3...) 정보를 탐지하여 페이지 번호 -> URL 생성기 반환
     * - 페이지네이션 바 내부 <a> 태그의 실제 href(directUrlMap)를 최우선 보존
     * - ?spage=N, ?page=N, ?p=N
     * - /__q/<base64(page=N)> (newtoki1.org 방식)
     * - /page/N, /p/N
     * @private
     */
    _detectPaginationInfo(doc, baseUrlStr, currentItemCount = 0, currentPageItems = []) {
        if (!doc || typeof doc.querySelectorAll !== 'function' || !baseUrlStr) return null;
        let baseUrl;
        try {
            baseUrl = new URL(baseUrlStr, this.protocolDomain || 'http://localhost');
        } catch (e) {
            return null;
        }

        const listCfg = this.rule.list || {};
        const pagRoot = this._findPaginationRoot(listCfg, doc);

        const pagSelectors = [
            ...(listCfg.pagination ? [listCfg.pagination] : []),
            'a.pg_page[href]',
            '.ep-section a[href]',
            '.pagination a[href]',
            '.pg_wrap a[href]',
            '.paging a[href]',
            '.page-box a[href]',
            '.list-page a[href]',
            '.write-pages a[href]',
            '.ep-pagination a[href]',
            '.ep-page a[href]',
            'nav[aria-label*="page" i] a[href]',
            '[class*="pagin" i] a[href]',
            '[class*="pager" i] a[href]',
            'a[href*="__q/"]',
            'a[href*="spage="]',
            'a[href*="ep_page="]',
            'a[href*="page="]'
        ];

        const anchors = [];
        const seenEl = new Set();

        // 1순위: 에피소드 페이지네이션 루트 내부의 <a> 태그
        if (pagRoot && typeof pagRoot.querySelectorAll === 'function') {
            try {
                for (const a of Array.from(pagRoot.querySelectorAll('a[href]'))) {
                    if (a.closest?.('ul.ep-list-v2, ul.novel-eps, .list-body, #toon_list, li.ep-row-v2, li.list-item')) continue;
                    if (a.closest?.('#bo_vc, #bo_v_cmt, .view-comment, #comment, #comments, [class*="comment" i], [id*="comment" i], [class*="cmt" i], [id*="cmt" i]')) continue;
                    seenEl.add(a);
                    anchors.push(a);
                }
            } catch (e) {}
        }

        // 2순위: 알려진 페이지네이션 셀렉터
        for (const sel of pagSelectors) {
            try {
                for (const a of Array.from(doc.querySelectorAll(sel))) {
                    if (seenEl.has(a)) continue;
                    if (a.closest?.('ul.ep-list-v2, ul.novel-eps, .list-body, #toon_list, li.ep-row-v2, li.list-item')) continue;
                    if (a.closest?.('#bo_vc, #bo_v_cmt, .view-comment, #comment, #comments, [class*="comment" i], [id*="comment" i], [class*="cmt" i], [id*="cmt" i]')) continue;
                    seenEl.add(a);
                    anchors.push(a);
                }
            } catch (e) {}
        }

        if (anchors.length === 0) return null;

        const cleanBasePath = baseUrl.pathname
            .replace(/\/__q\/[A-Za-z0-9+/=_-]+\/?$/, '')
            .replace(/\/(page|p)\/\d+\/?$/i, '')
            .replace(/\/+$/, '');

        const seriesId = this.getSeriesId();
        const isSameSeriesPath = (uPath) => {
            const norm = uPath.replace(/\/__q\/[A-Za-z0-9+/=_-]+\/?$/, '').replace(/\/(page|p)\/\d+\/?$/i, '').replace(/\/+$/, '');
            if (norm === cleanBasePath) return true;
            if (seriesId && seriesId !== '0000' && new RegExp(`\\/${seriesId}(\\/|$)`).test(norm)) return true;
            return false;
        };

        const estimatedMax = this._estimateMaxPagesFromTotalCount(doc, currentItemCount, currentPageItems);
        const directUrlMap = new Map();
        let detectedInfo = null;

        for (const a of anchors) {
            const rawHref = a.getAttribute?.('href');
            if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript')) continue;
            try {
                const u = new URL(rawHref, baseUrl.href);
                if (u.hash && /vc|comment|cmt/i.test(u.hash)) continue;
                if (!isSameSeriesPath(u.pathname)) continue;

                const parsed = this._extractPageNumFromUrl(u, cleanBasePath);
                const cleanTxt = (a.textContent || '').replace(/현재|열린|페이지|쪽|\s+/g, '').replace(/^\[|\]$/g, '').trim();
                const txtNum = /^\d+$/.test(cleanTxt) ? parseInt(cleanTxt, 10) : null;

                const pageNum = parsed ? parsed.num : txtNum;
                if (pageNum && pageNum >= 1 && pageNum <= 500) {
                    if (!directUrlMap.has(pageNum)) {
                        directUrlMap.set(pageNum, u.href);
                    }
                    if (parsed && (!detectedInfo || (detectedInfo.type !== 'b64_query' && parsed.type === 'b64_query') || (parsed.paramName === 'spage'))) {
                        detectedInfo = parsed;
                    }
                }
            } catch (e) {}
        }

        if (directUrlMap.size === 0 && !detectedInfo) return null;

        let currentPage = 1;
        const curParsed = this._extractPageNumFromUrl(baseUrl, cleanBasePath);
        if (curParsed && curParsed.num >= 1) {
            currentPage = curParsed.num;
        }
        directUrlMap.set(currentPage, baseUrl.href);

        const maxDiscovered = Math.max(...Array.from(directUrlMap.keys()), currentPage);
        const maxPage = Math.max(maxDiscovered, estimatedMax);
        if (maxPage <= 1) return null;

        const buildUrl = (pageNum) => {
            if (directUrlMap.has(pageNum)) {
                return directUrlMap.get(pageNum);
            }
            if (detectedInfo) {
                if (detectedInfo.type === 'b64_query') {
                    const u = new URL(baseUrl.href);
                    u.search = '';
                    const prefix = detectedInfo.b64PrefixPath || cleanBasePath;
                    if (pageNum === 1) {
                        u.pathname = prefix;
                        return u.href;
                    }
                    const sp = new URLSearchParams(detectedInfo.b64TemplateQuery);
                    sp.set(detectedInfo.paramName, String(pageNum));
                    const encoded = this._encodeBase64Query(sp.toString(), detectedInfo.b64KeepPadding);
                    u.pathname = `${prefix}/__q/${encoded}`;
                    return u.href;
                }
                if (detectedInfo.type === 'query') {
                    const u = new URL(detectedInfo.templateUrl || baseUrl.href);
                    u.searchParams.set(detectedInfo.paramName, String(pageNum));
                    return u.href;
                }
                if (detectedInfo.type === 'path') {
                    const u = new URL(baseUrl.href);
                    const prefix = detectedInfo.pathPrefix || cleanBasePath;
                    u.pathname = pageNum === 1 ? prefix : `${prefix}/${detectedInfo.pathWord}/${pageNum}`;
                    return u.href;
                }
            }
            const u = new URL(baseUrl.href);
            u.searchParams.set('page', String(pageNum));
            return u.href;
        };

        return {
            type: detectedInfo ? detectedInfo.type : 'direct',
            paramName: detectedInfo ? detectedInfo.paramName : 'page',
            currentPage,
            maxPage,
            directUrlMap,
            buildUrl
        };
    }

    /**
     * SPA 버튼 클릭형 페이지네이션(« ‹ 1 2 ... 10 … › » 등) 자동 순회 수집
     * - 매 스텝마다 실시간 DOM에서 페이지네이션 루트를 재탐색하여 React/Next.js 리렌더링 시에도 끊김 없이 추적
     * - sbxh9.com 등의 PC/모바일 듀얼 페이지네이션 바(«‹12345678910…›» «‹12345…›») 동시 지원
     * - 10페이지 이후(… 뒤의 11, 12, 13페이지)도 '›' (다음) 버튼을 눌러 끝까지 자동 추적
     * @private
     */
    async _collectViaButtonPagination(listCfg, currentPageItems) {
        const containerSelectors = String(listCfg?.container || '').split(',').map(s => s.trim()).filter(Boolean);
        const getListEl = () => {
            for (const sel of containerSelectors) {
                try {
                    const found = this._doc.querySelector(sel);
                    if (found) return found;
                } catch (e) {}
            }
            return null;
        };

        const isVisibleEl = (el) => {
            if (!el || typeof el.getBoundingClientRect !== 'function') return true;
            try {
                const rect = el.getBoundingClientRect();
                return rect.width > 0 && rect.height > 0;
            } catch (e) {
                return true;
            }
        };

        const getControls = () => {
            const pagRoot = this._findPaginationRoot(listCfg, this._doc);
            if (!pagRoot) return null;
            const listEl = getListEl();
            const els = this._getLeafPaginationControls(pagRoot, listEl);

            const numMap = new Map(); // pageNum -> Array<{ el, isDisabled, isVisible }>
            const nextBtns = [];
            const firstBtns = [];

            for (const el of els) {
                const rawTxt = (el.textContent || '').trim();
                const cleanNumTxt = rawTxt.replace(/현재|열린|페이지|쪽|\s+/g, '').replace(/^\[|\]$/g, '').trim();
                const aria = (el.getAttribute?.('aria-label') || el.getAttribute?.('title') || '').toLowerCase();
                const isDisabled = Boolean(
                    el.disabled ||
                    el.getAttribute?.('aria-disabled') === 'true' ||
                    /\b(disabled|inactive)\b/i.test(el.className || '') ||
                    (el.parentElement && /\b(disabled|inactive)\b/i.test(el.parentElement.className || ''))
                );
                const isVisible = isVisibleEl(el);

                if (/^\d+$/.test(cleanNumTxt)) {
                    const num = parseInt(cleanNumTxt, 10);
                    if (num >= 1 && num <= 500) {
                        if (!numMap.has(num)) numMap.set(num, []);
                        numMap.get(num).push({ el, isDisabled, isVisible });
                    }
                } else if (!isDisabled && (rawTxt === '›' || rawTxt === '>' || rawTxt === '다음' || /next|다음/.test(aria))) {
                    nextBtns.push({ el, isVisible });
                } else if (!isDisabled && (rawTxt === '«' || rawTxt === '<<' || rawTxt === '처음' || /first|처음/.test(aria))) {
                    firstBtns.push({ el, isVisible });
                }
            }

            // 화면에 보이는(visible) 버튼을 앞쪽으로 정렬하고, button/a 태그를 우선 배치
            const sortCandidates = (arr) => arr.sort((a, b) => {
                if (a.isVisible !== b.isVisible) return a.isVisible ? -1 : 1;
                const aInteractive = /^(BUTTON|A)$/i.test(a.el.tagName || '');
                const bInteractive = /^(BUTTON|A)$/i.test(b.el.tagName || '');
                if (aInteractive !== bInteractive) return aInteractive ? -1 : 1;
                return 0;
            });

            for (const arr of numMap.values()) sortCandidates(arr);
            sortCandidates(nextBtns);
            sortCandidates(firstBtns);

            return { numMap, nextBtns, firstBtns };
        };

        const initCtrl = getControls();
        if (!initCtrl || initCtrl.numMap.size <= 1) return null;

        console.log(`[GenericParser] 🖱️ 페이지네이션 버튼 감지 (초기 페이지 수: ${initCtrl.numMap.size}개) -> 전체 페이지 순차 수집을 시작합니다.`);

        const cloneItems = (items) => items.map(el => (typeof el.cloneNode === 'function' ? el.cloneNode(true) : el));
        const allClonedPages = [cloneItems(currentPageItems)];

        const getListSignature = () => {
            const items = this._extractItemsFromDoc(this._doc, listCfg);
            if (items.length === 0) return '';
            const first = this.parseListItem(items[0]);
            const last = this.parseListItem(items[items.length - 1]);
            return `${items.length}:${first.num}_${first.title}_${first.src}:${last.num}_${last.title}_${last.src}`;
        };

        const triggerClick = (el) => {
            if (!el) return false;
            let clicked = false;
            try {
                // 1) 페이지 Main World 컨텍스트에서 직접 클릭 실행 (Tampermonkey 샌드박스 우회로 React/Next.js 합성 이벤트 100% 작동 보장)
                if (this._doc && typeof this._doc.createElement === 'function' && (this._doc.head || this._doc.documentElement) && typeof el.setAttribute === 'function') {
                    const token = 'toki_clk_' + Math.random().toString(36).slice(2, 9);
                    el.setAttribute('data-toki-click-id', token);
                    try {
                        const s = this._doc.createElement('script');
                        s.textContent = `(function(){var e=document.querySelector('[data-toki-click-id="${token}"]');if(e){['pointerdown','mousedown','mouseup'].forEach(function(t){e.dispatchEvent(new MouseEvent(t,{bubbles:true,cancelable:true,view:window}));});if(typeof e.click==='function')e.click();}})();`;
                        (this._doc.head || this._doc.documentElement).appendChild(s);
                        s.remove();
                        clicked = true;
                    } catch (_) {}
                    try { el.removeAttribute('data-toki-click-id'); } catch (_) {}
                }
            } catch (_) {}

            // 2) 샌드박스 직접 클릭 병행 (단위 테스트 및 CSP 환경 호환)
            if (typeof el.click === 'function') {
                try { el.click(); clicked = true; } catch (_) {}
            } else if (el.parentElement && typeof el.parentElement.click === 'function') {
                try { el.parentElement.click(); clicked = true; } catch (_) {}
            }
            return clicked;
        };

        // <a> 태그 클릭 시 SPA 라우터(#__next, document)는 통과하되 브라우저 전체 페이지 새로고침만 최상단(window)에서 방어
        const win = (this._doc && this._doc.defaultView) || (typeof window !== 'undefined' ? window : null);
        const preventFullPageNav = (e) => {
            try {
                const a = e.target?.closest?.('a[href]');
                if (a) e.preventDefault();
            } catch (_) {}
        };
        if (win && typeof win.addEventListener === 'function') {
            win.addEventListener('click', preventFullPageNav, false);
        }

        try {
            const seenSignatures = new Set([getListSignature()]);
            let currentPageNum = 1;
            const MAX_SAFETY_PAGES = 100;

            for (let step = 0; step < MAX_SAFETY_PAGES; step++) {
                const targetPageNum = currentPageNum + 1;
                const ctrl = getControls();
                if (!ctrl) break;

                const { numMap, nextBtns } = ctrl;
                const targetEntries = (numMap.get(targetPageNum) || []).filter(c => !c.isDisabled);

                const candidateButtons = [];
                for (const entry of targetEntries) candidateButtons.push(entry.el);
                for (const nb of nextBtns) {
                    if (!candidateButtons.includes(nb.el)) candidateButtons.push(nb.el);
                }

                if (candidateButtons.length === 0) break;

                const prevSig = getListSignature();
                triggerClick(candidateButtons[0]);

                let changed = false;
                let waited = 0;
                let triedFallbacks = false;

                while (waited < 2500) {
                    await new Promise(r => setTimeout(r, 120));
                    waited += 120;
                    const newSig = getListSignature();
                    if (newSig && newSig !== prevSig) {
                        changed = true;
                        break;
                    }
                    // PC/모바일 듀얼 페이지네이션 바 중 첫 번째가 비활성일 경우 600ms 시점에 나머지 후보 버튼도 클릭
                    if (!triedFallbacks && waited >= 600 && candidateButtons.length > 1) {
                        triedFallbacks = true;
                        for (let k = 1; k < candidateButtons.length; k++) {
                            triggerClick(candidateButtons[k]);
                        }
                    }
                }

                if (!changed) break;

                const newSig = getListSignature();
                if (seenSignatures.has(newSig)) break;
                seenSignatures.add(newSig);

                const newItems = this._extractItemsFromDoc(this._doc, listCfg);
                if (newItems.length > 0) {
                    allClonedPages.push(cloneItems(newItems));
                }
                currentPageNum = targetPageNum;
            }

            // 수집 완료 후 원래 1페이지로 화면 복구
            const finalCtrl = getControls();
            if (finalCtrl) {
                const restoreEl = finalCtrl.firstBtns[0]?.el || finalCtrl.numMap.get(1)?.[0]?.el;
                if (restoreEl) {
                    triggerClick(restoreEl);
                    await new Promise(r => setTimeout(r, 150));
                }
            }
        } finally {
            if (win && typeof win.removeEventListener === 'function') {
                win.removeEventListener('click', preventFullPageNav, false);
            }
        }

        const merged = [];
        const seenKeys = new Set();
        for (const pageItems of allClonedPages) {
            for (const el of pageItems) {
                const parsed = this.parseListItem(el);
                const key = parsed.src || `${parsed.num}_${parsed.title}`;
                if (key && seenKeys.has(key)) continue;
                if (key) seenKeys.add(key);
                merged.push(el);
            }
        }
        return merged;
    }

    /**
     * 원격 페이지 HTML을 가져와 Document로 파싱 (fetch 우선 시도 후 GM_xmlhttpRequest 폴백)
     * @private
     */
    async _fetchPageDocument(pageUrl) {
        if (typeof fetch === 'function') {
            try {
                const resp = await fetch(pageUrl, {
                    credentials: 'include',
                    headers: { 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' }
                });
                if (resp && resp.ok) {
                    const html = await resp.text();
                    if (html && typeof DOMParser !== 'undefined') {
                        return new DOMParser().parseFromString(html, 'text/html');
                    }
                }
            } catch (e) {
                console.warn(`[GenericParser] fetch 페이지 로드 실패 (${pageUrl}):`, e);
            }
        }
        if (typeof GM_xmlhttpRequest === 'function' && typeof DOMParser !== 'undefined') {
            try {
                const html = await new Promise((resolve, reject) => {
                    GM_xmlhttpRequest({
                        method: 'GET',
                        url: pageUrl,
                        timeout: 15000,
                        onload: (res) => (res.status >= 200 && res.status < 300) ? resolve(res.responseText) : reject(new Error(`HTTP ${res.status}`)),
                        onerror: reject,
                        ontimeout: reject
                    });
                });
                if (html) {
                    return new DOMParser().parseFromString(html, 'text/html');
                }
            } catch (e) {
                console.warn(`[GenericParser] GM_xmlhttpRequest 페이지 로드 실패 (${pageUrl}):`, e);
            }
        }
        return null;
    }

    /**
     * Tier 3 폴백: CSR 전용 다중 페이지 URL을 숨김 iframe에서 렌더링하여 회차 추출
     * @private
     */
    async _collectViaIframePagination(pagInfo, listCfg, currentPageItems) {
        if (!this._doc || typeof this._doc.createElement !== 'function' || !this._doc.body) return null;
        const firstContSel = String(listCfg.container || '').split(',')[0].trim();
        if (!firstContSel) return null;

        const cloneItems = (items) => items.map(el => (typeof el.cloneNode === 'function' ? el.cloneNode(true) : el));
        const pageItemsMap = new Map([[pagInfo.currentPage, cloneItems(currentPageItems)]]);
        let knownMaxPage = Math.min(pagInfo.maxPage, 50);

        const iframe = this._doc.createElement('iframe');
        if (iframe.style) {
            iframe.style.cssText = 'position:fixed;left:-9999px;top:0;width:360px;height:480px;opacity:0.01;pointer-events:none;z-index:-9999;';
        }
        this._doc.body.appendChild(iframe);

        try {
            for (let pNum = 1; pNum <= knownMaxPage; pNum++) {
                if (pNum === pagInfo.currentPage) continue;
                const pageUrl = pagInfo.buildUrl(pNum);
                const loaded = await new Promise((resolve) => {
                    const timer = setTimeout(() => resolve(false), 6000);
                    iframe.onload = () => { clearTimeout(timer); resolve(true); };
                    iframe.onerror = () => { clearTimeout(timer); resolve(false); };
                    iframe.src = pageUrl;
                });
                if (!loaded || !iframe.contentDocument) continue;

                let waited = 0;
                let items = [];
                while (waited < 3500) {
                    items = this._extractItemsFromDoc(iframe.contentDocument, listCfg);
                    if (items.length > 0) break;
                    await new Promise(r => setTimeout(r, 150));
                    waited += 150;
                }
                if (items.length > 0) {
                    pageItemsMap.set(pNum, cloneItems(items));
                    const subPag = this._detectPaginationInfo(iframe.contentDocument, pageUrl, currentPageItems.length, items);
                    if (subPag) {
                        if (subPag.directUrlMap) {
                            for (const [k, v] of subPag.directUrlMap.entries()) {
                                if (!pagInfo.directUrlMap.has(k)) pagInfo.directUrlMap.set(k, v);
                            }
                        }
                        if (subPag.maxPage > knownMaxPage && subPag.maxPage <= 50) {
                            knownMaxPage = subPag.maxPage;
                        }
                    }
                }
            }
        } finally {
            try { iframe.remove(); } catch (_) {}
        }

        const sortedPageNums = Array.from(pageItemsMap.keys()).sort((a, b) => a - b);
        const merged = [];
        const seenKeys = new Set();
        for (const pNum of sortedPageNums) {
            for (const el of (pageItemsMap.get(pNum) || [])) {
                const parsed = this.parseListItem(el);
                const key = parsed.src || `${parsed.num}_${parsed.title}`;
                if (key && seenKeys.has(key)) continue;
                if (key) seenKeys.add(key);
                merged.push(el);
            }
        }
        return merged;
    }

    /**
     * 회차 목록 아이템 반환 (다중 페이지 1, 2, 3... 자동 순회 수집 포함)
     * @param {Object} [options]
     * @param {boolean} [options.allPages=true] 모든 페이지네이션을 순회하여 전체 회차를 가져올지 여부
     * @param {boolean} [options.forceRefresh=false] 캐시 무시 여부
     */
    /**
     * [v1.27.0] 최근 전체 회차 스캔 결과가 현재 URL 기준으로 유효한지 확인
     * @param {number} maxAgeMs
     */
    hasFreshAllPageCache(maxAgeMs = 10 * 60 * 1000) {
        const currentUrl = this._doc?.URL || (typeof window !== 'undefined' && window.location ? window.location.href : '');
        return !!(this._cachedAllPageItems && this._cachedAllPageUrl === currentUrl && this._cachedAllPageAt && (Date.now() - this._cachedAllPageAt) < maxAgeMs);
    }

    async getListItems(options = {}) {
        const { allPages = true, forceRefresh = false, onProgress = null } = options;
        const report = (info) => {
            if (typeof onProgress === 'function') {
                try { onProgress(info); } catch (e) {}
            }
        };
        const listCfg = this.rule.list || {};

        let currentPageItems = this._extractItemsFromDoc(this._doc, listCfg);

        // 동적 로딩(Next.js Hydration 등) 대응: 컨테이너가 나타날 때까지 대기
        if (currentPageItems.length === 0 && listCfg.container) {
            const firstContSel = String(listCfg.container).split(',')[0].trim();
            console.log(`[GenericParser] 컨테이너(${firstContSel}) 대기 중...`);
            await this.waitForSelector(firstContSel, 5000);
            currentPageItems = this._extractItemsFromDoc(this._doc, listCfg);
        }

        if (currentPageItems.length === 0) {
            console.warn(`[GenericParser] Container/Items not found: ${listCfg.container}`);
            return [];
        }

        if (!allPages) {
            return currentPageItems;
        }

        const currentUrl = this._doc.URL || (typeof window !== 'undefined' && window.location ? window.location.href : '');
        if (!forceRefresh && this._cachedAllPageItems && this._cachedAllPageUrl === currentUrl) {
            return this._cachedAllPageItems;
        }

        // Tier 1. URL 기반 페이지네이션 감지 (?page=2, ?spage=2, /__q/<base64>, /page/2, 직접 href 등)
        const pagInfo = this._detectPaginationInfo(this._doc, currentUrl, currentPageItems.length, currentPageItems);
        if (pagInfo && pagInfo.maxPage > 1) {
            console.log(`[GenericParser] 📄 다중 페이지 감지 (유형: ${pagInfo.type}, 현재 ${pagInfo.currentPage}p / 예상 최대 ${pagInfo.maxPage}p) -> 전체 페이지 자동 수집을 시작합니다.`);

            const pageItemsMap = new Map();
            pageItemsMap.set(pagInfo.currentPage, currentPageItems);

            const fetchedPages = new Set([pagInfo.currentPage]);
            let knownMaxPage = Math.min(pagInfo.maxPage, 100);
            // [v1.27.0] 사이트 차단(WAF) 위험을 줄이기 위해 동시 요청 4 → 2, 배치 사이 간격 추가
            const BATCH_CONCURRENCY = 2;
            const BATCH_GAP_MS = 350;
            report({ phase: 'pages', fetched: 1, total: knownMaxPage });

            let nextPageToFetch = 1;
            while (nextPageToFetch <= knownMaxPage) {
                const batchPages = [];
                while (batchPages.length < BATCH_CONCURRENCY && nextPageToFetch <= knownMaxPage) {
                    if (!fetchedPages.has(nextPageToFetch)) {
                        batchPages.push(nextPageToFetch);
                        fetchedPages.add(nextPageToFetch);
                    }
                    nextPageToFetch++;
                }

                if (batchPages.length === 0) break;
                if (fetchedPages.size > batchPages.length + 1) {
                    await new Promise(r => setTimeout(r, BATCH_GAP_MS));
                }

                const results = await Promise.all(batchPages.map(async (pNum) => {
                    const pageUrl = pagInfo.buildUrl(pNum);
                    const pageDoc = await this._fetchPageDocument(pageUrl);
                    if (!pageDoc) return { pNum, items: [], subPag: null };

                    const items = this._extractItemsFromDoc(pageDoc, listCfg);
                    const subPag = this._detectPaginationInfo(pageDoc, pageUrl, currentPageItems.length, items);
                    return { pNum, items, subPag };
                }));

                for (const { pNum, items, subPag } of results) {
                    if (items && items.length > 0) {
                        pageItemsMap.set(pNum, items);
                    }
                    if (subPag) {
                        if (subPag.directUrlMap && pagInfo.directUrlMap) {
                            for (const [k, v] of subPag.directUrlMap.entries()) {
                                if (!pagInfo.directUrlMap.has(k)) pagInfo.directUrlMap.set(k, v);
                            }
                        }
                        if (subPag.maxPage > knownMaxPage && subPag.maxPage <= 100) {
                            knownMaxPage = subPag.maxPage;
                        }
                    }
                }
                const itemCount = Array.from(pageItemsMap.values()).reduce((acc, arr) => acc + arr.length, 0);
                report({ phase: 'pages', fetched: Math.min(fetchedPages.size, knownMaxPage), total: knownMaxPage, items: itemCount });
            }

            const sortedPageNums = Array.from(pageItemsMap.keys()).sort((a, b) => a - b);
            const mergedItems = [];
            const seenKeys = new Set();

            for (const pNum of sortedPageNums) {
                const items = pageItemsMap.get(pNum) || [];
                for (const el of items) {
                    try {
                        const parsed = this.parseListItem(el);
                        const dedupKey = parsed.src || `${parsed.num}_${parsed.title}`;
                        if (dedupKey && seenKeys.has(dedupKey)) continue;
                        if (dedupKey) seenKeys.add(dedupKey);
                        mergedItems.push(el);
                    } catch (e) {
                        mergedItems.push(el);
                    }
                }
            }

            // Tier 1(URL Fetch)으로 2페이지 이상의 고유 회차가 정상 병합된 경우 반환
            if (mergedItems.length > currentPageItems.length) {
                console.log(`[GenericParser] ✅ 전체 ${sortedPageNums.length}개 페이지 병합 완료: 총 ${mergedItems.length}개 회차 추출됨.`);
                this._cachedAllPageUrl = currentUrl;
                this._cachedAllPageItems = mergedItems;
                this._cachedAllPageAt = Date.now();
                return mergedItems;
            }
            console.warn('[GenericParser] ⚠️ 정적 URL 요청에서 추가 회차가 감지되지 않아 실시간 DOM 버튼 클릭 모드로 전환합니다.');
        }

        report({ phase: 'buttons' });
        // Tier 2. SPA/실시간 버튼 클릭형 페이지네이션(« ‹ 1 2 ... 10 … › » 또는 JS 페이지네이션) 수행
        const btnMerged = await this._collectViaButtonPagination(listCfg, currentPageItems);
        if (btnMerged && btnMerged.length > currentPageItems.length) {
            console.log(`[GenericParser] ✅ 버튼 순회 페이지 병합 완료: 총 ${btnMerged.length}개 회차 추출됨.`);
            this._cachedAllPageUrl = currentUrl;
            this._cachedAllPageItems = btnMerged;
            this._cachedAllPageAt = Date.now();
            return btnMerged;
        }

        // Tier 3. URL 페이지네이션은 존재하나 CSR 렌더링이 필요한 경우 숨김 iframe 폴백 수행
        if (pagInfo && pagInfo.maxPage > 1) {
            console.log('[GenericParser] 🔄 CSR 다중 페이지 렌더링을 위해 숨김 iframe 수집 폴백을 가동합니다.');
            const iframeMerged = await this._collectViaIframePagination(pagInfo, listCfg, currentPageItems);
            if (iframeMerged && iframeMerged.length > currentPageItems.length) {
                console.log(`[GenericParser] ✅ 숨김 iframe 페이지 병합 완료: 총 ${iframeMerged.length}개 회차 추출됨.`);
                this._cachedAllPageUrl = currentUrl;
                this._cachedAllPageItems = iframeMerged;
                this._cachedAllPageAt = Date.now();
                return iframeMerged;
            }
        }

        // Tier 4. 뷰어 내부 <select> 전체 회차 드롭다운 폴백
        const dropdownMerged = await this._collectViaViewerDropdown(currentPageItems);
        if (dropdownMerged && dropdownMerged.length > currentPageItems.length) {
            this._cachedAllPageUrl = currentUrl;
            this._cachedAllPageItems = dropdownMerged;
            this._cachedAllPageAt = Date.now();
            return dropdownMerged;
        }

        return currentPageItems;
    }

    /**
     * Tier 4 폴백: 현재 페이지의 최소 회차 번호가 1보다 큰데(예: 1페이지가 934~834화) 목록 페이지네이션이 실패한 경우,
     * 첫 번째 회차의 뷰어 페이지 HTML 내부에 있는 전체 회차 이동 <select> 드롭다운에서 전 회차 목록을 일괄 추출
     * @private
     */
    async _collectViaViewerDropdown(currentPageItems) {
        if (!Array.isArray(currentPageItems) || currentPageItems.length < 5) return null;
        try {
            const firstParsed = this.parseListItem(currentPageItems[0]);
            const lastParsed = this.parseListItem(currentPageItems[currentPageItems.length - 1]);
            const minNum = Math.min(parseInt(firstParsed.num, 10) || 0, parseInt(lastParsed.num, 10) || 0);
            if (minNum <= 1) return null; // 이미 1화까지 포함되어 있으면 불필요

            const sampleEpUrl = firstParsed.src || lastParsed.src;
            if (!sampleEpUrl) return null;

            const viewerDoc = await this._fetchPageDocument(sampleEpUrl);
            if (!viewerDoc || typeof viewerDoc.querySelectorAll !== 'function') return null;

            const selects = Array.from(viewerDoc.querySelectorAll('select'));
            let bestOptions = [];
            for (const sel of selects) {
                const opts = Array.from(sel.querySelectorAll('option')).filter(o => o.getAttribute('value'));
                if (opts.length > currentPageItems.length && opts.length > bestOptions.length) {
                    bestOptions = opts;
                }
            }
            if (bestOptions.length <= currentPageItems.length) return null;

            console.log(`[GenericParser] 🎯 뷰어 내 전체 회차 <select> 드롭다운 감지 (${bestOptions.length}개 회차) -> 전 회차 일괄 추출!`);
            const base = new URL(sampleEpUrl, this.protocolDomain || 'http://localhost');
            const seriesBaseMatch = base.pathname.match(/^(\/(?:novel|webtoon|manhwa|manga|comic|toon|book)\/[^\/]+)/i);
            const seriesBasePath = seriesBaseMatch ? seriesBaseMatch[1] : base.pathname.replace(/\/[^\/]+$/, '');

            const syntheticItems = bestOptions.map((opt, idx) => {
                const rawVal = (opt.getAttribute('value') || '').trim();
                const titleTxt = (opt.textContent || '').trim() || `${bestOptions.length - idx}화`;
                let epHref = rawVal;
                if (!rawVal.startsWith('http') && !rawVal.startsWith('/')) {
                    epHref = `${seriesBasePath}/${rawVal}`;
                }
                const numMatch = titleTxt.match(/(\d+)\s*(?:화|회|편|권)/) || titleTxt.match(/^(\d+)/);
                const inferredNum = numMatch ? numMatch[1] : ((0,episode_num/* isPrologueTitle */.M_)(titleTxt) ? '0' : String(bestOptions.length - idx));
                const fakeLi = {
                    _tokiEffectiveNum: inferredNum,
                    _tokiRawNum: inferredNum,
                    tagName: 'LI',
                    textContent: titleTxt,
                    innerText: titleTxt,
                    querySelector: (s) => {
                        if (s.includes('a')) return { getAttribute: (a) => a === 'href' ? epHref : null, textContent: titleTxt, innerText: titleTxt };
                        return { textContent: titleTxt, innerText: titleTxt };
                    },
                    querySelectorAll: () => []
                };
                return fakeLi;
            });

            return syntheticItems;
        } catch (e) {
            return null;
        }
    }

    parseListItem(el) {
        const listCfg = this.rule.list || {};
        let numRaw = this._extractValue(el, listCfg.num, true) || "";
        const subRaw = this._extractValue(el, listCfg.sub, true) || "";
        let title = this._extractValue(el, listCfg.title, true) || "Unknown";
        const src = this._extractValue(el, listCfg.link, false) || "";

        // 앞쪽의 불필요한 UP / NEW 배지 텍스트 제거
        title = title.replace(/^(UP|NEW)\s+/i, '').trim();
        title = (0,title_clean/* stripSiteBrand */.dl)(title) || title; // [v1.27.0] 회차 제목의 사이트 이름 제거

        // 번호 셀렉터 매칭 실패 시 행 내부의 순수 숫자 배지(.wr-num, span, td 등) 자동 탐색
        if (!numRaw && el && typeof el.querySelectorAll === 'function') {
            try {
                const numNodes = Array.from(el.querySelectorAll('.wr-num, .ep-row-v2-no, .ne-num, .no, .num, .td_num, span, td, div'));
                for (const node of numNodes) {
                    if (node.children && node.children.length > 0) continue;
                    const t = (node.textContent || '').trim();
                    if (/^\d{1,5}$/.test(t)) {
                        numRaw = t;
                        break;
                    }
                }
            } catch (e) {}
        }

        let num = numRaw || "0";
        const match = numRaw.match(/(\d+)/);
        if (match) {
            num = match[1];
        } else {
            const titleNumMatch = title.match(/(\d+)\s*(?:화|회|편|권)/) || title.match(/^(\d+)/) || title.match(/\((\d+)\)/);
            // 번호 칸에 "프롤로그"처럼 숫자가 아닌 말만 있으면 0
            num = titleNumMatch ? titleNumMatch[1] : "0";
        }

        if (subRaw) {
            num = `${num}_${subRaw}`;
        }

        // 목록에서 직접 읽은 번호. 다운로드 때 붙인 번호(_tokiEffectiveNum)와 구분해, 다시 번호를 매겨도 밀리지 않게 함
        const rawNum = (el && el._tokiRawNum) || num;
        if (el && el._tokiEffectiveNum) {
            num = el._tokiEffectiveNum;
        }

        return {
            num: num,
            rawNum,
            title: title,
            src: this.getAbsoluteUrl(src),
            element: el
        };
    }

    getNovelContent(iframeDocument) {
        const viewerCfg = this.rule.viewer || {};
        const selector = viewerCfg.novelContent || 'article.novel-viewer, #novel_content, body';

        const candidateSelectors = [
            '.theme-novel-content',
            '.novel-epub-rendered',
            ...String(selector).split(',').map(s => s.trim()).filter(Boolean),
            'article.novel-viewer',
            '#novel_content'
        ];

        const deepText = (0,utils/* extractDeepNovelText */.vx)(iframeDocument, candidateSelectors);
        if (deepText && deepText.length >= 40) return deepText;

        const el = this._deepQuerySelector(iframeDocument, candidateSelectors);
        if (!el) return "";
        const searchRoot = el.shadowRoot || el;
        return searchRoot.innerText || searchRoot.textContent || "";
    }

    /**
     * @private
     */
    _deepQuerySelector(root, selectors) {
        for (const sel of selectors) {
            try {
                const found = root.querySelector(sel);
                if (found) return found;
            } catch (e) {}
        }
        const children = root.querySelectorAll ? root.querySelectorAll('*') : [];
        for (const child of children) {
            if (child.shadowRoot) {
                const found = this._deepQuerySelector(child.shadowRoot, selectors);
                if (found) return found;
            }
        }
        return null;
    }

    getImageList(iframeDocument) {
        const viewerCfg = this.rule.viewer || {};

        let dynamicLazyAttr = null;
        if (viewerCfg.keyDiscovery) {
            const key = this._detectDynamicKey(iframeDocument, viewerCfg.keyDiscovery);
            if (key) {
                dynamicLazyAttr = (viewerCfg.keyDiscovery.prefix || 'data-') + key;
            }
        }

        // 1. 헤드리스(Headless) 정규식 추출 지원
        if (viewerCfg.imageRegex) {
            // imageContainer가 DOM에 실존하면 그 범위로만 정규식을 스캔해 배너/광고 등
            // 본문 밖 이미지가 섞여 들어오는 것을 막는다. 컨테이너가 아직 렌더링되지 않은
            // 경우(예: Next.js 페이로드처럼 DOM 미렌더링 대응이 필요한 사이트)에는 기존처럼
            // 문서 전체를 스캔하는 폴백을 유지한다.
            let scopeEl = null;
            if (viewerCfg.imageContainer) {
                scopeEl = iframeDocument.querySelector(viewerCfg.imageContainer);
                if (scopeEl) {
                    const excludeRule = viewerCfg.exclude || viewerCfg.remove;
                    if (excludeRule) {
                        const excludeSelectors = Array.isArray(excludeRule) ? excludeRule : [excludeRule];
                        for (const selector of excludeSelectors) {
                            try {
                                scopeEl.querySelectorAll(selector).forEach(el => el.remove());
                            } catch (e) {
                                console.warn(`[GenericParser] Regex 스캔 범위 내 요소 제거 실패 (셀렉터: ${selector}):`, e);
                            }
                        }
                    }
                }
            }
            const html = (scopeEl || iframeDocument.documentElement || iframeDocument.body).innerHTML;
            const regex = new RegExp(viewerCfg.imageRegex, 'g');
            const urls = [];
            let match;
            
            while ((match = regex.exec(html)) !== null) {
                let url = match[1] || match[0];
                url = url.replace(/\\/g, '');
                if (!this.isDummyUrl(url)) {
                    urls.push(this.getAbsoluteUrl(url));
                }
            }
            
            const uniqueUrls = Array.from(new Set(urls));
            if (uniqueUrls.length > 0) {
                console.log(`[GenericParser] Regex 기반 이미지 추출 성공: ${uniqueUrls.length}개 발견`);
                return uniqueUrls.map(url => ({ url, isDummy: false }));
            }
        }

        // 2. DOM 기반 추출 — 쉼표 구분 컨테이너의 경우 선언 우선순위대로 탐색
        let container = iframeDocument;
        if (viewerCfg.imageContainer) {
            const candidateSelectors = viewerCfg.imageContainer.split(',').map(s => s.trim()).filter(Boolean);
            container = null;
            for (const sel of candidateSelectors) {
                const found = iframeDocument.querySelector(sel);
                if (found && found.querySelectorAll(viewerCfg.imageItem || 'img').length > 0) {
                    container = found;
                    break;
                }
            }
            if (!container) {
                container = iframeDocument.querySelector(viewerCfg.imageContainer);
            }
            if (!container) {
                console.warn(`[GenericParser] 지정된 imageContainer(${viewerCfg.imageContainer})를 DOM에서 찾지 못했습니다.`);
                return [];
            }
        }

        const excludeRule = viewerCfg.exclude || viewerCfg.remove;
        if (excludeRule) {
            const excludeSelectors = Array.isArray(excludeRule) ? excludeRule : [excludeRule];
            for (const selector of excludeSelectors) {
                try {
                    const targets = container.querySelectorAll(selector);
                    targets.forEach(el => el.remove());
                } catch (e) {}
            }
        }

        const imgs = Array.from(container.querySelectorAll(viewerCfg.imageItem || 'img'));

        return imgs.map(img => {
            let foundUrl = null;
            const lazyAttrs = [
                ...(dynamicLazyAttr ? [dynamicLazyAttr] : []),
                ...(viewerCfg.lazyAttrOptions || ['data-src', 'data-lazy', 'data-original', 'o-src', 'src'])
            ];

            for (const attr of lazyAttrs) {
                const val = img.getAttribute(attr);
                if (val) {
                    const absoluteUrl = this.getAbsoluteUrl(val);
                    if (absoluteUrl && !this.isDummyUrl(absoluteUrl)) {
                        foundUrl = absoluteUrl;
                        break;
                    }
                }
            }

            const finalUrl = foundUrl || this.getAbsoluteUrl(img.src) || "";
            return {
                url: finalUrl,
                isDummy: this.isDummyUrl(finalUrl)
            };
        });
    }

    getThumbnailUrl() {
        const meta = this.rule.meta || {};
        const thumb = this._extractValue(this._doc, meta.thumb);
        return thumb ? this.getAbsoluteUrl(thumb) : null;
    }

    /**
     * 문서 제목(작품명) 정제 헬퍼 — 사이트 접미사("- 북토끼 소설 - 뉴토끼", "| 뉴토끼"), 작가 접미사 및 카테고리 배지("웹소설", "일본만화") 완벽 필터링
     * @private
     */
    _cleanSeriesTitleText(raw) {
        if (!raw || typeof raw !== 'string') return null;
        const hadPipe = raw.includes('|');
        let cleaned = raw
            .replace(/\s*\|\s*.*$/, '')
            .replace(/\s+-\s+(?:북토끼|마나토끼|뉴토끼|블랙툰|웹툰|일본만화|웹소설|소설|만화|무료).*$/i, '')
            .replace(/^(?:북토끼|마나토끼|뉴토끼|블랙툰)\s*[-|:]\s*/i, '')
            .trim();

        // "전설급 영웅은 아카데미 우등생 - 만성이(...) | 뉴토끼" 형태에서 파이프(|) 앞의 "- 작가명" 제거
        if (hadPipe && /\s+-\s+[^-]+$/.test(cleaned)) {
            const strippedAuthor = cleaned.replace(/\s+-\s+[^-]+$/, '').trim();
            if (strippedAuthor.length >= 2) {
                cleaned = strippedAuthor;
            }
        }

        if (!cleaned || cleaned.length < 1) return null;

        // 사이트명, 반복된 사이트명("북토끼 북토끼"), 카테고리 단독 명칭("웹소설", "일본만화", "일반웹툰" 등) 배제
        if (/^(?:뉴토끼|북토끼|마나토끼|블랙툰|홈|메인|웹툰|일반웹툰|성인웹툰|완결웹툰|BL\/GL|만화|일본만화|완결만화|소설|웹소설|완결소설|애니|업데이트|로그인|회원가입|검색|공지사항|자유게시판|소설목록|만화목록|웹툰목록|전체\s*회차|작품\s*정보|unknown\s*series|unknownseries)(?:\s+(?:뉴토끼|북토끼|마나토끼|블랙툰|웹툰|만화|소설|미리보기))*$/i.test(cleaned)) {
            return null;
        }
        if (/웹툰\s*미리보기|최신\s*웹툰|무료\s*웹툰|팝업레이어|로그인\s*하러/i.test(cleaned)) {
            return null;
        }
        // [v1.27.0] "뉴토끼469", "[북토끼]", "| newtoki" 등 사이트 이름 제거
        return (0,title_clean/* stripSiteBrand */.dl)(cleaned) || null;
    }

    getSeriesTitle() {
        const meta = this.rule.meta || {};
        const rawCandidates = Array.isArray(meta.title) ? meta.title : (meta.title ? [meta.title] : []);
        const fallbackConfigs = [
            'h1.hero-v2-title',
            'div.nd-info > h1',
            '.nd-title',
            { selector: 'meta[name="subject"]', attr: 'content' },
            '.view-title .view-content strong',
            '.view-title h1',
            { selector: 'meta[property="og:title"]', attr: 'content' }
        ];

        for (const cfg of [...rawCandidates, ...fallbackConfigs]) {
            if (cfg === '.page-desc') continue; // .page-desc는 카테고리명("웹소설", "일본만화")이므로 타이틀에서 배제
            const rawVal = this._extractValue(this._doc, cfg);
            const cleaned = this._cleanSeriesTitleText(rawVal);
            if (cleaned) return cleaned;
        }

        if (this._doc && this._doc.title) {
            const cleanedDocTitle = this._cleanSeriesTitleText(this._doc.title);
            if (cleanedDocTitle) return cleanedDocTitle;
        }

        return null;
    }

    /** 규칙이 가리키는 칸 → "작가" 표시가 있는 작품 정보 칸 순으로 작가명 찾기 */
    _findAuthor(config, seriesTitle) {
        const direct = (0,author/* cleanAuthor */.n)(this._extractValue(this._doc, config), seriesTitle);
        if (direct || !this._doc || !this._doc.querySelectorAll) return direct;
        for (const el of this._doc.querySelectorAll('.view-content, .view-title, .nd-meta, .nd-info, [class*="hero"]')) {
            const text = el.innerText || el.textContent || '';
            const name = /작가|저자/.test(text) ? (0,author/* cleanAuthor */.n)(text, seriesTitle) : '';
            if (name) return name;
        }
        return '';
    }

    getSeriesMetadata() {
        const meta = this.rule.meta || {};
        const vendorSlug = (this.rule.name || "").toLowerCase().replace(/[^a-z0-9]/g, '');
        const seriesTitle = this.getSeriesTitle() || '';
        return {
            author: (0,author/* rememberAuthor */.b)(seriesTitle, this._findAuthor(meta.author, seriesTitle)),
            status: this._extractValue(this._doc, meta.status) || "연재중",
            summary: this._extractValue(this._doc, meta.summary) || "",
            vendor: vendorSlug,
            vendorId: this.rule.id || vendorSlug
        };
    }

    getViewerMetadata(viewerDocument) {
        const viewerCfg = this.rule.viewer || {};
        
        let seriesTitle = this._cleanSeriesTitleText(
            this._extractValue(viewerDocument, viewerCfg.seriesTitle || [
                'div.crumb a:last-of-type',
                { selector: 'meta[name="subject"]', attr: 'content' },
                { selector: 'meta[property="og:title"]', attr: 'content' }
            ])
        ) || this.getSeriesTitle() || "UnknownSeries";

        let episodeTitle = this._extractValue(
            viewerDocument,
            viewerCfg.episodeTitle || ['h1.ne-h1', '.vw-head-title', '.view-title', 'main h1', 'h1'],
            true
        ) || (viewerDocument?.title ? this._cleanSeriesTitleText(viewerDocument.title) : null) || "UnknownEpisode";
        episodeTitle = (0,title_clean/* stripSiteBrand */.dl)(episodeTitle) || episodeTitle; // [v1.27.0] 사이트 이름 제거

        let episodeNum = this._extractValue(
            viewerDocument,
            viewerCfg.episodeNum || ['div.crumb strong', '.crumb strong', '[class*="ep-num"]']
        ) || "";

        const match = episodeNum.match(/(\d+)/) || episodeTitle.match(/(\d+)\s*(?:화|회|편)/) || episodeTitle.match(/(\d+)/);
        if (match) {
            episodeNum = match[1];
        } else {
            episodeNum = "0000";
        }

        return {
            seriesTitle,
            episodeTitle,
            episodeNum
        };
    }
}


/***/ }),

/***/ 467:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  ej: function() { return /* reexport */ LogBox; },
  fo: function() { return /* reexport */ MenuModal; }
});

// UNUSED EXPORTS: FormRuleEditor, Notifier

// EXTERNAL MODULE: ./src/core/anti_sleep.js
var anti_sleep = __webpack_require__(209);
// EXTERNAL MODULE: ./src/core/config.js
var core_config = __webpack_require__(899);
// EXTERNAL MODULE: ./src/core/EventBus.js
var EventBus = __webpack_require__(31);
// EXTERNAL MODULE: ./src/core/queue.js
var core_queue = __webpack_require__(302);
// EXTERNAL MODULE: ./src/core/parsers/AutoDomDiscoverer.js
var AutoDomDiscoverer = __webpack_require__(939);
// EXTERNAL MODULE: ./src/core/parsers/RuleManager.js
var RuleManager = __webpack_require__(543);
;// ./src/core/ui/DomInspector.js
/**
 * DomInspector Module for TokiSync (Prototype v2)
 * Chrome DevTools-style DOM tree visualizer.
 * Click an element in the tree → highlights on real page + generates CSS selector.
 * No z-index / overlay issues — works entirely in a dedicated panel.
 */

class DomInspector {
    constructor() {
        this.root = document.body;
        this.treeData = null;
        this.nodeMap = [];
        this.filterText = '';
        this.onApply = null;
        this.lastSelector = '';
        this.maxDepth = 12;
        this.selectedNode = null;
    }

    /**
     * Walk the DOM and build a simplified tree.
     */
    simplify(element, depth = 0) {
        if (depth > this.maxDepth) return null;

        if (element.nodeType === Node.TEXT_NODE) {
            const text = element.textContent.replace(/\s+/g, ' ').trim();
            if (!text || text.length < 2) return null;
            return { type: 'text', value: text };
        }

        if (element.nodeType !== Node.ELEMENT_NODE) return null;

        const tag = element.tagName.toLowerCase();
        const skip = ['script','style','link','meta','noscript','iframe','svg','path','br','hr','wbr'];
        if (skip.includes(tag)) return null;

        const rect = element.getBoundingClientRect();
        const noLayout = rect.width === 0 && rect.height === 0 && tag !== 'img' && tag !== 'input' && tag !== 'br';
        if (noLayout) return null;

        const node = {
            type: 'element',
            tag,
            id: element.id || null,
            classes: [],
            attrs: {},
            text: null,
            hidden: false,
            children: [],
            elementRef: element,
            matched: false
        };

        for (const c of element.classList) {
            if (!c.startsWith('toki-') && !c.startsWith('sc-')) {
                node.classes.push(c);
            }
        }

        const style = window.getComputedStyle(element);
        node.hidden = style.display === 'none' || style.visibility === 'hidden';

        const important = ['href','src','data-num','data-src','data-lazy','data-original','alt','title','value','type','name','data-id'];
        for (const a of important) {
            const v = element.getAttribute(a);
            if (v) node.attrs[a] = v.length > 80 ? v.substring(0, 80) + '…' : v;
        }

        const directText = element.childNodes.length === 1 && element.childNodes[0].nodeType === Node.TEXT_NODE;
        const noChildren = element.children.length === 0;
        if (directText || noChildren) {
            const t = element.textContent.replace(/\s+/g, ' ').trim();
            if (t) node.text = t.length > 80 ? t.substring(0, 80) + '…' : t;
        }

        for (const child of element.childNodes) {
            const s = this.simplify(child, depth + 1);
            if (s) node.children.push(s);
        }

        if (node.children.length === 1 && node.children[0].type === 'text' && !node.text) {
            node.text = node.children[0].value;
            node.children = [];
        }

        return node;
    }

    build() {
        this.nodeMap = [];
        this.treeData = this.simplify(this.root);
    }

    /**
     * Render the tree as DevTools-style HTML.
     */
    renderTree(node, depth = 0) {
        if (!node) return '';
        if (node.type === 'text') return '';

        const idx = this.nodeMap.length;
        this.nodeMap.push(node);
        node._idx = idx;

        const hasChildren = node.children.some(c => c.type === 'element');
        const expandByDefault = depth < 3;
        const arrow = hasChildren ? (expandByDefault ? '▼' : '▶') : '  ';

        const tagHtml = `<span class="di-tag">${node.tag}</span>`;
        const idHtml = node.id ? `<span class="di-id">#${node.id}</span>` : '';
        const clsHtml = node.classes.length > 0
            ? node.classes.map(c => `<span class="di-class">.${c}</span>`).join('')
            : '';
        const attrHtml = Object.entries(node.attrs).map(([k, v]) =>
            ` <span class="di-attr">${k}</span>="${v}"`
        ).join('');
        const textHtml = node.text
            ? ` <span class="di-text">"${node.text}"</span>`
            : '';
        const hiddenAttr = node.hidden ? ' di-dimmed' : '';

        let html = `<div class="di-line${hiddenAttr}" data-idx="${idx}" style="padding-left:${depth * 20}px">
            <span class="di-arrow">${arrow}</span>
            ${tagHtml}${idHtml}${clsHtml}${attrHtml}${textHtml}
        </div>`;

        if (hasChildren && expandByDefault) {
            const childrenHtml = node.children
                .filter(c => c.type === 'element')
                .map(c => this.renderTree(c, depth + 1))
                .join('');
            html += `<div class="di-children" data-parent="${idx}">${childrenHtml}</div>`;
        } else if (hasChildren) {
            const childrenHtml = node.children
                .filter(c => c.type === 'element')
                .map(c => this.renderTree(c, depth + 1))
                .join('');
            html += `<div class="di-children di-collapsed" data-parent="${idx}">${childrenHtml}</div>`;
        }

        return html;
    }

    filterNodes(node, text) {
        if (!node || node.type === 'text') return false;
        const lower = text.toLowerCase();
        let match = node.tag.includes(lower) ||
            node.classes.some(c => c.includes(lower)) ||
            (node.text && node.text.toLowerCase().includes(lower)) ||
            Object.values(node.attrs).some(v => v.toLowerCase().includes(lower));
        for (const child of node.children) {
            if (this.filterNodes(child, text)) match = true;
        }
        node.matched = match;
        return match;
    }

    renderTreeFiltered(node, depth = 0) {
        if (!node || node.type === 'text') return '';
        if (!node.matched) {
            for (const child of node.children) {
                if (child.type === 'element' && child.matched) {
                    return this.renderTreeFiltered(child, depth);
                }
            }
            return '';
        }

        const idx = this.nodeMap.length;
        this.nodeMap.push(node);
        node._idx = idx;

        const hasVisibleChildren = node.children.some(c => c.type === 'element' && c.matched);
        const arrow = hasVisibleChildren ? '▼' : '  ';

        const tagHtml = `<span class="di-tag">${node.tag}</span>`;
        const idHtml = node.id ? `<span class="di-id">#${node.id}</span>` : '';
        const clsHtml = node.classes.length > 0
            ? node.classes.map(c => `<span class="di-class">.${c}</span>`).join('')
            : '';
        const attrHtml = Object.entries(node.attrs).map(([k, v]) =>
            ` <span class="di-attr">${k}</span>="${v}"`
        ).join('');
        const textHtml = node.text
            ? ` <span class="di-text">"${node.text}"</span>`
            : '';
        const hiddenAttr = node.hidden ? ' di-dimmed' : '';
        const matchedAttr = node.matched ? ' di-highlight' : '';

        let html = `<div class="di-line${hiddenAttr}${matchedAttr}" data-idx="${idx}" style="padding-left:${depth * 20}px">
            <span class="di-arrow">${arrow}</span>
            ${tagHtml}${idHtml}${clsHtml}${attrHtml}${textHtml}
        </div>`;

        const childrenHtml = node.children
            .filter(c => c.type === 'element' && c.matched)
            .map(c => this.renderTreeFiltered(c, depth + 1))
            .join('');

        if (childrenHtml) {
            html += `<div class="di-children" data-parent="${idx}">${childrenHtml}</div>`;
        }

        return html;
    }

    /**
     * Generate a robust CSS selector from a node.
     */
    toSelector(node) {
        if (!node || node.type !== 'element') return '';

        if (node.id) {
            const s = `#${node.id}`;
            if (document.querySelectorAll(s).length === 1) return s;
        }

        if (node.classes.length > 0) {
            const s = `${node.tag}.${node.classes.join('.')}`;
            if (document.querySelectorAll(s).length === 1) return s;
        }

        const path = [];
        let el = node.elementRef;
        while (el && el !== document.body && el !== document.documentElement) {
            const tag = el.tagName.toLowerCase();
            const id = el.id;
            const classes = Array.from(el.classList).filter(c => !c.startsWith('toki-') && !c.startsWith('sc-'));

            let seg = tag;
            if (id) { path.unshift(`#${id}`); break; }
            if (classes.length > 0) seg += `.${classes.join('.')}`;

            const parent = el.parentElement;
            if (parent) {
                const sameTag = Array.from(parent.children).filter(c => c.tagName === el.tagName);
                if (sameTag.length > 1) {
                    const nth = sameTag.indexOf(el) + 1;
                    seg += `:nth-child(${nth})`;
                }
            }

            path.unshift(seg);
            el = el.parentElement;
        }

        let sel = path.join(' > ');
        if (node.classes.length > 0) {
            const s = `${node.tag}.${node.classes.join('.')}`;
            if (document.querySelectorAll(s).length === 1) return s;
        }

        return sel;
    }

    /**
     * Show inspector panel.
     */
    show(container, onApply) {
        this.onApply = onApply;
        this.build();
        this._render(container);
    }

    _render(container) {
        this.nodeMap = [];
        const treeHtml = this.renderTree(this.treeData);

        container.innerHTML = `
            <div class="di-panel">
                <div class="di-toolbar">
                    <div class="di-title">🧬 DOM 검사기</div>
                    <div class="di-toolbar-right">
                        <span class="di-count">${this.nodeMap.length} elements</span>
                        <button class="di-refresh" title="DOM 새로고침">↻</button>
                    </div>
                </div>
                <div class="di-filter-bar">
                    <input type="text" class="di-filter" placeholder="🔍 태그 / 클래스 / 텍스트 검색..." />
                </div>
                <div class="di-tree-wrap">
                    <div class="di-tree">${treeHtml}</div>
                </div>
                <div class="di-detail" id="di-detail">
                    <div class="di-detail-header">📋 요소 정보</div>
                    <div class="di-detail-body" id="di-detail-body">
                        <span class="di-detail-placeholder">트리에서 요소를 클릭하세요</span>
                    </div>
                </div>
            </div>
        `;

        this._bindEvents(container);
    }

    _bindEvents(container) {
        const tree = container.querySelector('.di-tree');
        const filter = container.querySelector('.di-filter');
        const refresh = container.querySelector('.di-refresh');
        const detailBody = container.querySelector('#di-detail-body');

        // Arrow click → toggle expand/collapse only
        tree.addEventListener('click', (e) => {
            const arrow = e.target.closest('.di-arrow');
            if (!arrow) return;
            const line = arrow.closest('.di-line');
            if (!line) return;
            const parent = line.dataset.idx;
            const children = tree.querySelector(`.di-children[data-parent="${parent}"]`);
            if (!children) return;
            const isOpen = !children.classList.contains('di-collapsed');
            children.classList.toggle('di-collapsed');
            arrow.textContent = isOpen ? '▶' : '▼';
        });

        // Line click (not on arrow) → select element
        tree.addEventListener('click', (e) => {
            if (e.target.closest('.di-arrow')) return;
            const line = e.target.closest('.di-line');
            if (!line) return;

            const idx = parseInt(line.dataset.idx);
            const node = this.nodeMap[idx];
            if (!node) return;

            this.selectedNode = node;

            tree.querySelectorAll('.di-line').forEach(l => l.classList.remove('di-selected'));
            line.classList.add('di-selected');

            this._highlightOnPage(node, detailBody);
        });

        // Filter
        let filterTimer;
        filter.oninput = () => {
            clearTimeout(filterTimer);
            filterTimer = setTimeout(() => {
                this._applyFilter(filter.value, tree);
            }, 200);
        };

        // Refresh
        refresh.onclick = () => {
            this._render(container);
        };
    }

    _highlightOnPage(node, detailBody) {
        const el = node.elementRef;
        const selector = this.toSelector(node);
        this.lastSelector = selector;

        // Scroll + glow on page
        try {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.style.outline = '3px solid #6a5acd';
            el.style.outlineOffset = '2px';
            el.style.transition = 'outline 0.2s';
            setTimeout(() => { el.style.outline = ''; }, 2500);
        } catch (e) {}

        // Build detail panel
        const tagStr = node.tag;
        const idStr = node.id ? `#${node.id}` : '-';
        const clsStr = node.classes.length > 0 ? node.classes.join(' ') : '-';
        const textStr = node.text ? node.text.substring(0, 100) : '-';
        const selectorStr = selector;

        // Encode selector safely for the code element
        const encodedSelector = selectorStr.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        detailBody.innerHTML = `
            <div class="di-detail-grid">
                <div class="di-detail-label">태그</div>
                <div class="di-detail-val"><span class="di-tag">${tagStr}</span></div>
                <div class="di-detail-label">ID</div>
                <div class="di-detail-val"><span class="di-id">${idStr}</span></div>
                <div class="di-detail-label">클래스</div>
                <div class="di-detail-val"><span class="di-class">${clsStr}</span></div>
                <div class="di-detail-label">텍스트</div>
                <div class="di-detail-val di-detail-text">${textStr}</div>
            </div>
            <div class="di-detail-selector">
                <div class="di-detail-label">생성된 셀렉터</div>
                <div class="di-selector-row">
                    <code class="di-selector-code">${encodedSelector}</code>
                    <div class="di-selector-actions">
                        <button class="di-btn-copy">📋</button>
                        <button class="di-btn-apply" title="현재 입력 필드에 셀렉터 적용">📝 적용</button>
                    </div>
                </div>
            </div>
        `;

        // Copy button — closure over selectorStr
        const copyBtn = detailBody.querySelector('.di-btn-copy');
        if (copyBtn) {
            copyBtn.onclick = () => {
                this._copyToClipboard(selectorStr);
                copyBtn.textContent = '✅';
                setTimeout(() => { copyBtn.textContent = '📋'; }, 1500);
            };
        }

        // Apply button → triggers parent callback
        const applyBtn = detailBody.querySelector('.di-btn-apply');
        if (applyBtn) {
            applyBtn.onclick = () => {
                if (this.onApply && selector) {
                    this.onApply(selector);
                    applyBtn.textContent = '✅ 적용됨';
                    setTimeout(() => { applyBtn.textContent = '📝 적용'; }, 1500);
                }
            };
        }
    }

    _applyFilter(text, tree) {
        this.filterText = text;
        this.nodeMap = [];

        if (!text.trim()) {
            this.build();
            tree.innerHTML = this.renderTree(this.treeData);
            return;
        }

        this.filterNodes(this.treeData, text);
        tree.innerHTML = this.renderTreeFiltered(this.treeData);
    }

    _copyToClipboard(text) {
        // 1. GM_setClipboard (Tampermonkey native)
        try {
            if (typeof GM_setClipboard === 'function') {
                GM_setClipboard(text);
                return;
            }
            if (typeof GM !== 'undefined' && GM.setClipboard) {
                GM.setClipboard(text);
                return;
            }
        } catch (e) {}

        // 2. Modern clipboard API (secure context)
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text);
                return;
            }
        } catch (e) {}

        // 3. Legacy fallback (textarea + execCommand)
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            ta.style.top = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
        } catch (e) {
            console.warn('[DomInspector] 클립보드 복사 실패:', e);
        }
    }

}

// EXTERNAL MODULE: ./src/core/parsers/SubscriptionManager.js
var SubscriptionManager = __webpack_require__(330);
;// ./src/core/ui/FormRuleEditor.js

/**
 * FormRuleEditor Module for TokiSync
 * Specialist UI for managing parsing rules with a sleek Form-Tree Hybrid interface.
 */






class FormRuleEditor {
    constructor() {
        this.rules = RuleManager/* RuleManager */.u.getParserRules() || [];
        this.overlay = null;
        this.currentRuleIndex = 0;
        this.isDropperActive = false;
        this.targetDropperInputId = null;
        this.inspectorMode = false;
        this.domInspector = null;
        this.subMode = false;
        this.activeInputId = null;
        
        // Ensure at least one rule exists
        if (this.rules.length === 0) {
            this.rules.push(this.createNewRuleDraft());
        }
    }

    createNewRuleDraft() {
        return {
            id: 'new_site_rule',
            name: '신규 사이트 규칙',
            urlPattern: '.*example\\\\.com/.*',
            category: 'Webtoon',
            meta: {
                title: 'h1.title',
                author: 'span.author',
                thumb: { selector: 'div.thumb > img', attr: 'src' }
            },
            list: {
                container: 'ul.list',
                item: 'li.item',
                num: 'span.no',
                title: 'a.link',
                link: { selector: 'a.link', attr: 'href' }
            },
            viewer: {
                fetchMethod: 'iframe',
                imageRegex: 'https?:\\\\/\\\\/[a-zA-Z0-9_\\\\.\\\\/-]+\\\\.(?:jpg|png|webp|gif)',
                imageContainer: 'div.viewer',
                imageItem: 'img',
                lazyAttrOptions: ['data-src', 'src'],
                exclude: ''
            }
        };
    }

    show(popupDoc = document) {
        const doc = popupDoc;
        if (doc.getElementById('toki-form-editor-overlay')) return;

        this.overlay = doc.createElement('div');
        this.overlay.id = 'toki-form-editor-overlay';
        this.overlay.className = 'toki-modal-overlay';
        this.overlay.style.zIndex = '10001';
        
        this.render();
        doc.body.appendChild(this.overlay);
        this.bindEvents(doc);
        this.loadRuleIntoForm();
    }

    render() {
        const scriptVer =  true ? "1.27.2" : 0;
        this.overlay.innerHTML = `
            <div class="toki-modal toki-form-editor-modal">
                <div class="toki-modal-header">
                    <div class="toki-modal-title">📝 간편 규칙 편집기 (Form Editor) <span class="toki-text-xs">v${scriptVer}</span></div>
                    <div class="toki-flex-row-8">
                        <button class="toki-btn-rule" id="form-btn-autodiscover" title="정규식/스크립트 없이 현재 페이지 DOM 구조를 자동 분석하여 규칙 생성">🤖 자동 구조 추론</button>
                        <button class="toki-btn-rule" id="form-btn-export">📤 내보내기</button>
                        <button class="toki-btn-rule" id="form-btn-import">📥 가져오기</button>
                        <button class="toki-btn-rule toki-btn-inspector" id="form-btn-inspector">🧬 DOM Inspector</button>
                        <button class="toki-btn-rule toki-btn-sub" id="form-btn-sub">📡 구독 관리</button>
                        <button class="toki-modal-close" id="form-close-btn">&times;</button>
                    </div>
                </div>
                <div class="toki-form-editor-container">
                    <!-- Left Column: Input Form -->
                    <div class="toki-form-editor-left">
                        <!-- 1. 기본 정보 카드 -->
                        <div class="toki-form-card">
                            <div class="toki-form-card-title">
                                <span>🌐 기본 사이트 정보</span>
                                <select id="form-rule-selector" class="toki-select toki-btn-sm" style="width: auto; padding: 4px 24px 4px 10px; margin: 0;">
                                    ${this.rules.map((r, i) => `<option value="${i}">${r.name} (${r.id})</option>`).join('')}
                                    <option value="new">+ 신규 규칙 추가</option>
                                </select>
                            </div>
                            <div class="toki-form-grid">
                                <div class="toki-form-row">
                                    <span class="toki-form-row-label">규칙 ID</span>
                                    <input type="text" id="rule-id" class="toki-input-compact" placeholder="예: blacktoon_webtoon">
                                </div>
                                <div class="toki-form-row">
                                    <span class="toki-form-row-label">규칙 이름</span>
                                    <input type="text" id="rule-name" class="toki-input-compact" placeholder="예: 블랙툰 웹툰 규칙">
                                </div>
                            </div>
                            <div class="toki-form-grid">
                                <div class="toki-form-row">
                                    <span class="toki-form-row-label">URL 패턴 (정규식)</span>
                                    <input type="text" id="rule-urlPattern" class="toki-input-compact" placeholder="예: .*/webtoon/.*">
                                </div>
                                <div class="toki-form-row">
                                    <span class="toki-form-row-label">카테고리</span>
                                    <select id="rule-category" class="toki-select" style="padding: 10px 14px; font-size:13px; height:38px;">
                                        <option value="Webtoon">Webtoon (웹툰)</option>
                                        <option value="Manga">Manga (만화)</option>
                                        <option value="Novel">Novel (소설)</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        <!-- 2. 작품 정보(Meta) 카드 -->
                        <div class="toki-form-card">
                            <div class="toki-form-card-title">📖 작품 정보 추출 (Meta)</div>
                            <div class="toki-form-grid">
                                <div class="toki-form-row">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">제목 셀렉터</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-meta-title" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-meta-title" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-meta-title" class="toki-input-compact toki-flex-1" placeholder="예: h1.hero-v2-title">
                                        <span class="toki-badge-match zero" id="match-rule-meta-title">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-meta-title" style="display: none;"></div>
                                </div>
                                <div class="toki-form-row">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">작가 셀렉터</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-meta-author" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-meta-author" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-meta-author" class="toki-input-compact toki-flex-1" placeholder="예: div.hero-v2-author">
                                        <span class="toki-badge-match zero" id="match-rule-meta-author">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-meta-author" style="display: none;"></div>
                                </div>
                            </div>
                            <div class="toki-form-grid">
                                <div class="toki-form-row">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">썸네일 이미지 셀렉터</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-meta-thumb-selector" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-meta-thumb-selector" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-meta-thumb-selector" class="toki-input-compact toki-flex-1" placeholder="예: div.hero-v2-thumb img">
                                        <span class="toki-badge-match zero" id="match-rule-meta-thumb-selector">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-meta-thumb-selector" style="display: none;"></div>
                                </div>
                                <div class="toki-form-row">
                                    <span class="toki-form-row-label">썸네일 추출 속성</span>
                                    <input type="text" id="rule-meta-thumb-attr" class="toki-input-compact" placeholder="기본값: src (비워두면 src)">
                                </div>
                            </div>
                        </div>

                        <!-- 3. 회차 목록(List) 카드 -->
                        <div class="toki-form-card">
                            <div class="toki-form-card-title">📜 회차 목록 추출 (List)</div>
                            <div class="toki-form-grid">
                                <div class="toki-form-row">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">목록 부모 컨테이너</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-list-container" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-list-container" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-list-container" class="toki-input-compact toki-flex-1" placeholder="예: ul.ep-list-v2">
                                        <span class="toki-badge-match zero" id="match-rule-list-container">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-list-container" style="display: none;"></div>
                                </div>
                                <div class="toki-form-row">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">회차 아이템 (개별 행)</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-list-item" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-list-item" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-list-item" class="toki-input-compact toki-flex-1" placeholder="예: li.ep-row-v2">
                                        <span class="toki-badge-match zero" id="match-rule-list-item">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-list-item" style="display: none;"></div>
                                </div>
                            </div>
                            <div class="toki-form-grid">
                                <div class="toki-form-row">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">회차 번호 셀렉터 (num)</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-list-num" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-list-num" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-list-num" class="toki-input-compact toki-flex-1" placeholder='예: span.no 또는 [{"attr":"data-num"}, "span.ne-num"]'>
                                        <span class="toki-badge-match zero" id="match-rule-list-num">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-list-num" style="display: none;"></div>
                                </div>
                            </div>
                            <div class="toki-form-grid">
                                <div class="toki-form-row">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">회차 링크 셀렉터</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-list-link-selector" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-list-link-selector" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-list-link-selector" class="toki-input-compact toki-flex-1" placeholder="예: a.ep-row-v2-link">
                                        <span class="toki-badge-match zero" id="match-rule-list-link-selector">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-list-link-selector" style="display: none;"></div>
                                </div>
                                <div class="toki-form-row">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">회차 제목 셀렉터</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-list-title" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-list-title" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-list-title" class="toki-input-compact toki-flex-1" placeholder="예: .ep-row-v2-title strong">
                                        <span class="toki-badge-match zero" id="match-rule-list-title">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-list-title" style="display: none;"></div>
                                </div>
                            </div>
                        </div>

                        <!-- 4. 본문/뷰어(Viewer) 카드 -->
                        <div class="toki-form-card">
                            <div class="toki-form-card-title">🖼️ 본문/이미지 추출 (Viewer)</div>
                            <div class="toki-form-grid">
                                <div class="toki-form-row">
                                    <span class="toki-form-row-label">수집 방식 (fetchMethod)</span>
                                    <select id="rule-viewer-fetchMethod" class="toki-select" style="padding: 10px 14px; font-size:13px; height:38px;">
                                        <option value="iframe">iframe (정적/동적 DOM 수집)</option>
                                        <option value="api">api (소설 및 암호화 API)</option>
                                        <option value="direct">direct (단일 다이렉트 패치)</option>
                                    </select>
                                </div>
                                <div class="toki-form-row">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">뷰어 본문/이미지 부모 컨테이너</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-viewer-imageContainer" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-viewer-imageContainer" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-viewer-imageContainer" class="toki-input-compact toki-flex-1" placeholder="예: div.vw-imgs, article.viewer">
                                        <span class="toki-badge-match zero" id="match-rule-viewer-imageContainer">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-viewer-imageContainer" style="display: none;"></div>
                                </div>
                            </div>
                            <div class="toki-form-grid">
                                <div class="toki-form-row">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">뷰어 이미지/문단 태그</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-viewer-imageItem" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-viewer-imageItem" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-viewer-imageItem" class="toki-input-compact toki-flex-1" placeholder="예: img 또는 p">
                                        <span class="toki-badge-match zero" id="match-rule-viewer-imageItem">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-viewer-imageItem" style="display: none;"></div>
                                </div>
                                <div class="toki-form-row">
                                    <span class="toki-form-row-label">레이지로드 속성 후보 (반점 구분)</span>
                                    <input type="text" id="rule-viewer-lazyAttrOptions" class="toki-input-compact" placeholder="예: data-src, data-lazy, src">
                                </div>
                            </div>
                            <div class="toki-form-grid">
                                <div class="toki-form-row" style="grid-column: span 1;">
                                    <div class="toki-form-row-header">
                                        <span class="toki-form-row-label">제외 셀렉터 (exclude) (반점 구분)</span>
                                        <div class="toki-flex-row-8">
                                            <span class="toki-form-dropper-btn" data-target="rule-viewer-exclude" title="화면에서 스포이드로 선택">🎯</span>
                                            <span class="toki-form-verify-btn" data-target="rule-viewer-exclude" title="실제 파서로 검증">🔍</span>
                                        </div>
                                    </div>
                                    <div class="toki-flex-row-8">
                                        <input type="text" id="rule-viewer-exclude" class="toki-input-compact toki-flex-1" placeholder="예: .ad-banner, #sponsored-bottom">
                                        <span class="toki-badge-match zero" id="match-rule-viewer-exclude">0</span>
                                    </div>
                                    <div class="toki-form-verify-result" id="verify-rule-viewer-exclude" style="display: none;"></div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Right Column: JSON Preview & Sandbox -->
                    <div class="toki-form-editor-right">
                        <div class="toki-flex-between">
                            <span class="toki-form-row-label" style="font-weight: 800;">⚙️ 실시간 완성 JSON 규칙</span>
                            <span id="form-json-status" class="toki-badge-match ok">✓ Valid</span>
                        </div>
                        <textarea class="toki-tree-json-preview toki-flex-1" id="form-json-editor" spellcheck="false" style="font-size: 11px; line-height:1.4;"></textarea>
                        
                        <div class="toki-form-card" style="margin: 0; padding: 12px; background: rgba(0,0,0,0.02);">
                            <div class="toki-form-row-label" style="font-weight: 800; color: var(--toki-primary);">🧪 로컬 셀렉터 가상 테스트</div>
                            <div class="toki-flex-row-8">
                                <input type="text" id="form-test-url" class="toki-input-compact toki-flex-1" style="height:32px; font-size:12px; padding: 4px 10px;" value="${window.location.href}">
                                <button class="toki-btn-rule toki-text-success" id="form-btn-test" style="height:32px; padding:0 12px;">테스트</button>
                            </div>
                            <div id="form-test-result" class="toki-text-xs" style="margin-top: 4px; color: var(--toki-text-muted);">
                                현재 페이지 또는 지정한 URL 주소의 DOM 파싱 검증을 원클릭으로 가상 작동해보세요.
                            </div>
                        </div>
                        
                        <button class="toki-btn-action toki-btn-lavender" id="form-btn-save" style="height: 48px; border-radius:14px; box-shadow: 0 4px 12px rgba(106, 90, 205, 0.2);">
                            저장 및 즉시 스케줄러 적용
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    loadRuleIntoForm() {
        const rule = this.rules[this.currentRuleIndex];
        if (!rule) return;

        // Base
        this.setValue('rule-id', rule.id || '');
        this.setValue('rule-name', rule.name || '');
        this.setValue('rule-urlPattern', rule.urlPattern || '');
        this.setValue('rule-category', rule.category || 'Webtoon');

        // Meta
        this.setValue('rule-meta-title', typeof rule.meta?.title === 'string' ? rule.meta.title : rule.meta?.title?.selector || '');
        this.setValue('rule-meta-author', typeof rule.meta?.author === 'string' ? rule.meta.author : rule.meta?.author?.selector || '');
        this.setValue('rule-meta-thumb-selector', rule.meta?.thumb?.selector || (typeof rule.meta?.thumb === 'string' ? rule.meta.thumb : ''));
        this.setValue('rule-meta-thumb-attr', rule.meta?.thumb?.attr || '');

        // List
        this.setValue('rule-list-container', rule.list?.container || '');
        this.setValue('rule-list-item', rule.list?.item || '');
        const numVal = rule.list?.num || '';
        this.setValue('rule-list-num', typeof numVal === 'object' ? JSON.stringify(numVal) : numVal);
        this.setValue('rule-list-link-selector', rule.list?.link?.selector || (typeof rule.list?.link === 'string' ? rule.list.link : ''));
        this.setValue('rule-list-title', rule.list?.title || '');

        // Viewer
        this.setValue('rule-viewer-fetchMethod', rule.viewer?.fetchMethod || 'iframe');
        this.setValue('rule-viewer-imageContainer', rule.viewer?.imageContainer || '');
        this.setValue('rule-viewer-imageItem', rule.viewer?.imageItem || '');
        this.setValue('rule-viewer-lazyAttrOptions', Array.isArray(rule.viewer?.lazyAttrOptions) ? rule.viewer.lazyAttrOptions.join(', ') : '');
        
        const excludeRule = rule.viewer?.exclude || rule.viewer?.remove || '';
        const excludeStr = Array.isArray(excludeRule) ? excludeRule.join(', ') : excludeRule;
        this.setValue('rule-viewer-exclude', excludeStr);

        this.updateJsonPreview();
        this.runRealtimeDomMatchCount();
        this._initFocusTracking();
    }

    /**
     * Track which form input is currently focused, for Inspector Apply.
     */
    _initFocusTracking() {
        const inputIds = [
            'rule-id','rule-name','rule-urlPattern','rule-category',
            'rule-meta-title','rule-meta-author','rule-meta-thumb-selector','rule-meta-thumb-attr',
            'rule-list-container','rule-list-item','rule-list-num','rule-list-link-selector','rule-list-title',
            'rule-viewer-fetchMethod','rule-viewer-imageContainer','rule-viewer-imageItem',
            'rule-viewer-lazyAttrOptions','rule-viewer-exclude'
        ];
        inputIds.forEach(id => {
            const el = this.overlay.querySelector('#' + id);
            if (el) {
                el.onfocus = () => { this.activeInputId = id; };
            }
        });
    }

    setValue(id, val) {
        const el = this.overlay.querySelector('#' + id);
        if (el) el.value = val;
    }

    getValue(id) {
        const el = this.overlay.querySelector('#' + id);
        return el ? el.value.trim() : '';
    }

    updateJsonPreview() {
        const rule = this.rules[this.currentRuleIndex];
        if (!rule) return;

        // Sync form values into rule object
        rule.id = this.getValue('rule-id');
        rule.name = this.getValue('rule-name');
        rule.urlPattern = this.getValue('rule-urlPattern');
        rule.category = this.getValue('rule-category');

        rule.meta = {
            title: this.getValue('rule-meta-title'),
            author: this.getValue('rule-meta-author'),
            thumb: {
                selector: this.getValue('rule-meta-thumb-selector'),
                attr: this.getValue('rule-meta-thumb-attr') || 'src'
            }
        };

        const numRaw = this.getValue('rule-list-num');
        let numParsed = numRaw;
        if (numRaw.startsWith('{') || numRaw.startsWith('[')) {
            try {
                numParsed = JSON.parse(numRaw);
            } catch (e) {
                numParsed = numRaw;
            }
        }

        rule.list = {
            container: this.getValue('rule-list-container'),
            item: this.getValue('rule-list-item'),
            num: numParsed || 'span.no',
            title: this.getValue('rule-list-title'),
            link: {
                selector: this.getValue('rule-list-link-selector'),
                attr: 'href'
            }
        };

        const lazyStr = this.getValue('rule-viewer-lazyAttrOptions');
        const excludeStr = this.getValue('rule-viewer-exclude');
        const excludeArray = excludeStr ? excludeStr.split(',').map(s => s.trim()).filter(s => s) : [];

        rule.viewer = {
            fetchMethod: this.getValue('rule-viewer-fetchMethod'),
            imageRegex: rule.viewer?.imageRegex || 'https?:\\\\/\\\\/[a-zA-Z0-9_\\\\.\\\\/-]+\\\\.(?:jpg|png|webp|gif)',
            imageContainer: this.getValue('rule-viewer-imageContainer'),
            imageItem: this.getValue('rule-viewer-imageItem'),
            lazyAttrOptions: lazyStr ? lazyStr.split(',').map(s => s.trim()) : []
        };

        if (excludeArray.length > 0) {
            rule.viewer.exclude = excludeArray;
            if (rule.viewer.remove) delete rule.viewer.remove;
        } else {
            if (rule.viewer.exclude) delete rule.viewer.exclude;
            if (rule.viewer.remove) delete rule.viewer.remove;
        }

        const editor = this.overlay.querySelector('#form-json-editor');
        if (editor) {
            editor.value = JSON.stringify(rule, null, 2);
        }
    }

    runRealtimeDomMatchCount() {
        const selectors = [
            'rule-meta-title',
            'rule-meta-author',
            'rule-meta-thumb-selector',
            'rule-list-container',
            'rule-list-item',
            'rule-list-num',
            'rule-list-link-selector',
            'rule-list-title',
            'rule-viewer-imageContainer',
            'rule-viewer-imageItem',
            'rule-viewer-exclude'
        ];

        selectors.forEach(id => {
            const selector = this.getValue(id);
            const badge = this.overlay.querySelector('#match-' + id);
            if (!badge) return;

            if (!selector) {
                badge.textContent = '0';
                badge.className = 'toki-badge-match zero';
                return;
            }

            let querySelectorStr = selector;
            if (id === 'rule-list-num' && (selector.startsWith('{') || selector.startsWith('['))) {
                try {
                    const parsed = JSON.parse(selector);
                    const extractSelector = (cfg) => typeof cfg === 'string' ? cfg : cfg.selector;
                    if (Array.isArray(parsed)) {
                        for (const cfg of parsed) {
                            const sel = extractSelector(cfg);
                            if (sel) { querySelectorStr = sel; break; }
                        }
                        if (querySelectorStr === selector) {
                            querySelectorStr = this.getValue('rule-list-item') || '';
                        }
                    } else {
                        querySelectorStr = extractSelector(parsed) || '';
                    }
                    if (!querySelectorStr) {
                        querySelectorStr = this.getValue('rule-list-item') || '';
                    }
                } catch(e) {
                    querySelectorStr = '';
                }
            }

            try {
                const count = querySelectorStr ? document.querySelectorAll(querySelectorStr).length : 0;
                badge.textContent = count;
                if (count > 0) {
                    badge.className = 'toki-badge-match ok';
                } else {
                    badge.className = 'toki-badge-match zero';
                }
            } catch (e) {
                badge.textContent = 'Err';
                badge.className = 'toki-badge-match error';
            }
        });
    }

    /**
     * Run the test button logic — delegates via EventBus.
     */
    async _runTest(overlay) {
        const res = overlay.querySelector('#form-test-result');
        if (!res) return;
        res.textContent = '⏳ 파싱 테스트 작동 중...';

        try {
            const data = await EventBus/* EventBus */.l.request(EventBus/* EVT */.c.PARSE_TEST, {
                url: overlay.querySelector('#form-test-url').value,
                rule: this.rules[this.currentRuleIndex],
                category: this.rules[this.currentRuleIndex]?.category || 'Webtoon'
            }, 30000);
            if (res) res.innerHTML = data.html;
        } catch (err) {
            if (res) res.innerHTML = `<div class="toki-text-danger">❌ 실패: ${err.message}</div>`;
        }
    }

    /**
     * Save rules and notify system (extracted for reuse).
     */
    _saveRules() {
        this.updateJsonPreview();
        RuleManager/* RuleManager */.u.saveParserRules(this.rules);
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.RULE_CACHE_CLEAR);
        const status = this.overlay.querySelector('#form-json-status');
        if (status) {
            status.textContent = '💾 저장됨!';
            status.className = 'toki-badge-match ok';
            setTimeout(() => { status.textContent = '✓ Valid'; }, 1500);
        }
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
            msg: '[FormEditor] 새로운 파싱 규칙이 디스크 큐 세마포어에 즉시 영속 반영되었습니다.',
            level: 'success'
        });
    }

    /**
     * 🧬 Toggle between JSON editor and DOM Inspector in the right panel.
     */
    toggleInspector() {
        this.inspectorMode = !this.inspectorMode;
        const rightPanel = this.overlay.querySelector('.toki-form-editor-right');
        const btn = this.overlay.querySelector('#form-btn-inspector');
        if (!rightPanel) return;

        if (this.inspectorMode) {
            btn.textContent = '📄 JSON 에디터';
            btn.classList.add('active');
            rightPanel.innerHTML = '<div id="toki-inspector-mount" class="toki-inspector-mount"></div>';
            const mount = rightPanel.querySelector('#toki-inspector-mount');
            if (!this.domInspector) this.domInspector = new DomInspector();
            this.domInspector.show(mount, (selector) => {
                this.applyFromInspector(selector);
            });
        } else {
            btn.textContent = '🧬 DOM Inspector';
            btn.classList.remove('active');
            this._restoreRightPanel();
        }
    }

    /**
     * Apply selector from Inspector into the currently focused input field.
     */
    applyFromInspector(selector) {
        if (!selector) return;
        const targetId = this.activeInputId || 'rule-meta-title';
        this.setValue(targetId, selector);
        this.updateJsonPreview();
        this.runRealtimeDomMatchCount();
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
            msg: `[Inspector] 셀렉터 적용: ${targetId} = "${selector}"`,
            level: 'success',
            tag: 'Inspector'
        });
    }

    /**
     * 📡 Toggle subscription management panel.
     */
    async toggleSub() {
        this.subMode = !this.subMode;
        const rightPanel = this.overlay.querySelector('.toki-form-editor-right');
        const btn = this.overlay.querySelector('#form-btn-sub');
        if (!rightPanel) return;

        if (this.subMode) {
            // Exit inspector if open
            if (this.inspectorMode) {
                this.inspectorMode = false;
                const inspBtn = this.overlay.querySelector('#form-btn-inspector');
                inspBtn.textContent = '🧬 DOM Inspector';
                inspBtn.classList.remove('active');
            }
            btn.textContent = '📄 JSON 에디터';
            btn.classList.add('active');
            await this._renderSubPanel(rightPanel);
        } else {
            btn.textContent = '📡 구독 관리';
            btn.classList.remove('active');
            this._restoreRightPanel();
        }
    }

    async _renderSubPanel(container) {
        const subs = SubscriptionManager/* SubscriptionManager */.v.getSubscriptions();

        container.innerHTML = `
            <div class="sub-panel">
                <div class="sub-header">📡 구독 관리</div>
                <div class="sub-add-area">
                    <input type="text" class="sub-url-input" id="sub-url" placeholder="https://example.com/rules.json" />
                    <input type="text" class="sub-name-input" id="sub-name" placeholder="구독 이름" />
                    <button class="sub-btn-add" id="sub-btn-add">➕ 추가</button>
                </div>
                <div class="sub-list" id="sub-list">
                    ${this._renderSubList(subs)}
                </div>
                <div class="sub-actions">
                    <button class="sub-btn-refresh" id="sub-btn-refresh">🔄 전체 업데이트 확인</button>
                    <span class="sub-status" id="sub-status"></span>
                </div>
            </div>
        `;

        this._bindSubEvents(container);
    }

    _renderSubList(subs) {
        if (subs.length === 0) {
            return `<div class="sub-empty">등록된 구독이 없습니다.<br>URL을 입력하고 추가 버튼을 눌러 구독을 등록하세요.</div>`;
        }
        return subs.map((sub, i) => {
            const timeStr = sub.lastFetched
                ? new Date(sub.lastFetched).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
                : '아직';
            const statusClass = sub.lastFetched ? 'sub-item-ok' : 'sub-item-pending';
            return `<div class="sub-item ${statusClass}">
                <div class="sub-item-info">
                    <div class="sub-item-name">${this._esc(sub.name)}</div>
                    <div class="sub-item-url">${this._esc(sub.url)}</div>
                    <div class="sub-item-meta">마지막 확인: ${timeStr}</div>
                </div>
                <div class="sub-item-actions">
                    <button class="sub-btn-refresh-sm" data-url="${this._esc(sub.url)}">🔄</button>
                    <button class="sub-btn-remove" data-url="${this._esc(sub.url)}">🗑️</button>
                </div>
            </div>`;
        }).join('');
    }

    _bindSubEvents(container) {
        // Add subscription
        container.querySelector('#sub-btn-add').onclick = async () => {
            const url = container.querySelector('#sub-url').value.trim();
            const name = container.querySelector('#sub-name').value.trim() || url;
            if (!url) return;

            const status = container.querySelector('#sub-status');
            status.textContent = '⏳ 가져오는 중...';

            const sub = { url, name, enabled: true, lastFetched: null, etag: null, lastModified: null };
            try {
                const result = await SubscriptionManager/* SubscriptionManager */.v.fetchSingle(sub);
                if (result.status === 'updated') {
                    const addResult = SubscriptionManager/* SubscriptionManager */.v.addSubscription(url, name);
                    if (!addResult.ok) {
                        status.textContent = addResult.reason;
                        return;
                    }
                    SubscriptionManager/* SubscriptionManager */.v.mergeRules(result.rules, url);
                    status.textContent = `✅ ${result.rules.length}개 규칙 가져옴`;
                }
            } catch (e) {
                status.textContent = `❌ 실패: ${e.message}`;
                return;
            }

            // Refresh list
            const list = container.querySelector('#sub-list');
            list.innerHTML = this._renderSubList(SubscriptionManager/* SubscriptionManager */.v.getSubscriptions());
            this._bindSubEvents(container);
            container.querySelector('#sub-url').value = '';
            container.querySelector('#sub-name').value = '';
        };

        // Refresh all
        container.querySelector('#sub-btn-refresh').onclick = async () => {
            const status = container.querySelector('#sub-status');
            status.textContent = '⏳ 업데이트 확인 중...';
            const results = await SubscriptionManager/* SubscriptionManager */.v.checkAll();
            const updated = results.filter(r => r.status === 'updated');
            const errors = results.filter(r => r.status === 'error');
            if (updated.length > 0) status.textContent = `✅ ${updated.length}개 업데이트됨`;
            else if (errors.length > 0) status.textContent = `⚠️ ${errors.length}개 실패`;
            else status.textContent = '✓ 최신 상태';
            const list = container.querySelector('#sub-list');
            list.innerHTML = this._renderSubList(SubscriptionManager/* SubscriptionManager */.v.getSubscriptions());
            this._bindSubEvents(container);
        };

        // Individual refresh
        container.querySelectorAll('.sub-btn-refresh-sm').forEach(btn => {
            btn.onclick = async () => {
                const url = btn.dataset.url;
                const subs = SubscriptionManager/* SubscriptionManager */.v.getSubscriptions();
                const sub = subs.find(s => s.url === url);
                if (!sub) return;
                const status = container.querySelector('#sub-status');
                status.textContent = '⏳ 업데이트 확인...';
                try {
                    const result = await SubscriptionManager/* SubscriptionManager */.v.fetchSingle(sub);
                    if (result.status === 'updated') {
                        SubscriptionManager/* SubscriptionManager */.v.mergeRules(result.rules, url);
                        sub.lastFetched = Date.now();
                        sub.etag = result.etag || sub.etag;
                        sub.lastModified = result.lastModified || sub.lastModified;
                        SubscriptionManager/* SubscriptionManager */.v.saveSubscriptions(subs);
                        status.textContent = `✅ ${result.rules.length}개 업데이트`;
                    } else {
                        status.textContent = '✓ 변경 없음';
                    }
                } catch (e) {
                    status.textContent = `❌ ${e.message}`;
                }
                const list = container.querySelector('#sub-list');
                list.innerHTML = this._renderSubList(SubscriptionManager/* SubscriptionManager */.v.getSubscriptions());
                this._bindSubEvents(container);
            };
        });

        // Remove
        container.querySelectorAll('.sub-btn-remove').forEach(btn => {
            btn.onclick = () => {
                const url = btn.dataset.url;
                SubscriptionManager/* SubscriptionManager */.v.removeSubscription(url);
                const list = container.querySelector('#sub-list');
                list.innerHTML = this._renderSubList(SubscriptionManager/* SubscriptionManager */.v.getSubscriptions());
                this._bindSubEvents(container);
                const status = container.querySelector('#sub-status');
                status.textContent = '🗑️ 구독 제거됨 (규칙도 함께 삭제)';
            };
        });
    }

    _esc(s) {
        const d = document.createElement('div');
        d.textContent = s;
        return d.innerHTML;
    }

    /**
     * Restore the original right panel content (JSON preview + test bench).
     */
    _restoreRightPanel() {
        const rightPanel = this.overlay.querySelector('.toki-form-editor-right');
        if (!rightPanel) return;
        rightPanel.innerHTML = `
            <div class="toki-flex-between">
                <span class="toki-form-row-label" style="font-weight: 800;">⚙️ 실시간 완성 JSON 규칙</span>
                <span id="form-json-status" class="toki-badge-match ok">✓ Valid</span>
            </div>
            <textarea class="toki-tree-json-preview toki-flex-1" id="form-json-editor" spellcheck="false" style="font-size: 11px; line-height:1.4;"></textarea>
            
            <div class="toki-form-card" style="margin: 0; padding: 12px; background: rgba(0,0,0,0.02);">
                <div class="toki-form-row-label" style="font-weight: 800; color: var(--toki-primary);">🧪 로컬 셀렉터 가상 테스트</div>
                <div class="toki-flex-row-8">
                    <input type="text" id="form-test-url" class="toki-input-compact toki-flex-1" style="height:32px; font-size:12px; padding: 4px 10px;" value="${window.location.href}">
                    <button class="toki-btn-rule toki-text-success" id="form-btn-test" style="height:32px; padding:0 12px;">테스트</button>
                </div>
                <div id="form-test-result" class="toki-text-xs" style="margin-top: 4px; color: var(--toki-text-muted);">
                    현재 페이지 또는 지정한 URL 주소의 DOM 파싱 검증을 원클릭으로 가상 작동해보세요.
                </div>
            </div>
            
            <button class="toki-btn-action toki-btn-lavender" id="form-btn-save" style="height: 48px; border-radius:14px; box-shadow: 0 4px 12px rgba(106, 90, 205, 0.2);">
                저장 및 즉시 스케줄러 적용
            </button>
        `;
        this.updateJsonPreview();
        this._rebindRightPanel();
    }

    /**
     * Re-bind events on the restored right panel (JSON editor, test, save).
     */
    _rebindRightPanel() {
        const overlay = this.overlay;

        // JSON editor
        const jsonEditor = overlay.querySelector('#form-json-editor');
        if (jsonEditor) {
            jsonEditor.value = JSON.stringify(this.rules[this.currentRuleIndex], null, 2);
            jsonEditor.oninput = () => {
                const status = overlay.querySelector('#form-json-status');
                try {
                    const parsed = JSON.parse(jsonEditor.value);
                    status.textContent = '✓ Valid';
                    status.className = 'toki-badge-match ok';
                    this.rules[this.currentRuleIndex] = parsed;
                    this.loadFormFromData(parsed);
                } catch (e) {
                    status.textContent = '⚠️ Invalid';
                    status.className = 'toki-badge-match error';
                }
            };
        }

        // Test button
        const testBtn = overlay.querySelector('#form-btn-test');
        if (testBtn) {
            testBtn.onclick = () => {
                this._runTest(overlay);
            };
        }

        // Save button
        const saveBtn = overlay.querySelector('#form-btn-save');
        if (saveBtn) {
            saveBtn.onclick = () => this._saveRules();
        }
    }

    bindEvents(popupDoc = document) {
        const doc = popupDoc;
        
        // Close
        this.overlay.querySelector('#form-close-btn').onclick = () => this.overlay.remove();

        // 🧬 DOM Inspector 토글
        this.overlay.querySelector('#form-btn-inspector').onclick = () => {
            this.toggleInspector();
        };

        // 📡 구독 관리 토글
        this.overlay.querySelector('#form-btn-sub').onclick = () => {
            this.toggleSub();
        };

        // 룰 셀렉터 체인지
        const selector = this.overlay.querySelector('#form-rule-selector');
        selector.onchange = () => {
            if (selector.value === 'new') {
                const newRule = this.createNewRuleDraft();
                newRule.id = 'custom_rule_' + Date.now();
                newRule.name = '새로운 규칙 ' + (this.rules.length + 1);
                this.rules.push(newRule);
                this.currentRuleIndex = this.rules.length - 1;
                
                // Re-render select options
                selector.innerHTML = `
                    ${this.rules.map((r, i) => `<option value="${i}">${r.name} (${r.id})</option>`).join('')}
                    <option value="new">+ 신규 규칙 추가</option>
                `;
                selector.value = this.currentRuleIndex;
            } else {
                this.currentRuleIndex = parseInt(selector.value);
            }
            this.loadRuleIntoForm();
        };

        // Form inputs -> JSON Preview & Match Count
        const inputs = this.overlay.querySelectorAll('.toki-input-compact, .toki-select');
        inputs.forEach(el => {
            el.oninput = () => {
                this.updateJsonPreview();
                this.runRealtimeDomMatchCount();
            };
        });

        // JSON Preview -> Form (Reverse binding)
        const jsonEditor = this.overlay.querySelector('#form-json-editor');
        jsonEditor.oninput = () => {
            const status = this.overlay.querySelector('#form-json-status');
            try {
                const parsed = JSON.parse(jsonEditor.value);
                status.textContent = '✓ Valid';
                status.className = 'toki-badge-match ok';
                this.rules[this.currentRuleIndex] = parsed;
                // Re-populate without recursive oninput loop
                this.loadFormFromData(parsed);
            } catch (e) {
                status.textContent = '⚠️ Invalid';
                status.className = 'toki-badge-match error';
            }
        };

        // Dropper Buttons
        const droppers = this.overlay.querySelectorAll('.toki-form-dropper-btn');
        droppers.forEach(btn => {
            btn.onclick = () => {
                const targetId = btn.getAttribute('data-target');
                this.activateDropper(targetId);
            };
        });

        // 🔍 검증(Verify) 버튼 이벤트 바인딩 — delegates via EventBus
        const verifyBtns = this.overlay.querySelectorAll('.toki-form-verify-btn');
        verifyBtns.forEach(btn => {
            btn.onclick = async () => {
                const targetId = btn.getAttribute('data-target');
                const resultEl = this.overlay.querySelector('#verify-' + targetId);
                if (!resultEl) return;

                resultEl.style.display = 'block';
                resultEl.className = 'toki-form-verify-result';
                resultEl.textContent = '⏳ 파싱 검증 중...';

                this.updateJsonPreview();
                try {
                    const data = await EventBus/* EventBus */.l.request(EventBus/* EVT */.c.PARSE_VERIFY, {
                        targetId,
                        rule: this.rules[this.currentRuleIndex],
                        domain: window.location.origin
                    }, 15000);
                    
                    resultEl.classList.add('success');
                    resultEl.textContent = data.msg;
                } catch (err) {
                    resultEl.classList.add('error');
                    resultEl.textContent = err.message;
                }
            };
        });

        // Test button
        this.overlay.querySelector('#form-btn-test').onclick = () => this._runTest(this.overlay);

        // Save Button
        this.overlay.querySelector('#form-btn-save').onclick = () => this._saveRules();

        // Export & Import
        const autoBtn = this.overlay.querySelector('#form-btn-autodiscover');
        if (autoBtn) {
            autoBtn.onclick = () => {
                const targetDoc = (typeof window !== 'undefined' && window.opener && !window.opener.closed) ? window.opener.document : document;
                const targetUrl = (typeof window !== 'undefined' && window.opener && !window.opener.closed) ? window.opener.location.href : window.location.href;
                const autoRule = AutoDomDiscoverer/* AutoDomDiscoverer */.u.discover(targetDoc, targetUrl);
                if (!autoRule) {
                    const win = doc.defaultView || window;
                    win.alert('현재 페이지에서 웹툰/만화/소설 목록 또는 뷰어 구조를 찾을 수 없습니다. 작품 목록이나 뷰어 페이지에서 실행해 주세요.');
                    return;
                }
                const existingIdx = this.rules.findIndex(r => r.id === autoRule.id);
                if (existingIdx !== -1) {
                    this.rules[existingIdx] = autoRule;
                    this.currentRuleIndex = existingIdx;
                } else {
                    this.rules.unshift(autoRule);
                    this.currentRuleIndex = 0;
                }
                const selector = this.overlay.querySelector('#form-rule-selector');
                if (selector) {
                    selector.innerHTML = `
                        ${this.rules.map((r, i) => `<option value="${i}">${r.name} (${r.id})</option>`).join('')}
                        <option value="new">+ 신규 규칙 추가</option>
                    `;
                    selector.value = String(this.currentRuleIndex);
                }
                this.loadRuleIntoForm();
                this._saveRules();
            };
        }

        this.overlay.querySelector('#form-btn-export').onclick = () => {
            const blob = new Blob([JSON.stringify(this.rules, null, 2)], {type: 'application/json'});
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `tokisync_custom_rules_${Date.now()}.json`;
            a.click();
        };

        this.overlay.querySelector('#form-btn-import').onclick = () => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.json';
            input.onchange = (e) => {
                const file = e.target.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = (evt) => {
                    try {
                        const parsed = JSON.parse(evt.target.result);
                        const list = Array.isArray(parsed) ? parsed : (parsed.rules || [parsed]);
                        this.rules = list;
                        RuleManager/* RuleManager */.u.saveParserRules(this.rules);
                        this.currentRuleIndex = 0;
                        
                        // Reset select box options
                        const selector = this.overlay.querySelector('#form-rule-selector');
                        selector.innerHTML = `
                            ${this.rules.map((r, i) => `<option value="${i}">${r.name} (${r.id})</option>`).join('')}
                            <option value="new">+ 신규 규칙 추가</option>
                        `;
                        selector.value = 0;
                        this.loadRuleIntoForm();
                    } catch (err) {
                        alert('잘못된 규칙 JSON 파일입니다: ' + err.message);
                    }
                };
                reader.readAsText(file);
            };
            input.click();
        };
    }

    loadFormFromData(rule) {
        this.setValue('rule-id', rule.id || '');
        this.setValue('rule-name', rule.name || '');
        this.setValue('rule-urlPattern', rule.urlPattern || '');
        this.setValue('rule-category', rule.category || 'Webtoon');

        this.setValue('rule-meta-title', typeof rule.meta?.title === 'string' ? rule.meta.title : rule.meta?.title?.selector || '');
        this.setValue('rule-meta-author', typeof rule.meta?.author === 'string' ? rule.meta.author : rule.meta?.author?.selector || '');
        this.setValue('rule-meta-thumb-selector', rule.meta?.thumb?.selector || '');
        this.setValue('rule-meta-thumb-attr', rule.meta?.thumb?.attr || '');

        this.setValue('rule-list-container', rule.list?.container || '');
        this.setValue('rule-list-item', rule.list?.item || '');
        this.setValue('rule-list-link-selector', rule.list?.link?.selector || '');
        this.setValue('rule-list-title', rule.list?.title || '');

        this.setValue('rule-viewer-fetchMethod', rule.viewer?.fetchMethod || 'iframe');
        this.setValue('rule-viewer-imageContainer', rule.viewer?.imageContainer || '');
        this.setValue('rule-viewer-imageItem', rule.viewer?.imageItem || '');
        this.setValue('rule-viewer-lazyAttrOptions', Array.isArray(rule.viewer?.lazyAttrOptions) ? rule.viewer.lazyAttrOptions.join(', ') : '');
        
        const excludeRule = rule.viewer?.exclude || rule.viewer?.remove || '';
        const excludeStr = Array.isArray(excludeRule) ? excludeRule.join(', ') : excludeRule;
        this.setValue('rule-viewer-exclude', excludeStr);

        this.runRealtimeDomMatchCount();
    }

    activateDropper(targetInputId) {
        if (this.isDropperActive) return;

        this.isDropperActive = true;
        this.targetDropperInputId = targetInputId;

        // Hide form editor and main logbox completely (physical display none to bypass CSS animation forwards)
        const formOverlay = document.getElementById('toki-form-editor-overlay');
        const logBox = document.getElementById('toki-logbox');
        
        if (formOverlay) {
            formOverlay.style.display = 'none';
            formOverlay.style.pointerEvents = 'none';
        }
        if (logBox) {
            logBox.style.display = 'none';
        }

        const style = document.createElement('style');
        style.id = 'toki-dropper-style';
        style.innerHTML = `
            .toki-dropper-hover {
                outline: 3px dashed #7c3aed !important;
                outline-offset: 2px !important;
                background-color: rgba(124, 58, 237, 0.15) !important;
                cursor: crosshair !important;
                transition: outline 0.1s ease !important;
            }
        `;
        document.head.appendChild(style);

        const onMouseOver = (e) => {
            e.stopPropagation();
            if (e.target.closest('#toki-form-editor-overlay') || e.target.closest('#toki-logbox')) return;
            e.target.classList.add('toki-dropper-hover');
        };

        const onMouseOut = (e) => {
            e.stopPropagation();
            e.target.classList.remove('toki-dropper-hover');
        };

        const onClick = (e) => {
            e.preventDefault();
            e.stopPropagation();

            const element = e.target;
            element.classList.remove('toki-dropper-hover');

            const selector = this.getUniqueSelector(element);
            this.setValue(this.targetDropperInputId, selector);

            // Clean up
            document.removeEventListener('mouseover', onMouseOver, true);
            document.removeEventListener('mouseout', onMouseOut, true);
            document.removeEventListener('click', onClick, true);
            
            const styleNode = document.getElementById('toki-dropper-style');
            if (styleNode) styleNode.remove();

            // Restore form editor and logbox visibility to their default stylesheet/class states
            const restoredFormOverlay = document.getElementById('toki-form-editor-overlay');
            const restoredLogBox = document.getElementById('toki-logbox');
            
            if (restoredFormOverlay) {
                restoredFormOverlay.style.display = '';
                restoredFormOverlay.style.pointerEvents = 'auto';
            }
            if (restoredLogBox) {
                restoredLogBox.style.display = '';
            }
            this.isDropperActive = false;

            this.updateJsonPreview();
            this.runRealtimeDomMatchCount();
            
            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                msg: `[Dropper] 자동 CSS 셀렉터 감지 완료: ${selector}`,
                level: 'success',
                tag: 'Dropper'
            });
        };

        document.addEventListener('mouseover', onMouseOver, true);
        document.addEventListener('mouseout', onMouseOut, true);
        document.addEventListener('click', onClick, true);
    }

    getUniqueSelector(el) {
        if (!(el instanceof Element)) return '';
        const path = [];
        let current = el;

        while (current && current.nodeType === Node.ELEMENT_NODE) {
            let selector = current.nodeName.toLowerCase();
            
            if (current.id) {
                selector += '#' + current.id;
                path.unshift(selector);
                break; // IDs are unique enough
            } else {
                let className = '';
                if (current.className) {
                    // Extract classes ignoring toki specific classes
                    const classes = current.className.split(/\\s+/).filter(c => c && !c.startsWith('toki-'));
                    if (classes.length > 0) {
                        className = '.' + classes.join('.');
                    }
                }
                selector += className;
                
                // If not unique among siblings, add nth-of-type
                let sibling = current;
                let nth = 1;
                while (sibling = sibling.previousElementSibling) {
                    if (sibling.nodeName.toLowerCase() === current.nodeName.toLowerCase()) nth++;
                }
                if (nth > 1) {
                    // Avoid nth-of-type for generic structural wrappers unless required
                    if (!className && (selector === 'div' || selector === 'li')) {
                        selector += `:nth-of-type(${nth})`;
                    }
                }
            }
            path.unshift(selector);
            current = current.parentNode;
        }

        // Refine path to make it shorter and cleaner
        let finalPath = path.join(' > ');
        // If too long, try to simplify
        if (path.length > 3) {
            const lastThree = path.slice(-3);
            finalPath = lastThree.join(' > ');
            // If still unique in document, use it
            if (document.querySelectorAll(finalPath).length === 1) {
                return finalPath;
            }
            // Otherwise try query with class of last item
            const lastItem = path[path.length - 1];
            if (lastItem.includes('.') && document.querySelectorAll(lastItem).length === 1) {
                return lastItem;
            }
        }
        return finalPath;
    }
}

// EXTERNAL MODULE: ./src/core/save-folder.js
var save_folder = __webpack_require__(825);
;// ./src/core/ui/MenuModal.js
/**
 * MenuModal Module for TokiSync
 * Handles the main dashboard HTML and user interaction events.
 */






class MenuModal {
    static instance = null;

    constructor(handlers = {}) {
        if (MenuModal.instance) return MenuModal.instance;
        this.handlers = handlers;
        this.init();
        MenuModal.instance = this;
    }

    init() {
        // [임시] 대시보드 팝업 분리형으로, 대상 DOM 내 FAB 자동생성은 차단합니다.
    }

    getHTML() {
        return `
        <div id="toki-dashboard-popup">
            <div id="toki-inline-progress" style="display: none;">
                <div class="toki-now-row">
                    <span id="toki-inline-text"></span>
                    <span id="toki-inline-percent"></span>
                    <button class="toki-btn is-small" id="toki-inline-pause">일시 정지</button>
                    <button class="toki-btn is-small is-danger" id="toki-inline-stop">중단</button>
                </div>
                <div class="toki-now-bar"><div id="toki-inline-bar"></div></div>
            </div>
            <div id="toki-notices" role="status"></div>

            <div class="toki-tabs">
                <button class="toki-tab-btn active" data-tab="download">받기</button>
                <button class="toki-tab-btn" data-tab="progress">진행</button>
                <button class="toki-tab-btn" data-tab="logs">로그</button>
                <button class="toki-tab-btn" data-tab="settings">설정</button>
                <button class="toki-tab-btn" data-tab="tools">도구</button>
            </div>

            <div class="toki-modal-body">
                <!-- 받기 -->
                <div class="toki-tab-content active" id="toki-tab-download">
                    <div id="toki-work-panel" class="toki-work-panel"></div>
                    <section class="toki-card">
                        <h2>순서대로 받기</h2>
                        <div class="toki-cols">
                            <div>
                                <label class="toki-label" for="toki-chain-start">시작 회차 (프롤로그는 0)</label>
                                <input type="number" id="toki-chain-start" class="toki-input" min="0" placeholder="처음 / 보고 있는 화">
                            </div>
                            <div>
                                <label class="toki-label" for="toki-chain-end">끝 회차</label>
                                <input type="number" id="toki-chain-end" class="toki-input" min="0" placeholder="마지막 화까지">
                            </div>
                        </div>
                        <div class="toki-row">
                            <button class="toki-btn is-main" id="toki-btn-chain-start">받기 시작</button>
                            <button class="toki-btn" id="toki-btn-waitlist-add">대기리스트에 담기</button>
                        </div>
                    </section>
                    <section class="toki-card">
                        <h2>회차 골라 받기</h2>
                        <div>
                            <input type="text" id="toki-range-input" class="toki-input" aria-label="회차 번호" placeholder="예: 1,2,4-10,15">
                            <div id="toki-range-preview" class="toki-range-preview"></div>
                            <div class="toki-quick-range">
                                <button class="toki-chip" data-quick-range="10" disabled>최신 10화</button>
                                <button class="toki-chip" data-quick-range="50" disabled>최신 50화</button>
                                <button class="toki-chip" data-quick-range="100" disabled>최신 100화</button>
                            </div>
                        </div>
                        <div class="toki-row">
                            <button class="toki-btn" id="toki-btn-down-range">고른 회차 받기</button>
                            <button class="toki-btn" id="toki-btn-scan-episodes">회차 목록 불러오기</button>
                        </div>
                        <div id="toki-scan-summary" class="toki-scan-summary toki-help-after"></div>
                    </section>
                </div>

                <!-- 진행 상황 -->
                <div class="toki-tab-content" id="toki-tab-progress">
                    <div id="toki-logbox-progress">
                        <div id="toki-progress-workers-list"></div>
                        <div id="toki-status-panel" class="toki-work-panel"></div>
                        <div class="toki-head" id="toki-queue-section-header">
                            <h2>대기열</h2>
                            <button class="toki-btn is-small is-danger" id="toki-btn-queue-reset">모두 비우기</button>
                        </div>
                        <div id="toki-progress-queue-section" style="display: none;">
                            <div id="toki-progress-queue-list"></div>
                        </div>
                    </div>
                </div>

                <!-- 로그 -->
                <div class="toki-tab-content" id="toki-tab-logs">
                    <div id="toki-dashboard-log-section">
                        <div class="toki-log-tabs">
                            <button class="toki-log-tab-btn active" data-logtab="service">작업 기록</button>
                            <button class="toki-log-tab-btn" data-logtab="debug">개발자용</button>
                            <div class="toki-log-tabs-right">
                                <button id="toki-btn-log-clear">비우기</button>
                            </div>
                        </div>
                        <ul id="toki-logbox-content" class="toki-log-panel active"></ul>
                        <div id="toki-debug-console" class="toki-log-panel">
                            <div id="toki-debug-console-header">
                                <button id="toki-btn-console-toggle" class="toki-console-toggle-btn on">■ 수집 중단</button>
                                <span class="toki-console-status">TokiSync 디버그 로그 수집 중</span>
                            </div>
                            <ul id="toki-debug-console-content"></ul>
                        </div>
                    </div>
                </div>

                <!-- 설정 -->
                <div class="toki-tab-content" id="toki-tab-settings">
                    <section class="toki-card">
                        <h2>저장</h2>
                        <div class="toki-field">
                            <label class="toki-label" for="toki-sel-policy">저장 방식</label>
                            <select id="toki-sel-policy" class="toki-select">
                                <option value="individual">회차마다 파일 하나</option>
                                <option value="zipOfCbzs">여러 회차를 ZIP으로 묶기</option>
                                <option value="native">작품별 폴더에 자동 분류 (Native)</option>
                            </select>
                            <div id="toki-native-helper" class="toki-hidden toki-helper-box-blue">
                                <div class="toki-mb-10">Tampermonkey 설정에서 다운로드 모드를 "브라우저 API"로 바꿔야 합니다.</div>
                                <button class="toki-btn is-small" id="toki-btn-test-native">동작 확인하기</button>
                            </div>
                        </div>
                        <div class="toki-field">
                            <span class="toki-label">저장 폴더</span>
                            <div id="toki-folder-status" class="toki-help-after"></div>
                            <div class="toki-row" style="margin-top: 8px;">
                                <button class="toki-btn" id="toki-btn-folder-pick">폴더 고르기</button>
                                <button class="toki-btn" id="toki-btn-folder-clear">다운로드 폴더로 되돌리기</button>
                            </div>
                        </div>
                        <div class="toki-field">
                            <label class="toki-label" for="toki-sel-nametemplate">파일 이름 형식</label>
                            <input type="text" id="toki-sel-nametemplate" class="toki-input" placeholder="{number:4} - {title}">
                            <p class="toki-help-after">{number:4} 네 자리 회차 번호, {rawNumber} 번호 그대로, {series} 작품명, {title} 회차 제목</p>
                        </div>
                    </section>

                    <section class="toki-card">
                        <h2>파일 형식</h2>
                        <div class="toki-cols toki-field">
                            <div>
                                <label class="toki-label" for="toki-sel-novel-format">소설 파일</label>
                                <select id="toki-sel-novel-format" class="toki-select">
                                    <option value="epub">EPUB</option>
                                    <option value="txt">TXT</option>
                                </select>
                            </div>
                            <div>
                                <label class="toki-label" for="toki-sel-novel-mode">소설 묶기</label>
                                <select id="toki-sel-novel-mode" class="toki-select">
                                    <option value="perChapter">회차마다 따로</option>
                                    <option value="singleVolume">한 권으로 합본</option>
                                </select>
                            </div>
                        </div>
                        <div class="toki-field">
                            <label class="toki-label" for="toki-sel-merge-part">만화 ZIP 나누기 (ZIP으로 묶을 때)</label>
                            <select id="toki-sel-merge-part" class="toki-select">
                                <option value="10">10화씩</option>
                                <option value="20">20화씩</option>
                                <option value="50">50화씩</option>
                                <option value="0">나누지 않음 (회차가 많으면 메모리를 많이 씀)</option>
                            </select>
                        </div>
                    </section>

                    <section class="toki-card">
                        <h2>속도</h2>
                        <div class="toki-cols toki-field">
                            <div>
                                <label class="toki-label" for="toki-sel-speed">회차 사이 대기</label>
                                <select id="toki-sel-speed" class="toki-select">
                                    <option value="cautious">기본</option>
                                    <option value="thorough">1.5배 천천히</option>
                                    <option value="slow">2.2배 천천히</option>
                                    <option value="very_slow">3배 천천히</option>
                                </select>
                            </div>
                            <div>
                                <label class="toki-label" for="toki-sel-max-workers">동시에 여는 창</label>
                                <select id="toki-sel-max-workers" class="toki-select">
                                    <option value="1">1개 (권장)</option>
                                    <option value="2">2개</option>
                                    <option value="3">3개 (차단 위험)</option>
                                </select>
                            </div>
                        </div>
                        <div class="toki-field">
                            <label class="toki-label" for="toki-sel-scanspeed">이미지 스캔 간격 (이미지가 빠지면 늘리기) <span id="toki-scan-speed-val">1000ms</span></label>
                            <input type="range" id="toki-sel-scanspeed" min="100" max="5000" step="100" value="1000" class="toki-range">
                        </div>
                    </section>

                    <section class="toki-card">
                        <label class="toki-label" for="toki-sel-loglevel">로그에 남길 내용</label>
                        <select id="toki-sel-loglevel" class="toki-select">
                            <option value="normal">전부 (문제 확인용)</option>
                            <option value="info">기본</option>
                            <option value="warn">경고와 오류</option>
                            <option value="error">오류만</option>
                        </select>
                    </section>
                    <div class="toki-save-bar">
                        <button class="toki-btn is-main" id="toki-btn-save-settings">설정 저장</button>
                    </div>
                </div>

                <!-- 도구 -->
                <div class="toki-tab-content" id="toki-tab-tools">
                    <section class="toki-card">
                        <h2>문제 확인</h2>
                        <div class="toki-stack">
                            <button class="toki-btn" id="toki-btn-test-extract">이 페이지에서 추출 시험</button>
                            <button class="toki-btn" id="toki-btn-form-editor">사이트 규칙 편집기</button>
                            <button class="toki-btn is-danger" id="toki-btn-hard-reset-queue">대기열 강제 초기화</button>
                        </div>
                    </section>
                    <section class="toki-card">
                        <h2>웹 뷰어</h2>
                        <div class="toki-stack"><button class="toki-btn" id="toki-btn-viewer-link">뷰어 열기</button></div>
                    </section>
                </div>
            </div>
        </div>
        `;
    }

    bindEventsToPopup(popupWindow) {
        const doc = popupWindow.document;

        // 1. Tab Switching Logic
        const tabBtns = doc.querySelectorAll('.toki-tab-btn');
        const tabContents = doc.querySelectorAll('.toki-tab-content');

        tabBtns.forEach(btn => {
            btn.onclick = () => {
                const target = btn.getAttribute('data-tab');
                tabBtns.forEach(b => b.classList.toggle('active', b === btn));
                btn.classList.remove('has-error');
                tabContents.forEach(c => {
                    c.classList.toggle('active', c.id === `toki-tab-${target}`);
                });
            };
        });

        // 2. Control Buttons
        const viewerLink = doc.getElementById('toki-btn-viewer-link');
        if (viewerLink) {
            viewerLink.onclick = () => {
                if (this.handlers.openViewer) this.handlers.openViewer();
            };
        }

        // 3. Download Tab Events
        const downRangeBtn = doc.getElementById('toki-btn-down-range');
        if (downRangeBtn) {
            downRangeBtn.onclick = () => {
                const spec = doc.getElementById('toki-range-input').value.trim();
                if (!/\d/.test(spec)) {
                    popupWindow.alert('받을 회차 번호를 입력해 주세요. (예: 1-10)\n처음부터 끝까지 받으려면 "다음화로 끝까지 받기"를 눌러 주세요.');
                    return;
                }
                if (this.handlers.downloadRange) this.handlers.downloadRange(spec);
            };
        }

        // [v1.27.0] 전체 회차 불러오기 / 범위 미리보기 / 빠른 선택
        this.bindEpisodeScan(doc);
        // [v1.27.0] 순서대로 끝까지 받기
        const bindChainButton = (btn, question, run) => {
            if (!btn || !this.handlers.resolveChainStart) return;
            btn.onclick = async () => {
                btn.disabled = true;
                try {
                    // 새로고침 뒤 풀린 저장 폴더 권한은 클릭 직후에만 다시 물어볼 수 있음 (거절하면 일반 다운로드로 저장)
                    if ((0,save_folder/* getSaveFolderState */.Z$)().permission === 'prompt') await (0,save_folder/* allowSaveFolder */.nU)(popupWindow).catch(() => {});
                    const readNum = (id) => {
                        const n = parseInt((doc.getElementById(id) || {}).value, 10);
                        return isNaN(n) ? null : n;
                    };
                    const start = await this.handlers.resolveChainStart(readNum('toki-chain-start'));
                    const endNum = readNum('toki-chain-end');
                    if (endNum !== null && endNum < start.num) {
                        popupWindow.alert(`끝 회차(${endNum}화)가 시작 회차(${start.num}화)보다 앞입니다.`);
                        return;
                    }
                    const sourceText = {
                        current: '지금 보고 있는 회차',
                        list: '목록',
                        allPages: '전체 회차 목록',
                        firstButton: '페이지의 "첫화" 버튼',
                        dropdown: '회차 선택 목록',
                        listMin: '목록에서 가장 앞 회차 (1화를 찾지 못함)'
                    }[start.source] || '';
                    const warn = start.warn ? '\n\n⚠️ 1화를 찾지 못했습니다. 1화부터 받으려면 1화 페이지를 열고 거기서 다시 눌러 주세요.' : '';
                    const msg = `${start.num}화부터 시작합니다. (${sourceText})\n${start.title || ''}\n\n같은 창에서 다음화를 따라가며 ${endNum !== null ? `${endNum}화까지` : '마지막 화까지'} 받습니다.${warn}\n\n${question}`;
                    if (popupWindow.confirm(msg)) await run(start, endNum);
                } catch (e) {
                    popupWindow.alert(e.message);
                } finally {
                    btn.disabled = false;
                }
            };
        };
        bindChainButton(doc.getElementById('toki-btn-chain-start'), '진행할까요?', (start, endNum) => this.handlers.startChain(start, endNum));
        // [v1.27.0] 대기리스트
        bindChainButton(doc.getElementById('toki-btn-waitlist-add'), '대기리스트에 담을까요?', async (start, endNum) => {
            const res = await this.handlers.addToWaitlist(start, endNum);
            if (res.idle && popupWindow.confirm(`"${res.title}"을(를) 담았습니다. (대기 ${res.count}개)\n지금 받고 있는 작품이 없습니다. 대기리스트를 바로 시작할까요?`)) {
                await this.handlers.startWaitlist();
            }
        });
        this.bindSaveFolder(popupWindow);
        // [v1.27.0] 중단된 작업·합본 세션 패널
        this.bindWorkPanel(popupWindow);

        const inlinePause = doc.getElementById('toki-inline-pause');
        if (inlinePause) {
            inlinePause.onclick = () => {
                const p = (0,core_queue/* getQueuePaused */.kZ)();
                (0,core_queue/* setQueuePaused */.EB)(!p);
                EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
                if (p) (0,core_queue/* runSchedulerOnce */.gi)();
            };
        }

        const inlineStop = doc.getElementById('toki-inline-stop');
        if (inlineStop) {
            inlineStop.onclick = () => {
                if (popupWindow.confirm('받고 있는 작업을 모두 중단할까요?\n중단한 뒤에도 "이어받기"로 다시 받을 수 있습니다.')) {
                    (0,core_queue/* stopAllWorkers */.HO)(false);
                    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
                }
            };
        }

        const testExtractBtn = doc.getElementById('toki-btn-test-extract');
        if (testExtractBtn) {
            testExtractBtn.onclick = () => {
                if (this.handlers.testExtraction) this.handlers.testExtraction();
            };
        }

        // 4. Settings Tab Events
        const selPolicy = doc.getElementById('toki-sel-policy');
        const selNameTemplate = doc.getElementById('toki-sel-nametemplate');

        const selSpeed = doc.getElementById('toki-sel-speed');
        const selScanSpeed = doc.getElementById('toki-sel-scanspeed');
        const selNovelFormat = doc.getElementById('toki-sel-novel-format');
        const selNovelTerm = doc.getElementById('toki-sel-novel-mode');
        const selLogLevel = doc.getElementById('toki-sel-loglevel');

        if (this.handlers.getConfig) {
            const cfg = this.handlers.getConfig();
            if (selPolicy) {
                selPolicy.value = cfg.policy || 'individual';
                this.updateNativeHelper(doc, selPolicy.value);
            }
            if (selNameTemplate) selNameTemplate.value = cfg.localNameTemplate || '';
            if (selSpeed) selSpeed.value = cfg.sleepMode || 'cautious';
            if (selScanSpeed) {
                selScanSpeed.value = cfg.scanSpeed !== undefined ? String(cfg.scanSpeed) : '1000';
                const valSpan = doc.getElementById('toki-scan-speed-val');
                if (valSpan) valSpan.innerText = `${selScanSpeed.value}ms`;
                
                selScanSpeed.oninput = (e) => {
                    if (valSpan) valSpan.innerText = `${e.target.value}ms`;
                };
            }
            if (selNovelFormat) selNovelFormat.value = cfg.novelFormat || 'epub';
            if (selNovelTerm) selNovelTerm.value = cfg.novelMode || 'perChapter';
            if (selLogLevel) selLogLevel.value = cfg.logLevel || 'info';
            const selMaxWorkersInit = doc.getElementById('toki-sel-max-workers');
            const selMergePartInit = doc.getElementById('toki-sel-merge-part');
            if (selMaxWorkersInit) selMaxWorkersInit.value = String(cfg.maxWorkers || 1);
            if (selMergePartInit) selMergePartInit.value = String(cfg.mergePartSize ?? 10);
        }

        if (selPolicy) {
            selPolicy.onchange = () => {
                if (this.handlers.setConfig) this.handlers.setConfig('TOKI_DOWNLOAD_POLICY', selPolicy.value);
                this.updateNativeHelper(doc, selPolicy.value);
            };
            this.updateNativeHelper(doc, selPolicy.value);
        }

        const testNativeBtn = doc.getElementById('toki-btn-test-native');
        if (testNativeBtn) {
            testNativeBtn.onclick = async () => {
                if (this.handlers.testNativeDownload) {
                    testNativeBtn.disabled = true;
                    testNativeBtn.textContent = '확인 중...';
                    const success = await this.handlers.testNativeDownload();
                    if (success) {
                        testNativeBtn.textContent = '정상 동작 (다운로드 폴더 확인)';
                    } else {
                        testNativeBtn.textContent = '실패 (설정 확인 필요)';
                    }
                    setTimeout(() => {
                        testNativeBtn.disabled = false;
                        testNativeBtn.textContent = '동작 확인하기';
                    }, 3000);
                }
            };
        }

        // 9. Queue List Item & Modal Controls Event Delegation (우주 무결 안전 장치)
        const progressModalOverlay = doc.getElementById('toki-tab-progress');
        if (progressModalOverlay) {
            progressModalOverlay.addEventListener('click', (e) => {
                // 9-1. 개별 삭제 ❌
                const deleteBtn = e.target.closest('.toki-queue-item-delete');
                if (deleteBtn) {
                    const itemId = deleteBtn.getAttribute('data-id');
                    if (popupWindow.confirm('선택한 에피소드를 대기열에서 제거하시겠습니까?')) {
                        (0,core_queue/* removeQueueItem */.d$)(itemId);
                        (0,core_queue/* runSchedulerOnce */.gi)();
                        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
                    }
                    return;
                }

                // 9-2. 대기열 전체 비우기 (초기화) 🗑️
                const resetBtn = e.target.closest('#toki-btn-queue-reset');
                if (resetBtn) {
                    if (popupWindow.confirm('대기열의 모든 에피소드를 즉시 완전히 삭제하시겠습니까?\n(진행 중인 작업도 모두 강제 중단됩니다)')) {
                        (0,core_queue/* stopAllWorkers */.HO)(true);
                        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
                    }
                    return;
                }

            });
        }

        // 6. Tools Tab Events
        const formEditorBtn = doc.getElementById('toki-btn-form-editor');
        if (formEditorBtn) {
            formEditorBtn.onclick = () => {
                // 규칙 편집기는 두 칸 화면이라 창을 넓힘
                try { popupWindow.resizeTo(Math.min(1200, popupWindow.screen.availWidth), Math.min(850, popupWindow.screen.availHeight)); } catch (e) {}
                const editor = new FormRuleEditor();
                editor.show(doc);
            };
        }

        // 8. Settings Save Handler (통합 대시보드 전용 저장 연동)
        const saveSettingsBtn = doc.getElementById('toki-btn-save-settings');
        if (saveSettingsBtn) {
            saveSettingsBtn.onclick = () => {
                const newPolicy = selPolicy ? selPolicy.value : 'individual';
                const newNameTemplate = selNameTemplate ? selNameTemplate.value.trim() || "{number:4} - {title}" : "{number:4} - {title}";
                const newSleepMode = selSpeed ? selSpeed.value : 'cautious';
                const newScanSpeed = selScanSpeed ? selScanSpeed.value : '1000';
                const newNovelFormat = selNovelFormat ? selNovelFormat.value : 'epub';
                const newNovelMode = selNovelTerm ? selNovelTerm.value : 'perChapter';
                const newLogLevel = selLogLevel ? selLogLevel.value : 'info';
                if (this.handlers.setConfig) {
                    this.handlers.setConfig('TOKI_DOWNLOAD_POLICY', newPolicy);
                    this.handlers.setConfig('TOKI_LOCAL_NAME_TEMPLATE', newNameTemplate);
                    this.handlers.setConfig('TOKI_SLEEP_MODE', newSleepMode);
                    this.handlers.setConfig('TOKI_SCAN_SPEED', newScanSpeed);
                    this.handlers.setConfig('TOKI_NOVEL_FORMAT', newNovelFormat);
                    this.handlers.setConfig('TOKI_NOVEL_MODE', newNovelMode);
                    this.handlers.setConfig('TOKI_LOG_LEVEL', newLogLevel);
                    const selMaxWorkersSave = doc.getElementById('toki-sel-max-workers');
                    const selMergePartSave = doc.getElementById('toki-sel-merge-part');
                    if (selMaxWorkersSave) this.handlers.setConfig('TOKI_MAX_WORKERS', selMaxWorkersSave.value);
                    if (selMergePartSave) this.handlers.setConfig('TOKI_MERGE_PART_SIZE', selMergePartSave.value);
                }

                saveSettingsBtn.textContent = '저장했습니다';
                setTimeout(() => { saveSettingsBtn.textContent = '설정 저장'; }, 2000);
            };
        }

        const hardResetBtn = doc.getElementById('toki-btn-hard-reset-queue');
        if (hardResetBtn) {
            hardResetBtn.onclick = () => {
                if (popupWindow.confirm('🚨 긴급 복원 경고 🚨\n\n대기열을 완전히 강제 초기화하고 돌고 있는 모든 팝업 워커 창을 강제 종료하시겠습니까? (이 작업은 되돌릴 수 없습니다)')) {
                    try {
                        (0,core_queue/* stopAllWorkers */.HO)(true);
                        popupWindow.alert('대기열이 성공적으로 강제 초기화되었습니다.');
                        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
                    } catch (e) {
                        popupWindow.alert('초기화 실패: ' + e.message);
                    }
                }
            };
        }

    }

    // ── [v1.27.0] 전체 회차 불러오기 ─────────────────────────────
    bindEpisodeScan(doc) {
        const scanBtn = doc.getElementById('toki-btn-scan-episodes');
        const summary = doc.getElementById('toki-scan-summary');
        const rangeInput = doc.getElementById('toki-range-input');
        const preview = doc.getElementById('toki-range-preview');
        const chips = Array.from(doc.querySelectorAll('[data-quick-range]'));
        const esc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

        const updatePreview = () => {
            if (!preview || !rangeInput || !this.handlers.previewRange) return;
            const res = this.handlers.previewRange(rangeInput.value.trim());
            if (!res) { preview.textContent = ''; return; }
            if (res.matched === 0) preview.textContent = `→ 일치하는 회차가 없습니다. (불러온 ${res.total}화 기준)`;
            else if (res.matched < res.requested) preview.textContent = `→ 요청 ${res.requested}개 중 ${res.matched}화만 목록에 있습니다.`;
            else preview.textContent = `→ ${res.matched}화를 받습니다.`;
        };
        if (rangeInput) rangeInput.addEventListener('input', updatePreview);

        chips.forEach(chip => {
            chip.onclick = () => {
                const v = chip.getAttribute('data-quick-range');
                if (!rangeInput) return;
                rangeInput.value = this.handlers.getLatestRangeSpec ? this.handlers.getLatestRangeSpec(parseInt(v, 10)) : '';
                updatePreview();
            };
        });

        if (!scanBtn || !this.handlers.scanEpisodes) return;
        scanBtn.onclick = async () => {
            scanBtn.disabled = true;
            scanBtn.textContent = '불러오는 중...';
            if (summary) summary.textContent = '목록 페이지를 순서대로 불러오는 중입니다...';
            try {
                const res = await this.handlers.scanEpisodes((info) => {
                    if (!summary || !info) return;
                    if (info.phase === 'pages') {
                        summary.textContent = `목록 페이지 불러오는 중... ${info.fetched}/${info.total} 페이지${info.items ? ` (${info.items}화 확인)` : ''}`;
                    } else if (info.phase === 'buttons') {
                        summary.textContent = '페이지 버튼을 눌러 가며 목록을 모으는 중입니다...';
                    }
                });
                if (summary) {
                    const lines = [];
                    lines.push(`총 <b>${res.count}화</b> 감지${res.min !== null ? ` (<b>${res.min}~${res.max}화</b>)` : ''}`);
                    if (res.firstPageCount && res.count > res.firstPageCount) {
                        lines.push(`현재 페이지 ${res.firstPageCount}화 + 다른 페이지 ${res.count - res.firstPageCount}화를 합쳤습니다.`);
                    } else if (res.firstPageCount && res.count === res.firstPageCount && res.min > 1) {
                        lines.push(`<span class="toki-scan-warn">⚠️ 다른 페이지를 찾지 못했습니다. 1화부터 있는 작품이라면 목록이 일부만 수집되었을 수 있습니다.</span>`);
                    }
                    if (res.gaps.length > 0) {
                        const shown = res.gaps.slice(0, 8).map(esc).join(', ');
                        lines.push(`<span class="toki-scan-warn">⚠️ 번호가 비는 구간: ${shown}${res.gaps.length > 8 ? ` 외 ${res.gaps.length - 8}곳` : ''} (휴재·삭제 회차이거나 페이지 수집 실패일 수 있습니다)</span>`);
                    }
                    if (res.zeroCount > 0) lines.push(`0화·프롤로그이거나 번호가 없는 항목 ${res.zeroCount}개(공지·외전 등)는 범위에 0을 넣으면 받습니다.`);
                    lines.push('10분 안에 다운로드하면 이 목록을 다시 불러오지 않고 그대로 사용합니다.');
                    summary.innerHTML = lines.join('<br>');
                }
                chips.forEach(c => { c.disabled = false; });
                updatePreview();
            } catch (e) {
                if (summary) summary.textContent = `❌ 불러오기 실패: ${e.message}`;
            } finally {
                scanBtn.disabled = false;
                scanBtn.textContent = '목록 다시 불러오기';
            }
        };
    }

    // ── [v1.27.0] 저장 폴더 지정 ─────────────────────────────────
    bindSaveFolder(popupWindow) {
        const doc = popupWindow.document;
        const status = doc.getElementById('toki-folder-status');
        const pickBtn = doc.getElementById('toki-btn-folder-pick');
        const clearBtn = doc.getElementById('toki-btn-folder-clear');
        if (!status || !pickBtn || !clearBtn) return;
        const supported = (0,save_folder/* isSaveFolderSupported */.cU)(popupWindow);
        const render = () => {
            const { name, permission } = (0,save_folder/* getSaveFolderState */.Z$)();
            if (!supported) status.textContent = '이 브라우저는 폴더 지정을 지원하지 않아 브라우저의 다운로드 폴더에 저장합니다. (Chrome·Edge에서 지원)';
            else if (permission === 'none') status.textContent = '지금은 브라우저의 다운로드 폴더에 저장합니다. 폴더를 고르면 그 폴더에 바로 저장합니다.';
            else if (permission === 'granted') status.textContent = `"${name}" 폴더에 저장합니다. 이 사이트 주소에서만 적용되며, 자동 분류(Native)에는 적용되지 않습니다.`;
            else status.textContent = `⚠️ "${name}" 폴더를 쓰려면 다시 허용해야 합니다. 허용하기 전에는 브라우저의 다운로드 폴더에 저장합니다.`;
            pickBtn.textContent = permission === 'prompt' ? `"${name}" 폴더 다시 허용` : (name ? '다른 폴더 고르기' : '폴더 고르기');
            pickBtn.style.display = supported ? '' : 'none';
            clearBtn.style.display = name ? '' : 'none';
        };
        const bind = (btn, action) => {
            btn.onclick = async () => {
                try {
                    await action();
                } catch (e) {
                    popupWindow.alert('폴더를 지정하지 못했습니다: ' + e.message);
                }
                render();
                EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
            };
        };
        bind(pickBtn, () => ((0,save_folder/* getSaveFolderState */.Z$)().permission === 'prompt' ? (0,save_folder/* allowSaveFolder */.nU)(popupWindow) : (0,save_folder/* pickSaveFolder */.F8)(popupWindow)));
        bind(clearBtn, () => (0,save_folder/* clearSaveFolder */.T2)());
        render();
        (0,save_folder/* refreshSaveFolder */.PV)().then(render);
    }

    // ── [v1.27.0] 중단된 작업 / 합본 세션 패널 ─────────────────────
    bindWorkPanel(popupWindow) {
        const doc = popupWindow.document;
        const panel = doc.getElementById('toki-work-panel');
        // 속도·백그라운드 상태는 진행 탭에, 사용자가 처리할 일은 받기 탭에 표시
        const statusPanel = doc.getElementById('toki-status-panel');
        if (!panel || !statusPanel) return;

        let lastHtml = null;
        const render = (force = false) => {
            if (popupWindow.closed || !this.handlers.getWorkState) return;
            let state;
            try { state = this.handlers.getWorkState(); } catch (e) { return; }
            const esc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
            const cards = [];
            const statusCards = [];

            if (state.hasMyActive || state.antiSleep !== 'off') {
                if (state.antiSleep === 'running') {
                    /* 정상 작동 중이면 따로 알리지 않음 */;
                } else if (state.antiSleep === 'blocked') {
                    cards.push(`<div class="toki-work-card is-warn">백그라운드 유지 모드가 꺼져 있습니다. 브라우저가 자동재생을 막았습니다. <b>작품 페이지(원래 탭)를 한 번 클릭</b>하면 다시 시도합니다. 꺼진 상태에서 탭을 오래 숨기면 수집이 느려질 수 있습니다.</div>`);
                }
            }

            if (state.pacing && state.pacing.waitMs > 0) {
                const sec = Math.ceil(state.pacing.waitMs / 1000);
                const mmss = `${Math.floor(sec / 60)}분 ${sec % 60}초`;
                const label = state.pacing.waitKind === 'rest' ? '잠시 휴식 중' : '사이트 제한 신호로 잠시 쉬는 중';
                cards.push(`<div class="toki-work-card is-warn">
                    <div class="toki-work-title">${label} (${mmss} 남음)</div>
                    <div class="toki-work-meta">${esc(state.pacing.waitReason)} · 현재 속도: ${esc(state.pacing.levelName)}</div>
                    <div class="toki-work-actions"><button class="toki-chip" data-work-action="resume-now">지금 재개</button></div>
                </div>`);
                if (!this._pacingTick) {
                    this._pacingTick = setTimeout(() => { this._pacingTick = null; render(); }, 1000);
                }
            }
            // [v1.27.0] 현재 속도와 바뀐 이유(최근 기록) 표시 + 속도 초기화
            if (state.pacing && (state.hasMyActive || state.pacing.level >= 2 || state.pacing.waitMs > 0)) {
                const fmtTime = (t) => { try { return new Date(t).toLocaleTimeString('ko-KR', { hour12: false }); } catch (e) { return ''; } };
                const hist = (state.pacing.history || []).map(h => {
                    const arrow = h.from && h.to && h.from !== h.to ? ` (${esc(h.from)} → ${esc(h.to)})` : '';
                    const cd = h.cooldownSec ? `, ${h.cooldownSec}초 쉼` : '';
                    return `<div class="toki-work-meta">· ${fmtTime(h.at)} ${esc(h.reason)}${arrow}${cd}</div>`;
                }).join('');
                const slow = state.pacing.level >= 2;
                statusCards.push(`<div class="toki-work-card ${slow ? 'is-warn' : ''}">
                    <div class="toki-work-title">수집 속도: ${esc(state.pacing.levelName)}</div>
                    ${hist ? `<div class="toki-work-meta">최근 속도가 바뀐 이유:</div>${hist}` : ''}
                    <div class="toki-work-actions"><button class="toki-chip" data-work-action="reset-speed">보통으로 되돌리기</button></div>
                </div>`);
            }

            if (state.orphanCount > 0) {
                cards.push(`<div class="toki-work-card is-warn">
                    <div class="toki-work-title">중단된 개별 작업 ${state.orphanCount}화</div>
                    <div class="toki-work-meta">${esc(state.orphanTitles.join(', '))}: 작업하던 탭이 닫히거나 새로고침되어 멈춰 있습니다.</div>
                    <div class="toki-work-actions">
                        <button class="toki-chip" data-work-action="resume-orphans">이 탭에서 이어받기</button>
                        ${state.orphanForeignHosts && state.orphanForeignHosts.length ? `<button class="toki-chip" data-work-action="resume-orphans-here">현재 도메인(${esc(state.currentHost)})으로 바꿔 이어받기</button>` : ''}
                        <button class="toki-chip" data-work-action="discard-orphans">비우기</button>
                    </div>
                </div>`);
            }

            (state.stalledChains || []).forEach(ch => {
                cards.push(`<div class="toki-work-card is-warn">
                    <div class="toki-work-title">순서대로 받기 멈춤: ${esc(ch.title)}</div>
                    <div class="toki-work-meta">${esc(ch.reason)}</div>
                    <div class="toki-work-actions">
                        <button class="toki-chip" data-work-action="resume-chain" data-id="${ch.id}">이어서 받기</button>
                        <button class="toki-chip" data-work-action="finish-chain" data-id="${ch.id}">여기까지로 끝내기</button>
                    </div>
                </div>`);
            });

            state.sessions.forEach(sess => {
                let statusText = '';
                let cls = '';
                const actions = [];
                if (sess.status === 'saving') {
                    statusText = '합본 파일 만드는 중...';
                } else if (sess.isOrphan) {
                    statusText = '중단됨 (작업하던 탭이 닫힘)';
                    cls = 'is-warn';
                    actions.push(`<button class="toki-chip" data-work-action="resume-session" data-id="${sess.id}">${sess.foreignDomain ? `원래 도메인(${esc(sess.originHost)})으로 ` : ''}이어받기</button>`);
                    if (sess.foreignDomain) actions.push(`<button class="toki-chip" data-work-action="resume-session-here" data-id="${sess.id}" data-host="${esc(sess.originHost)}">현재 도메인(${esc(state.currentHost)})으로 바꿔 이어받기</button>`);
                } else if (sess.isOtherTab) {
                    statusText = '다른 탭에서 수집 중';
                    // 원래 탭이 캡차 등으로 멈춘 채 열려 있을 때: 이 탭으로 가져와 이어받기 (확인창으로 중복 위험 안내)
                    actions.push(`<button class="toki-chip" data-work-action="resume-session" data-takeover="1" data-id="${sess.id}">이 탭으로 가져와 이어받기</button>`);
                    if (sess.foreignDomain) actions.push(`<button class="toki-chip" data-work-action="resume-session-here" data-takeover="1" data-id="${sess.id}" data-host="${esc(sess.originHost)}">현재 도메인(${esc(state.currentHost)})으로 바꿔 이어받기</button>`);
                } else if (sess.status === 'attention') {
                    statusText = sess.stoppedByUser ? '사용자가 중단함' : `${sess.failed}화 실패`;
                    cls = 'is-warn';
                    actions.push(`<button class="toki-chip" data-work-action="resume-session" data-id="${sess.id}">${sess.stoppedByUser ? '이어서 받기' : '실패 회차 재시도'}</button>`);
                    if (sess.foreignDomain) actions.push(`<button class="toki-chip" data-work-action="resume-session-here" data-id="${sess.id}" data-host="${esc(sess.originHost)}">현재 도메인(${esc(state.currentHost)})으로 바꿔 이어받기</button>`);
                } else {
                    statusText = `수집 중 (대기·진행 ${sess.active}화)`;
                }
                if (sess.stored > 0 && sess.status !== 'saving' && !sess.isOtherTab) {
                    actions.push(`<button class="toki-chip" data-work-action="save-session" data-id="${sess.id}">지금 합본 저장${sess.stored < sess.total ? ` (${sess.stored}화만)` : ''}</button>`);
                }
                if (sess.status !== 'saving' && !sess.isOtherTab) {
                    actions.push(`<button class="toki-chip" data-work-action="discard-session" data-id="${sess.id}">폐기</button>`);
                }
                const originNote = (!sess.sameOrigin && sess.kind === 'zipOfFiles')
                    ? '<div class="toki-work-meta">ℹ️ 다른 도메인에서 시작한 작업입니다. 만화 회차 데이터는 도메인별로 보관되어, 이어받으면 이 도메인에서 일부 회차를 다시 받을 수 있습니다.</div>'
                    : '';
                const chainNote = sess.chainStatus
                    ? `<div class="toki-work-meta">순서대로 받기: ${sess.chainStatus === 'running' ? '다음화를 따라가는 중' : esc(sess.chainReason || '종료')}</div>`
                    : '';
                cards.push(`<div class="toki-work-card ${cls}">
                    <div class="toki-work-title">합본: ${esc(sess.title)} <span class="toki-work-meta">(${sess.format})</span></div>
                    <div class="toki-work-meta">${statusText} · 보관 ${sess.stored}/${sess.total}화</div>
                    ${chainNote}
                    <div class="toki-work-bar"><div style="width:${sess.percent}%"></div></div>
                    ${originNote}
                    ${actions.length ? `<div class="toki-work-actions">${actions.join('')}</div>` : ''}
                </div>`);
            });

            if (state.saveFolder && state.saveFolder.name && state.saveFolder.permission !== 'granted') {
                cards.push(`<div class="toki-work-card is-warn">
                    <div class="toki-work-title">저장 폴더 "${esc(state.saveFolder.name)}" 권한이 풀렸습니다</div>
                    <div class="toki-work-meta">다시 허용하기 전에는 브라우저의 다운로드 폴더에 저장합니다.</div>
                    ${state.saveFolder.permission === 'prompt' ? '<div class="toki-work-actions"><button class="toki-chip" data-work-action="allow-folder">다시 허용</button></div>' : ''}
                </div>`);
            }

            if (state.waitlist && state.waitlist.length > 0) {
                const rows = state.waitlist.map((w, i) => `<div class="toki-work-meta toki-waitlist-row">
                        <span>${i + 1}. ${esc(w.title)} (${w.startNum}화~${w.endNum !== null ? `${w.endNum}화` : '끝'})</span>
                        ${i > 0 ? `<button class="toki-chip" data-work-action="waitlist-up" data-id="${w.id}" title="위로">↑</button>` : ''}
                        <button class="toki-chip" data-work-action="waitlist-remove" data-id="${w.id}">빼기</button>
                    </div>`).join('');
                const busy = state.waitlistStatus === 'busy';
                const note = busy ? '지금 받는 작품이 끝나면 순서대로 시작합니다.'
                    : (state.waitlistStatus === 'blocked' ? '앞 작품이 끝까지 받아지지 않아 기다리고 있습니다.'
                        : (state.waitlistArmed ? '곧 다음 작품을 시작합니다.' : '아직 시작하지 않았습니다.'));
                cards.push(`<div class="toki-work-card">
                    <div class="toki-work-title">대기리스트 ${state.waitlist.length}개</div>
                    <div class="toki-work-meta">${note}</div>
                    ${rows}
                    ${busy ? '' : '<div class="toki-work-actions"><button class="toki-chip" data-work-action="waitlist-start">다음 작품 시작</button></div>'}
                </div>`);
            }

            // [v1.27.0] 내용이 그대로면 다시 그리지 않음 (버튼을 누르는 순간 새로 그려져 클릭이 씹히는 것도 방지)
            const html = cards.join('');
            const statusHtml = statusCards.join('');
            if (!force && html + statusHtml === lastHtml) return;
            lastHtml = html + statusHtml;
            panel.innerHTML = html;
            panel.style.display = cards.length ? 'flex' : 'none';
            statusPanel.innerHTML = statusHtml;
            statusPanel.style.display = statusCards.length ? 'flex' : 'none';
        };

        panel.onclick = statusPanel.onclick = async (e) => {
            const btn = e.target.closest('[data-work-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-work-action');
            const id = btn.getAttribute('data-id');
            if (btn.getAttribute('data-takeover') === '1') {
                const takeOk = popupWindow.confirm('이 작업은 다른 탭이 맡고 있습니다.\n원래 탭에서 아직 받고 있다면 같은 회차를 두 번 받을 수 있으니, 원래 탭의 수집 창을 닫거나 원래 탭을 닫은 뒤 진행하는 것을 권합니다.\n\n이 탭으로 가져올까요?');
                if (!takeOk) return;
            }
            btn.disabled = true;
            try {
                if (action === 'waitlist-start') {
                    await this.handlers.startWaitlist();
                } else if (action === 'waitlist-remove') {
                    this.handlers.removeFromWaitlist(id);
                } else if (action === 'waitlist-up') {
                    this.handlers.moveUpInWaitlist(id);
                } else if (action === 'allow-folder') {
                    await (0,save_folder/* allowSaveFolder */.nU)(popupWindow);
                } else if (action === 'resume-now' && this.handlers.resumeNow) {
                    this.handlers.resumeNow();
                } else if (action === 'reset-speed' && this.handlers.resetSpeed) {
                    if (popupWindow.confirm('자동 속도를 "보통"으로 되돌리고 쉬는 시간도 해제할까요?\n(사이트가 계속 제한하면 다시 자동으로 느려집니다)')) this.handlers.resetSpeed();
                } else if (action === 'resume-orphans' && this.handlers.resumeWork) {
                    await this.handlers.resumeWork();
                } else if (action === 'discard-orphans' && this.handlers.discardOrphans) {
                    if (popupWindow.confirm('중단된 개별 작업을 대기열에서 지우시겠습니까?')) this.handlers.discardOrphans();
                } else if (action === 'resume-session' && this.handlers.resumeWork) {
                    await this.handlers.resumeWork(id);
                } else if (action === 'resume-chain' && this.handlers.resumeWork) {
                    await this.handlers.resumeWork(null, { chainId: id });
                } else if (action === 'finish-chain' && this.handlers.finishChain) {
                    if (popupWindow.confirm('순서대로 받기를 여기까지로 끝낼까요?')) this.handlers.finishChain(id);
                } else if ((action === 'resume-session-here' || action === 'resume-orphans-here') && this.handlers.resumeWork) {
                    const fromHost = btn.getAttribute('data-host') || '원래 도메인';
                    const here = popupWindow.opener && popupWindow.opener.location ? popupWindow.opener.location.hostname : '현재 도메인';
                    const ok = popupWindow.confirm(`남은 회차 주소의 도메인을 바꿔서 이어받습니다.\n\n${fromHost} → ${here}\n\n주소 뒷부분(작품·회차 번호)은 그대로 두고 도메인만 바꿉니다. 두 사이트의 회차 주소 구조가 같아야 정상적으로 받아집니다.\n(만화 합본은 이전 도메인에 보관된 회차를 이 도메인에서 읽을 수 없어 다시 받을 수 있습니다.)\n\n진행할까요?`);
                    if (ok) await this.handlers.resumeWork(action === 'resume-session-here' ? id : null, { forceOrigin: true });
                } else if (action === 'save-session' && this.handlers.saveMergeNow) {
                    if (popupWindow.confirm('지금까지 보관된 회차만으로 합본 파일을 저장하시겠습니까?\n(빠진 회차는 별도 리포트로 저장되며, 저장 후 이 합본 작업은 정리됩니다)')) {
                        await this.handlers.saveMergeNow(id);
                    }
                } else if (action === 'discard-session' && this.handlers.discardMerge) {
                    if (popupWindow.confirm('이 합본 작업과 보관된 회차 데이터를 모두 삭제하시겠습니까?')) await this.handlers.discardMerge(id);
                }
            } catch (err) {
                popupWindow.alert('작업 실패: ' + err.message);
            } finally {
                render(true); // 누른 버튼이 비활성화되어 있으므로 반드시 새로 그림
            }
        };

        if (this._workPanelUnsub) this._workPanelUnsub();
        let pending = null;
        this._workPanelUnsub = EventBus/* EventBus */.l.on(EventBus/* EVT */.c.UPDATE_PROGRESS, () => {
            if (pending) return;
            pending = setTimeout(() => { pending = null; render(); }, 300);
        });
        render();
    }

    show() {
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.OPEN_DASHBOARD);
    }

    close() {
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.CLOSE_DASHBOARD);
    }

    toggle() {
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.TOGGLE_DASHBOARD);
    }

    updateNativeHelper(doc, policy) {
        const helper = doc.getElementById('toki-native-helper');
        if (helper) {
            if (policy === 'native') {
                helper.classList.remove('toki-hidden');
            } else {
                helper.classList.add('toki-hidden');
            }
        }
    }

    static getInstance() {
        if (!MenuModal.instance) {
            new MenuModal();
        }
        return MenuModal.instance;
    }
}

;// ./src/core/ui/ui.css
var ui_namespaceObject = ":root {\n    --toki-primary: #2563eb;\n    --toki-primary-dark: #1d4ed8;\n    --toki-accent: #facc15;\n    --toki-bg: rgba(248, 250, 252, 0.9);\n    --toki-text: #1e293b;\n    --toki-text-muted: #64748b;\n    --toki-border: rgba(255, 255, 255, 0.6);\n    --toki-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);\n    --toki-font: 'Inter', -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif;\n}\n\n/* LogBox Styles */\n#toki-logbox {\n    position: fixed;\n    bottom: 100px;\n    right: 30px;\n    width: 480px;\n    height: auto;\n    min-height: 250px;\n    max-height: 500px;\n    background: var(--toki-bg);\n    color: var(--toki-text);\n    font-family: 'Cascadia Code', Consolas, monospace;\n    font-size: 12px;\n    border: 1px solid var(--toki-border);\n    border-radius: 16px;\n    z-index: 9999;\n    display: none;\n    flex-direction: column;\n    box-shadow: var(--toki-shadow);\n    backdrop-filter: blur(20px);\n    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);\n}\n\n/* Modal Styles */\n.toki-modal-overlay {\n    position: fixed;\n    top: 0;\n    left: 0;\n    width: 100%;\n    height: 100%;\n    background: rgba(15, 23, 42, 0.2);\n    backdrop-filter: blur(12px);\n    z-index: 9999;\n    display: flex;\n    justify-content: center;\n    align-items: center;\n    opacity: 0;\n    animation: tokiFadeIn 0.3s cubic-bezier(0.4, 0, 0.2, 1) forwards;\n}\n\n.toki-modal {\n    width: 520px;\n    max-width: 95%;\n    background: var(--toki-bg);\n    border: 1px solid var(--toki-border);\n    border-radius: 28px;\n    box-shadow: var(--toki-shadow);\n    overflow: hidden;\n    display: flex;\n    flex-direction: column;\n    transform: translateY(30px) scale(0.95);\n    animation: tokiSlideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;\n    backdrop-filter: blur(30px);\n    color: var(--toki-text);\n    font-family: var(--toki-font);\n}\n\n.toki-modal-header {\n    padding: 24px 32px;\n    background: rgba(255, 255, 255, 0.4);\n    border-bottom: 1px solid rgba(0, 0, 0, 0.05);\n    display: flex;\n    justify-content: space-between;\n    align-items: center;\n}\n\n.toki-modal-title {\n    font-size: 24px;\n    font-weight: 800;\n    color: #0f172a;\n    display: flex;\n    align-items: center;\n    gap: 12px;\n    letter-spacing: -0.03em;\n}\n\n.toki-modal-close {\n    background: rgba(0, 0, 0, 0.05);\n    border: none;\n    color: var(--toki-text-muted);\n    width: 36px;\n    height: 36px;\n    border-radius: 50%;\n    cursor: pointer;\n    display: flex;\n    align-items: center;\n    justify-content: center;\n    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);\n    font-size: 20px;\n}\n\n.toki-modal-close:hover {\n    background: #ef4444;\n    color: #fff;\n    transform: rotate(90deg);\n}\n\n/* Tabs */\n.toki-tabs {\n    display: flex;\n    background: rgba(255, 255, 255, 0.3);\n    padding: 8px;\n    gap: 6px;\n    border-bottom: 1px solid rgba(0, 0, 0, 0.05);\n}\n\n.toki-tab-btn {\n    flex: 1;\n    padding: 12px;\n    background: none;\n    border: none;\n    color: var(--toki-text-muted);\n    font-size: 14px;\n    font-weight: 700;\n    cursor: pointer;\n    transition: all 0.3s;\n    border-radius: 14px;\n    display: flex;\n    justify-content: center;\n    align-items: center;\n    gap: 8px;\n}\n\n.toki-tab-btn:hover {\n    color: var(--toki-text);\n    background: rgba(255, 255, 255, 0.6);\n}\n\n.toki-tab-btn.active {\n    background: #fff;\n    color: var(--toki-primary);\n    box-shadow: 0 4px 12px rgba(37, 99, 235, 0.15);\n}\n\n.toki-tab-content {\n    display: none;\n    padding: 32px;\n    animation: tokiTabFadeIn 0.4s ease-out;\n}\n\n.toki-tab-content.active { display: block; }\n\n/* Components */\n\n.toki-label {\n    display: block;\n    font-size: 13px;\n    font-weight: 700;\n    color: var(--toki-text-muted);\n    margin-bottom: 8px;\n    margin-left: 4px;\n}\n\n.toki-input, .toki-select {\n    box-sizing: border-box;\n    width: 100%;\n    padding: 14px 18px;\n    background: rgba(255, 255, 255, 0.8);\n    border: 1px solid rgba(0, 0, 0, 0.08);\n    border-radius: 16px;\n    color: var(--toki-text) !important;\n    font-size: 15px;\n    font-weight: 600;\n    appearance: none;\n    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);\n    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.02);\n}\n\n.toki-input:hover, .toki-select:hover {\n    border-color: var(--toki-primary);\n    background-color: #fff;\n    box-shadow: 0 4px 12px rgba(37, 99, 235, 0.08);\n}\n\n.toki-input:focus, .toki-select:focus {\n    outline: none;\n    border-color: var(--toki-primary);\n    box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.1);\n    background-color: #fff;\n}\n\n.toki-select {\n    cursor: pointer;\n    background-image: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%2364748b'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'%3E%3C/path%3E%3C/svg%3E\");\n    background-repeat: no-repeat;\n    background-position: right 16px center;\n    background-size: 16px;\n}\n\n.toki-btn-action {\n    width: 100%;\n    height: 56px;\n    background: var(--toki-primary);\n    color: #fff !important;\n    border: none;\n    border-radius: 18px;\n    font-size: 16px;\n    font-weight: 700;\n    cursor: pointer;\n    display: flex;\n    align-items: center;\n    justify-content: center;\n    gap: 12px;\n    transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);\n    box-shadow: 0 8px 15px rgba(37, 99, 235, 0.2);\n}\n\n.toki-btn-action:hover {\n    transform: translateY(-3px);\n    box-shadow: 0 12px 20px rgba(37, 99, 235, 0.35);\n    filter: brightness(1.05);\n}\n\n/* FAB */\n\n\n\n.toki-btn-rule {\n    background: transparent;\n    border: 1px solid #ddd;\n    padding: 6px 12px;\n    border-radius: 8px;\n    font-size: 12px;\n    cursor: pointer;\n    transition: all 0.2s;\n}\n\n.toki-btn-rule:hover {\n    background: #f8fafc;\n    border-color: #94a3b8;\n}\n\n/* Animations */\n@keyframes tokiFadeIn {\n    from { opacity: 0; }\n    to { opacity: 1; }\n}\n\n@keyframes tokiTabFadeIn {\n    from { opacity: 0; transform: translateX(10px); }\n    to { opacity: 1; transform: translateX(0); }\n}\n\n@keyframes tokiSlideUp {\n    from { opacity: 0; transform: translateY(30px) scale(0.95); }\n    to { opacity: 1; transform: translateY(0) scale(1); }\n}\n\n/* 1-Column Form Grid */\n.toki-form-grid {\n    display: grid;\n    grid-template-columns: 1fr;\n    gap: 14px;\n}\n\n/* Utility Shortcuts */\n.toki-flex-between { display: flex; justify-content: space-between; align-items: center; }\n.toki-mb-10 { margin-bottom: 10px !important; }\n.toki-flex-1 { flex: 1; }\n.toki-flex-row-8 { display: flex; gap: 8px; align-items: center; }\n\n/* Text Utilities */\n.toki-text-xs { font-size: 11px; color: #94a3b8; }\n.toki-text-success { color: #4ade80 !important; }\n.toki-text-danger { color: #ff5555 !important; }\n\n/* Specialized Components */\n\n.toki-btn-lavender { background: #6a5acd !important; font-weight: bold !important; }\n.toki-hidden { display: none !important; }\n\n/* Helper Boxes */\n.toki-helper-box-blue {\n    margin: -10px 0 20px 0; padding: 14px; \n    background: rgba(37, 99, 235, 0.05); border: 1px solid rgba(37, 99, 235, 0.1); \n    border-radius: 18px;\n}\n\n/* Component: Small Button (e.g., Test Native) */\n.toki-btn-sm { height: 36px !important; font-size: 12px !important; border-radius: 12px !important; }\n\n/* Visibility Toggles */\n.toki-hidden { display: none !important; }\n\n/* Status Badges & Indicators */\n.toki-badge {\n    margin-left: 5px;\n    font-size: 12px;\n    vertical-align: middle;\n}\n\n/* --- Multi-Queue Progress Monitor Panel (v1.21.0) --- */\n#toki-logbox-progress {\n    padding: 14px 18px;\n    background: rgba(255, 255, 255, 0.25);\n    border-bottom: 1px solid rgba(0, 0, 0, 0.05);\n    backdrop-filter: blur(10px);\n    display: flex;\n    flex-direction: column;\n    gap: 8px;\n}\n\n.toki-progress-bar-paused {\n    background: linear-gradient(90deg, #9ca3af 0%, #6b7280 50%, #4b5563 100%) !important;\n    box-shadow: 0 1px 3px rgba(107, 114, 128, 0.4) !important;\n    animation: tokiPulsePaused 2s infinite ease-in-out;\n}\n\n@keyframes tokiPulsePaused {\n    0%, 100% { opacity: 1; }\n    50% { opacity: 0.65; }\n}\n\n.toki-empty-queue-msg {\n    display: flex;\n    flex-direction: column;\n    align-items: center;\n    justify-content: center;\n    padding: 24px 16px;\n    background: rgba(255, 255, 255, 0.04);\n    border: 1px dashed rgba(0, 0, 0, 0.08);\n    border-radius: 12px;\n    text-align: center;\n    gap: 6px;\n    margin: 8px 0;\n    backdrop-filter: blur(5px);\n}\n\n.toki-empty-queue-msg span {\n    font-size: 13px;\n    font-weight: 700;\n    color: var(--toki-primary, #6366f1);\n    opacity: 0.85;\n}\n\n.toki-empty-queue-msg p {\n    font-size: 11px;\n    color: #4b5563;\n    opacity: 0.75;\n    margin: 0;\n    line-height: 1.4;\n}\n\n#toki-progress-workers-list {\n    display: flex;\n    flex-direction: column;\n    gap: 8px;\n    margin-top: 6px;\n    max-height: 160px;\n    overflow-y: auto;\n    padding-right: 4px;\n}\n\n/* Custom Scrollbar for Workers List */\n#toki-progress-workers-list::-webkit-scrollbar {\n    width: 4px;\n}\n#toki-progress-workers-list::-webkit-scrollbar-track {\n    background: transparent;\n}\n#toki-progress-workers-list::-webkit-scrollbar-thumb {\n    background: rgba(0, 0, 0, 0.1);\n    border-radius: 999px;\n}\n\n.toki-worker-progress-item {\n    background: rgba(255, 255, 255, 0.35);\n    border: 1px solid rgba(255, 255, 255, 0.5);\n    border-radius: 10px;\n    padding: 8px 12px;\n    display: flex;\n    flex-direction: column;\n    gap: 6px;\n    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.02);\n    transition: all 0.2s ease;\n}\n\n.toki-worker-progress-item:hover {\n    background: rgba(255, 255, 255, 0.55);\n    border-color: rgba(37, 99, 235, 0.15);\n    transform: translateY(-1px);\n    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.04);\n}\n\n.toki-worker-stage {\n    font-size: 11px;\n    font-weight: 700;\n    color: var(--toki-text-muted);\n    display: flex;\n    justify-content: space-between;\n    align-items: center;\n}\n\n.toki-worker-bar-fill {\n    height: 100%;\n    background: linear-gradient(90deg, #10b981 0%, #34d399 100%);\n    border-radius: 999px;\n    transition: width 0.3s cubic-bezier(0.16, 1, 0.3, 1);\n}\n\n/* --- 📋 Realtime Queue List & Badges (v1.21.0) --- */\n#toki-progress-queue-section {\n    margin-top: 10px;\n    border-top: 1px solid rgba(0, 0, 0, 0.06);\n    padding-top: 8px;\n    display: flex;\n    flex-direction: column;\n    gap: 6px;\n}\n\n#toki-progress-queue-list {\n    display: flex;\n    flex-direction: column;\n    gap: 4px;\n    max-height: 120px;\n    overflow-y: auto;\n    padding-right: 2px;\n}\n\n#toki-progress-queue-list::-webkit-scrollbar {\n    width: 4px;\n}\n#toki-progress-queue-list::-webkit-scrollbar-track {\n    background: transparent;\n}\n#toki-progress-queue-list::-webkit-scrollbar-thumb {\n    background: rgba(0, 0, 0, 0.08);\n    border-radius: 999px;\n}\n\n.toki-queue-list-item {\n    display: flex;\n    justify-content: space-between;\n    align-items: center;\n    padding: 5px 8px;\n    background: rgba(255, 255, 255, 0.25);\n    border: 1px solid rgba(255, 255, 255, 0.4);\n    border-radius: 6px;\n    font-size: 11px;\n    transition: all 0.2s ease;\n}\n\n.toki-queue-list-item:hover {\n    background: rgba(255, 255, 255, 0.45);\n    transform: translateX(1px);\n}\n\n.toki-queue-item-meta {\n    display: flex;\n    align-items: center;\n    gap: 8px;\n    flex: 1;\n    min-width: 0;\n}\n\n.toki-queue-item-title {\n    color: var(--toki-text);\n    font-weight: 500;\n    white-space: nowrap;\n    overflow: hidden;\n    text-overflow: ellipsis;\n}\n\n.toki-queue-item-delete {\n    font-size: 10px;\n    cursor: pointer;\n    opacity: 0.6;\n    transition: all 0.15s ease;\n    padding: 2px;\n}\n\n.toki-queue-item-delete:hover {\n    opacity: 1;\n    transform: scale(1.2);\n}\n\n/* 세련된 HSL 상태 배지 */\n.toki-badge {\n    padding: 2px 6px;\n    border-radius: 4px;\n    font-size: 9px;\n    font-weight: 700;\n    white-space: nowrap;\n    text-transform: uppercase;\n}\n\n/* 대기 (🟡 HSL Tailored Yellow) */\n.toki-badge-pending {\n    background: hsl(45, 93%, 94%);\n    color: hsl(45, 90%, 35%);\n    border: 1px solid hsl(45, 93%, 85%);\n}\n\n/* 진행 (🟢 HSL Tailored Emerald) */\n.toki-badge-processing {\n    background: hsl(150, 84%, 93%);\n    color: hsl(150, 84%, 25%);\n    border: 1px solid hsl(150, 84%, 82%);\n}\n\n/* 완료 (🔵 HSL Tailored Sapphire) */\n.toki-badge-completed {\n    background: hsl(220, 95%, 94%);\n    color: hsl(220, 90%, 40%);\n    border: 1px solid hsl(220, 95%, 86%);\n}\n\n/* 실패 (🔴 HSL Tailored Ruby) */\n.toki-badge-failed {\n    background: hsl(0, 93%, 94%);\n    color: hsl(0, 90%, 45%);\n    border: 1px solid hsl(0, 93%, 86%);\n}\n\n/* --- FormRuleEditor: Hybrid Two-Track Parser GUI (v1.21.0) --- */\n.toki-form-editor-modal {\n    width: min(95vw, 1200px) !important;\n    max-height: min(85vh, 700px) !important;\n    border-radius: 24px !important;\n}\n\n.toki-form-editor-container {\n    display: flex !important;\n    flex-direction: row !important;\n    flex-wrap: nowrap !important;\n    flex: 1;\n    overflow: auto !important;\n    gap: 20px;\n    padding: 20px;\n    background: rgba(255, 255, 255, 0.15);\n}\n\n.toki-form-editor-left {\n    flex: 1.2 !important;\n    min-width: 550px !important;\n    overflow-y: auto;\n    display: flex;\n    flex-direction: column;\n    gap: 16px;\n    padding-right: 8px;\n}\n\n.toki-form-editor-left::-webkit-scrollbar {\n    width: 6px;\n}\n.toki-form-editor-left::-webkit-scrollbar-track {\n    background: transparent;\n}\n.toki-form-editor-left::-webkit-scrollbar-thumb {\n    background: rgba(0, 0, 0, 0.08);\n    border-radius: 999px;\n}\n\n.toki-form-editor-right {\n    flex: 1 !important;\n    min-width: 450px !important;\n    display: flex;\n    flex-direction: column;\n    gap: 16px;\n    background: rgba(255, 255, 255, 0.4);\n    padding: 20px;\n    border-radius: 18px;\n    border: 1px solid rgba(255, 255, 255, 0.5);\n    overflow: hidden;\n}\n\n.toki-form-card {\n    background: rgba(255, 255, 255, 0.45);\n    border: 1px solid rgba(0, 0, 0, 0.04);\n    border-radius: 16px;\n    padding: 16px 20px;\n    display: flex;\n    flex-direction: column;\n    gap: 12px;\n    box-shadow: 0 4px 15px rgba(0, 0, 0, 0.01);\n    transition: all 0.2s ease;\n}\n\n.toki-form-card:hover {\n    background: rgba(255, 255, 255, 0.65);\n    border-color: rgba(37, 99, 235, 0.1);\n    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.02);\n}\n\n.toki-form-card-title {\n    font-size: 13px;\n    font-weight: 800;\n    color: var(--toki-primary);\n    text-transform: uppercase;\n    letter-spacing: 0.02em;\n    display: flex;\n    justify-content: space-between;\n    align-items: center;\n    border-bottom: 1px solid rgba(0, 0, 0, 0.03);\n    padding-bottom: 8px;\n}\n\n.toki-form-row {\n    display: flex;\n    flex-direction: column;\n    gap: 6px;\n}\n\n.toki-form-row-header {\n    display: flex;\n    justify-content: space-between;\n    align-items: center;\n}\n\n.toki-form-row-label {\n    font-size: 12px;\n    font-weight: 700;\n    color: var(--toki-text-muted);\n}\n\n.toki-input-compact {\n    width: 100%;\n    box-sizing: border-box;\n    min-width: 0;\n    padding: 10px 14px;\n    background: rgba(255, 255, 255, 0.7);\n    border: 1px solid rgba(0, 0, 0, 0.06);\n    border-radius: 10px;\n    font-size: 13px;\n    font-family: inherit;\n    transition: all 0.2s ease;\n}\n\n.toki-input-compact:focus {\n    outline: none;\n    border-color: var(--toki-primary);\n    background: #fff;\n    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.08);\n}\n\n.toki-badge-match {\n    font-size: 10px;\n    font-weight: 800;\n    padding: 2px 6px;\n    border-radius: 6px;\n    transition: all 0.2s ease;\n}\n\n.toki-badge-match.ok {\n    background: rgba(16, 185, 129, 0.1);\n    color: #10b981;\n}\n\n.toki-badge-match.zero {\n    background: rgba(245, 158, 11, 0.1);\n    color: #f59e0b;\n}\n\n.toki-badge-match.error {\n    background: rgba(239, 68, 68, 0.1);\n    color: #ef4444;\n}\n\n.toki-form-dropper-btn {\n    cursor: pointer;\n    font-size: 14px;\n    transition: transform 0.2s;\n    user-select: none;\n}\n.toki-form-dropper-btn:hover {\n    transform: scale(1.2);\n}\n\n.toki-form-verify-btn {\n    cursor: pointer;\n    font-size: 14px;\n    transition: transform 0.2s;\n    user-select: none;\n}\n.toki-form-verify-btn:hover {\n    transform: scale(1.2);\n}\n\n.toki-form-verify-result {\n    font-size: 11px;\n    font-weight: 600;\n    margin-top: 4px;\n    padding: 6px 10px;\n    border-radius: 8px;\n    line-height: 1.4;\n    word-break: break-all;\n}\n.toki-form-verify-result.success {\n    background: rgba(16, 185, 129, 0.08);\n    color: #10b981;\n    border: 1px solid rgba(16, 185, 129, 0.15);\n}\n.toki-form-verify-result.error {\n    background: rgba(239, 68, 68, 0.08);\n    color: #ef4444;\n    border: 1px solid rgba(239, 68, 68, 0.15);\n}\n\n/* --- 📱 Compact Responsive LogBox for Popups & Small Screens (v1.21.0 추가) --- */\n@media (max-width: 500px) {\n    #toki-logbox {\n        width: 100% !important;\n        height: 100% !important;\n        max-height: 100% !important;\n        bottom: 0 !important;\n        right: 0 !important;\n        left: 0 !important;\n        top: 0 !important;\n        border-radius: 0 !important;\n        border: none !important;\n        box-shadow: none !important;\n    }\n    /* 팝업에서는 전체 화면을 채우므로 드래그 헤더 무효화 및 모바일 친화형 축소 */\n    /* 팝업 내 불필요한 컨트롤 및 큐 진행률 카드 영역 강제 은닉 (사용자 피드백 반영) */\n    #toki-logbox-progress {\n        display: none !important;\n    }\n}\n\n\n\n\n/* --- Dashboard Popup Specific Layout --- */\n#toki-dashboard-popup {\n    display: flex;\n    flex-direction: column;\n    width: 100vw;\n    height: 100vh;\n    margin: 0;\n    background: var(--toki-bg);\n    border: none;\n    border-radius: 0;\n    box-shadow: none;\n    overflow: hidden;\n}\n\n/* --- 🧬 DOM Inspector Panel (v2 — DevTools Style) --- */\n.toki-inspector-mount {\n    flex: 1;\n    display: flex;\n    flex-direction: column;\n    overflow: hidden;\n    min-height: 0;\n    border-radius: 12px;\n}\n\n.di-panel {\n    flex: 1;\n    display: flex;\n    flex-direction: column;\n    background: #1e1e2e;\n    overflow: hidden;\n    font-family: 'Cascadia Code', 'JetBrains Mono', Consolas, monospace;\n    font-size: 12px;\n    line-height: 1.6;\n    color: #cdd6f4;\n}\n\n/* ── Toolbar ── */\n.di-toolbar {\n    display: flex;\n    justify-content: space-between;\n    align-items: center;\n    padding: 7px 14px;\n    background: #181825;\n    border-bottom: 1px solid #313244;\n    flex-shrink: 0;\n}\n\n.di-title {\n    font-weight: 700;\n    font-size: 12px;\n    color: #cba6f7;\n    letter-spacing: -0.01em;\n}\n\n.di-toolbar-right {\n    display: flex;\n    align-items: center;\n    gap: 10px;\n}\n\n.di-count {\n    font-size: 10px;\n    color: #585b70;\n}\n\n.di-refresh {\n    background: #313244;\n    border: none;\n    border-radius: 5px;\n    color: #6c7086;\n    cursor: pointer;\n    padding: 1px 7px;\n    font-size: 14px;\n    line-height: 1.5;\n    transition: all 0.15s;\n}\n\n.di-refresh:hover {\n    background: #45475a;\n    color: #cdd6f4;\n}\n\n/* ── Filter ── */\n.di-filter-bar {\n    padding: 5px 14px;\n    background: #181825;\n    border-bottom: 1px solid #313244;\n    flex-shrink: 0;\n}\n\n.di-filter {\n    width: 100%;\n    box-sizing: border-box;\n    background: #313244;\n    border: 1px solid #45475a;\n    border-radius: 5px;\n    padding: 4px 9px;\n    font-size: 11px;\n    color: #cdd6f4;\n    font-family: inherit;\n    outline: none;\n}\n\n.di-filter::placeholder { color: #585b70; }\n.di-filter:focus { border-color: #cba6f7; }\n\n/* ── Tree area ── */\n.di-tree-wrap {\n    flex: 1;\n    overflow-y: auto;\n    overflow-x: auto;\n    min-height: 0;\n    background: #1e1e2e;\n}\n\n.di-tree-wrap::-webkit-scrollbar { width: 4px; height: 4px; }\n.di-tree-wrap::-webkit-scrollbar-track { background: transparent; }\n.di-tree-wrap::-webkit-scrollbar-thumb { background: #45475a; border-radius: 999px; }\n\n.di-tree {\n    padding: 2px 0;\n}\n\n/* ── Tree lines ── */\n.di-line {\n    padding: 0 14px 0 0;\n    cursor: pointer;\n    white-space: nowrap;\n    font-size: 11px;\n    line-height: 22px;\n    user-select: none;\n    border-left: 2px solid transparent;\n}\n\n.di-line:hover {\n    background: rgba(203, 166, 247, 0.06);\n}\n\n.di-line.di-selected {\n    background: rgba(203, 166, 247, 0.12);\n    border-left-color: #cba6f7;\n}\n\n.di-line.di-dimmed { opacity: 0.35; }\n\n.di-arrow {\n    display: inline-block;\n    width: 13px;\n    text-align: center;\n    color: #6c7086;\n    font-size: 8px;\n    cursor: pointer;\n    flex-shrink: 0;\n    user-select: none;\n    margin-right: 1px;\n}\n\n.di-arrow:hover { color: #cdd6f4; }\n\n/* Children */\n.di-children { display: block; }\n.di-children.di-collapsed { display: none; }\n\n/* ── Syntax colors ── */\n.di-tag    { color: #89b4fa; }\n.di-id     { color: #f9e2af; }\n.di-class  { color: #a6e3a1; }\n.di-attr   { color: #fab387; }\n.di-text   { color: #cba6f7; }\n\n/* ── Detail panel ── */\n.di-detail {\n    flex-shrink: 0;\n    border-top: 1px solid #313244;\n    background: #181825;\n    max-height: 220px;\n    overflow-y: auto;\n}\n\n.di-detail-header {\n    padding: 6px 14px;\n    font-size: 10px;\n    font-weight: 700;\n    color: #585b70;\n    text-transform: uppercase;\n    letter-spacing: 0.04em;\n    background: rgba(255,255,255,0.02);\n    border-bottom: 1px solid #313244;\n    position: sticky;\n    top: 0;\n}\n\n.di-detail-body {\n    padding: 8px 14px 10px;\n}\n\n.di-detail-placeholder {\n    color: #585b70;\n    font-size: 11px;\n    font-style: italic;\n}\n\n.di-detail-grid {\n    display: grid;\n    grid-template-columns: 52px 1fr;\n    gap: 2px 8px;\n    font-size: 11px;\n}\n\n.di-detail-label {\n    color: #585b70;\n    font-weight: 600;\n    text-align: right;\n    line-height: 20px;\n}\n\n.di-detail-val {\n    color: #cdd6f4;\n    word-break: break-all;\n    line-height: 20px;\n}\n\n.di-detail-text {\n    max-height: 38px;\n    overflow: hidden;\n    text-overflow: ellipsis;\n}\n\n.di-detail-selector {\n    margin-top: 8px;\n    padding-top: 6px;\n    border-top: 1px solid #313244;\n}\n\n.di-selector-row {\n    display: flex;\n    gap: 5px;\n    align-items: center;\n    margin-top: 4px;\n}\n\n.di-selector-actions {\n    display: flex;\n    gap: 4px;\n    flex-shrink: 0;\n}\n\n.di-selector-code {\n    flex: 1;\n    min-width: 0;\n    background: #11111b;\n    border: 1px solid #313244;\n    border-radius: 5px;\n    padding: 5px 9px;\n    font-size: 11px;\n    color: #f5c2e7;\n    overflow-x: auto;\n    white-space: nowrap;\n}\n\n.di-btn-copy,\n.di-btn-apply {\n    border: none;\n    border-radius: 5px;\n    padding: 5px 10px;\n    font-size: 12px;\n    cursor: pointer;\n    transition: all 0.12s;\n    flex-shrink: 0;\n    font-family: inherit;\n    font-weight: 600;\n}\n\n.di-btn-copy {\n    background: #313244;\n    color: #a6adc8;\n}\n\n.di-btn-copy:hover {\n    background: #45475a;\n    color: #cdd6f4;\n}\n\n.di-btn-apply {\n    background: #cba6f7;\n    color: #1e1e2e;\n}\n\n.di-btn-apply:hover {\n    background: #b4befe;\n    transform: translateY(-1px);\n}\n\n/* ── Inspector toggle button active state ── */\n.toki-btn-inspector.active {\n    background: #cba6f7 !important;\n    color: #1e1e2e !important;\n    border-color: #cba6f7 !important;\n    font-weight: 700 !important;\n}\n\n/* ── 구독 관리 패널 ── */\n.toki-btn-sub.active {\n    background: #f59e0b !important;\n    color: #1e293b !important;\n    border-color: #f59e0b !important;\n    font-weight: 700 !important;\n}\n\n.sub-panel {\n    flex: 1;\n    display: flex;\n    flex-direction: column;\n    gap: 12px;\n    overflow: hidden;\n    min-height: 0;\n}\n\n.sub-header {\n    font-size: 13px;\n    font-weight: 800;\n    color: #f59e0b;\n    padding-bottom: 8px;\n    border-bottom: 1px solid rgba(0,0,0,0.05);\n}\n\n.sub-add-area {\n    display: flex;\n    gap: 6px;\n    flex-wrap: wrap;\n}\n\n.sub-url-input {\n    flex: 3;\n    min-width: 200px;\n    box-sizing: border-box;\n    padding: 8px 12px;\n    background: rgba(255,255,255,0.7);\n    border: 1px solid rgba(0,0,0,0.06);\n    border-radius: 8px;\n    font-size: 12px;\n    font-family: inherit;\n}\n\n.sub-name-input {\n    flex: 1;\n    min-width: 100px;\n    box-sizing: border-box;\n    padding: 8px 12px;\n    background: rgba(255,255,255,0.7);\n    border: 1px solid rgba(0,0,0,0.06);\n    border-radius: 8px;\n    font-size: 12px;\n    font-family: inherit;\n}\n\n.sub-url-input:focus, .sub-name-input:focus {\n    outline: none;\n    border-color: #f59e0b;\n    background: #fff;\n}\n\n.sub-btn-add {\n    padding: 8px 14px;\n    background: #f59e0b;\n    color: #fff;\n    border: none;\n    border-radius: 8px;\n    font-size: 12px;\n    font-weight: 700;\n    cursor: pointer;\n    transition: all 0.15s;\n}\n\n.sub-btn-add:hover {\n    background: #d97706;\n    transform: translateY(-1px);\n}\n\n.sub-list {\n    flex: 1;\n    overflow-y: auto;\n    display: flex;\n    flex-direction: column;\n    gap: 8px;\n    min-height: 0;\n}\n\n.sub-list::-webkit-scrollbar { width: 5px; }\n.sub-list::-webkit-scrollbar-track { background: transparent; }\n.sub-list::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.08); border-radius: 999px; }\n\n.sub-empty {\n    padding: 24px 16px;\n    text-align: center;\n    color: #94a3b8;\n    font-size: 12px;\n    line-height: 1.6;\n    background: rgba(255,255,255,0.3);\n    border-radius: 12px;\n    border: 1px dashed rgba(0,0,0,0.06);\n}\n\n.sub-item {\n    display: flex;\n    justify-content: space-between;\n    align-items: center;\n    gap: 8px;\n    padding: 10px 12px;\n    background: rgba(255,255,255,0.4);\n    border: 1px solid rgba(0,0,0,0.04);\n    border-radius: 10px;\n    transition: all 0.15s;\n}\n\n.sub-item:hover {\n    background: rgba(255,255,255,0.6);\n}\n\n.sub-item-ok { border-left: 3px solid #10b981; }\n.sub-item-pending { border-left: 3px solid #f59e0b; }\n\n.sub-item-info {\n    flex: 1;\n    min-width: 0;\n}\n\n.sub-item-name {\n    font-size: 12px;\n    font-weight: 700;\n    color: #1e293b;\n}\n\n.sub-item-url {\n    font-size: 10px;\n    color: #64748b;\n    word-break: break-all;\n    margin-top: 2px;\n}\n\n.sub-item-meta {\n    font-size: 10px;\n    color: #94a3b8;\n    margin-top: 2px;\n}\n\n.sub-item-actions {\n    display: flex;\n    gap: 4px;\n    flex-shrink: 0;\n}\n\n.sub-btn-refresh-sm, .sub-btn-remove {\n    border: none;\n    border-radius: 6px;\n    padding: 4px 8px;\n    font-size: 13px;\n    cursor: pointer;\n    transition: all 0.15s;\n    background: rgba(0,0,0,0.03);\n}\n\n.sub-btn-refresh-sm:hover { background: #e2e8f0; }\n.sub-btn-remove:hover { background: #fee2e2; }\n\n.sub-actions {\n    display: flex;\n    gap: 8px;\n    align-items: center;\n    padding-top: 4px;\n}\n\n.sub-btn-refresh {\n    padding: 8px 16px;\n    background: #6366f1;\n    color: #fff;\n    border: none;\n    border-radius: 8px;\n    font-size: 12px;\n    font-weight: 700;\n    cursor: pointer;\n    transition: all 0.15s;\n}\n\n.sub-btn-refresh:hover {\n    background: #4f46e5;\n    transform: translateY(-1px);\n}\n\n.sub-status {\n    font-size: 11px;\n    color: #64748b;\n    flex: 1;\n    text-align: right;\n}\n\n/* ── [v1.27.0] 전체 회차 불러오기 / 작업 패널 ───────────────── */\n.toki-scan-summary {\n    margin-top: 8px; padding: 10px 12px; font-size: 12px; line-height: 1.6;\n    color: var(--toki-text-muted, #64748b);\n    background: rgba(99, 102, 241, 0.05); border: 1px solid rgba(99, 102, 241, 0.12);\n    border-radius: 10px;\n}\n.toki-scan-summary b { color: var(--toki-text, #1e293b); }\n.toki-scan-warn { color: #d97706; }\n.toki-range-preview { margin-top: 6px; margin-left: 4px; font-size: 12px; color: var(--toki-primary, #6366f1); min-height: 16px; }\n.toki-quick-range { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }\n.toki-chip {\n    border: 1px solid var(--toki-border, rgba(0,0,0,0.1)); background: transparent;\n    color: var(--toki-text, #1e293b); border-radius: 999px; padding: 4px 10px;\n    font-size: 12px; cursor: pointer; font-family: var(--toki-font, inherit);\n}\n.toki-chip:hover { border-color: var(--toki-primary, #6366f1); color: var(--toki-primary, #6366f1); }\n.toki-chip:disabled { opacity: 0.4; cursor: not-allowed; }\n.toki-work-panel { display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px; }\n.toki-work-card {\n    padding: 10px 12px; border-radius: 10px; font-size: 12px; line-height: 1.6;\n    border: 1px solid var(--toki-border, rgba(0,0,0,0.08)); background: rgba(255,255,255,0.4);\n    color: var(--toki-text, #1e293b);\n}\n.toki-work-card.is-warn { border-color: rgba(217, 119, 6, 0.35); background: rgba(217, 119, 6, 0.06); }\n.toki-work-card.is-ok { border-color: rgba(34, 197, 94, 0.3); background: rgba(34, 197, 94, 0.05); }\n.toki-work-title { font-weight: 600; }\n.toki-work-meta { color: var(--toki-text-muted, #64748b); }\n.toki-work-bar { height: 6px; border-radius: 3px; background: rgba(0,0,0,0.08); overflow: hidden; margin: 6px 0; }\n.toki-work-bar > div { height: 100%; background: var(--toki-primary, #6366f1); transition: width 0.3s ease; }\n.toki-work-actions { display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap; }\n";
;// ./src/core/ui/dashboard.css
var dashboard_namespaceObject = "/* TokiSync 대시보드 화면 (공용 부품·규칙 편집기 스타일은 ui.css) */\n#toki-dashboard-popup {\n    --d-bg: #f2f4f6;\n    --d-card: #ffffff;\n    --d-fill: #f2f4f6;\n    --d-fill-hover: #e5e8eb;\n    --d-line: #e5e8eb;\n    --d-text: #191f28;\n    --d-sub: #5b6573;\n    --d-main: #2f6fed;\n    --d-main-btn: #2563eb;\n    --d-main-hover: #1d4fc4;\n    --d-warn: #8a5200;\n    --d-warn-bg: #fff3dc;\n    --d-err: #c8291e;\n    --d-ok: #08704a;\n    color-scheme: light dark;\n    display: flex;\n    flex-direction: column;\n    height: 100vh;\n    background: var(--d-bg);\n    color: var(--d-text);\n    font: 15px/1.5 \"Pretendard Variable\", Pretendard, -apple-system, BlinkMacSystemFont, \"Apple SD Gothic Neo\", \"Malgun Gothic\", \"Segoe UI\", sans-serif;\n    word-break: keep-all;\n    overflow-wrap: anywhere;\n}\n#toki-dashboard-popup button, #toki-dashboard-popup input, #toki-dashboard-popup select { font: inherit; }\n#toki-dashboard-popup :focus-visible { outline: 2px solid var(--d-main); outline-offset: 2px; }\n\n/* 탭 */\n#toki-dashboard-popup .toki-tabs { display: flex; gap: 2px; flex: none; margin: 16px 16px 0; padding: 4px; border: 0; border-radius: 14px; background: var(--d-fill-hover); }\n#toki-dashboard-popup .toki-tab-btn { flex: 1; height: 36px; padding: 0 4px; border: 0; border-radius: 10px; background: none; box-shadow: none; color: var(--d-sub); font-size: 14px; font-weight: 600; cursor: pointer; display: block; white-space: nowrap; transition: none; }\n#toki-dashboard-popup .toki-tab-btn:hover { color: var(--d-text); }\n#toki-dashboard-popup .toki-tab-btn.active { background: var(--d-card); color: var(--d-text); }\n#toki-dashboard-popup .toki-tab-btn.has-error::after { content: ''; display: inline-block; width: 7px; height: 7px; margin-left: 5px; border-radius: 50%; background: var(--d-err); vertical-align: middle; }\n/* min-height 0: 창 높이에 맞춰 본문만 스크롤 */\n#toki-dashboard-popup .toki-modal-body { flex: 1; min-height: 0; overflow-y: auto; }\n#toki-dashboard-popup .toki-tab-content { padding: 16px; animation: none; }\n\n/* 진행 막대: 받는 동안 어느 탭에서나 보임 */\n#toki-inline-progress { flex: none; padding: 14px 20px; background: var(--d-card); }\n.toki-now-row { display: flex; align-items: center; gap: 10px; }\n#toki-inline-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }\n#toki-inline-percent { color: var(--d-sub); font-variant-numeric: tabular-nums; }\n#toki-dashboard-popup .toki-now-bar { height: 4px; margin-top: 8px; border-radius: 2px; background: var(--d-line); overflow: hidden; }\n#toki-inline-bar { width: 0; height: 100%; background: var(--d-main); transition: width .3s ease; }\n\n/* 카드와 입력 */\n#toki-dashboard-popup .toki-card { background: var(--d-card); border-radius: 20px; padding: 20px; margin-bottom: 12px; }\n#toki-dashboard-popup .toki-card h2 { margin: 0 0 14px; font-size: 17px; letter-spacing: -.01em; font-weight: 700; }\n#toki-dashboard-popup .toki-help { margin: 0 0 12px; font-size: 13px; color: var(--d-sub); }\n#toki-dashboard-popup .toki-help-after { margin: 6px 0 0; font-size: 12.5px; color: var(--d-sub); }\n#toki-dashboard-popup .toki-field { margin-top: 14px; }\n#toki-dashboard-popup .toki-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }\n#toki-dashboard-popup .toki-label { display: block; margin: 0 0 6px; font-size: 13px; font-weight: 500; color: var(--d-sub); }\n#toki-dashboard-popup .toki-input, #toki-dashboard-popup .toki-select { width: 100%; height: 48px; padding: 0 14px; border: 1px solid transparent; border-radius: 12px; background-color: var(--d-fill); box-shadow: none; transition: none; font-size: 15px; font-weight: 500; color: var(--d-text) !important; }\n#toki-dashboard-popup .toki-select { padding-right: 28px; }\n#toki-dashboard-popup .toki-input:focus, #toki-dashboard-popup .toki-select:focus { background-color: var(--d-fill); border-color: var(--d-main); outline: 2px solid rgba(36, 87, 214, .2); outline-offset: 0; }\n#toki-dashboard-popup .toki-input:hover, #toki-dashboard-popup .toki-select:hover { background-color: var(--d-fill-hover); }\n#toki-dashboard-popup .toki-input::placeholder { color: #6d7785; font-weight: 400; }\n\n/* 버튼: 주(파랑) / 보조(흰색) / 위험(빨강 글씨) */\n#toki-dashboard-popup .toki-btn { min-height: 48px; padding: 0 16px; border: 0; border-radius: 12px; background: var(--d-fill); color: var(--d-text); font-weight: 600; cursor: pointer; }\n#toki-dashboard-popup .toki-btn:hover { background: var(--d-fill-hover); }\n#toki-dashboard-popup .toki-btn:disabled { opacity: .5; cursor: default; }\n#toki-dashboard-popup .toki-btn.is-main { background: var(--d-main-btn); color: #fff; }\n#toki-dashboard-popup .toki-btn.is-main:hover { background: var(--d-main-hover); }\n#toki-dashboard-popup .toki-btn.is-danger { color: var(--d-err); }\n#toki-dashboard-popup .toki-btn.is-small { min-height: 34px; padding: 0 12px; border-radius: 10px; font-size: 13px; }\n#toki-dashboard-popup .toki-row { display: flex; gap: 8px; margin-top: 12px; }\n#toki-dashboard-popup .toki-row > .toki-btn { flex: 1; }\n#toki-dashboard-popup .toki-chip { min-height: 34px; padding: 0 12px; border: 0; border-radius: 10px; background: var(--d-fill); color: var(--d-text); font-size: 13px; font-weight: 600; cursor: pointer; }\n#toki-dashboard-popup .toki-chip:hover { background: var(--d-fill-hover); color: var(--d-text); }\n#toki-dashboard-popup .is-warn .toki-chip { background: var(--d-card); }\n#toki-dashboard-popup .toki-chip:disabled { opacity: .5; cursor: default; }\n#toki-dashboard-popup .toki-quick-range { margin-top: 8px; }\n#toki-dashboard-popup .toki-range-preview:empty { display: none; }\n#toki-dashboard-popup .toki-scan-summary { margin: 10px 0 0; padding: 0; border: 0; background: none; font-size: 13px; color: var(--d-sub); }\n#toki-dashboard-popup .toki-scan-warn { color: var(--d-warn); }\n#toki-dashboard-popup .toki-range-preview { margin: 6px 0 0; font-size: 13px; color: var(--d-main); }\n\n/* 알림과 작업 카드 */\n#toki-notices { flex: none; max-height: 40vh; overflow-y: auto; }\n.toki-notice { display: flex; gap: 10px; align-items: flex-start; margin: 12px 16px 0; padding: 12px 12px 12px 16px; border-radius: 14px; background: var(--d-warn-bg); color: var(--d-text); font-size: 13px; white-space: pre-line; }\n.toki-notice > span { flex: 1; min-width: 0; }\n#toki-dashboard-popup .toki-work-panel { gap: 10px; margin-bottom: 12px; }\n#toki-dashboard-popup .toki-work-card { color: var(--d-text); padding: 16px 20px; border: 0; border-radius: 20px; background: var(--d-card); font-size: 13px; line-height: 1.55; }\n#toki-dashboard-popup .toki-work-card.is-warn { background: var(--d-warn-bg); }\n#toki-dashboard-popup .toki-work-title { font-size: 15px; }\n#toki-dashboard-popup .toki-work-meta { color: var(--d-sub); }\n#toki-dashboard-popup .toki-work-actions { margin-top: 10px; }\n.toki-waitlist-row { display: flex; align-items: center; gap: 6px; margin-top: 6px; }\n.toki-waitlist-row > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--d-text); }\n\n/* 진행 탭 */\n#toki-dashboard-popup .toki-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }\n#toki-dashboard-popup .toki-head h2 { margin: 0; font-size: 15px; font-weight: 700; }\n#toki-dashboard-popup #toki-logbox-progress { padding: 0; border: 0; background: none; }\n#toki-dashboard-popup #toki-progress-workers-list { max-height: none; padding: 0; margin: 0; overflow: visible; }\n#toki-dashboard-popup .toki-worker-progress-item { margin: 0 0 10px; padding: 16px 20px; border: 0; border-radius: 20px; background: var(--d-card); box-shadow: none; }\n#toki-dashboard-popup .toki-worker-info { display: flex; justify-content: space-between; gap: 10px; font-size: 13px; }\n#toki-dashboard-popup .toki-worker-title { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n#toki-dashboard-popup .toki-worker-stage { flex: none; padding: 0; background: none; color: var(--d-sub); font-size: 13px; }\n#toki-dashboard-popup .toki-worker-bar-bg { height: 4px; margin-top: 8px; border-radius: 2px; background: var(--d-line); overflow: hidden; }\n#toki-dashboard-popup .toki-worker-bar-fill { height: 100%; background: var(--d-main); }\n#toki-dashboard-popup #toki-progress-queue-section { margin: 0; padding: 0; border: 0; border-radius: 20px; background: var(--d-card); overflow: hidden; }\n#toki-dashboard-popup #toki-progress-queue-list { max-height: none; padding: 0; gap: 0; display: block; }\n#toki-dashboard-popup .toki-queue-list-item { padding: 9px 12px 9px 20px; margin: 0; border: 0; border-radius: 0; background: none; box-shadow: none; transform: none; content-visibility: auto; contain-intrinsic-size: auto 46px; }\n#toki-dashboard-popup .toki-queue-list-item + .toki-queue-list-item { border-top: 1px solid var(--d-line); }\n#toki-dashboard-popup .toki-queue-item-title { font-size: 14px; color: var(--d-text); }\n#toki-dashboard-popup .toki-badge { flex: none; min-width: 44px; margin: 0; padding: 2px 7px; border-radius: 5px; font-size: 12px; font-weight: 600; text-align: center; border: 0; background: var(--d-fill); color: var(--d-sub); }\n#toki-dashboard-popup .toki-badge-processing { color: var(--d-main); }\n#toki-dashboard-popup .toki-badge-completed { color: var(--d-ok); }\n#toki-dashboard-popup .toki-badge-failed { color: var(--d-err); }\n#toki-dashboard-popup .toki-queue-item-delete { border: 0; background: none; min-width: 30px; min-height: 30px; border-radius: 6px; font-size: 16px; line-height: 1; color: var(--d-sub); cursor: pointer; }\n#toki-dashboard-popup .toki-queue-item-delete:hover { background: var(--d-fill); color: var(--d-err); transform: none; }\n#toki-dashboard-popup .toki-empty-queue-msg { padding: 40px 20px; border: 0; border-radius: 20px; background: var(--d-card); text-align: center; color: var(--d-sub); }\n#toki-dashboard-popup .toki-empty-queue-msg p { margin: 4px 0 0; font-size: 13px; color: var(--d-sub); }\n\n/* 로그 탭 */\n#toki-dashboard-popup #toki-tab-logs.active { display: flex; flex-direction: column; height: 100%; }\n#toki-dashboard-popup #toki-dashboard-log-section { display: flex; flex-direction: column; flex: 1; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 20px; background: var(--d-card); overflow: hidden; }\n.toki-log-tabs { display: flex; align-items: center; gap: 2px; flex: none; padding: 6px 8px; border-bottom: 1px solid var(--d-line); }\n.toki-log-tab-btn, .toki-log-tabs-right button { min-height: 30px; padding: 0 10px; border: 0; border-radius: 6px; background: none; color: var(--d-sub); font-size: 13px !important; font-weight: 600; cursor: pointer; }\n.toki-log-tab-btn:hover, .toki-log-tabs-right button:hover { color: var(--d-text); }\n.toki-log-tab-btn.active { background: var(--d-bg); color: var(--d-text); }\n.toki-log-tabs-right { margin-left: auto; }\n.toki-log-panel { display: none; flex: 1; min-height: 0; overflow-y: auto; margin: 0; padding: 6px 0; list-style: none; }\n.toki-log-panel.active { display: block; }\n.toki-log-panel li { padding: 4px 14px; font-size: 12.5px; list-style: none; color: var(--d-text); }\n.toki-log-panel li.error, .toki-log-panel li.critical { color: var(--d-err); }\n.toki-log-panel li.warn { color: var(--d-warn); }\n.toki-log-panel li.success { color: var(--d-ok); }\n#toki-debug-console-header { display: flex; align-items: center; gap: 10px; padding: 4px 14px 8px; font-size: 12.5px; color: var(--d-sub); }\n.toki-console-toggle-btn { min-height: 30px; padding: 0 10px; border: 0; border-radius: 8px; background: var(--d-fill); color: var(--d-text); cursor: pointer; }\n#toki-debug-console-content { margin: 0; padding: 0; }\n\n/* 설정 탭 */\n#toki-dashboard-popup .toki-save-bar { position: sticky; bottom: 0; margin: 0 -16px -16px; padding: 12px 16px 16px; background: var(--d-bg); }\n#toki-dashboard-popup .toki-save-bar .toki-btn { width: 100%; }\n#toki-dashboard-popup .toki-range { width: 100%; margin: 6px 0 0; accent-color: var(--d-main); }\n#toki-dashboard-popup .toki-helper-box-blue { margin-top: 10px; padding: 10px 12px; border: 0; border-radius: 12px; background: var(--d-fill); font-size: 13px; }\n#toki-dashboard-popup .toki-stack { display: grid; gap: 8px; }\n\n@media (max-width: 380px) {\n    #toki-dashboard-popup .toki-cols { grid-template-columns: 1fr; }\n    #toki-dashboard-popup .toki-row { flex-wrap: wrap; }\n}\n@media (prefers-reduced-motion: reduce) { #toki-dashboard-popup * { transition: none !important; } }\n\n/* 시스템이 어두운 화면이면 따라감 */\n@media (prefers-color-scheme: dark) {\n    #toki-dashboard-popup {\n        --d-bg: #101317; --d-card: #1b2026; --d-fill: #282f38; --d-fill-hover: #343d48; --d-line: #2b333d;\n        --d-text: #edf0f3; --d-sub: #a3adba; --d-main: #7aa5ff;\n        --d-warn: #f0b95b; --d-warn-bg: #362a14; --d-err: #ff8f85; --d-ok: #5fd0a0;\n    }\n    #toki-dashboard-popup .toki-tabs { background: var(--d-card); }\n    #toki-dashboard-popup .toki-tab-btn.active { background: var(--d-fill-hover); }\n    #toki-dashboard-popup .toki-input::placeholder { color: #98a2b0; }\n}\n";
;// ./src/core/ui/LogBox.js
/**
 * LogBox Module for TokiSync
 * Handles logging overlay, anti-sleep, and progress UI synchronization.
 */









class LogBox {
    static instance = null;

    constructor() {
        if (LogBox.instance) return LogBox.instance;
        this.logs = [];
        this.MAX_LOGS = 500;
        this.popupWindow = null;
        this.isEventRegistered = false;
        this.syncIntervalId = null;
        this._consoleInterceptor = null;
        this.init();
        LogBox.instance = this;
    }

    init() {
        // -- Register Tampermonkey User Menu Commands --
        if (typeof GM_registerMenuCommand !== 'undefined') {
            try {
                GM_registerMenuCommand("⚡ TokiSync 통합 대시보드 열기", () => {
                    this.openDashboard();
                });
            } catch (e) {
                console.warn('[UI] 템퍼몽키 메뉴 등록 실패:', e.message);
            }
        }

        // ── EventBus 구독 등록 ───────────────────────────────
        if (!this.isEventRegistered) {
            this.isEventRegistered = true;
            EventBus/* EventBus */.l.on(EventBus/* EVT */.c.NOTIFY_ERROR, ({ msg, urgent }) => this.notify(msg, urgent));

            // [v1.27.0] 새로고침·이동으로 이 페이지가 사라지면 대시보드도 닫음.
            //   (남겨 두면 아무 버튼도 듣지 않는 창이 쌓이고, 다시 열 때마다 새 창이 떴음)
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                window.addEventListener('pagehide', () => this.hide());
            }

            EventBus/* EventBus */.l.on(EventBus/* EVT */.c.LOG, ({ msg, tag, level }) => {
                if (level === 'error') {
                    this.error(msg, tag);
                } else if (level === 'warn') {
                    this.warn(msg, tag);
                } else if (level === 'success') {
                    this.success(msg, tag);
                } else if (level === 'info') {
                    this.info(msg, tag);
                } else {
                    this.log(msg, 'normal', tag);
                }
            });

            EventBus/* EventBus */.l.on(EventBus/* EVT */.c.UPDATE_PROGRESS, () => {
                // [v1.27.0] 신호가 몰려도 0.25초에 한 번만 그림
                if (this._progressTimer || !this.popupWindow || this.popupWindow.closed) return;
                this._progressTimer = setTimeout(() => {
                    this._progressTimer = null;
                    this.updateProgressUI();
                }, 250);
            });

            // ── 신규 대시보드 상태 제어 이벤트 구독 ───────────────────
            EventBus/* EventBus */.l.on(EventBus/* EVT */.c.OPEN_DASHBOARD, (payload) => {
                // keep: 이미 열려 있으면 앞으로 끌어오지 않음
                if (payload && payload.keep && this.isOpen()) return;
                this.openDashboard(payload ? payload.defaultTab : undefined);
            });

            EventBus/* EventBus */.l.on(EventBus/* EVT */.c.CLOSE_DASHBOARD, () => {
                this.hide();
            });

            EventBus/* EventBus */.l.on(EventBus/* EVT */.c.TOGGLE_DASHBOARD, () => {
                this.toggle();
            });
        }
        // ─────────────────────────────────────────────────────
    }

    isOpen() {
        return !!this.popupWindow && !this.popupWindow.closed;
    }

    /**
     * 사용자에게 알림. 대시보드가 열려 있으면 창을 띄우지 않고 대시보드 위쪽에 표시함
     * @param {boolean} urgent 캡차·팝업 차단처럼 사용자가 바로 움직여야 하는 경우: 알림창도 띄움
     */
    notify(msg, urgent = false) {
        const box = this.isOpen() ? this.popupWindow.document.getElementById('toki-notices') : null;
        if (box) {
            const doc = this.popupWindow.document;
            Array.from(box.children).filter(el => el.firstChild.textContent === msg).forEach(el => el.remove());
            const row = doc.createElement('div');
            row.className = 'toki-notice';
            const text = doc.createElement('span');
            text.textContent = msg;
            const close = doc.createElement('button');
            close.className = 'toki-btn is-small';
            close.textContent = '확인';
            close.onclick = () => row.remove();
            row.append(text, close);
            box.prepend(row);
            while (box.childElementCount > 3) box.lastElementChild.remove();
            if (urgent) this.popupWindow.alert(msg);
            return;
        }
        // 대시보드가 닫혀 있을 때 같은 알림이 연달아 뜨지 않게 함
        const now = Date.now();
        if (this._lastAlert && this._lastAlert.msg === msg && now - this._lastAlert.at < 60000) return;
        this._lastAlert = { msg, at: now };
        if (typeof alert === 'function') alert(msg);
    }

    /** 창 위치: 마지막으로 둔 자리. 없으면 오른쪽에 뜨는 수집 창(폭 400) 바로 왼쪽 */
    _windowRect() {
        const sc = window.screen || {};
        const availW = sc.availWidth || sc.width || 1920;
        const availH = sc.availHeight || sc.height || 1080;
        const availL = sc.availLeft || 0;
        const availT = sc.availTop || 0;
        let saved = null;
        try { saved = typeof GM_getValue !== 'undefined' ? GM_getValue('TOKI_DASHBOARD_RECT', null) : null; } catch (e) {}
        const width = Math.min(Math.max(saved?.width || 540, 360), availW);
        const height = Math.min(Math.max(saved?.height || 760, 420), availH - 60);
        const clamp = (v, min, max) => Math.round(Math.max(min, Math.min(v, Math.max(min, max))));
        return {
            width, height,
            left: clamp(saved?.left ?? availL + availW - 450 - 20 - width, availL, availL + availW - width),
            top: clamp(saved?.top ?? availT + 60, availT, availT + availH - height)
        };
    }

    _saveWindowRect() {
        try {
            const w = this.popupWindow;
            // 규칙 편집기 때문에 넓힌 크기는 기억하지 않음
            if (!w || w.outerWidth > 900 || typeof GM_setValue === 'undefined') return;
            const rect = { width: w.innerWidth, height: w.innerHeight, left: w.screenX, top: w.screenY };
            const key = JSON.stringify(rect);
            if (key === this._lastRect) return;
            this._lastRect = key;
            GM_setValue('TOKI_DASHBOARD_RECT', rect);
        } catch (e) {}
    }

    openDashboard(defaultTab = '') {
        // Node.js 테스트 환경 등 윈도우 객체가 완전하지 않은 환경에서의 안전 차단
        if (typeof window === 'undefined' || typeof window.open !== 'function') {
            return;
        }

        if (this.popupWindow && !this.popupWindow.closed) {
            if (typeof this.popupWindow.focus === 'function') {
                this.popupWindow.focus();
            }
            if (defaultTab) {
                this.switchTab(defaultTab);
            }
            this.startProgressSync();
            return;
        }

        console.log('[TokiSync UI] 🛡️ 가상 팝업 대시보드 기동 (DOM 오염 차단)');
        
        const { width, height, left, top } = this._windowRect();
        try {
            this.popupWindow = window.open(
                "", 
                `TokiSync_Dashboard_${core_queue/* TAB_ID */.Os}`, 
                `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
            );
        } catch (e) {
            console.warn('[TokiSync UI] Dashboard window.open 실패:', e.message);
            return;
        }

        if (!this.popupWindow || !this.popupWindow.document) {
            if (typeof alert === 'function') {
                alert("⚠️ 팝업창을 띄우지 못했습니다. 브라우저의 팝업 차단 설정을 해제해 주세요!");
            } else {
                console.warn("⚠️ 팝업창을 띄우지 못했습니다. (alert 미지원 환경)");
            }
            return;
        }

        const doc = this.popupWindow.document;
        doc.title = 'TokiSync';

        // Inject Stylesheet
        const style = doc.createElement('style');
        style.innerHTML = `${ui_namespaceObject}\n${dashboard_namespaceObject}`;
        doc.head.appendChild(style);

        // Body reset — 대시보드 독립 페이지 레이아웃 고정
        const bodyReset = doc.createElement('style');
        bodyReset.innerHTML = `
            *, *::before, *::after { box-sizing: border-box; }
            html, body { margin: 0; padding: 0; height: 100%; background: #f2f4f6; overflow: hidden; }
        `;
        doc.head.appendChild(bodyReset);

        // Anti-Sleep — 팝업 window에서 AudioContext 자동 기동 (대상 사이트 DOM 오염 없음)
        const antiSleepScript = doc.createElement('script');
        antiSleepScript.textContent = `
            (function() {
                try {
                    const ctx = new (window.AudioContext || window.webkitAudioContext)();
                    const dest = ctx.createMediaStreamDestination();
                    const gain = ctx.createGain();
                    const osc = ctx.createOscillator();
                    osc.frequency.value = 1;
                    osc.type = 'sine';
                    gain.gain.value = 0.001;
                    osc.connect(gain);
                    gain.connect(dest);
                    osc.start();
                    const audio = document.createElement('audio');
                    audio.srcObject = dest.stream;
                    audio.play().catch(() => {});
                    console.log('[Anti-Sleep] 대시보드 팝업에서 절전 방지 기동');
                } catch(e) {
                    console.warn('[Anti-Sleep] 팝업 기동 실패:', e.message);
                }
            })();
        `;
        doc.body.appendChild(antiSleepScript);

        // Inject Body Structure
        const menuHTML = MenuModal.getInstance() ? MenuModal.getInstance().getHTML() : '';
        doc.body.innerHTML = menuHTML;

        // Bind UI Events
        if (MenuModal.getInstance()) {
            MenuModal.getInstance().bindEventsToPopup(this.popupWindow);
        }

        // Bind Dashboard Specific Events
        const clearLogsBtn = doc.getElementById('toki-btn-log-clear');
        if (clearLogsBtn) {
            clearLogsBtn.onclick = () => this.clear();
        }

        // Tab Switch Binding
        const logTabBtns = doc.querySelectorAll('.toki-log-tab-btn');
        logTabBtns.forEach(btn => {
            btn.onclick = () => {
                const target = btn.getAttribute('data-logtab');
                logTabBtns.forEach(b => b.classList.toggle('active', b === btn));
                doc.querySelectorAll('.toki-log-panel').forEach(p => {
                    const isTarget = (target === 'debug' && p.id === 'toki-debug-console')
                        || (target === 'service' && p.id === 'toki-logbox-content');
                    p.classList.toggle('active', isTarget);
                });
            };
        });

        // Toggle Button Binding
        const toggleBtn = doc.getElementById('toki-btn-console-toggle');
        if (toggleBtn) {
            toggleBtn.onclick = () => {
                const active = toggleBtn.classList.toggle('on');
                toggleBtn.textContent = active ? '■ 수집 중단' : '▶ 수집 재개';
                if (this._consoleInterceptor) {
                    this._consoleInterceptor.setActive(active);
                }
                const statusEl = doc.querySelector('.toki-console-status');
                if (statusEl) {
                    statusEl.textContent = active ? 'TokiSync 디버그 로그 수집 중' : '수집 중단됨';
                }
            };
        }

        // Flush Cached Logs
        const flushContainer = (id, logArray) => {
            const el = doc.getElementById(id);
            if (!el) return;
            el.innerHTML = '';
            logArray.forEach(l => {
                const li = doc.createElement('li');
                li.textContent = `[${l.time}] ${l.context ? `[${l.context}] ` : ''}${l.msg}`;
                const t = l.type;
                if (l.context === 'Console') {
                    li.className = (t === 'error' || t === 'critical') ? 'error'
                        : t === 'warn' ? 'warn' : t === 'success' ? 'success' : 'log';
                } else {
                    if (t === 'error' || t === 'critical') li.className = 'error';
                    else if (t === 'success') li.className = 'success';
                }
                el.appendChild(li);
            });
            el.scrollTop = el.scrollHeight;
        };
        flushContainer('toki-logbox-content', this.logs.filter(l => l.context !== 'Console'));
        flushContainer('toki-debug-console-content', this.logs.filter(l => l.context === 'Console'));

        this.updateProgressUI();
        if (defaultTab) {
            this.switchTab(defaultTab);
        }

        // 팝업 창이 닫힐 때 타이머 해제 바인딩
        try {
            this.popupWindow.addEventListener('beforeunload', () => {
                this.stopProgressSync();
            });
        } catch (e) {
            console.warn('[TokiSync UI] beforeunload 이벤트 리스너 등록 실패:', e.message);
        }

        this.startProgressSync();
    }

    /** 내용이 바뀐 때만 다시 그림 (같은 목록을 매초 새로 만들어 느려지고 버튼 클릭이 씹히던 문제 방지) */
    _setHtml(el, html) {
        if (el.__tokiHtml === html) return;
        el.innerHTML = html;
        el.__tokiHtml = html;
    }

    updateProgressUI() {
        if (!this.popupWindow || this.popupWindow.closed || !this.popupWindow.document) return;

        const doc = this.popupWindow.document;
        const progressContainer = doc.getElementById('toki-logbox-progress');
        if (!progressContainer) return;

        const queue = (0,core_queue/* getQueue */.IS)();
        const listEl = doc.getElementById('toki-progress-workers-list');
        const queueListEl = doc.getElementById('toki-progress-queue-list');
        const queueSection = doc.getElementById('toki-progress-queue-section');
        const sectionHeader = doc.getElementById('toki-queue-section-header');

        if (queue.length === 0) {
            doc.title = 'TokiSync';
            if (sectionHeader) sectionHeader.style.display = 'none';
            if (listEl) {
                this._setHtml(listEl, `
                    <div class="toki-empty-queue-msg">
                        <b>받고 있는 작품이 없습니다</b>
                        <p>"받기" 탭에서 시작하면 여기에 회차별 진행 상황이 나옵니다.</p>
                    </div>
                `);
            }
            if (queueSection) queueSection.style.display = 'none';
            const inlineProgress = doc.getElementById('toki-inline-progress');
            if (inlineProgress) inlineProgress.style.display = 'none';
            return;
        }

        progressContainer.style.display = 'block';
        if (queueSection) queueSection.style.display = 'block';
        if (sectionHeader) sectionHeader.style.display = 'flex';

        const esc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const stats = { total: queue.length, pending: 0, processing: 0, completed: 0, failed: 0 };
        queue.forEach(item => { if (stats[item.status] !== undefined) stats[item.status]++; });
        const overallPercent = stats.total > 0 ? Math.round(((stats.completed + stats.failed) / stats.total) * 100) : 0;

        const isPaused = (0,core_queue/* getQueuePaused */.kZ)();

        // 개별 활성 팝업(Worker) 진행 상황 렌더링
        if (listEl) {
            const activeWorkers = queue.filter(item => item.status === 'processing');
            this._setHtml(listEl, activeWorkers.map(item => {
                let stageName = '다운로드 중';
                if (item.stage === 'STAGE_INIT') stageName = '초기화';
                else if (item.stage === 'STAGE_DOM_READY') stageName = '대기';
                else if (item.stage === 'STAGE_SCROLLING') stageName = '스크롤';
                else if (item.stage === 'STAGE_PARSING') stageName = '파싱';
                else if (item.stage === 'STAGE_DOWNLOADING') stageName = '다운로드';
                else if (item.stage === 'STAGE_UPLOADING') stageName = '저장 준비';

                return `
                    <div class="toki-worker-progress-item">
                        <div class="toki-worker-info">
                            <span class="toki-worker-title">${esc(item.episodeTitle)}</span>
                            <span class="toki-worker-stage">${stageName} (${item.progressPercent}%)</span>
                        </div>
                        <div class="toki-worker-bar-bg">
                            <div class="toki-worker-bar-fill" style="width: ${item.progressPercent}%"></div>
                        </div>
                    </div>
                `;
            }).join(''));
        }

        // 대기열 목록 렌더링
        if (queueListEl) {
            this._setHtml(queueListEl, queue.map(item => {
                let badgeClass = 'toki-badge-pending';
                let statusText = '대기';
                if (item.status === 'processing') {
                    badgeClass = 'toki-badge-processing';
                    statusText = '진행';
                } else if (item.status === 'completed') {
                    badgeClass = 'toki-badge-completed';
                    statusText = '완료';
                } else if (item.status === 'failed') {
                    badgeClass = 'toki-badge-failed';
                    statusText = '실패';
                }

                let stageText = '';
                if (item.status === 'processing') {
                    if (item.stage === 'STAGE_INIT') stageText = '초기화';
                    else if (item.stage === 'STAGE_DOM_READY') stageText = '로딩중';
                    else if (item.stage === 'STAGE_SCROLLING') stageText = '스크롤';
                    else if (item.stage === 'STAGE_PARSING') stageText = '파싱중';
                    else if (item.stage === 'STAGE_DOWNLOADING') stageText = '받는중';
                    else if (item.stage === 'STAGE_UPLOADING') stageText = '저장중';
                    stageText = ` [${stageText}]`;
                }

                const errorTitle = item.errorMsg ? ` title="${esc(item.errorMsg)}" style="cursor: help;"` : '';

                return `
                    <div class="toki-queue-list-item" data-id="${item.id}">
                        <div class="toki-queue-item-meta">
                            <span class="toki-badge ${badgeClass}"${errorTitle}>${statusText}${stageText}</span>
                            <span class="toki-queue-item-title" title="${esc(item.episodeTitle)}">${esc(item.episodeTitle)}</span>
                        </div>
                        <button class="toki-queue-item-delete" title="대기열에서 빼기" aria-label="대기열에서 빼기" data-id="${item.id}">×</button>
                    </div>
                `;
            }).join(''));
        }

        // 위쪽 진행 막대 (모든 탭 공통)
        const inlineProgress = doc.getElementById('toki-inline-progress');
        if (!inlineProgress) return;
        const hasActiveTasks = stats.processing + stats.pending > 0;
        inlineProgress.style.display = hasActiveTasks ? 'block' : 'none';
        const done = stats.completed + stats.failed;
        doc.title = hasActiveTasks ? `${isPaused ? '일시 정지' : '받는 중'} ${done}/${stats.total} - TokiSync` : 'TokiSync';
        if (!hasActiveTasks) return;
        const current = queue.find(item => item.status === 'processing');
        doc.getElementById('toki-inline-text').textContent = isPaused ? '일시 정지됨'
            : (current ? `받는 중: ${current.episodeTitle}` : '다음 회차를 기다리는 중');
        doc.getElementById('toki-inline-percent').textContent = `${done} / ${stats.total}화`;
        const bar = doc.getElementById('toki-inline-bar');
        bar.style.width = `${overallPercent}%`;
        bar.classList.toggle('toki-progress-bar-paused', isPaused);
        doc.getElementById('toki-inline-pause').textContent = isPaused ? '다시 시작' : '일시 정지';
    }

    static getInstance() {
        if (!LogBox.instance) {
            new LogBox();
        }
        return LogBox.instance;
    }

    log(msg, type = 'normal', context = '') {
        const time = new Date().toLocaleTimeString('ko-KR', { hour12: false });
        const config = (0,core_config/* getConfig */.zj)();

        // 디버그성 컨텍스트(태그) 목록 정의
        const debugContexts = ['Worker:Batch', 'DOM:Scroll', 'DOM:Stall', 'DOM:Ready', 'FastPath', 'GAS:Cache', 'Queue'];
        const isDebugMode = config.logLevel === 'debug' || config.logLevel === 'normal';

        // 디버그성 컨텍스트이나 디버그 모드가 아닌 경우 접두사(prefix)에서 숨김 처리
        const shouldShowContext = isDebugMode || !debugContexts.includes(context);

        // 템플릿 문법을 사용한 로그 문자열 조립
        const logTemplate = config.logTemplate || '[{time}] {prefix}{msg}';
        const displayPrefix = (context && shouldShowContext) ? `[${context}] ` : '';

        const fullMsg = logTemplate
            .replace('{time}', time)
            .replace('{prefix}', displayPrefix)
            .replace('{msg}', msg);
        
        // 1. 내부 메모리 및 브라우저 콘솔에는 모든 상세 정보가 포함된 원본 로그 누적 출력
        const consolePrefix = context ? `[${context}] ` : '';
        this.logs.push({ time, type, context, msg: typeof msg === 'string' ? msg : JSON.stringify(msg) });
        if (this.logs.length > this.MAX_LOGS) this.logs.shift();

        if (type === 'error' || type === 'critical') {
            console.error(`[TokiSync] ${consolePrefix}${msg}`);
        } else if (type === 'warn') {
            console.warn(`[TokiSync] ${consolePrefix}${msg}`);
        } else {
            console.log(`[TokiSync] ${consolePrefix}${msg}`);
        }

        // 2. 설정된 로그 수준에 따라 로그 필터링 적용
        const LEVEL_PRIORITY = {
            'normal': 1,
            'debug': 1,
            'info': 2,
            'success': 2,
            'warn': 3,
            'error': 4,
            'critical': 4
        };
        const currentLogLevel = config.logLevel || 'info';
        const currentPriority = LEVEL_PRIORITY[currentLogLevel] || 2;
        const msgPriority = LEVEL_PRIORITY[type] || 1;

        if (msgPriority < currentPriority) {
            return;
        }

        // 팝업이 활성화되어 있으면 실시간 렌더링
        if (this.popupWindow && !this.popupWindow.closed && this.popupWindow.document) {
            const doc = this.popupWindow.document;
            const isConsole = (context === 'Console');
            const containerId = isConsole ? 'toki-debug-console-content' : 'toki-logbox-content';
            const logContentEl = doc.getElementById(containerId);
            if (logContentEl) {
                const li = doc.createElement('li');
                li.textContent = fullMsg;
                
                if (isConsole) {
                    const baseType = (type === 'info' || type === 'normal') ? 'log' : type;
                    li.className = baseType === 'error' || baseType === 'critical' ? 'error'
                        : baseType === 'warn' ? 'warn'
                        : baseType === 'success' ? 'success' : 'log';
                } else {
                    if (type === 'error' || type === 'critical') li.className = 'error';
                    else if (type === 'success') li.className = 'success';
                    else if (type === 'warn') li.className = 'warn';
                    else if (type === 'info') li.className = 'info';
                }
                
                logContentEl.appendChild(li);
                // 화면의 로그도 메모리와 같은 개수까지만 유지 (오래 켜 두면 계속 쌓여 느려지던 문제)
                while (logContentEl.childElementCount > this.MAX_LOGS) logContentEl.firstElementChild.remove();
                
                setTimeout(() => {
                    logContentEl.scrollTop = logContentEl.scrollHeight;
                }, 10);
            }
        }
    }

    info(msg, context = '') {
        this.log(msg, 'info', context);
    }

    critical(msg, context = '') {
        this.log(msg, 'critical', context);
        this.notify(msg);
    }

    // [v1.27.0] 오류가 날 때마다 대시보드를 새로 열거나 앞으로 끌어오지 않고, 로그 탭에 빨간 점으로 표시함
    error(msg, context = '') {
        this.log(msg, 'error', context);
        if (!this.isOpen()) return;
        const tab = this.popupWindow.document.querySelector('.toki-tab-btn[data-tab="logs"]');
        if (tab && !tab.classList.contains('active')) tab.classList.add('has-error');
    }

    warn(msg, context = '') {
        this.log(msg, 'warn', context);
    }

    success(msg, context = '') {
        this.log(msg, 'success', context);
    }

    clear() {
        if (this.popupWindow && !this.popupWindow.closed) {
            const doc = this.popupWindow.document;
            const activeTab = doc.querySelector('.toki-log-tab-btn.active');
            const tabName = activeTab ? activeTab.getAttribute('data-logtab') : 'service';
            if (tabName === 'service') {
                const el = doc.getElementById('toki-logbox-content');
                if (el) el.innerHTML = '';
                this.logs = this.logs.filter(l => l.context === 'Console');
            } else {
                const el = doc.getElementById('toki-debug-console-content');
                if (el) el.innerHTML = '';
                this.logs = this.logs.filter(l => l.context !== 'Console');
            }
        } else {
            this.logs = [];
        }
    }

    show() {
        this.openDashboard();
    }

    hide() {
        if (this.popupWindow && !this.popupWindow.closed) {
            this.popupWindow.close();
        }
        this.popupWindow = null;
        this.stopProgressSync();
    }

    toggle() {
        if (this.popupWindow && !this.popupWindow.closed) {
            this.hide();
        } else {
            this.show();
        }
    }

    switchTab(tabName) {
        if (!this.popupWindow || this.popupWindow.closed) return;
        const doc = this.popupWindow.document;
        const tabBtn = doc.querySelector(`.toki-tab-btn[data-tab="${tabName}"]`);
        if (tabBtn) {
            tabBtn.click();
        }
    }

    startProgressSync() {
        if (this.syncIntervalId) return;
        this.syncIntervalId = setInterval(() => {
            if (this.popupWindow && !this.popupWindow.closed) {
                this.updateProgressUI();
                this._saveWindowRect(); // 닫히는 순간에는 저장이 유실될 수 있어 열려 있는 동안 저장
            } else {
                this.stopProgressSync();
            }
        }, 1000);
    }

    stopProgressSync() {
        if (this.syncIntervalId) {
            clearInterval(this.syncIntervalId);
            this.syncIntervalId = null;
        }
    }
}

;// ./src/core/ui/index.js
/**
 * UI Modules Entry Point for TokiSync
 * Re-exports all UI components.
 */







/***/ }),

/***/ 543:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   u: function() { return /* binding */ RuleManager; }
/* harmony export */ });
/* harmony import */ var _config_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(899);


/**
 * RuleManager
 * Manages parsing rules from built-in templates and user definitions.
 */
class RuleManager {
    static get _version() {
        return  true ? "1.27.2" : 0;
    }

    static #builtInRules = [
        {
                "id": "blacktoon_webtoon",
                "name": "통합 웹툰 규칙 (신형 v2 & 뉴토끼/마나토끼 호환)",
                "_version": "1.27.2",
                "urlPattern": ".*/(webtoon|toon)/.*",
                "idExtraction": {
                        "source": "url",
                        "regex": "\\/(?:webtoon|toon)\\/([a-zA-Z0-9_\\-]+)"
                },
                "category": "Webtoon",
                "meta": {
                        "title": [
                                ".view-title .view-content strong",
                                "h1.hero-v2-title",
                                "div.nd-info > h1",
                                {
                                        "selector": "meta[name=\"subject\"]",
                                        "attr": "content"
                                },
                                ".view-title h1",
                                {
                                        "selector": "meta[property=\"og:title\"]",
                                        "attr": "content"
                                }
                        ],
                        "author": [
                                "div.hero-v2-author",
                                "div.nd-meta span:first-child",
                                {
                                        "selector": ".view-content",
                                        "regex": "(?:작가|저자|글작가|글)\\s*:\\s*([^ \\n\\r,·/]+)"
                                },
                                ".view-content"
                        ],
                        "thumb": {
                                "selector": "div.hero-v2-thumb > img, div.nd-thumb img, img[itemprop=\"image\"]",
                                "attr": "src"
                        },
                        "status": "span.pill-status",
                        "tags": "div.hero-v2-tags"
                },
                "list": {
                        "container": "ul.ep-list-v2, .list-body, #toon_list",
                        "item": "li.ep-row-v2, li.list-item, li, #toon_list > div.card",
                        "num": [
                                "span.ep-row-v2-no",
                                ".wr-num",
                                "span.no",
                                "p",
                                ".num",
                                ".td_num"
                        ],
                        "title": [
                                ".ep-row-v2-title strong",
                                ".ep-row-v2-title",
                                ".wr-subject a",
                                "a.item-subject",
                                "a",
                                "p"
                        ],
                        "sub": {
                                "selector": "span.sub",
                                "regex": "\\[(.*?)\\]"
                        },
                        "link": {
                                "selector": "a.ep-row-v2-link, .wr-subject a, a.item-subject, a",
                                "attr": "href"
                        },
                        "date": "span.ep-row-v2-date, .wr-date"
                },
                "viewer": {
                        "fetchMethod": "iframe",
                        "keyDiscovery": {
                                "regex": "data_attribute\\s*:\\s*['\"]([^'\"]+)['\"]",
                                "prefix": "data-"
                        },
                        "imageContainer": "div.vw-imgs, div.view-padding, div#toon_content_imgs, div.viewer, main.vw-main",
                        "imageItem": "img",
                        "lazyAttrOptions": [
                                "data-src",
                                "data-lazy",
                                "data-original",
                                "o-src",
                                "data-url",
                                "data-img",
                                "src"
                        ],
                        "seriesTitle": "div.crumb a:last-of-type, meta[property=\"og:title\"]",
                        "episodeTitle": "h1, .view-title, .vw-head-title",
                        "episodeNum": "div.crumb strong"
                }
        },
        {
                "id": "blacktoon_manhwa",
                "name": "통합 만화 규칙 (신형 v2 & 마나토끼/뉴토끼 호환)",
                "_version": "1.27.2",
                "urlPattern": ".*/(manhwa|manga|comic)/.*",
                "idExtraction": {
                        "source": "url",
                        "regex": "\\/(?:manhwa|manga|comic)\\/([a-zA-Z0-9_\\-]+)"
                },
                "category": "Manga",
                "meta": {
                        "title": [
                                ".view-title .view-content strong",
                                "h1.hero-v2-title",
                                "div.nd-info > h1",
                                {
                                        "selector": "meta[name=\"subject\"]",
                                        "attr": "content"
                                },
                                ".view-title h1",
                                {
                                        "selector": "meta[property=\"og:title\"]",
                                        "attr": "content"
                                }
                        ],
                        "author": [
                                "div.hero-v2-author",
                                "div.nd-meta span:first-child",
                                {
                                        "selector": ".view-content",
                                        "regex": "(?:작가|저자|글작가|글)\\s*:\\s*([^ \\n\\r,·/]+)"
                                },
                                ".view-content"
                        ],
                        "thumb": {
                                "selector": "div.hero-v2-thumb > img, div.nd-thumb img, img[itemprop=\"image\"]",
                                "attr": "src"
                        },
                        "status": "span.pill-status",
                        "tags": "div.hero-v2-tags"
                },
                "list": {
                        "container": "ul.ep-list-v2, .list-body, #toon_list",
                        "item": "li.ep-row-v2, li.list-item, li, #toon_list > div.card",
                        "num": [
                                "span.ep-row-v2-no",
                                ".wr-num",
                                "span.no",
                                "p",
                                ".num",
                                ".td_num"
                        ],
                        "title": [
                                ".ep-row-v2-title strong",
                                ".ep-row-v2-title",
                                ".wr-subject a",
                                "a.item-subject",
                                "a",
                                "p"
                        ],
                        "sub": {
                                "selector": "span.sub",
                                "regex": "\\[(.*?)\\]"
                        },
                        "link": {
                                "selector": "a.ep-row-v2-link, .wr-subject a, a.item-subject, a",
                                "attr": "href"
                        },
                        "date": "span.ep-row-v2-date, .wr-date"
                },
                "viewer": {
                        "fetchMethod": "iframe",
                        "keyDiscovery": {
                                "regex": "data_attribute\\s*:\\s*['\"]([^'\"]+)['\"]",
                                "prefix": "data-"
                        },
                        "imageContainer": "div.vw-imgs, div.view-padding, div#toon_content_imgs, div.viewer, main.vw-main",
                        "imageItem": "img",
                        "lazyAttrOptions": [
                                "data-src",
                                "data-lazy",
                                "data-original",
                                "o-src",
                                "data-url",
                                "data-img",
                                "src"
                        ],
                        "seriesTitle": "div.crumb a:last-of-type, meta[property=\"og:title\"]",
                        "episodeTitle": "h1, .view-title, .vw-head-title",
                        "episodeNum": "div.crumb strong"
                }
        },
        {
                "id": "blacktoon_novel",
                "name": "통합 소설 규칙 (신형 v2 & 북토끼/뉴토끼 호환)",
                "_version": "1.27.2",
                "urlPattern": ".*/(novel|book)/.*",
                "idExtraction": {
                        "source": "url",
                        "regex": "\\/(?:novel|book)\\/([a-zA-Z0-9_\\-]+)"
                },
                "category": "Novel",
                "meta": {
                        "title": [
                                ".view-title .view-content strong",
                                "div.nd-info > h1",
                                "h1.hero-v2-title",
                                {
                                        "selector": "meta[name=\"subject\"]",
                                        "attr": "content"
                                },
                                ".view-title h1",
                                {
                                        "selector": "meta[property=\"og:title\"]",
                                        "attr": "content"
                                }
                        ],
                        "author": [
                                "div.nd-meta span:first-child",
                                "div.hero-v2-author",
                                {
                                        "selector": ".view-content",
                                        "regex": "(?:작가|저자|글작가|글)\\s*:\\s*([^ \\n\\r,·/]+)"
                                },
                                ".view-content"
                        ],
                        "thumb": {
                                "selector": "div.nd-thumb img, div.hero-v2-thumb > img, img[itemprop=\"image\"]",
                                "attr": "src"
                        },
                        "tags": "div.hero-v2-tags"
                },
                "list": {
                        "container": "ul.novel-eps, ul.ep-list-v2, .list-body",
                        "item": "li.ep-row-v2, li.list-item, li",
                        "num": [
                                "span.ne-num",
                                "span.ep-row-v2-no",
                                ".wr-num",
                                "span.no",
                                ".num",
                                ".td_num"
                        ],
                        "title": [
                                "span.ne-title",
                                ".ep-row-v2-title strong",
                                ".ep-row-v2-title",
                                ".wr-subject a",
                                "a.item-subject",
                                "a"
                        ],
                        "sub": {
                                "selector": "span.sub",
                                "regex": "\\[(.*?)\\]"
                        },
                        "link": {
                                "selector": "a.ep-row-v2-link, .wr-subject a, a.item-subject, a",
                                "attr": "href"
                        },
                        "date": "span.ne-date, span.ep-row-v2-date, .wr-date"
                },
                "viewer": {
                        "fetchMethod": "api",
                        "decryptApi": {
                                "endpoint": "/api/novel-content",
                                "cookieName": "nv",
                                "clientHeader": "shadow-v2"
                        },
                        "seriesTitle": "div.crumb a:last-of-type, meta[property=\"og:title\"]",
                        "episodeTitle": "h1.ne-h1, .view-title, h1",
                        "episodeNum": "div.crumb strong",
                        "novelContent": "article.novel-viewer, #novel_content, .novel-epub-rendered, .theme-novel-content",
                        "imageContainer": "article.novel-viewer, #novel_content",
                        "imageItem": "p",
                        "lazyAttrOptions": []
                }
        },
        {
                "id": "toki_common",
                "name": "구형 토끼 계열 (그누보드 뉴토끼/마나토끼/북토끼) 통합 규칙",
                "_version": "1.27.2",
                "urlPattern": "^(?!.*(newtoki[0-9]*\\.org|sbxh[0-9]*\\.|ntk[0-9]*\\.)).*(newtoki|manatoki|comic|booktoki).*",
                "category": "Webtoon",
                "meta": {
                        "title": [
                                ".view-title .view-content strong",
                                {
                                        "selector": "meta[name=\"subject\"]",
                                        "attr": "content"
                                },
                                "h1.hero-v2-title",
                                "div.nd-info > h1",
                                ".view-title h1",
                                {
                                        "selector": "meta[property=\"og:title\"]",
                                        "attr": "content"
                                }
                        ],
                        "author": ".view-content",
                        "thumb": {
                                "selector": "img[itemprop=\"image\"]",
                                "attr": "src"
                        }
                },
                "list": {
                        "container": ".list-body, ul.ep-list-v2, ul.novel-eps",
                        "item": "li.list-item, li.ep-row-v2, li",
                        "num": [
                                ".wr-num",
                                "span.no",
                                "span.ep-row-v2-no",
                                "span.ne-num",
                                ".num",
                                ".td_num"
                        ],
                        "title": [
                                ".wr-subject a",
                                "a.item-subject",
                                ".ep-row-v2-title strong",
                                ".ep-row-v2-title",
                                "span.ne-title",
                                "a"
                        ],
                        "link": {
                                "selector": ".wr-subject a, a.item-subject, a.ep-row-v2-link, a",
                                "attr": "href"
                        }
                },
                "viewer": {
                        "fetchMethod": "iframe",
                        "keyDiscovery": {
                                "regex": "data_attribute\\s*:\\s*['\"]([^'\"]+)['\"]",
                                "prefix": "data-"
                        },
                        "imageContainer": "div.view-padding, div.vw-imgs, div.viewer",
                        "imageItem": "img",
                        "novelContent": "#novel_content, article.novel-viewer",
                        "lazyAttrOptions": [
                                "data-src",
                                "data-original",
                                "data-lazy",
                                "data-url",
                                "data-img",
                                "src"
                        ]
                }
        }
];

    static async getRules() {
        if (typeof GM_getValue !== 'undefined' && typeof GM_deleteValue !== 'undefined') {
            const legacyRulesStr = GM_getValue('TOKI_CUSTOM_RULES');
            if (legacyRulesStr) {
                try {
                    const legacyRules = JSON.parse(legacyRulesStr);
                    if (Array.isArray(legacyRules) && legacyRules.length > 0) {
                        console.log("[RuleManager] 🚚 레거시 커스텀 규칙(TOKI_CUSTOM_RULES) 감지 -> TOKI_PARSER_RULES로 마이그레이션을 수행합니다.");
                        let currentRules = this.getParserRules();
                        legacyRules.forEach(legacyRule => {
                            if (!currentRules.some(r => r.id === legacyRule.id)) {
                                currentRules.push(legacyRule);
                            }
                        });
                        this.saveParserRules(currentRules);
                        console.log("[RuleManager] ✅ 커스텀 규칙 병합 완료.");
                    }
                } catch (e) {
                    console.error("[RuleManager] ❌ 레거시 규칙 파싱 실패:", e);
                } finally {
                    GM_deleteValue('TOKI_CUSTOM_RULES');
                }
            }
        }

        let parserRules = this.getParserRules();

        if (parserRules.length === 0) {
            console.log("[RuleManager] 🚀 초기 구동 감지 -> 정적 기본 샘플 규칙을 TOKI_PARSER_RULES에 이식(Seed)합니다.");
            parserRules = [...this.#builtInRules];
            this.saveParserRules(parserRules);
        } else {
            let modified = false;
            const builtInMap = new Map(this.#builtInRules.map(b => [b.id, b]));
            const builtInIds = ['blacktoon_webtoon', 'blacktoon_manhwa', 'blacktoon_novel'];

            // 1. 누락된 기본 규칙 추가
            const missingBuiltIns = this.#builtInRules.filter(b => builtInIds.includes(b.id) && !parserRules.some(r => r.id === b.id));
            if (missingBuiltIns.length > 0) {
                parserRules = [...missingBuiltIns, ...parserRules];
                modified = true;
            }

            // 2. 기존 내장 규칙(blacktoon_*, toki_common)을 최신 v1.27.2 통합 스펙으로 자동 업그레이드
            parserRules = parserRules.map(r => {
                if (builtInMap.has(r.id) && r._version !== '1.27.2') {
                    modified = true;
                    return { ...builtInMap.get(r.id), _version: '1.27.2' };
                }
                return r;
            });

            // 3. toki_common이 v2/통합 규칙보다 앞에 있다면 맨 뒤로 이동
            const tokiIdx = parserRules.findIndex(r => r.id === 'toki_common');
            if (tokiIdx !== -1 && tokiIdx < parserRules.length - 1) {
                const [tokiRule] = parserRules.splice(tokiIdx, 1);
                parserRules.push(tokiRule);
                modified = true;
            }

            if (modified) {
                console.log("[RuleManager] 🔄 v1.27.2 통합 파서 규칙(newtoki1.org & sbxh9.com 겸용) 자동 업그레이드 완료.");
                this.saveParserRules(parserRules);
            }
        }

        return parserRules;
    }

    static getParserRules() {
        if (typeof GM_getValue === 'undefined') return [];
        const str = GM_getValue(_config_js__WEBPACK_IMPORTED_MODULE_0__/* .CFG_PARSER_RULES */ .Pd, '[]');
        try {
            return JSON.parse(str) || [];
        } catch (e) {
            return [];
        }
    }

    static saveParserRules(rules) {
        if (typeof GM_setValue === 'undefined') return;
        const version = this._version;
        rules.forEach(rule => { if (rule && typeof rule === 'object' && !rule._version) rule._version = version; });
        GM_setValue(_config_js__WEBPACK_IMPORTED_MODULE_0__/* .CFG_PARSER_RULES */ .Pd, JSON.stringify(rules, null, 2));
    }

    static addRule(rule) {
        const rules = this.getParserRules();
        if (rules.find(r => r.id === rule.id)) return false;
        rules.push(rule);
        this.saveParserRules(rules);
        return true;
    }

    static updateRule(id, updatedRule) {
        const rules = this.getParserRules();
        const idx = rules.findIndex(r => r.id === id);
        if (idx === -1) return false;
        rules[idx] = updatedRule;
        this.saveParserRules(rules);
        return true;
    }

    static deleteRule(id) {
        const rules = this.getParserRules();
        const filtered = rules.filter(r => r.id !== id);
        this.saveParserRules(filtered);
        return true;
    }

    static bulkImport(newRules, mode = 'merge') {
        const current = this.getParserRules();
        const version = this._version;
        let imported = 0, updated = 0, skipped = 0;

        newRules.forEach(rule => {
            if (!rule.id) { skipped++; return; }
            if (!rule._version) rule._version = version;
            const idx = current.findIndex(r => r.id === rule.id);
            if (idx === -1) {
                current.push(rule);
                imported++;
            } else if (mode === 'overwrite') {
                current[idx] = rule;
                updated++;
            } else {
                skipped++;
            }
        });

        this.saveParserRules(current);
        return { imported, updated, skipped };
    }

    static async matchRule(url) {
        const rules = await this.getRules();
        for (const rule of rules) {
            if (!rule.urlPattern) continue;
            try {
                const regex = new RegExp(rule.urlPattern, 'i');
                if (regex.test(url)) {
                    console.log(`[RuleManager] Matched rule: ${rule.name || rule.id}`);
                    return rule;
                }
            } catch (e) {
                console.warn(`[RuleManager] Invalid regex pattern: ${rule.urlPattern}`, e);
            }
        }
        return null;
    }
}


/***/ }),

/***/ 550:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   b: function() { return /* binding */ rememberAuthor; },
/* harmony export */   n: function() { return /* binding */ cleanAuthor; }
/* harmony export */ });
/* harmony import */ var _title_clean_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(781);
/**
 * 작가명 정리: 사이트의 작품 정보 칸에는 "작품명 작가 명초 장르 로맨스 …"처럼 여러 정보가 섞여 있어 작가명만 골라냅니다.
 */



const NEXT_LABEL = '장르|발행구분|발행|연재|완결|분류|태그|출판사?|플랫폼|상태|조회|추천|북마크|작품|줄거리|소개|첫회보기|소설목록|업데이트|최신화';
const RE_LABELED = new RegExp(`(?:작가|저자|글쓴이|지은이)(?!의|님)\\s*[:：]?\\s*(.+?)\\s*(?:\\s(?:${NEXT_LABEL})|장르|발행구분|[\\n|]|$)`);
const RE_NOT_NAME = new RegExp(`(?:^|\\s)(?:${NEXT_LABEL})(?=\\s|$)|unknown|미상`, 'i');
const MAX_LEN = 40;

/** @returns {string} 작가명. 알아낼 수 없으면 빈 문자열 */
const cleanAuthor = (raw, seriesTitle = '') => {
    const text = (0,_title_clean_js__WEBPACK_IMPORTED_MODULE_0__/* .stripSiteBrand */ .dl)(String(raw || '')).trim();
    const m = RE_LABELED.exec(text);
    // 작품명에 "작가"가 들어 있으면 뒤쪽 "작가"가 실제 표시
    const name = (m ? m[1].split(/(?:^|\s)작가\s*[:：]?\s+/).pop() : text).replace(/\s+/g, ' ').trim();
    const same = seriesTitle && name.replace(/\s/g, '') === String(seriesTitle).replace(/\s/g, '');
    return (!name || name.length > MAX_LEN || same || RE_NOT_NAME.test(name)) ? '' : name;
};

const KEY = 'TOKI_AUTHORS';
const MAX_SAVED = 300;

/** 작품 페이지에서 읽은 작가명을 기억해, 회차 페이지에서 시작해 작가 정보가 없을 때 사용 */
const rememberAuthor = (seriesTitle, author) => {
    const key = (0,_title_clean_js__WEBPACK_IMPORTED_MODULE_0__/* .stripSiteBrand */ .dl)(String(seriesTitle || '')).replace(/\s+/g, '');
    if (!key || typeof GM_getValue === 'undefined') return author;
    const saved = GM_getValue(KEY, {}) || {};
    if (!author) return saved[key] || '';
    if (saved[key] !== author) {
        delete saved[key];
        const entries = [...Object.entries(saved), [key, author]].slice(-MAX_SAVED);
        GM_setValue(KEY, Object.fromEntries(entries));
    }
    return author;
};


/***/ }),

/***/ 569:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   logger: function() { return /* binding */ logger; }
/* harmony export */ });
/* harmony import */ var _EventBus_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(31);
/**
 * logger.js for TokiSync
 * Abstract logging module that routes all logs through EventBus.
 * Eliminates direct dependencies on the LogBox UI class.
 */



const logger = {
    init() {
        // No-op for abstract logger compatibility
    },

    log(msg, tag = '') {
        _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.LOG, { msg, level: 'info', tag });
        console.log(`[info][${tag}] ${msg}`);
    },

    info(msg, tag = '') {
        this.log(msg, tag);
    },

    success(msg, tag = '') {
        _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.LOG, { msg, level: 'success', tag });
        console.log(`[success][${tag}] ${msg}`);
    },

    warn(msg, tag = '') {
        _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.LOG, { msg, level: 'warn', tag });
        console.warn(`[warn][${tag}] ${msg}`);
    },

    error(msg, tag = '') {
        _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.LOG, { msg, level: 'error', tag });
        console.error(`[error][${tag}] ${msg}`);
    },

    critical(msg, tag = '') {
        _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.LOG, { msg, level: 'critical', tag });
        console.error(`[critical][${tag}] ${msg}`);
    },

    /** 대시보드가 닫혀 있으면 엶. 이미 열려 있으면 앞으로 끌어오지 않음 */
    show() {
        _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.OPEN_DASHBOARD, { keep: true });
    },

    toggle() {
        _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.TOGGLE_DASHBOARD);
    },

    openDashboard(defaultTab = '') {
        _EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EventBus */ .l.emit(_EventBus_js__WEBPACK_IMPORTED_MODULE_0__/* .EVT */ .c.OPEN_DASHBOARD, { defaultTab });
    }
};


/***/ }),

/***/ 665:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   B7: function() { return /* binding */ reportSoftFailure; },
/* harmony export */   CC: function() { return /* binding */ isBlockStatus; },
/* harmony export */   Fh: function() { return /* binding */ getImageConcurrency; },
/* harmony export */   HM: function() { return /* binding */ clearPacingCooldown; },
/* harmony export */   Md: function() { return /* binding */ resetPacing; },
/* harmony export */   Yf: function() { return /* binding */ getEpisodeGapMs; },
/* harmony export */   ay: function() { return /* binding */ reportBlockSignal; },
/* harmony export */   kU: function() { return /* binding */ reportPacingSuccess; },
/* harmony export */   qf: function() { return /* binding */ getPacingWait; },
/* harmony export */   qj: function() { return /* binding */ getRetryAt; },
/* harmony export */   wH: function() { return /* binding */ getPacingState; },
/* harmony export */   xM: function() { return /* binding */ getEffectiveMaxWorkers; },
/* harmony export */   z9: function() { return /* binding */ getPacingSummary; }
/* harmony export */ });
/* unused harmony exports PACING_LEVELS, MAX_LEVEL, RETRY_BACKOFF_MS */
/* harmony import */ var _config_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(899);
/**
 * tokiSync v1.27.0 - Adaptive Pacing (자동 속도 조절)
 *
 * 목표: 평소에는 사람보다 빠르게 받되, 사이트가 제한 신호를 보내면 즉시 물러서서 차단이 길어지지 않게 합니다.
 *
 * - 속도 단계(level 0~4): 연속 성공 시 한 단계씩 빨라지고(additive), 차단 신호 시 두 단계씩 느려집니다(multiplicative 성격).
 * - 차단 신호(403/429/캡차/빈 결과): 대기열 전체에 쿨다운(1분 → 3분 → 10분 → 15분)을 걸어 새 회차 기동을 멈춥니다.
 * - 일반 실패 재시도: 30초 → 2분 → 5분 간격으로 늦춰서 다시 시도합니다(그동안 다른 회차를 먼저 진행).
 * - 장기 휴식: 연속 30회차마다 1~2분 쉽니다.
 *
 * 상태는 GM 스토리지(스크립트 전역)에 두어 부모 탭과 수집 팝업(워커)이 함께 읽고 씁니다.
 */



const STATE_KEY = 'TOKI_PACING_STATE';

const PACING_LEVELS = [
    { name: '빠름', gap: [1500, 3000], imageConcurrency: 5 },
    { name: '보통', gap: [2500, 4500], imageConcurrency: 4 },
    { name: '신중', gap: [5000, 9000], imageConcurrency: 3 },
    { name: '느림', gap: [10000, 16000], imageConcurrency: 2 },
    { name: '매우 느림', gap: [20000, 30000], imageConcurrency: 1 },
];
const MAX_LEVEL = PACING_LEVELS.length - 1;
const DEFAULT_LEVEL = 1;

const SPEEDUP_STREAK = 8;                      // 이만큼 연속 성공하면 한 단계 빨라짐
const COOLDOWN_STEPS_MS = [60000, 180000, 600000, 900000];
const BACKOFF_DECAY_MS = 15 * 60 * 1000;       // 15분간 신호가 없으면 쿨다운 단계 초기화
const RETRY_BACKOFF_MS = [30000, 120000, 300000];
const LONG_REST_EVERY = 30;
const LONG_REST_MS = [60000, 120000];

const now = () => Date.now();
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

const defaultState = () => ({
    level: DEFAULT_LEVEL,
    okStreak: 0,
    softFailStreak: 0,
    backoffCount: 0,
    cooldownUntil: 0,
    cooldownReason: '',
    lastSignalAt: 0,
    sinceRest: 0,
    restUntil: 0
});

const getPacingState = () => {
    try {
        let raw = null;
        if (typeof GM_getValue !== 'undefined') raw = GM_getValue(STATE_KEY, null);
        else if (typeof localStorage !== 'undefined') {
            const v = localStorage.getItem(STATE_KEY);
            raw = v ? JSON.parse(v) : null;
        }
        return { ...defaultState(), ...(raw || {}) };
    } catch (e) {
        return defaultState();
    }
};

const saveState = (state) => {
    try {
        if (typeof GM_setValue !== 'undefined') GM_setValue(STATE_KEY, state);
        else if (typeof localStorage !== 'undefined') localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch (e) {}
    return state;
};

const update = (fn) => saveState(fn(getPacingState()));

// [v1.27.0] 속도가 왜 바뀌었는지 사용자에게 보여 주기 위한 최근 기록 (최대 8건)
const withHistory = (s, entry) => ({
    ...s,
    history: [{ at: now(), ...entry }, ...(Array.isArray(s.history) ? s.history : [])].slice(0, 8)
});
const levelName = (lv) => (PACING_LEVELS[lv] || PACING_LEVELS[DEFAULT_LEVEL]).name;

/**
 * 회차 수집 성공 보고
 */
const reportPacingSuccess = () => update(s => {
    const okStreak = s.okStreak + 1;
    let level = s.level;
    let streak = okStreak;
    let base = s;
    if (okStreak >= SPEEDUP_STREAK && level > 0) {
        base = withHistory(s, { kind: 'speedup', reason: `${SPEEDUP_STREAK}회 연속 성공`, from: levelName(level), to: levelName(level - 1) });
        level -= 1;
        streak = 0;
    }
    const decayed = s.lastSignalAt && (now() - s.lastSignalAt) > BACKOFF_DECAY_MS;
    const sinceRest = s.sinceRest + 1;
    const needRest = sinceRest >= LONG_REST_EVERY;
    return {
        ...base,
        level,
        okStreak: streak,
        softFailStreak: 0,
        backoffCount: decayed ? 0 : s.backoffCount,
        sinceRest: needRest ? 0 : sinceRest,
        restUntil: needRest ? now() + rand(LONG_REST_MS[0], LONG_REST_MS[1]) : s.restUntil
    };
});

/**
 * 사이트 제한 신호 보고 (403/429/캡차/빈 결과 등)
 * @param {string} reason 사용자에게 보여줄 사유
 * @param {{ retryAfterMs?: number }} options 서버가 Retry-After를 준 경우 우선 반영
 */
const reportBlockSignal = (reason = '사이트 제한 신호', options = {}) => update(s => {
    const decayed = s.lastSignalAt && (now() - s.lastSignalAt) > BACKOFF_DECAY_MS;
    const backoffCount = (decayed ? 0 : s.backoffCount) + 1;
    // 이미 쿨다운 중에 같은 쿨다운을 일으킨 요청들의 신호가 몰려오면 한 번만 반영
    if (s.cooldownUntil > now() && (now() - s.lastSignalAt) < 10000) {
        return { ...s, lastSignalAt: now() };
    }
    const stepMs = COOLDOWN_STEPS_MS[Math.min(backoffCount - 1, COOLDOWN_STEPS_MS.length - 1)];
    const cooldownMs = Math.max(stepMs, options.retryAfterMs || 0);
    const nextLevel = Math.min(MAX_LEVEL, s.level + 2);
    return {
        ...withHistory(s, { kind: 'block', reason, from: levelName(s.level), to: levelName(nextLevel), cooldownSec: Math.round(cooldownMs / 1000) }),
        level: nextLevel,
        okStreak: 0,
        backoffCount,
        lastSignalAt: now(),
        cooldownUntil: now() + cooldownMs,
        cooldownReason: reason
    };
});

/**
 * 일반 실패 보고 (타임아웃·추출 실패 등). 2회 연속이면 한 단계 느려집니다.
 */
const reportSoftFailure = () => update(s => {
    const softFailStreak = s.softFailStreak + 1;
    const slowDown = softFailStreak >= 2;
    const nextLevel = slowDown ? Math.min(MAX_LEVEL, s.level + 1) : s.level;
    const base = (slowDown && nextLevel !== s.level)
        ? withHistory(s, { kind: 'soft', reason: '회차 수집 실패/타임아웃 2회 연속', from: levelName(s.level), to: levelName(nextLevel) })
        : s;
    return {
        ...base,
        okStreak: 0,
        softFailStreak: slowDown ? 0 : softFailStreak,
        level: slowDown ? Math.min(MAX_LEVEL, s.level + 1) : s.level
    };
});

/** 사용자가 "지금 재개"를 누른 경우: 쿨다운·휴식만 해제 (속도 단계는 유지) */
const clearPacingCooldown = () => update(s => ({ ...s, cooldownUntil: 0, restUntil: 0, cooldownReason: '' }));

/** 테스트/초기화용, 그리고 사용자가 "속도 초기화"를 누른 경우 */
const resetPacing = () => saveState(defaultState());

/**
 * 새 회차 기동까지 남은 대기 시간 (쿨다운 또는 장기 휴식)
 * @returns {{ waitMs: number, kind: 'cooldown'|'rest'|null, reason: string }}
 */
const getPacingWait = () => {
    const s = getPacingState();
    const t = now();
    if (s.cooldownUntil > t) return { waitMs: s.cooldownUntil - t, kind: 'cooldown', reason: s.cooldownReason };
    if (s.restUntil > t) return { waitMs: s.restUntil - t, kind: 'rest', reason: `연속 ${LONG_REST_EVERY}회차 수집 후 잠시 휴식` };
    return { waitMs: 0, kind: null, reason: '' };
};

/** 회차 사이 대기 시간 (현재 속도 단계 × 설정의 대기 속도 배율: 신중 1.0 / 철저 1.5 / 느림 2.2 / 매우 느림 3.0) */
const getEpisodeGapMs = () => {
    const lv = PACING_LEVELS[getPacingState().level] || PACING_LEVELS[DEFAULT_LEVEL];
    let mult = 1;
    try { mult = _config_js__WEBPACK_IMPORTED_MODULE_0__/* .SLEEP_MULTIPLIERS */ .dx[(0,_config_js__WEBPACK_IMPORTED_MODULE_0__/* .getConfig */ .zj)().sleepMode] || 1; } catch (e) {}
    return Math.round(rand(lv.gap[0], lv.gap[1]) * mult);
};

/** 회차 내부 이미지 동시 다운로드 수 */
const getImageConcurrency = () => {
    const lv = PACING_LEVELS[getPacingState().level] || PACING_LEVELS[DEFAULT_LEVEL];
    return lv.imageConcurrency;
};

/** 동시 수집 창 수: 느린 단계(신중 이상)에서는 설정값과 무관하게 1개로 제한 */
const getEffectiveMaxWorkers = (configured) => {
    const n = Math.max(1, parseInt(configured, 10) || 1);
    return getPacingState().level >= 2 ? 1 : n;
};

/**
 * 재시도 백오프 시각 계산
 * @param {number} retryCount 1부터 시작
 */
const getRetryAt = (retryCount) => {
    const idx = Math.min(Math.max(1, retryCount) - 1, RETRY_BACKOFF_MS.length - 1);
    return now() + RETRY_BACKOFF_MS[idx];
};

/**
 * HTTP 상태/오류 메시지가 사이트 제한 신호인지 판별
 */
const isBlockStatus = (status) => status === 403 || status === 429 || status === 503;

/** 대시보드 표시용 요약 */
const getPacingSummary = () => {
    const s = getPacingState();
    const wait = getPacingWait();
    return {
        level: s.level,
        levelName: (PACING_LEVELS[s.level] || PACING_LEVELS[DEFAULT_LEVEL]).name,
        maxLevel: MAX_LEVEL,
        waitMs: wait.waitMs,
        waitKind: wait.kind,
        waitReason: wait.reason,
        history: (Array.isArray(s.history) ? s.history : []).slice(0, 5)
    };
};


/***/ }),

/***/ 781:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   $b: function() { return /* binding */ stripSiteBrandFromBodyHead; },
/* harmony export */   Z8: function() { return /* binding */ tocTitle; },
/* harmony export */   _Q: function() { return /* binding */ pickTocTitle; },
/* harmony export */   dl: function() { return /* binding */ stripSiteBrand; },
/* harmony export */   gA: function() { return /* binding */ stripSiteBrandFromMeta; },
/* harmony export */   j2: function() { return /* binding */ isGenericEpisodeTitle; },
/* harmony export */   nA: function() { return /* binding */ cleanEpisodeTitle; },
/* harmony export */   qt: function() { return /* binding */ stripSiteBrandFromFilename; }
/* harmony export */ });
/**
 * tokiSync v1.27.0 - 제목·파일명에서 사이트 이름 제거
 *
 * 작품명/회차 제목/합본 파일명에 "뉴토끼", "뉴토끼469", "[북토끼]", "| newtoki" 같은 사이트 이름이 섞이지 않도록 정리합니다.
 * "토끼의 꿈"처럼 사이트 이름이 아닌 단어는 건드리지 않도록, 알려진 사이트 이름(뒤에 붙는 숫자·도메인 포함)만 지웁니다.
 */

const BRANDS = [
    '뉴토끼', '마나토끼', '북토끼', '블랙툰', '툰코', '늑대닷컴', '호두코믹스',
    'newtoki', 'manatoki', 'booktoki', 'blacktoon', 'toonkor', 'wfwf'
];

// 사이트 이름 + 뒤에 붙는 미러 번호/도메인 (예: 뉴토끼469, newtoki469.com, booktoki300.org)
const BRAND_TOKEN = `(?:${BRANDS.join('|')})\\s*\\d*(?:\\.(?:com|org|net|xyz|io|me|kr|co))?`;
const SEP = '[\\-|:·~/]';

const RE_BRACKETED = new RegExp(`[\\[(【]\\s*${BRAND_TOKEN}\\s*[\\])】]`, 'gi');
// 구분자 + 사이트 이름 (+ 뒤에 사이트 꾸밈말만 이어지면 그것까지) — "(1-3화)" 같은 실제 내용은 남김
const SITE_TAIL_WORDS = '(?:\\s*[\\-|:·]?\\s*(?:웹툰|웹소설|소설|만화|일본만화|무료|미리보기|최신|사이트|바로가기))*';
const RE_TRAILING = new RegExp(`\\s*${SEP}+\\s*${BRAND_TOKEN}${SITE_TAIL_WORDS}(?=\\s|$|[\\[(【])`, 'gi');
const RE_LEADING = new RegExp(`^\\s*${BRAND_TOKEN}\\s*${SEP}+\\s*`, 'i');
const RE_STANDALONE = new RegExp(`(^|\\s)${BRAND_TOKEN}(?=\\s|$)`, 'gi');

/**
 * 문자열에서 사이트 이름 제거
 * @param {string} text
 * @returns {string} 정리된 문자열 (모두 지워지면 빈 문자열)
 */
function stripSiteBrand(text) {
    if (!text || typeof text !== 'string') return text || '';
    let s = text
        .replace(RE_BRACKETED, ' ')
        .replace(RE_TRAILING, '')
        .replace(RE_LEADING, '')
        .replace(RE_STANDALONE, '$1');
    // 사이트 이름을 지운 뒤 남은 양끝 구분자·중복 공백 정리
    s = s.replace(/\s{2,}/g, ' ')
        .replace(new RegExp(`^\\s*${SEP}+\\s*`), '')
        .replace(new RegExp(`\\s*${SEP}+\\s*$`), '')
        .trim();
    return s;
}

/**
 * 파일명용: 사이트 이름 제거 (확장자는 유지)
 */
function stripSiteBrandFromFilename(filename) {
    if (!filename || typeof filename !== 'string') return filename;
    const m = filename.match(/^(.*?)(\.[A-Za-z0-9]{1,5})?$/);
    const base = stripSiteBrand(m ? m[1] : filename) || (m ? m[1] : filename);
    return `${base}${(m && m[2]) || ''}`;
}

/**
 * 본문 맨 앞 몇 줄 중 사이트 이름만 있거나 "제목 - 뉴토끼" 같은 머리글 줄에서 사이트 이름 제거
 * (본문 중간은 건드리지 않음)
 */
function stripSiteBrandFromBodyHead(text, headLines = 3) {
    if (!text || typeof text !== 'string') return text || '';
    const lines = text.split('\n');
    let seen = 0;
    for (let i = 0; i < lines.length && seen < headLines; i++) {
        if (!lines[i].trim()) continue;
        seen++;
        const cleaned = stripSiteBrand(lines[i]);
        if (cleaned !== lines[i].trim()) lines[i] = cleaned;
    }
    return lines.join('\n').replace(/^\n+/, '');
}

/** 빌더 메타데이터(series/title/author/writer)에서 사이트 이름 제거 */
function stripSiteBrandFromMeta(metadata = {}) {
    const out = { ...metadata };
    ['series', 'title', 'author', 'writer'].forEach(k => {
        if (typeof out[k] === 'string') out[k] = stripSiteBrand(out[k]) || (k === 'author' || k === 'writer' ? '' : out[k]);
    });
    return out;
}

// 실제 회차 제목이 아닌 사이트 꾸밈말·분류명 (이것들로만 이루어진 제목은 "○화"로 바꿈)
const GENERIC_WORD = /^(?:웹툰|웹소설|소설|만화|일본만화|성인웹툰|일반웹툰|완결웹툰|완결|연재|미리보기|무료|최신|사이트|바로가기|홈|unknown|unknownepisode|unknownseries|untitled|episode|제목없음|없음)$/i;

/**
 * 회차 제목이 실제 제목이 아닌지 판별 ("웹툰 미리보기", "소설", 빈 값, 작품명만 있는 경우 등)
 * @param {string} title 사이트 이름을 지운 뒤의 제목
 * @param {string} [seriesTitle] 작품명 (제목이 작품명과 같으면 회차 제목이 아님)
 */
function isGenericEpisodeTitle(title, seriesTitle = '') {
    const s = stripSiteBrand(String(title || '')).trim();
    if (!s) return true;
    const norm = (x) => String(x || '').replace(/\s+/g, '').toLowerCase();
    if (seriesTitle && norm(s) === norm(stripSiteBrand(seriesTitle))) return true;
    const tokens = s.split(/[\s\-|:·~/\[\]()]+/).filter(Boolean);
    return tokens.length > 0 && tokens.every(tok => GENERIC_WORD.test(tok));
}

/**
 * 목차·파일명에 쓸 회차 제목: 사이트 이름을 지우고, 실제 제목이 아니면 "○화"로 바꿈
 * @param {string} title 원래 회차 제목
 * @param {string|number} num 회차 번호 (앞자리 0 제거)
 * @param {string} [seriesTitle] 작품명
 */
function cleanEpisodeTitle(title, num, seriesTitle = '') {
    const s = stripSiteBrand(String(title || '')).trim();
    if (!isGenericEpisodeTitle(s, seriesTitle)) return s;
    const n = parseInt(String(num ?? '').replace(/_.*/, ''), 10);
    return Number.isFinite(n) && n >= 0 ? `${n}화` : (s || String(title || '').trim());
}

/**
 * 목차에 넣을 제목: 앞에 반복되는 작품명을 빼고 회차 표기를 "7화"로 통일 (부제목은 남김)
 * 예) "커튼콜 007화 - 새로운 시작" → "7화 - 새로운 시작". 파일명에는 작품명이 필요하므로 쓰지 않습니다.
 */
function tocTitle(title, num, seriesTitle = '') {
    let s = cleanEpisodeTitle(title, num, seriesTitle);
    const series = stripSiteBrand(String(seriesTitle || '')).replace(/\s+/g, '');
    if (series) {
        // 띄어쓰기 차이는 무시하고, 작품명이 더 긴 단어의 일부("회귀" / "회귀자")면 건드리지 않음
        const pattern = [...series].map(c => c.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')).join('\\s*');
        s = s.replace(new RegExp(`^[\\[(【<]?\\s*${pattern}(?![A-Za-z가-힣])[\\s\\])】>\\-|:·~]*`, 'i'), '') || s;
    }
    return s.replace(/^제?\s*0*(\d+)\s*(?:$|[화회](?![가-힣\w]))/, '$1화');
}

/**
 * 목록 제목과 회차 페이지 제목 중 소제목이 있는 쪽으로 목차 제목을 정함 (둘 다 있으면 목록 제목)
 * 페이지 제목은 엉뚱한 머리글일 수 있어 같은 회차 번호("7화")가 적혀 있을 때만 믿음
 */
function pickTocTitle(listTitle, pageTitle, num, seriesTitle = '') {
    const fromList = tocTitle(listTitle, num, seriesTitle);
    if (!pageTitle || !/^\d+화$/.test(fromList)) return fromList;
    const fromPage = tocTitle(pageTitle, num, seriesTitle);
    const n = parseInt(fromList, 10);
    return new RegExp(`(^|[^\\d.])0*${n}\\s*[화회](?![가-힣\\w])`).test(fromPage) ? fromPage : fromList;
}


/***/ }),

/***/ 825:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   F8: function() { return /* binding */ pickSaveFolder; },
/* harmony export */   PV: function() { return /* binding */ refreshSaveFolder; },
/* harmony export */   T2: function() { return /* binding */ clearSaveFolder; },
/* harmony export */   Z$: function() { return /* binding */ getSaveFolderState; },
/* harmony export */   cU: function() { return /* binding */ isSaveFolderSupported; },
/* harmony export */   nU: function() { return /* binding */ allowSaveFolder; },
/* harmony export */   z$: function() { return /* binding */ saveToFolder; }
/* harmony export */ });
/**
 * 저장 폴더 지정: 사용자가 고른 컴퓨터 폴더에 파일을 바로 저장합니다. (File System Access API)
 *
 * - Chrome·Edge 등에서만 됩니다. 지원하지 않거나 권한이 없으면 null을 돌려주고, 호출한 쪽이 일반 다운로드로 저장합니다.
 * - 폴더 정보는 사이트 주소(origin)별로 보관되므로 다른 도메인에서는 다시 골라야 합니다.
 * - 폴더 선택창과 권한 요청은 클릭한 창(대시보드)에서만 띄울 수 있어 popupWindow를 받습니다.
 */

const DB_NAME = 'tokisync_folder';
const STORE = 'handles';
const KEY = 'dir';
const MODE = { mode: 'readwrite' };

// permission: 'none'(지정 안 함) | 'granted' | 'prompt' | 'denied'
let state = { name: '', permission: 'none' };
const getSaveFolderState = () => state;

const idb = (win, mode, fn) => new Promise((resolve, reject) => {
    const factory = win && win.indexedDB;
    if (!factory) return reject(new Error('IndexedDB를 사용할 수 없습니다.'));
    const timer = setTimeout(() => reject(new Error('IndexedDB 응답 없음')), 4000);
    const done = (cb) => (v) => { clearTimeout(timer); cb(v); };
    const req = factory.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => done(reject)(req.error);
    req.onsuccess = () => {
        const db = req.result;
        try {
            const tx = db.transaction(STORE, mode);
            const r = fn(tx.objectStore(STORE));
            tx.oncomplete = () => { db.close(); done(resolve)(r.result); };
            tx.onerror = tx.onabort = () => { db.close(); done(reject)(tx.error); };
        } catch (e) {
            db.close();
            done(reject)(e);
        }
    };
});

const mainWindow = () => (typeof window !== 'undefined' ? window : null);
const loadHandle = (win = mainWindow()) => idb(win, 'readonly', s => s.get(KEY));

/** 저장된 폴더와 권한 상태를 다시 읽음 */
const refreshSaveFolder = async () => {
    try {
        const handle = await loadHandle();
        state = handle ? { name: handle.name || '선택한 폴더', permission: await handle.queryPermission(MODE) } : { name: '', permission: 'none' };
    } catch (e) {
        state = { name: '', permission: 'none' };
    }
    return state;
};

const isSaveFolderSupported = (popupWindow) => !!popupWindow && typeof popupWindow.showDirectoryPicker === 'function';

/** 폴더 선택창을 띄워 저장 폴더로 지정 (취소하면 기존 상태 유지) */
const pickSaveFolder = async (popupWindow) => {
    if (!isSaveFolderSupported(popupWindow)) throw new Error('이 브라우저는 폴더 지정을 지원하지 않습니다. Chrome이나 Edge에서 사용해 주세요.');
    let handle;
    try {
        handle = await popupWindow.showDirectoryPicker({ id: 'tokisync', mode: 'readwrite' });
    } catch (e) {
        if (e && e.name === 'AbortError') return state;
        throw e;
    }
    await idb(mainWindow(), 'readwrite', s => s.put(handle, KEY));
    return refreshSaveFolder();
};

/** 새로고침 뒤 풀린 폴더 권한을 다시 허용받음 */
const allowSaveFolder = async (popupWindow) => {
    const handle = await loadHandle(popupWindow);
    if (handle) await handle.requestPermission(MODE);
    return refreshSaveFolder();
};

const clearSaveFolder = async () => {
    await idb(mainWindow(), 'readwrite', s => s.delete(KEY));
    return refreshSaveFolder();
};

const exists = (dir, name) => dir.getFileHandle(name).then(() => true, (e) => {
    if (e && e.name === 'NotFoundError') return false;
    throw e;
});

/**
 * 지정한 폴더에 저장. 같은 이름이 있으면 덮어쓰지 않고 "이름 (1).확장자"로 저장
 * @returns {Promise<string|null>} 저장한 파일 이름. 폴더를 쓸 수 없으면 null
 */
const saveToFolder = async (filename, blob) => {
    let dir;
    try {
        dir = await loadHandle();
    } catch (e) {
        return null;
    }
    if (!dir) return null;
    await refreshSaveFolder();
    if (state.permission !== 'granted') return null;

    const safe = filename.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '_');
    const dot = safe.lastIndexOf('.');
    const base = dot > 0 ? safe.slice(0, dot) : safe;
    const ext = dot > 0 ? safe.slice(dot) : '';
    let name = safe;
    for (let i = 1; await exists(dir, name); i++) name = `${base} (${i})${ext}`;

    try {
        const file = await dir.getFileHandle(name, { create: true });
        const out = await file.createWritable();
        await out.write(blob);
        await out.close();
        return name;
    } catch (e) {
        // 쓰다 만 빈 파일이 남지 않게 지우고 일반 다운로드로 넘김
        try { await dir.removeEntry(name); } catch (_) {}
        throw e;
    }
};


/***/ }),

/***/ 899:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   De: function() { return /* binding */ getViewerConfig; },
/* harmony export */   NY: function() { return /* binding */ CFG_RULE_SUBSCRIPTIONS; },
/* harmony export */   Nk: function() { return /* binding */ setConfig; },
/* harmony export */   Pd: function() { return /* binding */ CFG_PARSER_RULES; },
/* harmony export */   dx: function() { return /* binding */ SLEEP_MULTIPLIERS; },
/* harmony export */   ws: function() { return /* binding */ normalizePolicy; },
/* harmony export */   zj: function() { return /* binding */ getConfig; }
/* harmony export */ });
/* unused harmony exports CFG_POLICY_KEY, CFG_SLEEP_MODE, CFG_NOVEL_MODE, CFG_NOVEL_FORMAT, CFG_SCAN_SPEED, CFG_LOCAL_NAME_TEMPLATE, CFG_LOG_LEVEL, CFG_MAX_WORKERS, CFG_MERGE_PART_SIZE, invalidateConfigCache */
const SLEEP_MULTIPLIERS = {
    cautious: 1.0,   // 신중 (1.0배율)
    thorough: 1.5,   // 철저 (1.5배율)
    slow: 2.2,       // 느림 (2.2배율)
    very_slow: 3.0   // 매우 느림 (3.0배율)
};

const CFG_POLICY_KEY = "TOKI_DOWNLOAD_POLICY";
const CFG_SLEEP_MODE = "TOKI_SLEEP_MODE";
const CFG_NOVEL_MODE = "TOKI_NOVEL_MODE";
const CFG_NOVEL_FORMAT = "TOKI_NOVEL_FORMAT";
const CFG_PARSER_RULES = "TOKI_PARSER_RULES";
const CFG_SCAN_SPEED = "TOKI_SCAN_SPEED";
const CFG_LOCAL_NAME_TEMPLATE = "TOKI_LOCAL_NAME_TEMPLATE";
const CFG_LOG_LEVEL = "TOKI_LOG_LEVEL";
const CFG_RULE_SUBSCRIPTIONS = "TOKI_RULE_SUBSCRIPTIONS";
const CFG_MAX_WORKERS = "TOKI_MAX_WORKERS";           // 동시 수집 팝업 창 수 (1~3)
const CFG_MERGE_PART_SIZE = "TOKI_MERGE_PART_SIZE";   // 만화 합본 분할 단위 (회차 수, 0 = 분할 없음)

const BACKUP_KEY = "tokisync_config_backup";

// 백업·복원 대상 (백업 필드 이름 → GM 저장 키)
const CONFIG_KEYS = {
    policy: CFG_POLICY_KEY,
    sleepMode: CFG_SLEEP_MODE,
    novelMode: CFG_NOVEL_MODE,
    novelFormat: CFG_NOVEL_FORMAT,
    scanSpeed: CFG_SCAN_SPEED,
    localNameTemplate: CFG_LOCAL_NAME_TEMPLATE,
    logLevel: CFG_LOG_LEVEL,
    maxWorkers: CFG_MAX_WORKERS,
    mergePartSize: CFG_MERGE_PART_SIZE
};

// [v1.27.0] 로그 한 줄마다 설정 9개를 읽고 localStorage에 백업을 쓰던 병목 제거:
//   짧게(1초) 캐시하고, 백업은 내용이 바뀐 때만 씁니다. 다른 탭에서 바꾼 설정은 최대 1초 뒤 반영됩니다.
const CACHE_TTL_MS = 1000;
let cachedConfig = null;
let cachedAt = 0;
let lastBackup = null;

function invalidateConfigCache() {
    cachedConfig = null;
}

function backupToLocalStorage(configObj) {
    try {
        if (typeof localStorage === 'undefined') return;
        const json = JSON.stringify(configObj);
        if (json === lastBackup) return;
        localStorage.setItem(BACKUP_KEY, json);
        lastBackup = json;
    } catch (e) {
        console.warn("[Config] LocalStorage 백업 저장 실패:", e);
    }
}

/** GM 저장소에 설정이 하나도 없을 때(스크립트 재설치 등) 이 사이트의 백업에서 되살림 */
function restoreFromLocalStorage() {
    try {
        if (typeof localStorage === 'undefined' || typeof GM_setValue === 'undefined') return;
        const backup = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null');
        if (!backup) return;
        console.log("[Config] 🛡️ LocalStorage 백업에서 설정을 복원합니다.");
        for (const [field, key] of Object.entries(CONFIG_KEYS)) {
            if (backup[field] !== undefined && backup[field] !== null && backup[field] !== '') GM_setValue(key, String(backup[field]));
        }
    } catch (e) {
        console.warn("[Config] LocalStorage 백업 복원 실패:", e);
    }
}

/** 없어진 정책(구글 드라이브 등)이 저장되어 있으면 지금 쓰는 정책으로 바꿔 읽음 */
function normalizePolicy(policy) {
    if (policy === 'individual' || policy === 'zipOfCbzs' || policy === 'native') return policy;
    if (policy === 'folderInCbz') return 'zipOfCbzs';
    return 'individual'; // drive, drive_kavita, gasUpload
}

/**
 * Get current configuration
 * @returns {{policy: string, sleepMode: string, novelMode: string, novelFormat: string, scanSpeed: number, localNameTemplate: string, logLevel: string, maxWorkers: number, mergePartSize: number}}
 */
function getConfig() {
    const now = Date.now();
    if (cachedConfig && now - cachedAt >= 0 && now - cachedAt < CACHE_TTL_MS) return { ...cachedConfig };

    const _gmGet = (key, def) => typeof GM_getValue !== 'undefined' ? GM_getValue(key, def) : def;
    if (Object.values(CONFIG_KEYS).every(key => _gmGet(key, undefined) === undefined)) restoreFromLocalStorage();

    const configObj = {
        policy: normalizePolicy(_gmGet(CFG_POLICY_KEY, "zipOfCbzs")),
        sleepMode: _gmGet(CFG_SLEEP_MODE, "cautious"), // default: cautious
        novelMode: _gmGet(CFG_NOVEL_MODE, "perChapter"), // default: chapter-by-chapter
        novelFormat: _gmGet(CFG_NOVEL_FORMAT, "epub"), // default: EPUB
        scanSpeed: (() => {
            let val = parseFloat(_gmGet(CFG_SCAN_SPEED, "1000"));
            if (isNaN(val)) val = 1000;
            // 하위 호환성: 기존의 배속 배율 값(예: 0.5 ~ 5.0)이 저장되어 있는 경우 밀리세컨드 단위로 자동 변환
            if (val <= 10) {
                val = val * 1000; // 1.0배속 -> 1000ms, 3.0배속 -> 3000ms 등
            }
            return Math.round(val);
        })(),
        localNameTemplate: _gmGet(CFG_LOCAL_NAME_TEMPLATE, "{number:4} - {title}"),
        logLevel: _gmGet(CFG_LOG_LEVEL, "info"),
        maxWorkers: (() => {
            const n = parseInt(_gmGet(CFG_MAX_WORKERS, "1"), 10);
            return isNaN(n) ? 1 : Math.min(3, Math.max(1, n));
        })(),
        mergePartSize: (() => {
            const n = parseInt(_gmGet(CFG_MERGE_PART_SIZE, "10"), 10);
            return isNaN(n) || n < 0 ? 10 : n;
        })()
    };
    backupToLocalStorage(configObj);
    cachedConfig = configObj;
    cachedAt = now;
    return { ...configObj };
}

/**
 * Set configuration value
 * @param {string} key 
 * @param {string} value 
 */
function setConfig(key, value) {
    if (typeof GM_setValue !== 'undefined') GM_setValue(key, value);
    invalidateConfigCache();
    getConfig(); // 백업 갱신
}

/**
 * 웹 뷰어로 넘기는 설정. 구글 드라이브 저장은 없어졌지만, 이전에 올려 둔 작품을 뷰어로 볼 수 있게 저장된 연결 정보만 읽습니다.
 */
function getViewerConfig() {
    const _gmGet = (key) => (typeof GM_getValue !== 'undefined' && GM_getValue(key, "")) || "";
    const legacyUrl = _gmGet("TOKI_GAS_URL");
    const gasId = _gmGet("TOKI_GAS_ID") || (legacyUrl.match(/\/s\/([^/]+)\/exec/) || [])[1] || "";
    return {
        ...getConfig(),
        gasId,
        gasUrl: gasId ? `https://script.google.com/macros/s/${gasId}/exec` : legacyUrl,
        folderId: _gmGet("TOKI_FOLDER_ID"),
        apiKey: _gmGet("TOKI_API_KEY")
    };
}


/***/ }),

/***/ 924:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Kt: function() { return /* binding */ fetchBlobWithXHR; },
/* harmony export */   OJ: function() { return /* binding */ saveFile; },
/* harmony export */   UF: function() { return /* binding */ waitForContent; },
/* harmony export */   Vs: function() { return /* binding */ scrollToLoad; },
/* harmony export */   _L: function() { return /* binding */ blobToArrayBuffer; },
/* harmony export */   iL: function() { return /* binding */ getCommonPrefix; },
/* harmony export */   vx: function() { return /* binding */ extractDeepNovelText; },
/* harmony export */   yy: function() { return /* binding */ sleep; }
/* harmony export */ });
/* unused harmony exports deepQuerySelector, parseRetryAfter */
/* harmony import */ var _ui_index_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(467);
/* harmony import */ var _save_folder_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(825);



/**
 * 일반 querySelector는 Shadow DOM 경계를 통과하지 못하므로,
 * 대상 셀렉터가 이름 없는(anonymous) Shadow Host 내부에만 존재하는 경우
 * 탐지가 불가능한 문제를 해결하기 위한 재귀 관통 탐색 유틸.
 * @param {Document|ShadowRoot|Element} root 탐색을 시작할 루트 노드
 * @param {string[]} selectors 우선순위 순으로 시도할 셀렉터 목록
 * @returns {Element|null}
 */
function deepQuerySelector(root, selectors) {
    if (!root) return null;
    // 쉼표(,)로 묶인 셀렉터를 개별 셀렉터로 분리하되, Shadow Host 전용 셀렉터(.theme-novel-content, .novel-epub-rendered)를 외곽 래퍼(#novel_content, article.novel-viewer)보다 먼저 탐색
    const flatSelectors = [];
    for (const raw of (Array.isArray(selectors) ? selectors : [selectors])) {
        if (!raw) continue;
        for (const part of String(raw).split(',').map(s => s.trim()).filter(Boolean)) {
            if (!flatSelectors.includes(part)) flatSelectors.push(part);
        }
    }
    flatSelectors.sort((a, b) => {
        const aScore = /theme-novel-content|novel-epub-rendered/.test(a) ? 0 : 1;
        const bScore = /theme-novel-content|novel-epub-rendered/.test(b) ? 0 : 1;
        return aScore - bScore;
    });

    // 1. 내부에 shadowRoot를 직접 보유한 매칭 엘리먼트를 최우선 반환
    for (const sel of flatSelectors) {
        try {
            const matches = root.querySelectorAll ? Array.from(root.querySelectorAll(sel)) : [];
            const withShadow = matches.find(el => el && el.shadowRoot);
            if (withShadow) return withShadow;
        } catch (e) {}
    }

    // 2. 하위 Shadow DOM 내부를 재귀 탐색
    const children = root.querySelectorAll ? root.querySelectorAll('*') : [];
    for (const el of children) {
        if (el.shadowRoot) {
            const found = deepQuerySelector(el.shadowRoot, flatSelectors);
            if (found) return found;
        }
    }

    // 3. 일반 Light DOM 매칭 반환
    for (const sel of flatSelectors) {
        try {
            const found = root.querySelector ? root.querySelector(sel) : null;
            if (found) return found;
        } catch (e) {}
    }
    return null;
}

/**
 * Shadow DOM(중첩/익명 포함) 및 Light DOM 전체를 관통하여 소설 본문 텍스트를 추출하는 통합 헬퍼
 * - 외곽 래퍼(#novel_content, article.novel-viewer) 내부 자식에 shadowRoot가 있을 때 기존 querySelectorAll('p')가 빈 배열을 반환하던 버그를 원천 해결
 */
function extractDeepNovelText(doc, candidateSelectors = []) {
    if (!doc) return "";

    const extractFromRoot = (rootNode) => {
        if (!rootNode) return "";
        const paragraphs = [];
        const visitedRoots = new Set();

        const walk = (node) => {
            if (!node || visitedRoots.has(node)) return;
            visitedRoots.add(node);

            if (node.shadowRoot) {
                walk(node.shadowRoot);
            }

            if (typeof node.querySelectorAll === 'function') {
                // 직계 및 내부 p 태그 수집 (스타일/스크립트/댓글 제외)
                const pList = Array.from(node.querySelectorAll('p'));
                for (const p of pList) {
                    if (p.closest?.('#bo_vc, .view-comment, #comment, #comments, [class*="comment" i], header, nav, footer')) continue;
                    const txt = (p.textContent || '').trim();
                    if (txt.length > 0) paragraphs.push(txt);
                }
                // 자식 요소 중 shadowRoot를 가진 요소 재귀 순회
                const allDesc = Array.from(node.querySelectorAll('*'));
                for (const d of allDesc) {
                    if (d.shadowRoot) walk(d.shadowRoot);
                }
            }
        };

        walk(rootNode);
        if (paragraphs.length > 0) {
            const joined = paragraphs.join('\n\n').trim();
            if (joined.length >= 40) return joined;
        }

        // <p> 태그가 없는 평문/div 구조일 경우 shadowRoot 포함 텍스트 추출
        const textChunks = [];
        const walkText = (node) => {
            if (!node) return;
            if (node.shadowRoot) walkText(node.shadowRoot);
            const target = node.shadowRoot || node;
            if (typeof target.cloneNode === 'function') {
                try {
                    const clone = target.cloneNode(true);
                    if (typeof clone.querySelectorAll === 'function') {
                        clone.querySelectorAll('style, script, noscript, nav, header, footer, .sound_only, .pg_only').forEach(e => e.remove());
                    }
                    const t = (clone.innerText || clone.textContent || '').trim();
                    if (t.length >= 40) textChunks.push(t);
                } catch (e) {}
            }
        };
        walkText(rootNode);
        return textChunks.join('\n\n').trim();
    };

    // 1순위: index.js의 attachShadow 후킹으로 포착된 모든 ShadowRoot 직접 검사
    try {
        const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
        const capturedRoots = win?.__tokisync_shadow_roots || [];
        for (const sr of capturedRoots) {
            const txt = extractFromRoot(sr);
            if (txt && txt.length >= 50) return txt;
        }
    } catch (e) {}

    // 2순위: 지정된 후보 셀렉터(.theme-novel-content, .novel-epub-rendered, article.novel-viewer, #novel_content 등) 순회
    const flatSelectors = [
        '.theme-novel-content',
        '.novel-epub-rendered',
        'article.novel-viewer',
        '#novel_content',
        '.novel-viewer',
        '.view-content'
    ];
    for (const raw of candidateSelectors) {
        if (!raw) continue;
        for (const part of String(raw).split(',').map(s => s.trim()).filter(Boolean)) {
            if (!flatSelectors.includes(part)) flatSelectors.push(part);
        }
    }

    for (const sel of flatSelectors) {
        try {
            const els = doc.querySelectorAll ? Array.from(doc.querySelectorAll(sel)) : [];
            for (const el of els) {
                const txt = extractFromRoot(el);
                if (txt && txt.length >= 50) return txt;
            }
        } catch (e) {}
    }

    // 3순위: 문서 내 임의의 Shadow Host 전체 전수 검사
    try {
        const allEls = doc.querySelectorAll ? Array.from(doc.querySelectorAll('*')) : [];
        for (const el of allEls) {
            if (el.shadowRoot) {
                const txt = extractFromRoot(el.shadowRoot);
                if (txt && txt.length >= 50) return txt;
            }
        }
    } catch (e) {}

    // 4순위: 레거시 폰트 사이즈 스타일 컨테이너 폴백
    try {
        const legacyEl = doc.querySelector('.vw-bot-mini--novel')?.parentElement?.querySelector('div[style*="--novel-font-size"]');
        if (legacyEl) {
            const txt = extractFromRoot(legacyEl);
            if (txt && txt.length >= 50) return txt;
        }
    } catch (e) {}

    return "";
}

async function blobToArrayBuffer(blob) {
    if (blob.arrayBuffer) {
        return await blob.arrayBuffer();
    }
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsArrayBuffer(blob);
    });
}

function sleep(ms, randomRange) {
    if (randomRange) {
        ms = Math.floor(Math.random() * randomRange) + ms;
    }
    return new Promise(resolve => {
        setTimeout(() => resolve(), ms);
    });
}

function getCommonPrefix(str1, str2) {
    if (!str1 || !str2) return '';
    let i = 0;
    while (i < str1.length && i < str2.length && str1[i] === str2[i]) {
        i++;
    }
    let prefix = str1.substring(0, i);
    
    // Remove trailing numbers (which belong to the episode number sequence)
    // By doing this BEFORE trim(), we protect series titles that end in numbers
    // followed by a space (e.g. "Mob Psycho 100 1" -> prefix "Mob Psycho 100 1" -> "Mob Psycho 100 ")
    prefix = prefix.replace(/\d+$/, '');
    prefix = prefix.replace(/[\s\-_]+$/, '');
    
    return prefix.trim();
}

/**
 * 창(Window) 내부에 실제 콘텐츠가 로드될 때까지 폴링 대기
 * 웹툰: .view-padding div img / 소설: #novel_content
 * @param {Window} targetWindow 대기할 대상 창 (현재 창 또는 iframe.contentWindow)
 * @param {number} maxWaitMs 최대 대기 시간 (ms), 기본 8000
 * @param {object} viewerCfg 동적 파서 뷰어 설정
 * @returns {Document|null} 성공 시 Document 객체 반환, 실패/시간초과 시 null
 */
async function waitForContent(targetWindow, maxWaitMs = 8000, viewerCfg = {}) {
    const POLL_INTERVAL = 200;
    const maxAttempts = Math.ceil(maxWaitMs / POLL_INTERVAL);
    
    for (let i = 0; i < maxAttempts; i++) {
        try {
            if (!targetWindow) return null;
            const targetDoc = targetWindow.document;
            const title = targetDoc.title; // CORS 확인용 강제 접근
            
            let imgSelector = '.view-padding div img';
            if (viewerCfg.imageContainer) {
                const itemSel = viewerCfg.imageItem || 'img';
                imgSelector = viewerCfg.imageContainer.split(',').map(c => `${c.trim()} ${itemSel}`).join(', ');
            }
            const novelSelector = viewerCfg.novelContent || '#novel_content';
            
            // [개선] 룰의 exclude/remove 셀렉터를 활용한 정밀한 유효 이미지 판정
            const allImgs = Array.from(targetDoc.querySelectorAll(imgSelector));
            const excludeRule = viewerCfg.exclude || viewerCfg.remove;
            const excludeSelectors = excludeRule 
                ? (Array.isArray(excludeRule) ? excludeRule : [excludeRule]) 
                : [];

            const validImages = allImgs.filter(img => {
                const src = img.src || img.getAttribute('data-src') || img.getAttribute('data-lazy') || img.getAttribute('data-original') || '';
                if (!src || src.startsWith('data:image')) return false;
                const lower = src.toLowerCase();
                if (lower.includes('blank.gif') || lower.includes('loading.gif') || lower.includes('loading-image.gif')) return false;
                if (excludeSelectors.some(sel => img.matches(sel) || img.closest(sel))) return false;
                return true;
            });

            const hasImages = validImages.length >= 3;
            const novelEl = targetDoc.querySelector(novelSelector);
            const hasNovel = novelEl && novelEl.innerText.trim().length > 50;
            
            if (hasImages || hasNovel) {
                const type = hasImages ? 'Webtoon' : 'Novel';
                _ui_index_js__WEBPACK_IMPORTED_MODULE_0__/* .LogBox */ .ej.getInstance().log(`[DOM Poll] ${type} 콘텐츠 감지 (유효 이미지: ${validImages.length}개, ${(i + 1) * POLL_INTERVAL}ms)`, 'DOM:Poll');
                return targetDoc;
            }
        } catch (e) {
            if (e.name === 'SecurityError' || e.message.includes('Blocked a frame')) {
                throw e;
            }
        }
        await sleep(POLL_INTERVAL);
    }
    console.warn(`[DOM Poll] ${maxWaitMs}ms 내 콘텐츠 미감지 — 갈무리 시도`);
    _ui_index_js__WEBPACK_IMPORTED_MODULE_0__/* .LogBox */ .ej.getInstance().warn(`DOM 폴링 타임아웃 ${maxWaitMs}ms — 콘텐츠 미감지, 멈춰서 물 평가`, 'DOM:Poll');
}

async function scrollToLoad(iframeDoc, stallTimeoutMs = 20000, viewerCfg = {}, multiplier = 1.0) {
    const win = iframeDoc.defaultView || iframeDoc.parentWindow;
    if (!win) return;

    const isHidden = document.visibilityState === 'hidden';
    const behavior = isHidden ? 'auto' : 'smooth';
    
    // [개선] 자식 워커 환경인 경우, 부모 창에 postMessage로 로그를 중계하는 가상 로거 프록시를 적용
    let logger = null;
    const isWorker = typeof window !== 'undefined' && window.opener && window.opener !== window;
    
    if (isWorker) {
        logger = {
            log: (msg, context = '') => {
                const prefix = context ? `[${context}] ` : '';
                try {
                    if (window.opener && !window.opener.closed) {
                        window.opener.postMessage({
                            type: 'TOKI_WORKER_LOG',
                            payload: { msg: `${prefix}${msg}`, level: 'info' },
                            timestamp: Date.now()
                        }, '*');
                    }
                } catch (e) {
                    console.log(`[ScrollEngine] ${prefix}${msg}`);
                }
            },
            warn: (msg, context = '') => {
                const prefix = context ? `[${context}] ` : '';
                try {
                    if (window.opener && !window.opener.closed) {
                        window.opener.postMessage({
                            type: 'TOKI_WORKER_LOG',
                            payload: { msg: `${prefix}${msg}`, level: 'warn' },
                            timestamp: Date.now()
                        }, '*');
                    }
                } catch (e) {
                    console.warn(`[ScrollEngine] ${prefix}${msg}`);
                }
            },
            error: (msg, context = '') => {
                const prefix = context ? `[${context}] ` : '';
                try {
                    if (window.opener && !window.opener.closed) {
                        window.opener.postMessage({
                            type: 'TOKI_WORKER_LOG',
                            payload: { msg: `${prefix}${msg}`, level: 'error' },
                            timestamp: Date.now()
                        }, '*');
                    }
                } catch (e) {
                    console.error(`[ScrollEngine] ${prefix}${msg}`);
                }
            }
        };
    } else {
        logger = _ui_index_js__WEBPACK_IMPORTED_MODULE_0__/* .LogBox */ .ej.getInstance();
    }

    logger.log('⏳ [ScrollEngine] 동적 가상화(div ➔ img) 둔갑 대기 스크롤 모드를 작동합니다.', 'DOM:Scroll');

    // 1. 부모 이미지 컨테이너 탐지
    let container = null;
    if (viewerCfg.imageContainer) {
        const containers = viewerCfg.imageContainer.split(',');
        for (const sel of containers) {
            const el = iframeDoc.querySelector(sel.trim());
            if (el) {
                container = el;
                break;
            }
        }
    }

    // 폴백용 이미지 셀렉터 정의 (부모 컨테이너가 없거나 감지 실패 시를 대비)
    let fallbackSelectors = '.view-padding div img, .viewer-main img, #v_content img, .img-tag';
    if (viewerCfg.imageContainer) {
        const itemSel = viewerCfg.imageItem || 'img';
        fallbackSelectors = viewerCfg.imageContainer.split(',').map(c => `${c.trim()} ${itemSel}`).join(', ');
    }

    // ── [케이스 1: 부모 컨테이너가 존재하고 내부 자식 노드들이 확인되는 경우 (가상화 뷰어 직격)] ──
    if (container && container.children && container.children.length > 0) {
        const pageElements = Array.from(container.children);
        logger.log(`🎯 [ScrollEngine] 컨테이너 내 직계 자식 노드 ${pageElements.length}개 발견. 둔갑 추적을 기동합니다.`, 'DOM:Scroll');

        for (let idx = 0; idx < pageElements.length; idx++) {
            const displayIdx = idx + 1;
            
            // 해당 순번의 노드를 부드럽게 화면 중앙에 고정 (Intersection Observer 트리거)
            const initialEl = container.children[idx];
            if (initialEl) {
                initialEl.scrollIntoView({ behavior, block: 'center' });
                if (isHidden) win.dispatchEvent(new Event('scroll'));
            }

            // 둔갑 및 이미지 실시간 완착 대기 루프 (최대 4초 * 배율)
            const SINGLE_PAGE_TIMEOUT = Math.round(4000 * multiplier);
            const POLL_INTERVAL = 200;
            let elapsed = 0;

            while (elapsed < SINGLE_PAGE_TIMEOUT) {
                // 매 주기마다 해당 인덱스의 최신 DOM 노드를 재조회 (div에서 img로 치환되는 동적 상황 대응)
                const currentEl = container.children[idx];
                if (!currentEl) break;

                // 해당 자리가 진짜 img 태그로 바뀌었거나, 자식으로 img 요소를 채웠는지 실시간 판별
                let targetImg = null;
                if (currentEl.tagName === 'IMG') {
                    targetImg = currentEl;
                } else {
                    targetImg = currentEl.querySelector('img');
                }

                // [개선] 1초(1000ms * multiplier) 동안 이미지 엘리먼트 자체가 생성되지 않으면 가상화 이미지 노드가 아닌 것으로 판정 (광고/댓글 등 건너뛰기)
                if (!targetImg && elapsed >= Math.round(1000 * multiplier)) {
                    logger.warn(`⚠️ [Scroll] 페이지 [${displayIdx} / ${pageElements.length}] 이미지 태그 미발견 (무관한 노드로 판단하여 대기 건너뜀)`, 'DOM:Scroll');
                    break;
                }

                // 둔갑 성공 확인 시, 해당 진짜 이미지의 바이너리 로드 완료(complete && naturalWidth > 0)까지 대기
                if (targetImg) {
                    const isLoaded = targetImg.complete && targetImg.naturalWidth > 0;
                    if (isLoaded) {
                        break;
                    }
                }

                logger.log(`⏳ [Scroll] 페이지 [${displayIdx} / ${pageElements.length}] 이미지 둔갑 대기 중... (${elapsed}ms)`, 'DOM:Scroll');
                await sleep(POLL_INTERVAL);
                elapsed += POLL_INTERVAL;
            }

            if (elapsed >= SINGLE_PAGE_TIMEOUT) {
                logger.warn(`⚠️ [Scroll] 페이지 [${displayIdx} / ${pageElements.length}] 둔갑 대기 시간 초과! (다음으로 전진)`, 'DOM:Stall');
            } else {
                logger.log(`✅ [Scroll] 페이지 [${displayIdx} / ${pageElements.length}] 이미지 완착 성공!`, 'DOM:Scroll');
            }

            await sleep(Math.round(100 * multiplier)); // 지연 로딩 방어용 완충 딜레이
        }
    } 
    // ── [케이스 2: 부모 컨테이너가 없거나 자식이 없는 경우 (구형/일반 뷰어 안전 폴백)] ──
    else {
        logger.warn('⚠️ [ScrollEngine] 자식 둔갑 추적 대상 없음. 기존 이미지 탐색 폴백 모드를 가동합니다.', 'DOM:Scroll');
        
        const allImages = Array.from(iframeDoc.querySelectorAll(fallbackSelectors));
        const excludeRule = viewerCfg.exclude || viewerCfg.remove;
        const excludeSelectors = excludeRule 
            ? (Array.isArray(excludeRule) ? excludeRule : [excludeRule]) 
            : [];

        const isDummySrc = (src) => {
            if (!src || src.trim() === '') return true;
            if (src.startsWith('data:image')) return true;
            const lower = src.toLowerCase();
            const dummyFilenames = ['blank.gif', 'loading.gif', 'loading-image.gif', 'pixel.gif', 'spacer.gif', 'transparent.gif', '1x1.gif', 'dot.gif'];
            return dummyFilenames.some(p => lower.includes(p));
        };

        const validImages = allImages.filter(img => {
            const src = img.src || img.getAttribute('data-src') || img.getAttribute('data-lazy') || img.getAttribute('data-original') || '';
            if (isDummySrc(src)) return false;
            if (excludeSelectors.some(sel => img.matches(sel) || img.closest(sel))) return false;
            return true;
        });

        if (validImages.length === 0) {
            logger.warn('⚠️ [ScrollEngine] 유효한 폴백 이미지를 찾지 못했습니다. 물리적 하향 스크롤을 감행합니다.', 'DOM:Scroll');
            win.scrollTo({ top: iframeDoc.documentElement.scrollHeight, behavior });
            if (isHidden) win.dispatchEvent(new Event('scroll'));
            await sleep(1500);
            return;
        }

        logger.log(`🎯 [ScrollEngine] 폴백 이미지 ${validImages.length}개 발견. 순차 로드 스캔 개시.`, 'DOM:Scroll');

        for (let idx = 0; idx < validImages.length; idx++) {
            const img = validImages[idx];
            const displayIdx = idx + 1;

            img.scrollIntoView({ behavior, block: 'center' });
            if (isHidden) win.dispatchEvent(new Event('scroll'));

            const SINGLE_IMAGE_TIMEOUT = Math.round(4000 * multiplier);
            const POLL_INTERVAL = 200;
            let elapsed = 0;

            while (elapsed < SINGLE_IMAGE_TIMEOUT) {
                if (img.complete && img.naturalWidth > 0) break;
                logger.log(`⏳ [Scroll] 폴백 이미지 [${displayIdx} / ${validImages.length}] 로딩 대기 중... (${elapsed}ms)`, 'DOM:Scroll');
                await sleep(POLL_INTERVAL);
                elapsed += POLL_INTERVAL;
            }
            await sleep(Math.round(100 * multiplier));
        }
    }

    // 공통 마무리: 최하단으로 최종 스크롤 꽂아넣기
    win.scrollTo({ top: iframeDoc.documentElement.scrollHeight, behavior });
    if (isHidden) win.dispatchEvent(new Event('scroll'));
    logger.log('🎉 [ScrollEngine] 모든 지연 이미지 수집 및 둔갑 대기 프로세스가 대성공으로 완료되었습니다!', 'DOM:Scroll');
    await sleep(500);
}

// data: JSZip object OR Blob OR Promise<Blob>
async function saveFile(data, filename, type = 'local', extension = 'zip', metadata = {}) {
    const fullFileName = `${filename}.${extension}`;
    
    let content;
    if (data.generateAsync) {
        // [v1.7.3] Native 다운로드 시 확장자 변조 방지를 위해 MIME 타입 명시
        const mimeMap = {
            cbz: 'application/octet-stream', // content-sniffing 방지를 위해 범용 바이너리 타입 사용
            epub: 'application/epub+zip',
            zip: 'application/zip'
        };
        content = await data.generateAsync({ 
            type: "blob",
            mimeType: mimeMap[extension] || 'application/zip'
        });
    } else {
        content = await data; // Unbox promise or use blob directly
    }

    if (type === 'local') {
        // [v1.27.0] 저장 폴더를 지정했으면 그 폴더에 바로 저장하고, 안 되면 일반 다운로드로 저장
        try {
            const savedAs = await (0,_save_folder_js__WEBPACK_IMPORTED_MODULE_1__/* .saveToFolder */ .z$)(fullFileName, content);
            if (savedAs) {
                console.log(`[Local] 지정한 폴더에 저장 완료 (${savedAs})`);
                return true;
            }
        } catch (e) {
            _ui_index_js__WEBPACK_IMPORTED_MODULE_0__/* .LogBox */ .ej.getInstance().warn(`⚠️ 지정한 폴더에 저장하지 못해 일반 다운로드로 저장합니다: ${e.message}`, 'Local');
        }
        console.log(`[Local] 다운로드 중... (${fullFileName})`);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(content);
        link.download = fullFileName;
        link.click();
        const url = link.href;
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        link.remove();
        console.log(`[Local] 완료`);
    } else if (type === 'native') {
        // [v1.6.0] GM_download with subfolder support
        const folderName = metadata.folderName || "TokiSync";
        // Final Path: "TokiSync/SeriesTitle/Filename.zip"
        const finalPath = `TokiSync/${folderName}/${fullFileName}`.replace(/[<>:"|?*]/g, '_'); // Sanitization for safety

        console.log(`[Native] 자동 분류 다운로드 시도... (${finalPath})`);
        const logger = _ui_index_js__WEBPACK_IMPORTED_MODULE_0__/* .LogBox */ .ej.getInstance();

        return new Promise((resolve, reject) => {
            if (typeof GM_download !== 'function') {
                const err = "GM_download 권한이 없거나 지원되지 않는 환경입니다.";
                logger.error(`[Native] 실패: ${err}`);
                reject(new Error(err));
                return;
            }

            GM_download({
                url: URL.createObjectURL(content),
                name: finalPath,
                saveAs: false, // Use browser setting or automatic
                onload: () => {
                   logger.success(`[Native] 자동 저장 완료: ${fullFileName}`);
                   resolve(true);
                },
                onerror: (err) => {
                    const errMsg = err ? (err.error || err.reason || "알 수 없는 오류") : "알 수 없는 오류";
                    if (err && err.error === 'not_whitelisted') {
                        logger.critical(`[Native 방어] 다운로드 차단됨: 지원하지 않는 확장자입니다.\n👉 템퍼몽키 [설정] -> [고급] -> [Whitelisted File Extensions]에 '${extension}' 확장자(cbz/epub)를 추가해주세요.`);
                    } else {
                        logger.error(`[Native] 다운로드 실패: ${errMsg}`);
                    }
                    console.error("[Native Error]", err);
                    reject(new Error(errMsg));
                }
            });
        });
    }
}

/**
 * [v1.8.4] GM_xmlhttpRequest 기반의 안전한 Blob Fetcher
 * 브라우저 fetch()로 인해 발생하는 CORS 및 Referer 차단을 우회합니다.
 * @param {string} url 
 * @param {string} [referer]
 * @returns {Promise<Blob>}
 */
/**
 * Retry-After 헤더(초 또는 HTTP 날짜)를 밀리초로 변환 (없으면 0)
 */
function parseRetryAfter(rawHeaders) {
    try {
        const m = String(rawHeaders || '').match(/^retry-after:\s*(.+)$/im);
        if (!m) return 0;
        const v = m[1].trim();
        if (/^\d+$/.test(v)) return Math.min(parseInt(v, 10) * 1000, 30 * 60 * 1000);
        const t = Date.parse(v);
        return isNaN(t) ? 0 : Math.max(0, Math.min(t - Date.now(), 30 * 60 * 1000));
    } catch (e) {
        return 0;
    }
}

async function fetchBlobWithXHR(url, referer) {
    // 35초 절대 강제 타임아웃 프로미스 정의 (CORS/샌드박스 먹통 상황 방어용 극약 처방)
    let timeoutTimer = null;
    const forceTimeoutPromise = new Promise((_, reject) => {
        timeoutTimer = setTimeout(() => {
            reject(new Error(`절대 타임아웃 한계(35초) 초과로 다운로드를 강제 건너뛰었습니다.`));
        }, 35000);
    });

    const downloadPromise = (async () => {
        // 1. GM_xmlhttpRequest API 유효성 검사 및 표준 fetch 1차 폴백 우회
        if (typeof GM_xmlhttpRequest === 'undefined') {
            console.warn('[TokiSync Utils] GM_xmlhttpRequest가 팝업 환경에서 유효하지 않습니다. 표준 fetch API로 즉시 대체합니다:', url);
            try {
                const resp = await fetch(url, {
                    mode: 'cors',
                    credentials: 'include'
                });
                if (!resp.ok) { const e = new Error(`HTTP status ${resp.status}`); e.status = resp.status; throw e; }
                return await resp.blob();
            } catch (fetchErr) {
                throw new Error(`Standard Fetch 실패 (CORS 또는 네트워크 장애): ${fetchErr.message} -> ${url}`);
            }
        }

        return new Promise((resolve, reject) => {
            try {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: url,
                    headers: {
                        "Referer": referer || window.location.href,
                        "User-Agent": navigator.userAgent
                    },
                    responseType: 'blob',
                    timeout: 25000, // 25초 네트워크 타임아웃으로 조정
                    onload: (res) => {
                        if (res.status >= 200 && res.status < 300) {
                            resolve(res.response);
                        } else {
                            // [v1.27.0] 자동 속도 조절이 403/429 등 제한 신호를 구분할 수 있도록 상태 코드와 Retry-After를 첨부
                            const httpErr = new Error(`HTTP ${res.status}: ${url}`);
                            httpErr.status = res.status;
                            httpErr.retryAfterMs = parseRetryAfter(res.responseHeaders);
                            reject(httpErr);
                        }
                    },
                    onerror: (err) => {
                        console.warn('[TokiSync Utils] GM_xmlhttpRequest 오류 감지. fetch 폴백을 발동합니다:', url);
                        fetch(url, { mode: 'cors', credentials: 'include' })
                            .then(r => {
                                if (!r.ok) { const e = new Error(`HTTP status ${r.status}`); e.status = r.status; throw e; }
                                return r.blob();
                            })
                            .then(resolve)
                            .catch(e => reject(new Error(`GM_xmlhttpRequest 에러 및 fetch 폴백 실패: ${e.message}`)));
                    },
                    ontimeout: () => {
                        console.warn('[TokiSync Utils] GM_xmlhttpRequest 25초 타임아웃. fetch 폴백 시도:', url);
                        fetch(url, { mode: 'cors', credentials: 'include' })
                            .then(r => {
                                if (!r.ok) { const e = new Error(`HTTP status ${r.status}`); e.status = r.status; throw e; }
                                return r.blob();
                            })
                            .then(resolve)
                            .catch(reject);
                    }
                });
            } catch (e) {
                console.error('[TokiSync Utils] GM_xmlhttpRequest 호출 중 예외 발생, 일반 fetch로 긴급 우회:', e);
                fetch(url, { mode: 'cors', credentials: 'include' })
                    .then(r => {
                        if (!r.ok) { const e = new Error(`HTTP status ${r.status}`); e.status = r.status; throw e; }
                        return r.blob();
                    })
                    .then(resolve)
                    .catch(reject);
            }
        });
    })();

    try {
        const result = await Promise.race([downloadPromise, forceTimeoutPromise]);
        return result;
    } finally {
        if (timeoutTimer) clearTimeout(timeoutTimer);
    }
}


/***/ }),

/***/ 929:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   extractEpisodeData: function() { return /* binding */ extractEpisodeData; }
/* harmony export */ });
/* harmony import */ var _utils_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(924);
/* harmony import */ var _logger_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(569);



/**
 * 뷰어 페이지(또는 팝업 워커) 내에서 직접 데이터를 추출하는 범용 모듈
 * 
 * @param {Document} targetDoc 대상 문서 객체 (현재 창의 document 또는 iframe 내부 document)
 * @param {Object} parser 선택된 사이트의 GenericParser 인스턴스
 * @param {Object} siteInfo 사이트 메타데이터 (category 등)
 * @param {boolean} isStaticDoc XHR로 가져온 정적 HTML인지 여부
 * @returns {Promise<Object>} 추출 결과 { urls: string[], content: string, title: string, episodeTitle: string }
 */
async function extractEpisodeData(targetDoc, parser, siteInfo, isStaticDoc = false) {
    const isNovel = (siteInfo.category === 'Novel' || siteInfo.category === 'novel');
    const viewerCfg = parser.rule.viewer || {};

    let extractedData = {
        urls: [],
        content: "",
        seriesTitle: "",
        episodeTitle: "",
        episodeNum: ""
    };

    // 1. 소설 텍스트 추출 로직
    if (isNovel) {
        extractedData.content = parser.getNovelContent(targetDoc);
    } 
    // 2. 웹툰 이미지 추출 로직
    else {
        // 초기 파싱 (정규식/DOM)
        const initialUrls = parser.getImageList(targetDoc);

        // 물리 스크롤 대기 (정적 문서는 스킵)
        if (!isStaticDoc && targetDoc.defaultView) {
            await (0,_utils_js__WEBPACK_IMPORTED_MODULE_0__/* .scrollToLoad */ .Vs)(targetDoc, 20000, viewerCfg);
        } else {
            console.log('[Extractor] 정적 문서이거나 Window 객체가 없어 스크롤을 건너뜁니다.');
        }

        // 스크롤 후 최종 파싱
        let finalUrls = isStaticDoc ? initialUrls : parser.getImageList(targetDoc);

        // Dummy(Placeholder) 우회 병합
        const mergedUrls = finalUrls.map((final, idx) => {
            const initial = initialUrls[idx];
            if (final.isDummy && initial && !initial.isDummy) {
                console.log(`[Extractor] Placeholder 우회: ${final.url.split('/').pop()} -> ${initial.url.split('/').pop()}`);
                return initial.url;
            }
            return final.url;
        }).filter(url => url !== "");

        _logger_js__WEBPACK_IMPORTED_MODULE_1__.logger.log(`[Extractor] 이미지 ${mergedUrls.length}개 감지`, 'Extractor');

        // 이미지 감지 0개 시 1.5초 대기 후 재시도
        if (mergedUrls.length === 0 && !isStaticDoc) {
            _logger_js__WEBPACK_IMPORTED_MODULE_1__.logger.warn('[Extractor] 이미지 0개 — 1.5초 후 재파싱 시도', 'Extractor');
            await (0,_utils_js__WEBPACK_IMPORTED_MODULE_0__/* .sleep */ .yy)(1500);
            const retryUrls = parser.getImageList(targetDoc);
            if (retryUrls.length > 0) mergedUrls.push(...retryUrls.map(u => u.url).filter(u => u !== ""));
            _logger_js__WEBPACK_IMPORTED_MODULE_1__.logger.log(`[Extractor] 재파싱 결과: ${mergedUrls.length}개`, 'Extractor');
        }

        extractedData.urls = mergedUrls;
    }

    // 3. 메타데이터 (작품명, 에피소드 제목) 자체 추출 시도
    // 뷰어 페이지에서 직접 단건 실행하거나 팝업 워커일 경우를 대비함
    try {
        if (parser.getViewerMetadata) {
            const metadata = parser.getViewerMetadata(targetDoc);
            extractedData.seriesTitle = metadata.seriesTitle;
            extractedData.episodeTitle = metadata.episodeTitle;
            extractedData.episodeNum = metadata.episodeNum;
        }
    } catch (e) {
        console.warn("[Extractor] 뷰어 메타데이터 추출 실패:", e);
    }

    return extractedData;
}


/***/ }),

/***/ 939:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   u: function() { return /* binding */ AutoDomDiscoverer; }
/* harmony export */ });
/**
 * AutoDomDiscoverer
 * 정규식이나 수동 JSON 규칙 작성 없이 현재 페이지의 DOM 구조를 휴리스틱으로 분석하여
 * 즉석에서 GenericParser 호환 규칙(Rule)을 추론 및 생성하는 자율형 파서 엔진.
 */

class AutoDomDiscoverer {
    /**
     * 짧은 CSS 셀렉터 생성 (tag.class1.class2)
     */
    static shortSelector(el) {
        if (!el || !el.tagName) return null;
        const tag = el.tagName.toLowerCase();
        if (el.id && /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(el.id)) {
            return `${tag}#${el.id}`;
        }
        const cls = (typeof el.className === 'string' && el.className.trim())
            ? '.' + el.className.trim().split(/\s+/).filter(c => !/^(active|selected|hover|open|ready|on|off|--)/.test(c) && !c.includes('--')).slice(0, 2).join('.')
            : '';
        return `${tag}${cls === '.' ? '' : cls}`;
    }

    /**
     * URL 및 DOM 시그니처를 기반으로 카테고리(Webtoon / Manga / Novel) 자동 판별
     */
    static inferCategory(doc, url = '') {
        const lowerUrl = (url || doc?.URL || '').toLowerCase();
        if (/\/(novel|book|fiction|webnovel)(\/|\?|$)/.test(lowerUrl)) return 'Novel';
        if (/\/(manhwa|manga|comic)(\/|\?|$)/.test(lowerUrl)) return 'Manga';
        if (/\/(webtoon|toon)(\/|\?|$)/.test(lowerUrl)) return 'Webtoon';

        if (doc && typeof doc.querySelector === 'function') {
            if (doc.querySelector('article.novel-viewer, #novel_content, .novel-viewer, ul.novel-eps, .nd-info')) {
                return 'Novel';
            }
            const crumbText = doc.querySelector('.crumb, .breadcrumb, nav')?.textContent || '';
            if (crumbText.includes('소설')) return 'Novel';
            if (crumbText.includes('만화') || crumbText.includes('코믹')) return 'Manga';
        }
        return 'Webtoon';
    }

    /**
     * 매칭된 규칙이 실제 현재 문서의 DOM 구조와 호환되는지 검증
     * (예: newtoki1.org가 이름 때문에 구형 toki_common에 매칭되었으나 실제 DOM은 v2 구조인 경우 감지)
     */
    static isRuleCompatibleWithDom(rule, doc) {
        if (!rule || !doc || typeof doc.querySelector !== 'function') return true;

        const listContSel = rule.list?.container;
        const viewerImgSel = rule.viewer?.imageContainer;
        const viewerNovelSel = rule.viewer?.novelContent;
        const metaTitleSel = typeof rule.meta?.title === 'string' ? rule.meta.title : rule.meta?.title?.selector;

        // 현재 페이지가 알려진 다른 아키텍처(예: v2 엔진 vs 구형 그누보드)의 명확한 시그니처를 갖고 있는지 확인
        const hasV2Signature = Boolean(
            doc.querySelector('ul.ep-list-v2, h1.hero-v2-title, div.vw-imgs, article.novel-viewer, ul.novel-eps, div.nd-info')
        );
        const hasLegacyGnuboardSignature = Boolean(
            doc.querySelector('.list-body, .view-padding, #novel_content, .view-title')
        );

        // 구형 규칙(toki_common 등)이 매칭되었는데 실제 DOM은 신형 v2 시그니처만 존재하는 경우 -> 비호환(false)
        if (listContSel === '.list-body' && hasV2Signature && !hasLegacyGnuboardSignature) {
            return false;
        }
        // 반대로 v2 규칙이 매칭되었는데 실제 DOM은 구형 그누보드 시그니처만 존재하는 경우 -> 비호환(false)
        if ((listContSel === 'ul.ep-list-v2' || listContSel === 'ul.novel-eps') && hasLegacyGnuboardSignature && !hasV2Signature) {
            return false;
        }

        // 목록 컨테이너, 뷰어 컨테이너, 메타 타이틀 중 하나라도 현재 DOM에 존재하면 호환으로 판정
        try {
            if (listContSel && doc.querySelector(listContSel)) return true;
            if (viewerImgSel && doc.querySelector(viewerImgSel)) return true;
            if (viewerNovelSel && doc.querySelector(viewerNovelSel)) return true;
            if (metaTitleSel && doc.querySelector(metaTitleSel)) return true;
        } catch (e) {}

        // 만약 현재 규칙의 셀렉터가 아무것도 매칭되지 않는데, 휴리스틱 탐색기가 유효한 목록/뷰어를 찾을 수 있다면 비호환(false) 반환
        const discovered = this.discover(doc, doc.URL || '');
        if (discovered && discovered._confidence >= 0.6) {
            return false;
        }

        return true;
    }

    /**
     * 현재 DOM을 분석하여 메타데이터 셀렉터 추론
     */
    static inferMeta(doc) {
        const meta = {};
        if (!doc || typeof doc.querySelector !== 'function') return meta;

        const isJunkTitle = (txt) => {
            if (!txt) return true;
            const c = txt.replace(/\s*\|\s*.*$/, '').replace(/\s+-\s+(?:북토끼|마나토끼|뉴토끼|블랙툰|웹툰|일본만화|웹소설|소설|만화).*$/i, '').trim();
            if (!c || c.length < 2) return true;
            if (/^(?:뉴토끼|북토끼|마나토끼|블랙툰|홈|메인|웹툰|일반웹툰|성인웹툰|완결웹툰|만화|일본만화|완결만화|소설|웹소설|완결소설|로그인|회원가입|검색|공지사항)(\s+.*)?$/i.test(c)) return true;
            if (/미리보기|팝업레이어|로그인/.test(c)) return true;
            return false;
        };

        const titleCandidates = [
            'h1.hero-v2-title',
            'div.nd-info > h1',
            '.nd-title',
            'h1.title',
            'h1.series-title',
            '.view-title .view-content strong',
            '.view-title h1',
            '.hero h1',
            'main h1'
        ];
        for (const sel of titleCandidates) {
            try {
                const el = doc.querySelector(sel);
                if (el && !el.closest?.('header, nav, #hd, #header, .header, .navbar, .modal') && !isJunkTitle(el.textContent)) {
                    meta.title = sel;
                    break;
                }
            } catch (e) {}
        }
        if (!meta.title) {
            const metaSubj = doc.querySelector('meta[name="subject"]');
            if (metaSubj && !isJunkTitle(metaSubj.getAttribute('content'))) {
                meta.title = { selector: 'meta[name="subject"]', attr: 'content' };
            } else if (doc.querySelector('meta[property="og:title"]') && !isJunkTitle(doc.querySelector('meta[property="og:title"]').getAttribute('content'))) {
                meta.title = { selector: 'meta[property="og:title"]', attr: 'content' };
            } else {
                const h1s = Array.from(doc.querySelectorAll('h1, h2'));
                for (const h of h1s) {
                    if (!h.closest?.('header, nav, #hd, #header, .header, .navbar, .modal') && !isJunkTitle(h.textContent)) {
                        meta.title = this.shortSelector(h) || 'h1';
                        break;
                    }
                }
            }
        }

        const authorCandidates = [
            'div.hero-v2-author',
            'div.nd-meta span:first-child',
            '.nd-author',
            '.author-name',
            '[class*="author"]',
            '.view-content'
        ];
        for (const sel of authorCandidates) {
            try {
                const el = doc.querySelector(sel);
                if (el && el.textContent && el.textContent.trim().length > 0 && el.textContent.trim().length < 100) {
                    meta.author = sel;
                    break;
                }
            } catch (e) {}
        }

        const thumbCandidates = [
            { selector: 'div.hero-v2-thumb > img', attr: 'src' },
            { selector: 'div.nd-thumb img', attr: 'src' },
            { selector: 'img[itemprop="image"]', attr: 'src' },
            { selector: '.series-thumb img, .cover img, img[class*="thumb"]', attr: 'src' },
            { selector: 'meta[property="og:image"]', attr: 'content' }
        ];
        for (const cand of thumbCandidates) {
            try {
                const el = doc.querySelector(cand.selector);
                if (el && el.getAttribute(cand.attr)) {
                    meta.thumb = cand;
                    break;
                }
            } catch (e) {}
        }

        if (doc.querySelector('span.pill-status')) {
            meta.status = 'span.pill-status';
        }
        if (doc.querySelector('div.hero-v2-tags')) {
            meta.tags = 'div.hero-v2-tags';
        }

        return meta;
    }

    /**
     * 현재 DOM을 분석하여 에피소드 목록(List) 셀렉터 추론
     */
    static inferList(doc) {
        if (!doc || typeof doc.querySelectorAll !== 'function') return null;

        // 1. 알려진 표준 아키텍처 프리셋 우선 검사
        const presets = [
            {
                container: 'ul.ep-list-v2',
                item: 'li.ep-row-v2',
                num: 'span.ep-row-v2-no',
                title: '.ep-row-v2-title strong',
                sub: { selector: 'span.sub', regex: '\\[(.*?)\\]' },
                link: { selector: 'a.ep-row-v2-link', attr: 'href' },
                date: 'span.ep-row-v2-date'
            },
            {
                container: 'ul.novel-eps',
                item: 'li',
                num: 'span.ne-num',
                title: 'span.ne-title',
                sub: { selector: 'span.sub', regex: '\\[(.*?)\\]' },
                link: { selector: 'a', attr: 'href' },
                date: 'span.ne-date'
            },
            {
                container: '.list-body',
                item: 'li',
                num: ['.wr-num', 'span.no'],
                title: 'a',
                link: { selector: 'a', attr: 'href' }
            },
            {
                container: '#toon_list',
                item: '#toon_list > div.card',
                num: 'p',
                title: 'p',
                link: { selector: 'a', attr: 'href' }
            }
        ];

        for (const preset of presets) {
            try {
                const cont = doc.querySelector(preset.container);
                if (cont && cont.querySelectorAll(preset.item).length > 0) {
                    return { ...preset, _presetMatched: true };
                }
            } catch (e) {}
        }

        // 2. 범용 휴리스틱 컨테이너 스캔 (반복되는 자식 + 링크 + 회차 번호 패턴 점수화)
        const candidates = Array.from(doc.querySelectorAll('ul, ol, tbody, div[class*="list"], div[class*="ep"], section[class*="ep"]'));
        let bestContainer = null;
        let bestItemTag = 'li';
        let bestScore = 0;

        for (const cand of candidates) {
            const children = Array.from(cand.children || []);
            if (children.length < 2) continue;

            // 자식 중 가장 빈도가 높은 태그 확인
            const tagCounts = {};
            for (const ch of children) {
                const t = ch.tagName ? ch.tagName.toLowerCase() : '';
                if (t) tagCounts[t] = (tagCounts[t] || 0) + 1;
            }
            const topEntry = Object.entries(tagCounts).sort((a, b) => b[1] - a[1])[0];
            if (!topEntry || topEntry[1] < 2) continue;

            const itemTag = topEntry[0];
            const items = children.filter(c => c.tagName.toLowerCase() === itemTag);
            const sample = items.slice(0, Math.min(5, items.length));

            let withLink = 0;
            let withNum = 0;
            for (const item of sample) {
                const a = item.tagName === 'A' ? item : item.querySelector('a[href]');
                if (a && a.getAttribute('href') && !a.getAttribute('href').startsWith('#') && !a.getAttribute('href').startsWith('javascript')) {
                    withLink++;
                }
                const text = item.textContent || '';
                if (/\d+/.test(text)) {
                    withNum++;
                }
            }

            if (withLink === 0) continue;
            const linkRatio = withLink / sample.length;
            const numRatio = withNum / sample.length;
            if (linkRatio < 0.6) continue;

            const clsBonus = /(ep|episode|chapter|list|toon|novel|row)/i.test(`${cand.className || ''} ${cand.id || ''}`) ? 15 : 0;
            const score = (items.length * linkRatio * (0.5 + 0.5 * numRatio)) + clsBonus;

            if (score > bestScore) {
                bestScore = score;
                bestContainer = cand;
                bestItemTag = itemTag;
            }
        }

        if (!bestContainer || bestScore < 3) return null;

        const containerSelector = this.shortSelector(bestContainer) || 'ul';
        const sampleItem = bestContainer.querySelector(bestItemTag);
        if (!sampleItem) return null;

        const itemSelector = this.shortSelector(sampleItem) || bestItemTag;

        // 내부 필드(num, title, link, date) 추론
        let numSelector = itemSelector;
        let titleSelector = 'a';
        let linkSelector = 'a';
        let dateSelector = '';

        const subEls = Array.from(sampleItem.querySelectorAll('span, div, strong, b, p, td, a'));
        const numCand = subEls.find(el => {
            const cls = `${el.className || ''}`;
            const txt = (el.textContent || '').trim();
            return (/(num|no|idx|order)/i.test(cls) && /\d+/.test(txt)) || /^\d+\s*(화|회|편)?$/.test(txt);
        });
        if (numCand) {
            numSelector = this.shortSelector(numCand) || 'span';
        }

        const titleCand = subEls.find(el => {
            const cls = `${el.className || ''}`;
            return /(title|subject|name|tit)/i.test(cls) && (el.textContent || '').trim().length > 1;
        }) || sampleItem.querySelector('strong, b, a');
        if (titleCand) {
            titleSelector = this.shortSelector(titleCand) || 'a';
        }

        const anchorCand = sampleItem.tagName === 'A' ? sampleItem : sampleItem.querySelector('a[href]');
        if (anchorCand) {
            linkSelector = sampleItem.tagName === 'A' ? '' : (this.shortSelector(anchorCand) || 'a');
        }

        const dateCand = subEls.find(el => /(date|time|reg)/i.test(`${el.className || ''}`) || /\d{2,4}[.\-/]\d{1,2}[.\-/]\d{1,2}/.test((el.textContent || '').trim()));
        if (dateCand) {
            dateSelector = this.shortSelector(dateCand) || '';
        }

        return {
            container: containerSelector,
            item: itemSelector,
            num: numSelector,
            title: titleSelector,
            link: { selector: linkSelector || 'a', attr: 'href' },
            ...(dateSelector ? { date: dateSelector } : {})
        };
    }

    /**
     * 현재 DOM을 분석하여 뷰어(Viewer) 셀렉터 추론
     */
    static inferViewer(doc, category = 'Webtoon') {
        const isNovel = (category === 'Novel' || category === 'novel');
        if (isNovel) {
            const novelSelectors = [
                'article.novel-viewer',
                '#novel_content',
                '.novel-viewer',
                '.novel-epub-rendered',
                '.theme-novel-content',
                'div.view-content',
                'main article'
            ];
            let chosenNovelSel = 'article.novel-viewer, #novel_content';
            if (doc && typeof doc.querySelector === 'function') {
                for (const sel of novelSelectors) {
                    try {
                        if (doc.querySelector(sel)) {
                            chosenNovelSel = sel;
                            break;
                        }
                    } catch (e) {}
                }
            }
            return {
                fetchMethod: 'api',
                decryptApi: {
                    endpoint: '/api/novel-content',
                    cookieName: 'nv',
                    clientHeader: 'shadow-v2'
                },
                seriesTitle: 'div.crumb a:last-of-type, meta[property="og:title"]',
                episodeTitle: 'h1.ne-h1, h1, .view-title',
                episodeNum: 'div.crumb strong',
                novelContent: chosenNovelSel,
                imageContainer: chosenNovelSel,
                imageItem: 'p',
                lazyAttrOptions: []
            };
        }

        // 웹툰/만화 뷰어 컨테이너 탐지
        const knownImageContainers = [
            'div.vw-imgs',
            'div#toon_content_imgs',
            'div.view-padding',
            'div.viewer',
            'main.vw-main',
            '.viewer-images',
            '#v_content'
        ];
        let chosenContainer = 'div.vw-imgs, div#toon_content_imgs, div.view-padding, div.viewer, main.vw-main';

        if (doc && typeof doc.querySelectorAll === 'function') {
            for (const sel of knownImageContainers) {
                try {
                    const el = doc.querySelector(sel);
                    if (el && el.querySelectorAll('img').length >= 2) {
                        chosenContainer = sel;
                        break;
                    }
                } catch (e) {}
            }

            // 알려진 컨테이너가 없으면 이미지 밀도가 가장 높은 부모 요소를 자동 탐색
            if (chosenContainer.includes(',')) {
                const allImgs = Array.from(doc.querySelectorAll('img'));
                const parentCounts = new Map();
                for (const img of allImgs) {
                    const parent = img.parentElement;
                    if (!parent || parent.tagName === 'BODY') continue;
                    parentCounts.set(parent, (parentCounts.get(parent) || 0) + 1);
                }
                let bestParent = null;
                let maxImgs = 3; // 최소 4장 이상
                for (const [parent, count] of parentCounts.entries()) {
                    if (count > maxImgs) {
                        maxImgs = count;
                        bestParent = parent;
                    }
                }
                if (bestParent) {
                    const autoSel = this.shortSelector(bestParent);
                    if (autoSel && autoSel !== 'div') {
                        chosenContainer = `${autoSel}, ${chosenContainer}`;
                    }
                }
            }
        }

        return {
            fetchMethod: 'iframe',
            keyDiscovery: {
                regex: "data_attribute\\s*:\\s*['\"]([^'\"]+)['\"]",
                prefix: 'data-'
            },
            imageContainer: chosenContainer,
            imageItem: 'img',
            lazyAttrOptions: [
                'data-src',
                'data-lazy',
                'data-original',
                'o-src',
                'data-url',
                'data-img',
                'src'
            ],
            seriesTitle: 'div.crumb a:last-of-type, meta[property="og:title"]',
            episodeTitle: 'h1, .view-title, .vw-head-title',
            episodeNum: 'div.crumb strong'
        };
    }

    /**
     * 현재 문서(doc)와 URL을 종합 분석하여 즉시 실행 가능한 완전한 파서 규칙 객체를 반환
     */
    static discover(doc, url = '') {
        const targetUrl = url || doc?.URL || (typeof location !== 'undefined' ? location.href : '');
        let hostname = 'unknown';
        let pathname = '/';
        try {
            const parsed = new URL(targetUrl);
            hostname = parsed.hostname.replace(/^www\./, '');
            pathname = parsed.pathname;
        } catch (e) {}

        const category = this.inferCategory(doc, targetUrl);
        const meta = this.inferMeta(doc);
        const list = this.inferList(doc);
        const viewer = this.inferViewer(doc, category);

        // 신뢰도(confidence) 산출: 목록이나 뷰어 시그니처, 또는 URL 카테고리 경로가 명확한지 판단
        let confidence = 0;
        if (list) confidence += list._presetMatched ? 0.7 : 0.5;
        if (meta.title) confidence += 0.2;
        if (/\/(webtoon|manhwa|manga|comic|toon|novel)(\/|$)/i.test(pathname)) confidence += 0.3;
        if (doc && typeof doc.querySelector === 'function' && doc.querySelector('div.vw-imgs, div.view-padding, article.novel-viewer, #novel_content, div#toon_content_imgs')) {
            confidence += 0.6;
        }

        if (confidence < 0.4) {
            return null;
        }

        if (list && list._presetMatched) {
            delete list._presetMatched;
        }

        const catSlug = category.toLowerCase();
        const hostSlug = hostname.replace(/[^a-zA-Z0-9]/g, '_');
        const pathSegMatch = pathname.match(/^\/(webtoon|manhwa|manga|comic|toon|novel)/i);
        const pathPattern = pathSegMatch ? `\/${pathSegMatch[1].toLowerCase()}\/.*` : '.*';
        const escapedHost = hostname.replace(/\./g, '\\.');

        return {
            id: `auto_${hostSlug}_${catSlug}`,
            name: `[자동 추론] ${hostname} (${category})`,
            _autoDiscovered: true,
            _confidence: Number(confidence.toFixed(2)),
            urlPattern: `.*${escapedHost}${pathPattern}`,
            category,
            meta: Object.keys(meta).length > 0 ? meta : {
                title: 'h1.hero-v2-title, div.nd-info > h1, h1',
                author: 'div.hero-v2-author, div.nd-meta span:first-child, .view-content',
                thumb: { selector: 'div.hero-v2-thumb > img, div.nd-thumb img, img[itemprop="image"]', attr: 'src' }
            },
            list: list || {
                container: 'ul.ep-list-v2, ul.novel-eps, .list-body',
                item: 'li',
                num: ['span.ep-row-v2-no', 'span.ne-num', '.wr-num', 'span.no'],
                title: '.ep-row-v2-title strong, span.ne-title, a',
                link: { selector: 'a', attr: 'href' }
            },
            viewer
        };
    }
}


/***/ }),

/***/ 953:
/***/ (function(__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) {

/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   C9: function() { return /* binding */ numberEpisodes; },
/* harmony export */   LW: function() { return /* binding */ findEpisode; },
/* harmony export */   M_: function() { return /* binding */ isPrologueTitle; },
/* harmony export */   Us: function() { return /* binding */ toEpisodeInt; }
/* harmony export */ });
/**
 * 회차 번호 도우미: 0화(프롤로그)를 "번호 없음"과 구분해 다루고, 목록 순번과 제목 번호가 어긋난 목록을 맞춥니다.
 */

/** 정수 회차 번호 (0 포함). 읽을 수 없으면 null */
const toEpisodeInt = (value) => {
    const n = parseInt(String(value ?? '').trim(), 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
};

/** 제목이 프롤로그(0화)인지 */
const isPrologueTitle = (title) => /프롤로그|prologue|(^|[^\d])0+\s*(화|회|편)/i.test(String(title || ''));

const titleNumber = (title) => {
    const m = String(title || '').match(/(\d+)\s*(?:화|회)/);
    return m ? parseInt(m[1], 10) : null;
};

/**
 * 목록 항목마다 실제 회차 번호 n을 매김 (목록 순서는 최신 회차가 앞이라고 봄)
 * - 번호를 하나도 못 읽은 목록: 뒤에서부터 순번을 붙임 (맨 뒤가 프롤로그면 0부터)
 * - 번호 칸이 순번이라 프롤로그=1, 1화=2처럼 밀린 목록: 제목의 번호에 맞춰 되돌림 (1~3칸 차이만)
 * @param {Array<{ num: string, rawNum?: string, title: string }>} parsed
 * @param {{ complete?: boolean }} options complete=false면 목록의 일부 페이지: 번호를 못 읽어도 순번을 붙이지 않음
 */
const numberEpisodes = (parsed, { complete = true } = {}) => {
    const list = parsed.map(p => ({ ...p, n: toEpisodeInt(p.rawNum ?? p.num) ?? 0 }));
    if (list.length === 0) return list;
    if (list.every(p => p.n === 0)) {
        if (!complete) return list;
        const base = isPrologueTitle(list[list.length - 1].title) ? 1 : 0;
        list.forEach((p, idx) => { p.n = list.length - idx - base; });
        return list;
    }
    const votes = new Map();
    list.forEach(p => {
        const t = titleNumber(p.title);
        if (t !== null && p.n > 0) votes.set(p.n - t, (votes.get(p.n - t) || 0) + 1);
    });
    const shift = [1, 2, 3].sort((a, b) => (votes.get(b) || 0) - (votes.get(a) || 0))[0];
    if ((votes.get(shift) || 0) > (votes.get(0) || 0)) {
        list.forEach(p => { p.n = Math.max(0, p.n - shift); });
    }
    return list;
};

/**
 * 번호를 매긴 목록에서 원하는 회차 찾기
 * 0은 제목이 프롤로그인 항목 중 1화에 가장 가까운 것 ("2부 프롤로그"나 공지를 0화로 오인하지 않게)
 */
const findEpisode = (list, want) => {
    if (want !== 0) return list.find(p => p.n === want) || null;
    const zeros = list.map((p, idx) => ({ p, idx })).filter(x => x.p.n === 0);
    const firstIdx = list.findIndex(p => p.n === 1);
    if (firstIdx < 0) return zeros.length === 1 && list.length === 1 ? zeros[0].p : null;
    const prologue = zeros.filter(x => isPrologueTitle(x.p.title))
        .sort((a, b) => Math.abs(a.idx - firstIdx) - Math.abs(b.idx - firstIdx))[0];
    if (prologue) return prologue.p;
    // 제목에 프롤로그라고 적혀 있지 않으면, 1화 바로 옆에 있는 번호 없는 항목만 0화로 봄
    const next = zeros.find(x => Math.abs(x.idx - firstIdx) === 1 && !/공지|안내|notice/i.test(x.p.title));
    return next ? next.p : null;
};


/***/ })

/******/ 	});
/************************************************************************/
/******/ 	// The module cache
/******/ 	var __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		var cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		var module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		__webpack_modules__[moduleId](module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
/******/ 	/* webpack/runtime/define property getters */
/******/ 	!function() {
/******/ 		// define getter functions for harmony exports
/******/ 		__webpack_require__.d = function(exports, definition) {
/******/ 			for(var key in definition) {
/******/ 				if(__webpack_require__.o(definition, key) && !__webpack_require__.o(exports, key)) {
/******/ 					Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
/******/ 				}
/******/ 			}
/******/ 		};
/******/ 	}();
/******/ 	
/******/ 	/* webpack/runtime/hasOwnProperty shorthand */
/******/ 	!function() {
/******/ 		__webpack_require__.o = function(obj, prop) { return Object.prototype.hasOwnProperty.call(obj, prop); }
/******/ 	}();
/******/ 	
/******/ 	/* webpack/runtime/make namespace object */
/******/ 	!function() {
/******/ 		// define __esModule on exports
/******/ 		__webpack_require__.r = function(exports) {
/******/ 			if(typeof Symbol !== 'undefined' && Symbol.toStringTag) {
/******/ 				Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
/******/ 			}
/******/ 			Object.defineProperty(exports, '__esModule', { value: true });
/******/ 		};
/******/ 	}();
/******/ 	
/************************************************************************/
var __webpack_exports__ = {};

// EXTERNAL MODULE: ./src/core/utils.js
var utils = __webpack_require__(924);
// EXTERNAL MODULE: ./src/core/parsers/GenericParser.js + 1 modules
var GenericParser = __webpack_require__(443);
// EXTERNAL MODULE: ./src/core/parsers/RuleManager.js
var RuleManager = __webpack_require__(543);
// EXTERNAL MODULE: ./src/core/parsers/AutoDomDiscoverer.js
var AutoDomDiscoverer = __webpack_require__(939);
;// ./src/core/detector.js



/**
 * detectSite
 * Detects the current site and returns site info.
 * Supports dynamic JSON rules AND automatic DOM structure heuristic inference.
 * @returns {Promise<Object|null>}
 */
async function detectSite(doc = (typeof document !== 'undefined' ? document : null)) {
    const url = (doc && doc.URL) || (typeof window !== 'undefined' ? window.location.href : '');
    let protocolDomain = '';
    try {
        const parsed = new URL(url);
        protocolDomain = parsed.origin;
    } catch (e) {
        if (typeof window !== 'undefined' && window.location) {
            protocolDomain = `${window.location.protocol}//${window.location.hostname}`;
        }
    }

    // URL 및 DOM 기반 실제 카테고리 추론 (웹툰/만화 = 이미지 CBZ, 소설 = 텍스트 EPUB/TXT 자동 판별 보장)
    const inferredCategory = AutoDomDiscoverer/* AutoDomDiscoverer */.u.inferCategory(doc, url);

    // 1. Dynamic Rule Matching
    const matchedRule = await RuleManager/* RuleManager */.u.matchRule(url);
    if (matchedRule) {
        if (!doc || AutoDomDiscoverer/* AutoDomDiscoverer */.u.isRuleCompatibleWithDom(matchedRule, doc)) {
            const effectiveCategory = /\/(novel|book|webtoon|toon|manhwa|manga|comic)(\/|\?|$)/i.test(url)
                ? inferredCategory
                : (matchedRule.category || inferredCategory || 'Webtoon');
            return { 
                site: 'generic', 
                protocolDomain, 
                matchedRule: { ...matchedRule, category: effectiveCategory },
                category: effectiveCategory
            };
        }
        console.warn(`[TokiSync Detector] ⚠️ 규칙(${matchedRule.id})이 URL과 매칭되었으나 실제 DOM 구조와 불일치합니다. 자율 DOM 구조 추론 엔진을 가동합니다.`);
    }

    // 2. Heuristic DOM Auto-Discovery Fallback
    if (doc) {
        const autoRule = AutoDomDiscoverer/* AutoDomDiscoverer */.u.discover(doc, url);
        if (autoRule) {
            console.log(`[TokiSync Detector] 🤖 자율 DOM 분석 성공: ${autoRule.name} (신뢰도: ${autoRule._confidence})`);
            return {
                site: 'generic',
                protocolDomain,
                matchedRule: autoRule,
                category: autoRule.category || inferredCategory || 'Webtoon'
            };
        }
    }

    return null;
}

;// ./src/core/parsers/ParserFactory.js



/**
 * ParserFactory
 * Creates and provides the appropriate parser for the current site.
 */
class ParserFactory {
    static #instance = null;

    /**
     * Get the appropriate parser for the current site (Singleton)
     * @returns {Promise<BaseParser|null>}
     */
    static async getParser() {
        if (this.#instance) return this.#instance;

        const siteInfo = await detectSite();
        if (!siteInfo) {
            console.error('[ParserFactory] Failed to detect site');
            console.error('TokiSync 파서 에러: 매칭되는 파싱 룰이 없습니다. 사이트 업데이트 또는 수동 룰 추가가 필요합니다.');
            return null;
        }

        const { site, protocolDomain, matchedRule } = siteInfo;

        // Dynamic Generic Parser
        if (site === 'generic' && matchedRule) {
            this.#instance = new GenericParser.GenericParser(protocolDomain, matchedRule);
            return this.#instance;
        }

        return null;
    }

    /**
     * Clear the cached parser instance to force reload rules.
     */
    static clearCache() {
        this.#instance = null;
        console.log('[ParserFactory] Parser cache cleared.');
    }
}

// EXTERNAL MODULE: ./src/core/logger.js
var logger = __webpack_require__(569);
// EXTERNAL MODULE: ./src/core/config.js
var core_config = __webpack_require__(899);
// EXTERNAL MODULE: ./src/core/EventBus.js
var EventBus = __webpack_require__(31);
// EXTERNAL MODULE: ./src/core/anti_sleep.js
var anti_sleep = __webpack_require__(209);
// EXTERNAL MODULE: ./src/core/author.js
var core_author = __webpack_require__(550);
;// ./src/core/image-type.js
/**
 * 이미지 파일의 실제 형식 판별.
 * 주소는 ".jpg"인데 내용은 webp인 경우가 있어, 파일 앞부분(시그니처) → 서버가 알려준 형식 → 주소 순으로 봅니다.
 */

const MIME = {
    '.jpg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
    '.bmp': 'image/bmp', '.avif': 'image/avif', '.svg': 'image/svg+xml'
};

const fromBytes = (buffer) => {
    if (!buffer || buffer.byteLength < 12) return null;
    const text = String.fromCharCode(...new Uint8Array(buffer, 0, 12));
    if (text.startsWith('\xFF\xD8\xFF')) return '.jpg';
    if (text.startsWith('\x89PNG')) return '.png';
    if (text.startsWith('GIF8')) return '.gif';
    if (text.startsWith('RIFF') && text.endsWith('WEBP')) return '.webp';
    if (/^....ftypavi[fs]$/s.test(text)) return '.avif';
    if (text.startsWith('BM')) return '.bmp';
    return null;
};

const fromName = (name) => {
    const ext = `.${String(name || '').toLowerCase().replace('jpeg', 'jpg').replace('svg+xml', 'svg')}`;
    return MIME[ext] ? ext : null;
};

/** @returns {string} ".jpg" 같은 확장자. 알 수 없으면 ".jpg" */
const detectImageExt = (buffer, contentType = '', url = '') =>
    fromBytes(buffer)
    || fromName((/image\/([\w+.-]+)/i.exec(contentType || '') || [])[1])
    || fromName((/\.(\w+)(?:[?#]|$)/.exec(url || '') || [])[1])
    || '.jpg';

const imageMime = (ext) => MIME[ext] || 'image/jpeg';

;// ./src/core/ipc-broker.js
/**
 * tokiSync - Unified IPC Broker
 * Handles clean postMessage communication between Parent (Controller) and Child (Worker).
 *
 * Security: Nonce-based session tokens + origin validation (C4 + H12 fixes).
 * Tampermonkey popups use about:blank (origin="null"), so origin checks alone
 * are insufficient. Every message must carry a valid session nonce.
 */

const MSG_PREFIX = 'TOKI_';
const GM_NONCE_PREFIX = 'tokisync_ipc_nonce_';

// --- Security: Trusted worker origins and nonce registry ---
const _trustedWorkerOrigins = new Map(); // workerId -> origin
const _activeNonces = new Set();         // Set of valid session nonces
const _nonceToWorkerId = new Map();      // nonce -> workerId (for reverse lookup)

// Parent(Controller)와 Child(Worker Popup)는 서로 다른 window(별도 JS 실행 컨텍스트)이므로
// 이 모듈의 인메모리 Set/Map은 두 창 사이에서 공유되지 않는다 — 즉, 부모 창에서 생성/등록한
// nonce를 자식 창의 validateNonce()는 절대 찾을 수 없어 모든 nonce 첨부 메시지가 차단된다.
// Tampermonkey GM 저장소는 창이 아닌 스크립트 단위로 공유되므로, 이를 2차 조회 경로로 사용해
// 부모/자식 어느 쪽에서 검증하든 동일한 결과를 얻도록 한다.
function _hasGmStorage() {
    return typeof GM_setValue === 'function' && typeof GM_getValue === 'function';
}

/**
 * Generate a cryptographically random nonce (32 bytes, hex-encoded = 64 chars)
 */
function generateNonce() {
    const bytes = new Uint8Array(32);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(bytes);
    } else {
        // Fallback for older environments (should not happen in modern browsers)
        for (let i = 0; i < 32; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Register a worker's origin and create a session nonce.
 * Call this when opening a worker popup.
 * @param {string} workerId Unique identifier for the worker session
 * @param {string} origin The origin of the worker window (may be "null" for about:blank)
 * @returns {string} The generated session nonce
 */
function registerWorkerOrigin(workerId, origin) {
    _trustedWorkerOrigins.set(workerId, origin);
    const nonce = generateNonce();
    _activeNonces.add(nonce);
    _nonceToWorkerId.set(nonce, workerId);
    if (_hasGmStorage()) {
        try { GM_setValue(GM_NONCE_PREFIX + nonce, workerId); } catch (e) {}
    }
    console.log(`[IPC:Broker] Worker origin registered: ${workerId} (origin=${origin})`);
    return nonce;
}

/**
 * Remove a worker's origin and invalidate its session nonce.
 * Call this when closing or cleaning up a worker popup.
 * @param {string} workerId
 * @param {string} [nonce] Optional: specific nonce to invalidate
 */
function removeWorkerOrigin(workerId, nonce) {
    _trustedWorkerOrigins.delete(workerId);
    if (nonce) {
        _activeNonces.delete(nonce);
        _nonceToWorkerId.delete(nonce);
        if (_hasGmStorage()) {
            try { GM_deleteValue(GM_NONCE_PREFIX + nonce); } catch (e) {}
        }
    } else {
        // Invalidate all nonces belonging to this worker
        for (const [n, wid] of _nonceToWorkerId.entries()) {
            if (wid === workerId) {
                _activeNonces.delete(n);
                _nonceToWorkerId.delete(n);
                if (_hasGmStorage()) {
                    try { GM_deleteValue(GM_NONCE_PREFIX + n); } catch (e) {}
                }
            }
        }
    }
    console.log(`[IPC:Broker] Worker origin removed: ${workerId}`);
}

/**
 * Validate a nonce. Returns the associated workerId if valid, null otherwise.
 */
function validateNonce(nonce) {
    if (!nonce) return null;
    if (_activeNonces.has(nonce)) {
        return _nonceToWorkerId.get(nonce) || null;
    }
    // 인메모리에 없으면(다른 창에서 등록된 nonce일 수 있음) GM 저장소에서 2차 조회
    if (_hasGmStorage()) {
        try {
            const workerId = GM_getValue(GM_NONCE_PREFIX + nonce, null);
            if (workerId) return workerId;
        } catch (e) {}
    }
    return null;
}

/**
 * Send message from Parent to Worker popup
 * @param {Window} workerRef Reference to the worker popup window
 * @param {string} type Message type (without prefix, e.g. 'START_EXTRACTION')
 * @param {Object} payload Metadata and payload
 * @param {string} [nonce] Session nonce for validation
 */
function sendToWorker(workerRef, type, payload = {}, nonce) {
    if (!workerRef || workerRef.closed) {
        console.warn(`[IPC:Broker] Cannot send to worker: Popup window is closed or invalid.`);
        return false;
    }
    const message = {
        type: type.startsWith(MSG_PREFIX) ? type : `${MSG_PREFIX}${type}`,
        payload: payload,
        timestamp: Date.now()
    };
    if (nonce) {
        message.nonce = nonce;
    }
    try {
        // H12 fix: Use specific origin when available, fallback to '*' for about:blank popups
        // Tampermonkey popups have origin="null", so we must use '*' but nonce validates authenticity
        workerRef.postMessage(message, '*');
        return true;
    } catch (err) {
        console.error(`[IPC:Broker] postMessage to worker failed:`, err);
        return false;
    }
}

/**
 * Send message from Child Worker to Parent window
 * @param {string} type Message type (without prefix, e.g. 'WORKER_READY')
 * @param {Object} payload Metadata and payload
 * @param {string} [nonce] Session nonce for validation
 */
function sendToParent(type, payload = {}, nonce, transferables) {
    if (!window.opener || window.opener.closed) {
        console.warn(`[IPC:Broker] Cannot send to parent: Opener window is closed or unavailable.`);
        return false;
    }
    const message = {
        type: type.startsWith(MSG_PREFIX) ? type : `${MSG_PREFIX}${type}`,
        payload: payload,
        timestamp: Date.now()
    };
    if (nonce) {
        message.nonce = nonce;
    }
    try {
        // H12 fix: Use opener's origin when accessible, fallback to '*' for cross-origin
        let targetOrigin = '*';
        try {
            targetOrigin = window.opener.location.origin || '*';
        } catch (e) {
            // Cross-origin access to location.origin is blocked; use '*'
            // Nonce validation on the receiving end provides security
        }
        window.opener.postMessage(message, targetOrigin, transferables);
        return true;
    } catch (err) {
        console.error(`[IPC:Broker] postMessage to parent failed:`, err);
        return false;
    }
}

/**
 * Register postMessage Listener with validation
 * @param {Function} callback Handler function (eventData) => {}
 * @param {Object} [options] Optional security configuration
 * @param {boolean} [options.requireNonce=false] Whether to require nonce validation
 * @param {string} [options.listenerId='default'] Listener identifier
 * @returns {Function} Cleanup function to remove event listener
 */
function registerIpcListener(callback, options = {}) {
    // Support legacy signature: registerIpcListener(callback, listenerId)
    let listenerId = 'default';
    let requireNonce = false;
    let trustSource = null;
    if (typeof options === 'string') {
        listenerId = options;
    } else if (typeof options === 'object') {
        listenerId = options.listenerId || 'default';
        requireNonce = options.requireNonce || false;
        trustSource = typeof options.trustSource === 'function' ? options.trustSource : null;
    }

    const targetWindow = typeof window !== 'undefined' ? (window.top || window) : null;

    if (targetWindow) {
        if (!targetWindow.__tokisync_ipc_listeners) {
            targetWindow.__tokisync_ipc_listeners = {};
        }

        if (targetWindow.__tokisync_ipc_listeners[listenerId]) {
            console.log(`[IPC:Broker] 기존 등록된 중복 리스너 해제 수행 (ID: ${listenerId})`);
            try {
                targetWindow.removeEventListener('message', targetWindow.__tokisync_ipc_listeners[listenerId]);
            } catch (e) {
                console.warn(`[IPC:Broker] 리스너 해제 실패 (ID: ${listenerId}):`, e);
            }
            delete targetWindow.__tokisync_ipc_listeners[listenerId];
        }
    }

    const handler = (event) => {
        if (!event.data || typeof event.data !== 'object') return;

        const { type, payload, timestamp, nonce } = event.data;
        if (!type || !type.startsWith(MSG_PREFIX)) return;

        // C4 fix: Origin validation — reject messages from non-null origins that aren't trusted
        if (event.origin !== 'null' && event.origin !== '' && event.origin !== window.location.origin) {
            // [v1.27.0 이어받기 수정] 미러 도메인이 바뀌어 수집 창과 원래 탭의 origin이 달라지면 핸드셰이크가 조용히 차단되어
            // 수집 창이 열린 채 멈췄습니다. 메시지를 보낸 창이 "내가 연 수집 창"이거나 "나를 연 부모 창"이면 신뢰합니다.
            let trusted = false;
            try {
                if (event.source && typeof window !== 'undefined' && window.opener && event.source === window.opener) trusted = true;
                if (!trusted && trustSource && event.source && trustSource(event.source)) trusted = true;
            } catch (e) {}
            if (!trusted) {
                console.warn(`[IPC:Broker] Blocked message from untrusted origin: ${event.origin}`);
                return;
            }
        }

        // C4 fix: Nonce validation (when required or when nonce is present)
        if (nonce) {
            const workerId = validateNonce(nonce);
            if (!workerId) {
                console.warn(`[IPC:Broker] Blocked message with invalid/expired nonce`);
                return;
            }
        } else if (requireNonce) {
            console.warn(`[IPC:Broker] Blocked message without required nonce`);
            return;
        }

        // Strip prefix for uniform routing inside callback
        const normalizedType = type.substring(MSG_PREFIX.length);

        callback({
            type: normalizedType,
            payload: payload || {},
            timestamp: timestamp,
            nonce: nonce,
            sourceEvent: event
        });
    };

    if (targetWindow) {
        targetWindow.addEventListener('message', handler);
        targetWindow.__tokisync_ipc_listeners[listenerId] = handler;
        console.log(`[IPC:Broker] 신규 IPC 리스너 등록 완료 (ID: ${listenerId})`);
    } else {
        if (typeof window !== 'undefined') {
            window.addEventListener('message', handler);
        }
    }

    return () => {
        if (targetWindow) {
            if (targetWindow.__tokisync_ipc_listeners[listenerId] === handler) {
                targetWindow.removeEventListener('message', handler);
                delete targetWindow.__tokisync_ipc_listeners[listenerId];
                console.log(`[IPC:Broker] IPC 리스너 명시적 해제 완료 (ID: ${listenerId})`);
            }
        } else {
            if (typeof window !== 'undefined') {
                window.removeEventListener('message', handler);
            }
        }
    };
}

// EXTERNAL MODULE: ./src/core/queue.js
var core_queue = __webpack_require__(302);
// EXTERNAL MODULE: ./src/core/title-clean.js
var title_clean = __webpack_require__(781);
;// ./src/core/epub.js


function escapeXml(unsafe) {
    if (typeof unsafe !== 'string') return '';
    return unsafe.replace(/[<>&'"]/g, function (c) {
        switch (c) {
            case '<': return '&lt;';
            case '>': return '&gt;';
            case '&': return '&amp;';
            case '\'': return '&apos;';
            case '"': return '&quot;';
            default: return c;
        }
    });
}

class EpubBuilder {
    constructor() {
        this.chapters = [];
    }

    addChapter(title, textContent) {
        // [v1.27.0] 목차(소목차) 제목과 본문 머리글에서 사이트 이름 제거
        title = (0,title_clean/* stripSiteBrand */.dl)(title) || title;
        textContent = (0,title_clean/* stripSiteBrandFromBodyHead */.$b)(textContent || '');
        // Simple text to HTML conversion
        // Splits by newlines and wraps in <p>
        const htmlContent = textContent
            .split('\n')
            .map(line => line.trim())
            .filter(line => line.length > 0)
            .map(line => `<p>${escapeXml(line)}</p>`)
            .join('\n');
            
        this.chapters.push({ title: escapeXml(title), content: htmlContent });
    }

    async build(metadata = {}) {
        metadata = (0,title_clean/* stripSiteBrandFromMeta */.gA)(metadata);
        try {
            const zip = new JSZip();
            const title = escapeXml(metadata.title || "Unknown Title");
            const author = escapeXml(metadata.author || '');
            const uid = "urn:uuid:" + ((typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : Date.now());

            // 1. mimetype (must be first, uncompressed)
            zip.file("mimetype", "application/epub+zip", { compression: "STORE" });

            // 2. container.xml
            zip.folder("META-INF").file("container.xml", `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
    <rootfiles>
        <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
    </rootfiles>
</container>`);

            // 3. OEBPS Folder
            const oebps = zip.folder("OEBPS");

            // styles.css
            oebps.file("styles.css", `body { font-family: sans-serif; } p { text-indent: 1em; margin-bottom: 0.5em; }`);

            // Chapters
            this.chapters.forEach((chapter, index) => {
                const filename = `chapter_${index + 1}.xhtml`;
                const xhtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<title>${chapter.title}</title>
<link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
<h2>${chapter.title}</h2>
${chapter.content}
</body>
</html>`;
                oebps.file(filename, xhtml);
            });

            // content.opf
            let manifest = `<item id="style" href="styles.css" media-type="text/css"/>\n`;
            let spine = ``;
            let tocNav = `<navMap>\n`;

            this.chapters.forEach((c, i) => {
                const id = `chap${i + 1}`;
                const href = `chapter_${i + 1}.xhtml`;
                manifest += `<item id="${id}" href="${href}" media-type="application/xhtml+xml"/>\n`;
                spine += `<itemref idref="${id}"/>\n`;
                tocNav += `<navPoint id="${id}" playOrder="${i+1}"><navLabel><text>${c.title}</text></navLabel><content src="${href}"/></navPoint>\n`;
            });
            // Add NCX to manifest
            manifest += `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`;

            const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="BookId" version="2.0">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
        <dc:title>${title}</dc:title>
${author ? `        <dc:creator opf:role="aut">${author}</dc:creator>\n` : ''}        <dc:language>ko</dc:language>
        <dc:identifier id="BookId">${uid}</dc:identifier>
    </metadata>
    <manifest>
        ${manifest}
    </manifest>
    <spine toc="ncx">
        ${spine}
    </spine>
</package>`;

            oebps.file("content.opf", opf);

            // toc.ncx
            const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE ncx PUBLIC "-//NISO//DTD ncx 2005-1//EN" "http://www.daisy.org/z3986/2005/ncx-2005-1.dtd">
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head>
    <meta name="dtb:uid" content="${uid}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
</head>
<docTitle><text>${title}</text></docTitle>
${tocNav}
</navMap>
</ncx>`;

            oebps.file("toc.ncx", ncx);

            // Return the ZIP object (which IS the EPUB)
            return zip; 
        } catch (e) {
            const { logger } = await Promise.resolve(/* import() */).then(__webpack_require__.bind(__webpack_require__, 569));
            logger.critical(`EPUB 빌드 실패: ${e.message} (${metadata.title || 'unknown'})`, 'Builder:EPUB');
            throw e;
        }
    }
}

;// ./src/core/cbz.js


class CbzBuilder {
    constructor() {
        this.chapters = [];
    }

    addChapter(title, images) {
        // images: array of { blob, ext }
        // [v1.27.0] 제목에서 사이트 이름 제거
        this.chapters.push({ title: (0,title_clean/* stripSiteBrand */.dl)(title) || title, images });
    }

    async build(metadata = {}) {
        metadata = (0,title_clean/* stripSiteBrandFromMeta */.gA)(metadata);
        try {
            const zip = new JSZip();
            
            // Kavita Compatibility: Images at root, no subfolders
            // Note: As per new strategy, we only build one chapter per CBZ.
            this.chapters.forEach((chapter) => {
                chapter.images.forEach((img, idx) => {
                    if (img && img.blob) {
                        const filename = img.isMissing 
                            ? `[PAGE_MISSING]_image_${String(idx).padStart(4, '0')}${img.ext}`
                            : `image_${String(idx).padStart(4, '0')}${img.ext}`;
                        zip.file(filename, img.blob);
                    }
                });
            });

            const comicInfo = this.generateComicInfo(metadata);
            zip.file("ComicInfo.xml", comicInfo);

            return zip;
        } catch (e) {
            const { logger } = await Promise.resolve(/* import() */).then(__webpack_require__.bind(__webpack_require__, 569));
            logger.critical(`CBZ 빌드 실패: ${e.message} (${metadata.title || 'unknown'})`, 'Builder:CBZ');
            throw e;
        }
    }

    generateComicInfo(metadata) {
        const series = metadata.series || "Unknown Series";
        const title = metadata.title || "";
        const number = metadata.number || "";
        const writer = metadata.writer || "";
        const pageCount = this.chapters.reduce((acc, chap) => acc + chap.images.length, 0);

        return `<?xml version="1.0" encoding="utf-8"?>
<ComicInfo xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <Series>${this.escapeXml(series)}</Series>
  <Number>${number}</Number>
  <Title>${this.escapeXml(title)}</Title>
  <Writer>${this.escapeXml(writer)}</Writer>
  <LanguageISO>ko</LanguageISO>
  <PageCount>${pageCount}</PageCount>
  <Manga>YesAndRightToLeft</Manga>
</ComicInfo>`;
    }

    escapeXml(unsafe) {
        if (unsafe === null || unsafe === undefined) return '';
        return String(unsafe).replace(/[<>&"']/g, (c) => {
            switch (c) {
                case '<': return '&lt;';
                case '>': return '&gt;';
                case '&': return '&amp;';
                case '"': return '&quot;';
                case "'": return '&apos;';
                default: return c;
            }
        });
    }
}

;// ./src/core/txt.js
/**
 * 소설 본문의 HTML 태그를 제거하고 가독성 좋게 줄바꿈을 문단 단위로 정제하는 함수
 */
function cleanNovelParagraphs(html) {
    if (!html) return "";

    // 1. HTML 태그를 줄바꿈 및 공백으로 치환
    let text = html
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<\/div>/gi, '\n')
        .replace(/<(?:\/?(?:br|p|div|span|a|b|strong|i|em|u|font|img|style|script)(?:\s+[^>]*)?)>/gi, ''); // 나머지 HTML 태그 완전 제거

    // 2. HTML 엔티티 치환
    text = text
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"');

    // 3. 각 줄의 좌우 공백 트리밍 및 유령 문자 정리
    text = text
        .split('\n')
        .map(line => line.trim())
        .join('\n');

    // 4. 3개 이상 과도한 연속 줄바꿈을 2개(\n\n, 빈 줄 1개)로 제한
    text = text.replace(/\n{3,}/g, '\n\n');

    return text.trim();
}




class TxtBuilder {
    constructor() {
        this.content = "";
    }

    addChapter(title, textContent) {
        // [v1.27.0] 소목차 제목("=== 제목 ===")과 본문 머리글에서 사이트 이름 제거
        title = (0,title_clean/* stripSiteBrand */.dl)(title) || title;
        textContent = (0,title_clean/* stripSiteBrandFromBodyHead */.$b)(textContent || '');
        this.content += `\n\n=== ${title} ===\n\n`;
        this.content += cleanNovelParagraphs(textContent);
    }

    async build(metadata = {}) {
        metadata = (0,title_clean/* stripSiteBrandFromMeta */.gA)(metadata);
        try {
            // Return an object that duck-types JSZip's generateAsync
            return {
                generateAsync: async () => {
                    // Prepend metadata title at the top if available
                    let finalContent = this.content;
                    if (metadata.title) {
                        finalContent = `[ ${metadata.title} ]\n` + finalContent;
                    }
                    return new Blob([finalContent], { type: 'text/plain;charset=utf-8' });
                }
            };
        } catch (e) {
            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, { msg: `TXT 빌드 실패: ${e.message} (${metadata.title || 'unknown'})`, level: 'critical', tag: 'Builder:TXT' });
            throw e;
        }
    }
}

;// ./src/core/merge-store.js
/**
 * tokiSync v1.27.0 - Merge Store
 * 합본(소설 범위 합본 / 만화·소설 챕터 묶음) 수집 중간 결과를 회차 단위로 영속 보관하는 저장소입니다.
 *
 * - 소설 본문(text): Tampermonkey GM 스토리지에 보관합니다. 스크립트 전역 저장소이므로 미러 도메인이 바뀌어도 유지됩니다.
 * - 만화 CBZ 등 바이너리(blob): 해당 사이트 origin의 IndexedDB에 보관합니다. (GM 스토리지는 대용량 바이너리에 부적합)
 *   origin이 바뀌면 조회되지 않으므로, 이어받기 시 누락 회차는 다시 수집 대상으로 되돌립니다.
 * - 두 저장소를 모두 쓸 수 없는 환경(Node 테스트 등)에서는 메모리 Map으로 대체합니다.
 */

const TEXT_PREFIX = 'TOKI_MERGE_TXT_';
const DB_NAME = 'tokisync_merge';
const DB_STORE = 'episodes';

const memoryStore = new Map();
let dbPromise = null;
let dbBroken = false;

// [v1.27.0 수정] Tampermonkey 환경에서 IndexedDB 요청이 응답 없이 멈추면 폐기·이어받기·저장이 영원히 끝나지 않았습니다.
// 모든 IndexedDB 작업에 제한 시간을 두고, 시간이 지나면 메모리 저장소로 대체합니다.
const IDB_TIMEOUT_MS = 4000;
const withTimeout = (promise, label) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`IndexedDB 응답 없음 (${label}, ${IDB_TIMEOUT_MS / 1000}초)`)), IDB_TIMEOUT_MS);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
});

const hasGM = () => typeof GM_getValue !== 'undefined' && typeof GM_setValue !== 'undefined';

function openDb() {
    if (dbBroken) return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    const opening = new Promise((resolve) => {
        try {
            if (typeof indexedDB === 'undefined' || !indexedDB || typeof indexedDB.open !== 'function') {
                resolve(null);
                return;
            }
            const req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => {
                console.warn('[MergeStore] IndexedDB open 실패, 메모리 저장소로 대체합니다:', req.error);
                resolve(null);
            };
            req.onblocked = () => {
                console.warn('[MergeStore] IndexedDB open이 다른 탭에 의해 차단됨, 메모리 저장소로 대체합니다.');
                resolve(null);
            };
        } catch (e) {
            console.warn('[MergeStore] IndexedDB 사용 불가, 메모리 저장소로 대체합니다:', e);
            resolve(null);
        }
    });
    dbPromise = withTimeout(opening, 'open').catch((e) => {
        console.warn('[MergeStore]', e.message, '→ 메모리 저장소로 대체합니다.');
        dbBroken = true;
        return null;
    });
    return dbPromise;
}

function idbRequest(db, mode, fn) {
    return withTimeout(idbRequestRaw(db, mode, fn), mode).catch((e) => {
        if (/응답 없음/.test(e.message)) dbBroken = true;
        throw e;
    });
}

function idbRequestRaw(db, mode, fn) {
    return new Promise((resolve, reject) => {
        try {
            const tx = db.transaction(DB_STORE, mode);
            const store = tx.objectStore(DB_STORE);
            const req = fn(store);
            tx.oncomplete = () => resolve(req ? req.result : undefined);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        } catch (e) {
            reject(e);
        }
    });
}

const makeMergeKey = (sessionId, itemId) => `${sessionId}__${itemId}`;

/**
 * 회차 결과 저장
 * @param {string} key makeMergeKey 결과
 * @param {{kind:'text', text:string, title?:string, num?:string} | {kind:'blob', blob:Blob, filename:string, title?:string, num?:string}} record
 */
async function saveEpisodeData(key, record) {
    if (record.kind === 'text') {
        if (hasGM()) {
            GM_setValue(TEXT_PREFIX + key, { kind: 'text', text: record.text, title: record.title || '', num: record.num || '' });
        } else {
            memoryStore.set(key, record);
        }
        return true;
    }
    const db = await openDb();
    if (db) {
        try {
            await idbRequest(db, 'readwrite', (store) => store.put(record, key));
            return true;
        } catch (e) {
            console.warn('[MergeStore] IndexedDB 저장 실패, 메모리 저장소로 대체합니다:', e.message);
        }
    }
    memoryStore.set(key, record);
    return true;
}

/**
 * 회차 결과 조회 (없으면 null)
 */
async function loadEpisodeData(key) {
    if (hasGM()) {
        const txt = GM_getValue(TEXT_PREFIX + key, null);
        if (txt && txt.kind === 'text') return txt;
    }
    if (memoryStore.has(key)) return memoryStore.get(key);
    const db = await openDb();
    if (!db) return null;
    try {
        const rec = await idbRequest(db, 'readonly', (store) => store.get(key));
        return rec || null;
    } catch (e) {
        console.warn('[MergeStore] 조회 실패:', key, e);
        return null;
    }
}

async function hasEpisodeData(key) {
    const rec = await loadEpisodeData(key);
    return !!rec;
}

/**
 * 회차 결과 일괄 삭제
 */
async function deleteEpisodeData(keys = []) {
    if (!keys.length) return;
    for (const key of keys) {
        memoryStore.delete(key);
        if (hasGM() && typeof GM_deleteValue !== 'undefined') {
            try { GM_deleteValue(TEXT_PREFIX + key); } catch (e) {}
        }
    }
    const db = await openDb();
    if (!db) return;
    try {
        await idbRequest(db, 'readwrite', (store) => {
            let last = null;
            keys.forEach(k => { last = store.delete(k); });
            return last;
        });
    } catch (e) {
        console.warn('[MergeStore] 삭제 실패:', e);
    }
}

/** 테스트 전용: 메모리 저장소 초기화 */
function _resetMergeStoreForTest() {
    memoryStore.clear();
}

;// ./src/core/merge-session.js
/**
 * tokiSync v1.27.0 - Merge Session
 * 합본 작업(소설 범위 합본 / 챕터 묶음 ZIP)을 배치 큐 위에서 관리합니다.
 *
 * 흐름: 회차를 배치 큐로 수집 → 회차별 결과를 merge-store에 영속 보관 → 모든 회차가 끝나면 순서대로 합본 저장
 * - 탭이 닫히거나 새로고침되어도 이미 받은 회차는 보존되며, 남은 회차만 이어받아 수집합니다.
 * - 실패 회차가 있으면 자동으로 합본하지 않고 '확인 필요' 상태로 두어, 실패 회차 재시도 또는 부분 합본 저장을 고를 수 있게 합니다.
 *
 * 세션 kind
 * - 'novelVolume': 소설 본문을 모아 EPUB/TXT 한 권으로 저장
 * - 'zipOfFiles' : 회차별 CBZ(또는 EPUB/TXT) 파일을 ZIP으로 묶어 저장 (partSize 회차마다 분할, 0이면 분할 없음)
 */











const SESSIONS_KEY = 'TOKI_MERGE_SESSIONS';

// chain.js가 이 모듈을 import하므로 순환 참조를 피하려고 연속 받기 상태는 저장소에서 직접 읽음
const readChainsRaw = () => {
    try {
        if (typeof GM_getValue !== 'undefined') return Object.values(GM_getValue('TOKI_CHAINS', {}) || {});
        if (typeof localStorage !== 'undefined') return Object.values(JSON.parse(localStorage.getItem('TOKI_CHAINS') || '{}'));
    } catch (e) {}
    return [];
};

const MERGE_STATUS = {
    RUNNING: 'running',       // 수집 진행 중
    ATTENTION: 'attention',   // 실패/중단 회차 존재 → 사용자 선택 대기
    SAVING: 'saving',         // 합본 파일 생성 중
};

// ── 영속 저장 래퍼 ─────────────────────────────────────────────
const readAll = () => {
    try {
        if (typeof GM_getValue !== 'undefined') return GM_getValue(SESSIONS_KEY, {}) || {};
        if (typeof localStorage !== 'undefined') {
            const v = localStorage.getItem(SESSIONS_KEY);
            return v ? JSON.parse(v) : {};
        }
    } catch (e) {
        console.error('[MergeSession] 세션 조회 실패:', e);
    }
    return {};
};

const writeAll = (all) => {
    try {
        if (typeof GM_setValue !== 'undefined') GM_setValue(SESSIONS_KEY, all);
        else if (typeof localStorage !== 'undefined') localStorage.setItem(SESSIONS_KEY, JSON.stringify(all));
    } catch (e) {
        console.error('[MergeSession] 세션 저장 실패:', e);
    }
    try { EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS); } catch (e) {}
};

const getMergeSessions = () => Object.values(readAll()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const getMergeSession = (id) => (id ? readAll()[id] || null : null);

const patchSession = (id, patch) => {
    const all = readAll();
    if (!all[id]) return null;
    all[id] = { ...all[id], ...(typeof patch === 'function' ? patch(all[id]) : patch), updatedAt: Date.now() };
    writeAll(all);
    return all[id];
};

const removeSession = (id) => {
    const all = readAll();
    if (!all[id]) return;
    delete all[id];
    writeAll(all);
};

const numValue = (num) => {
    const m = String(num ?? '').match(/^(\d+)(?:_(\d+))?/);
    if (!m) return Number.MAX_SAFE_INTEGER;
    return parseInt(m[1], 10) + (m[2] ? parseInt(m[2], 10) / 1000 : 0);
};

const cleanTitle = (session) => (0,title_clean/* stripSiteBrand */.dl)((session.seriesTitle || session.rootFolder || 'TokiSync')
    .replace(/^\[[^\]]+\]\s*/, '')
    .replace(/^Unknown\s*Series$/i, ''))
    .replace(/[<>:"/\\|?*]/g, '')
    .trim() || 'TokiSync';

const rangeLabelOf = (items) => {
    const nums = items.map(i => parseInt(i.num, 10)).filter(n => !isNaN(n));
    if (nums.length === 0) return '';
    const a = Math.min(...nums);
    const b = Math.max(...nums);
    return a === b ? `${a}화` : `${a}-${b}화`;
};

// ── 세션 생성 ───────────────────────────────────────────────────
/**
 * 합본 세션 생성
 * @param {object} opts
 * @param {'novelVolume'|'zipOfFiles'} opts.kind
 * @param {string} opts.seriesTitle 큐 아이템 title(= getQueueItemId 키)로 사용된 작품명
 * @param {Array<{id:string,num:string,title:string,url:string}>} opts.items 오름차순 정렬된 회차 목록
 * @param {object} opts.template 큐 재등록에 필요한 공통 필드 (category, matchedRule, protocolDomain, novelFormat, destination, rootFolder, seriesMetadata)
 */
const createMergeSession = (opts) => {
    const id = `merge_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const session = {
        id,
        kind: opts.kind,
        seriesTitle: opts.seriesTitle,
        displayTitle: opts.displayTitle || opts.seriesTitle,
        rootFolder: opts.rootFolder || '',
        category: opts.category || 'Webtoon',
        novelFormat: opts.novelFormat || 'epub',
        siteName: opts.siteName || 'TokiSync',
        destination: opts.destination === 'native' ? 'native' : 'local',
        partSize: opts.kind === 'zipOfFiles' ? Math.max(0, parseInt(opts.partSize, 10) || 0) : 0,
        origin: opts.origin || (typeof location !== 'undefined' ? location.origin : ''),
        ownerTabId: core_queue/* TAB_ID */.Os,
        status: MERGE_STATUS.RUNNING,
        items: opts.items || [],
        template: opts.template || {},
        storedIds: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
    };
    const all = readAll();
    all[id] = session;
    writeAll(all);
    return session;
};

/**
 * [v1.27.0] 순차 연속 받기: 진행하면서 발견한 회차를 세션에 추가
 */
const appendMergeItems = (sessionId, newItems = []) => {
    patchSession(sessionId, (s) => {
        const known = new Set(s.items.map(i => i.id));
        return { items: [...s.items, ...newItems.filter(i => !known.has(i.id))] };
    });
};

/**
 * [v1.27.0] 실제 페이지에서 읽은 회차 제목/번호로 세션 항목 정보 갱신 (연속 받기의 임시 번호 보정)
 */
const updateMergeItemMeta = (sessionId, itemId, meta = {}) => {
    patchSession(sessionId, (s) => ({
        items: s.items.map(i => i.id === itemId ? { ...i, ...(meta.title ? { title: meta.title } : {}) } : i)
    }));
};

// ── 회차 결과 보관 ───────────────────────────────────────────────
/**
 * 배치 워커가 수집한 회차 결과를 합본 저장소에 보관합니다.
 * @param {object} queueItem 큐 아이템 (mergeSessionId 필수)
 * @param {object} record merge-store 레코드
 */
const storeMergeEpisode = async (queueItem, record) => {
    const sessionId = queueItem.mergeSessionId;
    if (!getMergeSession(sessionId)) throw new Error('합본 세션을 찾을 수 없습니다 (폐기되었을 수 있음).');
    await saveEpisodeData(makeMergeKey(sessionId, queueItem.id), record);
    patchSession(sessionId, (s) => ({
        storedIds: s.storedIds.includes(queueItem.id) ? s.storedIds : [...s.storedIds, queueItem.id],
        lastStoredAt: Date.now()
    }));
};

// ── 진행 상황 ───────────────────────────────────────────────────
/**
 * 세션 진행 상황 요약 (UI 표시용)
 */
const getMergeSessionProgress = (session, queue = (0,core_queue/* getQueue */.IS)()) => {
    const stored = new Set(session.storedIds || []);
    const sessionQueue = queue.filter(q => q.mergeSessionId === session.id);
    const active = sessionQueue.filter(q => q.status === 'pending' || q.status === 'processing');
    const activeIds = new Set(active.map(q => q.id));
    const total = session.items.length;
    const storedCount = session.items.filter(i => stored.has(i.id)).length;
    const missingItems = session.items.filter(i => !stored.has(i.id) && !activeIds.has(i.id));
    const ownerAlive = (0,core_queue/* isTabAlive */.zf)(session.ownerTabId);
    const stoppedByUser = sessionQueue.some(q => q.status === 'failed' && (q.errorMsg || '').includes('중단'));
    return {
        total,
        stored: storedCount,
        active: active.length,
        failed: missingItems.length,
        missingItems,
        ownerAlive,
        isMine: session.ownerTabId === core_queue/* TAB_ID */.Os,
        stoppedByUser,
        percent: total > 0 ? Math.round((storedCount / total) * 100) : 0
    };
};

// ── 완료 감시 ───────────────────────────────────────────────────
const finalizing = new Set();
let checkTimer = null;

/**
 * 현재 탭 소유의 진행 중 세션 중 수집이 끝난 세션을 찾아 합본하거나 '확인 필요'로 전환합니다.
 */
const checkMergeSessions = async () => {
    const queue = (0,core_queue/* getQueue */.IS)();
    for (const session of getMergeSessions()) {
        if (session.ownerTabId !== core_queue/* TAB_ID */.Os || session.status !== MERGE_STATUS.RUNNING) continue;
        if (finalizing.has(session.id)) continue;
        const prog = getMergeSessionProgress(session, queue);
        if (prog.active > 0) continue;

        // [v1.27.0] 순서대로 받기가 "멈춤" 상태면 합본 저장을 보류 (마지막 화 오판으로 일부만 저장되는 것 방지)
        const blockingChain = readChainsRaw().find(c => c.mergeSessionId === session.id && c.status === 'stalled');
        if (blockingChain) {
            patchSession(session.id, { status: MERGE_STATUS.ATTENTION });
            continue;
        }
        // [v1.27.0 수정] 순서대로 받기가 아직 "끝남"으로 판정되지 않았는데 받을 회차가 없으면 도중에 끊긴 것이므로 자동 저장하지 않음
        const unfinishedChain = readChainsRaw().find(c => c.mergeSessionId === session.id && c.status !== 'done');
        if (unfinishedChain && prog.failed === 0) {
            patchSession(session.id, { status: MERGE_STATUS.ATTENTION });
            logger.logger.warn(`⏸️ [합본] ${session.displayTitle}: 마지막 화까지 받았는지 확인되지 않아 저장을 보류했습니다. "이어받기"를 누르면 다음화부터 이어 받고, 여기까지만 필요하면 "지금 합본 저장"을 눌러 주세요.`, 'Merge');
            continue;
        }
        // [v1.27.0 수정] 이어받기 직후 새로 받은 회차가 하나도 없는데 저장되어 "갑자기 다운로드"되던 문제 방지:
        //   이어받은 뒤 실제로 회차를 받아 보관한 경우에만 자동 합본 저장 (그 외에는 "지금 합본 저장"으로 직접 저장)
        const resumedWithoutProgress = session.resumedAt && !(session.lastStoredAt > session.resumedAt);
        if (prog.failed === 0 && prog.stored === prog.total && !resumedWithoutProgress) {
            await finalizeMergeSession(session.id);
        } else if (prog.failed === 0 && prog.stored === prog.total) {
            patchSession(session.id, { status: MERGE_STATUS.ATTENTION });
            logger.logger.info(`ℹ️ [합본] ${session.displayTitle}: 이어받았지만 새로 받을 회차가 없습니다. 합본 파일이 필요하면 "지금 합본 저장"을 눌러 주세요.`, 'Merge');
        } else {
            patchSession(session.id, { status: MERGE_STATUS.ATTENTION });
            logger.logger.warn(`⚠️ [합본] ${session.displayTitle}: ${prog.stored}/${prog.total}화 보관, ${prog.failed}화 실패/중단. 대시보드에서 "실패 회차 재시도" 또는 "지금 합본 저장"을 선택하세요.`, 'Merge');
            if (!prog.stoppedByUser) try {
                EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.NOTIFY_ERROR, { msg: `[합본] ${session.displayTitle}: ${prog.failed}화가 실패/중단되어 합본을 보류했습니다.\n대시보드 다운로드 탭에서 재시도하거나 부분 합본을 저장할 수 있습니다.` });
            } catch (e) {}
        }
    }
};

/**
 * 큐 변화 시 디바운스하여 완료 감시를 실행합니다.
 */
const scheduleMergeCheck = (delay = 1200) => {
    if (checkTimer) clearTimeout(checkTimer);
    checkTimer = setTimeout(() => {
        checkTimer = null;
        checkMergeSessions().catch(e => console.error('[MergeSession] 완료 감시 오류:', e));
    }, delay);
};

let watcherInstalled = false;
const installMergeWatcher = () => {
    if (watcherInstalled) return;
    watcherInstalled = true;
    EventBus/* EventBus */.l.on(EventBus/* EVT */.c.UPDATE_PROGRESS, () => {
        // 이미 검사가 예약되어 있으면 저장소를 다시 읽지 않고 예약만 미룸
        // 진행 중인 세션이 있을 때만 감시 (불필요한 타이머 생성 방지)
        if (checkTimer || getMergeSessions().some(s => s.ownerTabId === core_queue/* TAB_ID */.Os && s.status === MERGE_STATUS.RUNNING)) {
            scheduleMergeCheck();
        }
    });
};

// ── 합본 생성 ───────────────────────────────────────────────────
const saveReport = async (session, missingItems) => {
    if (!missingItems.length) return;
    const lines = [
        `[TokiSync 합본 리포트]`,
        `작품명: ${session.displayTitle}`,
        `일시: ${new Date().toLocaleString()}`,
        `총 ${session.items.length}화 중 ${missingItems.length}화가 합본에서 빠졌습니다.`,
        ``,
        ...missingItems.map(i => `- [${i.num}] ${i.title}`)
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    try {
        await (0,utils/* saveFile */.OJ)(blob, `${cleanTitle(session)}_합본_누락_리포트`, 'local', 'txt');
    } catch (e) {
        console.warn('[MergeSession] 리포트 저장 실패:', e);
    }
};

/**
 * 합본 파일 생성 및 저장
 * @param {string} sessionId
 * @param {{ allowPartial?: boolean }} options allowPartial=true면 누락 회차를 제외하고 저장
 * @returns {Promise<boolean>}
 */
const finalizeMergeSession = async (sessionId, options = {}) => {
    const session = getMergeSession(sessionId);
    if (!session || finalizing.has(sessionId)) return false;
    finalizing.add(sessionId);
    patchSession(sessionId, { status: MERGE_STATUS.SAVING });

    try {
        // 연속 받기(seq 보유)는 받은 순서, 그 외는 회차 번호 순
        const sorted = [...session.items].sort((a, b) => (a.seq && b.seq) ? (a.seq - b.seq) : (numValue(a.num) - numValue(b.num)));
        const records = [];
        const missing = [];
        for (const it of sorted) {
            const rec = (session.storedIds || []).includes(it.id)
                ? await loadEpisodeData(makeMergeKey(sessionId, it.id))
                : null;
            if (rec) records.push({ item: it, rec });
            else missing.push(it);
        }

        if (records.length === 0) {
            throw new Error('보관된 회차가 없어 합본할 수 없습니다.');
        }
        if (missing.length > 0 && !options.allowPartial) {
            // 보관 기록은 있으나 저장소에서 사라진 경우(도메인 변경 등) → 확인 필요로 전환
            patchSession(sessionId, (s) => ({
                status: MERGE_STATUS.ATTENTION,
                storedIds: s.storedIds.filter(id => !missing.some(m => m.id === id))
            }));
            logger.logger.warn(`⚠️ [합본] ${session.displayTitle}: ${missing.length}화 데이터를 찾지 못해 합본을 보류합니다.`, 'Merge');
            return false;
        }

        const baseName = cleanTitle(session);
        const range = rangeLabelOf(records.map(r => r.item));
        const partialMark = missing.length > 0 ? ` [누락 ${missing.length}화]` : '';
        const saveType = session.destination === 'native' ? 'native' : 'local';
        const meta = { folderName: session.rootFolder || baseName, category: session.category };

        if (session.kind === 'novelVolume') {
            const isTxt = session.novelFormat === 'txt';
            const builder = isTxt ? new TxtBuilder() : new EpubBuilder();
            // 소목차: 사이트 이름 제거, "웹툰 미리보기"·작품명뿐인 제목은 "○화"로
            records.forEach(({ item, rec }) => builder.addChapter((0,title_clean/* tocTitle */.Z8)(rec.title || item.title, item.num, session.seriesTitle), (rec.text || '').trim()));
            logger.logger.info(`📚 [합본] ${session.displayTitle} 단행본 조립 중... (${records.length}화)`, 'Merge');
            const author = (0,core_author/* cleanAuthor */.n)(session.template?.seriesMetadata?.author, session.seriesTitle);
            const built = await builder.build({ series: cleanTitle(session), title: (0,title_clean/* stripSiteBrand */.dl)(session.displayTitle || '') || cleanTitle(session), writer: author, author });
            const blob = built && typeof built.generateAsync === 'function' ? await built.generateAsync({ type: 'blob' }) : built;
            const fileName = `${baseName}${range ? ` (${range})` : ''}${partialMark}`;
            await (0,utils/* saveFile */.OJ)(blob, fileName, saveType, isTxt ? 'txt' : 'epub', meta);
            logger.logger.success(`✅ [합본] 저장 완료: ${fileName}.${isTxt ? 'txt' : 'epub'}`, 'Merge');
        } else {
            if (typeof JSZip === 'undefined') throw new Error('JSZip을 사용할 수 없습니다.');
            const partSize = session.partSize > 0 ? session.partSize : records.length;
            const partCount = Math.ceil(records.length / partSize);
            for (let p = 0; p < partCount; p++) {
                const chunk = records.slice(p * partSize, (p + 1) * partSize);
                const zip = new JSZip();
                const usedNames = new Set();
                for (const { item, rec } of chunk) {
                    let name = (0,title_clean/* stripSiteBrandFromFilename */.qt)(rec.filename || `${item.num} - ${item.title}.cbz`);
                    if (usedNames.has(name)) name = name.replace(/(\.[^.]+)$/, `_${item.id}$1`);
                    usedNames.add(name);
                    const data = (rec.blob && typeof rec.blob.arrayBuffer === 'function') ? await rec.blob.arrayBuffer() : rec.blob;
                    zip.file(name, data);
                }
                const chunkRange = rangeLabelOf(chunk.map(c => c.item));
                const partLabel = partCount > 1 ? ` Part${p + 1}` : '';
                const fileName = `${baseName}${chunkRange ? ` (${chunkRange})` : ''}${partLabel}${partialMark}`;
                logger.logger.info(`📦 [합본] 묶음 저장 중... (${fileName}, ${chunk.length}화)`, 'Merge');
                // 회차 파일(CBZ/EPUB)은 이미 압축되어 있으므로 STORE로 묶어 속도/메모리를 아낍니다.
                const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE', mimeType: 'application/zip' });
                await (0,utils/* saveFile */.OJ)(blob, fileName, saveType, 'zip', meta);
            }
            logger.logger.success(`✅ [합본] ${session.displayTitle} 묶음 저장 완료 (${records.length}화, ${partCount}개 파일)`, 'Merge');
        }

        await saveReport(session, missing);

        // 정리: 보관 데이터·대기열 잔여 항목·세션 삭제
        await deleteEpisodeData(session.items.map(i => makeMergeKey(sessionId, i.id)));
        (0,core_queue/* getQueue */.IS)().filter(q => q.mergeSessionId === sessionId).forEach(q => (0,core_queue/* removeQueueItem */.d$)(q.id));
        removeSession(sessionId);
        return true;
    } catch (e) {
        logger.logger.error(`❌ [합본] ${session.displayTitle} 저장 실패: ${e.message}`, 'Merge');
        patchSession(sessionId, { status: MERGE_STATUS.ATTENTION });
        return false;
    } finally {
        finalizing.delete(sessionId);
    }
};

// ── 사용자 조작 ─────────────────────────────────────────────────
/**
 * 세션 이어받기 / 실패 회차 재시도
 * - 세션을 현재 탭 소유로 전환
 * - 보관 기록이 있으나 저장소에서 사라진 회차(도메인 변경 등)는 다시 수집 대상으로 되돌림
 * - 대기열에 남아 있는 회차는 이어받고, 대기열에서 빠진 미보관 회차는 다시 등록
 * @param {string} sessionId
 * @param {{ targetOrigin?: string }} options targetOrigin이 원래 도메인과 다르면 회차 URL 도메인을 교체
 * @returns {Promise<number>} 다시 수집할 회차 수
 */
const resumeMergeSession = async (sessionId, options = {}) => {
    const session = getMergeSession(sessionId);
    if (!session) return 0;
    // 같은 사이트의 미러 도메인일 때만 도메인 교체 (다른 사이트 탭에서 눌러도 원래 사이트 주소 유지)
    // forceOrigin: 사용자가 "현재 도메인으로 바꿔 이어받기"를 직접 고른 경우 (다른 계열 도메인 허용)
    const forceOrigin = !!options.forceOrigin;
    let targetOrigin = options.targetOrigin || null;
    try {
        const baseOrigin = session.origin || session.template?.protocolDomain || '';
        if (!forceOrigin && targetOrigin && baseOrigin && !(0,core_queue/* isSameSiteFamily */.ie)(new URL(baseOrigin).hostname, new URL(targetOrigin).hostname)) {
            targetOrigin = null;
        }
    } catch (e) {
        targetOrigin = null;
    }

    // 1. 보관 데이터 실재 여부 검증 (IndexedDB는 origin별이므로 도메인이 바뀌면 조회되지 않음)
    const verifiedStored = [];
    for (const id of session.storedIds || []) {
        const rec = await loadEpisodeData(makeMergeKey(sessionId, id));
        if (rec) verifiedStored.push(id);
    }
    const lost = (session.storedIds || []).length - verifiedStored.length;
    if (lost > 0) {
        logger.logger.warn(`⚠️ [합본] 이전 도메인에 보관된 ${lost}화는 현재 도메인에서 읽을 수 없어 다시 수집합니다.`, 'Merge');
    }
    const storedSet = new Set(verifiedStored);

    // 1-1. [v1.27.0 수정] 보관 데이터를 잃은 회차(도메인 변경, 메모리 대체 후 새로고침 등)가 대기열에 '완료'로 남아 있으면
    //      다시 받을 대상에서 빠졌습니다. 이런 항목은 대기열에서 지워 아래 3단계에서 새로 등록되게 합니다.
    (0,core_queue/* getQueue */.IS)()
        .filter(q => q.mergeSessionId === sessionId && q.status === 'completed' && !storedSet.has(q.id))
        .forEach(q => (0,core_queue/* removeQueueItem */.d$)(q.id));

    // 2. 대기열에 남은 세션 항목 이어받기 (실패 항목 포함 → pending 전환)
    const queue = (0,core_queue/* getQueue */.IS)();
    const sessionQueue = queue.filter(q => q.mergeSessionId === sessionId && !storedSet.has(q.id));
    const inQueueIds = new Set(sessionQueue.map(q => q.id));
    if (sessionQueue.length > 0) {
        // 실패 항목은 소유 탭과 무관하게 이어받을 수 있도록 ids로 직접 지정
        (0,core_queue/* reclaimOrphanItems */.G7)({ ids: sessionQueue.map(q => q.id), targetOrigin, includeFailed: true, forceOrigin });
    }

    // 3. 대기열에서 빠진 미보관 회차 재등록
    // [v1.27.0 수정] 순서대로 받기 회차는 체인 정보(chainId·chainSeq)를 함께 되살림. 빠지면 그 회차만 받고 다음화로 넘어가지 못해
    //   "모두 받음"으로 오인하고 합본을 바로 저장했습니다 (캡차로 재시도를 모두 소진한 뒤 이어받을 때 발생).
    const chain = readChainsRaw().find(c => c.mergeSessionId === sessionId);
    const toAdd = session.items
        .filter(it => !storedSet.has(it.id) && !inQueueIds.has(it.id))
        .map(it => ({
            ...session.template,
            title: it.title,
            url: targetOrigin ? (0,core_queue/* rewriteUrlOrigin */.Wv)(it.url, targetOrigin, { force: forceOrigin }) : it.url,
            episodeNum: it.num,
            protocolDomain: targetOrigin || session.template.protocolDomain,
            mergeSessionId: sessionId,
            ...(chain && it.seq ? { chainId: chain.id, chainSeq: it.seq } : {})
        }));
    if (toAdd.length > 0) {
        (0,core_queue/* addEpisodesToQueue */.id)(toAdd, session.seriesTitle, { ownerTabId: core_queue/* TAB_ID */.Os, mergeSessionId: sessionId });
    }

    patchSession(sessionId, {
        ownerTabId: core_queue/* TAB_ID */.Os,
        status: MERGE_STATUS.RUNNING,
        storedIds: verifiedStored,
        origin: targetOrigin || session.origin
    });
    const pendingCount = session.items.length - verifiedStored.length;
    logger.logger.info(`▶️ [합본] ${session.displayTitle} 이어받기: ${verifiedStored.length}화 보관됨, ${pendingCount}화 수집 예정`, 'Merge');
    patchSession(sessionId, { resumedAt: Date.now() });
    // [v1.27.0 수정] 받을 회차가 없다고 바로 합본 저장하지 않음 (순서대로 받기는 downloader에서 마지막 회차를 다시 열어 다음화를 찾음)
    if (pendingCount === 0) scheduleMergeCheck(300);
    return pendingCount;
};

/**
 * 세션 폐기 (보관 데이터와 대기열 항목 삭제)
 */
const discardMergeSession = async (sessionId) => {
    const session = getMergeSession(sessionId);
    if (!session) return;
    // [v1.27.0 수정] 세션·대기열 정리를 먼저 끝내고, 보관 데이터 삭제는 뒤에서 처리 (저장소가 응답하지 않아도 폐기는 완료)
    (0,core_queue/* getQueue */.IS)().filter(q => q.mergeSessionId === sessionId).forEach(q => (0,core_queue/* removeQueueItem */.d$)(q.id));
    removeSession(sessionId);
    logger.logger.info(`🗑️ [합본] ${session.displayTitle} 작업을 폐기했습니다.`, 'Merge');
    deleteEpisodeData(session.items.map(i => makeMergeKey(sessionId, i.id))).catch(e => console.warn('[MergeSession] 보관 데이터 삭제 실패(무시):', e));
};

// EXTERNAL MODULE: ./src/core/pacing.js
var pacing = __webpack_require__(665);
// EXTERNAL MODULE: ./src/core/episode-num.js
var episode_num = __webpack_require__(953);
;// ./src/core/chain.js
/**
 * tokiSync v1.27.0 - Sequential Chain Download (순차 연속 받기)
 *
 * 1화(또는 지정한 화)를 열어 받은 뒤, 같은 수집 창에서 뷰어의 "다음화" 링크로 넘어가 다음 회차를 받는 과정을
 * 마지막 화까지 반복합니다. 목록 페이지의 페이지네이션 구조와 무관하게 전체 회차를 받을 수 있습니다.
 *
 * - 다음 회차는 수집 창(워커)이 현재 페이지에서 찾은 "다음화" 링크로 결정됩니다.
 * - 현재 회차가 끝나기 전에 다음 회차를 대기열에 먼저 등록하므로, 합본 세션이 중간에 완료로 오인되지 않습니다.
 * - 실패한 회차는 일반 재시도/이어받기로 다시 받으며, 성공하는 순간 연속 받기가 그 지점부터 이어집니다.
 */








const CHAINS_KEY = 'TOKI_CHAINS';
const MAX_CHAIN_LENGTH = 5000;

const chain_readAll = () => {
    try {
        if (typeof GM_getValue !== 'undefined') return GM_getValue(CHAINS_KEY, {}) || {};
        if (typeof localStorage !== 'undefined') {
            const v = localStorage.getItem(CHAINS_KEY);
            return v ? JSON.parse(v) : {};
        }
    } catch (e) {}
    return {};
};
const chain_writeAll = (all) => {
    try {
        if (typeof GM_setValue !== 'undefined') GM_setValue(CHAINS_KEY, all);
        else if (typeof localStorage !== 'undefined') localStorage.setItem(CHAINS_KEY, JSON.stringify(all));
    } catch (e) {}
    try { EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS); } catch (e) {}
};

const getChain = (id) => (id ? chain_readAll()[id] || null : null);
const getChains = () => Object.values(chain_readAll());
const patchChain = (id, patch) => {
    const all = chain_readAll();
    if (!all[id]) return null;
    all[id] = { ...all[id], ...(typeof patch === 'function' ? patch(all[id]) : patch), updatedAt: Date.now() };
    chain_writeAll(all);
    return all[id];
};
const removeChain = (id) => {
    const all = chain_readAll();
    if (all[id]) {
        delete all[id];
        chain_writeAll(all);
    }
};

/**
 * URL 비교용 정규화 (해시·끝 슬래시 제거, 디코딩)
 * [v1.27.0] 도메인을 바꿔 이어받아도 같은 회차로 인식하도록 경로+쿼리만 비교합니다.
 */
const normalizeEpisodeUrl = (url, base) => {
    try {
        const u = new URL(url, base || (typeof location !== 'undefined' ? location.href : undefined));
        u.hash = '';
        let s = `${u.pathname.replace(/\/+$/, '')}${u.search}`;
        try { s = decodeURIComponent(s); } catch (e) {}
        return s;
    } catch (e) {
        return String(url || '');
    }
};

/**
 * 순차 연속 받기 체인 생성 + 첫 회차 대기열 등록
 * @returns {{ chain: object, firstItemId: string }}
 */
const createChain = ({ seriesTitle, startUrl, startNum = 1, endNum = null, knownMaxNum = null, template = {}, mergeSessionId = '' }) => {
    const id = `chain_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const startN = (0,episode_num/* toEpisodeInt */.Us)(startNum) ?? 1; // 0화(프롤로그)도 유효한 시작 회차
    const firstNum = String(startN);
    const chain = {
        id,
        seriesTitle,
        startNum: startN,
        endNum: (0,episode_num/* toEpisodeInt */.Us)(endNum),
        // [v1.27.0] 시작 시점에 목록에서 확인한 가장 큰 회차 번호 (다음화 링크를 못 찾았을 때 "마지막 화" 오판 방지용)
        knownMaxNum: knownMaxNum ? parseInt(knownMaxNum, 10) : null,
        count: 1,
        seen: [normalizeEpisodeUrl(startUrl)],
        startUrl,
        status: 'running',
        mergeSessionId,
        ownerTabId: core_queue/* TAB_ID */.Os, // 대기리스트가 "이 탭의 앞 작품이 끝났는지" 볼 때 사용
        template,
        stopReason: '',
        createdAt: Date.now(),
        updatedAt: Date.now()
    };
    const all = chain_readAll();
    all[id] = chain;
    chain_writeAll(all);

    (0,core_queue/* addEpisodesToQueue */.id)([{
        ...template,
        title: `${firstNum}화`,
        url: startUrl,
        episodeNum: firstNum,
        chainId: id,
        chainSeq: 1,
        mergeSessionId
    }], seriesTitle, { mergeSessionId });

    return { chain, firstItemId: (0,core_queue/* getQueueItemId */.G8)(seriesTitle, firstNum) };
};

/**
 * 연속 받기 멈춤: 다음 회차를 더 등록하지 않고, 합본 저장도 보류 (사용자가 "이어서 받기"로 해당 회차를 다시 받으면 이어짐)
 */
const stallChain = (chainId, item, reason) => {
    const chain = patchChain(chainId, {
        status: 'stalled',
        stopReason: reason,
        stalledItem: { id: item.id, url: item.episodeUrl, num: item.episodeNum, title: item.episodeTitle, seq: item.chainSeq || 0 }
    });
    if (chain) {
        logger.logger.warn(`⏸️ [연속 받기] ${chain.seriesTitle}: ${reason}`, 'Chain');
        try { EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.NOTIFY_ERROR, { msg: `[순서대로 받기] ${chain.seriesTitle}\n${reason}` }); } catch (e) {}
    }
};

/**
 * 멈춘 연속 받기 재개: 멈춘 회차를 다시 대기열에 넣어, 성공하면 그 페이지의 다음화부터 이어 받음
 * @returns {string|null} 다시 등록한 큐 아이템 ID
 */
const reopenStalledChain = (chainId) => {
    const chain = getChain(chainId);
    if (!chain || chain.status !== 'stalled' || !chain.stalledItem) return null;
    // 합본 세션이 이미 저장·폐기되었으면 이어 받을 곳이 없으므로 체인 기록만 정리
    if (chain.mergeSessionId && !getMergeSession(chain.mergeSessionId)) {
        removeChain(chainId);
        return null;
    }
    const it = chain.stalledItem;
    (0,core_queue/* addEpisodesToQueue */.id)([{
        ...chain.template,
        title: it.title || `${it.num}화`,
        url: it.url,
        episodeNum: it.num,
        chainId: chain.id,
        chainSeq: it.seq,
        mergeSessionId: chain.mergeSessionId
    }], chain.seriesTitle, { mergeSessionId: chain.mergeSessionId });
    patchChain(chainId, { status: 'running', stopReason: '', stalledItem: null, ownerTabId: core_queue/* TAB_ID */.Os });
    logger.logger.info(`▶️ [연속 받기] ${chain.seriesTitle}: ${it.num}화를 다시 열어 다음화를 찾습니다.`, 'Chain');
    return (0,core_queue/* getQueueItemId */.G8)(chain.seriesTitle, String(it.num));
};

/**
 * [v1.27.0] 이어받기 시 받을 회차가 남아 있지 않은 연속 받기(끝남/진행 중이나 대기열이 빈 상태)를
 * 마지막으로 받은 회차부터 다시 열어 다음화가 있는지 찾음. "사용자가 여기까지로 끝냈습니다"는 제외.
 * @returns {string|null} 다시 등록한 큐 아이템 ID
 */
const reopenChainFromLast = (chainId) => {
    const chain = getChain(chainId);
    if (!chain || chain.status === 'stalled') return null;
    if (chain.status === 'done' && /사용자가/.test(chain.stopReason || '')) return null;
    if (chain.mergeSessionId && !getMergeSession(chain.mergeSessionId)) {
        removeChain(chainId);
        return null;
    }
    const active = (0,core_queue/* getQueue */.IS)().some(q => q.chainId === chainId && (q.status === 'pending' || q.status === 'processing'));
    if (active) return null;
    const seq = chain.count;
    const num = String(chain.startNum + seq - 1);
    const session = chain.mergeSessionId ? getMergeSession(chain.mergeSessionId) : null;
    const sessItem = session ? (session.items.find(i => i.seq === seq) || session.items[session.items.length - 1]) : null;
    const url = chain.lastUrl || (sessItem && sessItem.url) || chain.startUrl;
    if (!url) return null;
    (0,core_queue/* addEpisodesToQueue */.id)([{
        ...chain.template,
        title: (sessItem && sessItem.title) || `${num}화`,
        url,
        episodeNum: (sessItem && sessItem.num) || num,
        chainId: chain.id,
        chainSeq: seq,
        mergeSessionId: chain.mergeSessionId
    }], chain.seriesTitle, { mergeSessionId: chain.mergeSessionId });
    patchChain(chainId, { status: 'running', stopReason: '', ownerTabId: core_queue/* TAB_ID */.Os });
    logger.logger.info(`▶️ [연속 받기] ${chain.seriesTitle}: 마지막으로 받은 ${(sessItem && sessItem.num) || num}화를 다시 열어 다음화가 있는지 확인합니다.`, 'Chain');
    return (0,core_queue/* getQueueItemId */.G8)(chain.seriesTitle, String((sessItem && sessItem.num) || num));
};

/** 연속 받기를 여기서 끝내기 (사용자 선택) */
const finishChainManually = (chainId) => {
    finishChain(chainId, '사용자가 여기까지로 끝냈습니다');
};

const finishChain = (chainId, reason) => {
    const chain = patchChain(chainId, { status: 'done', stopReason: reason });
    if (chain) logger.logger.success(`🏁 [연속 받기] ${chain.seriesTitle}: ${reason} (총 ${chain.count}화)`, 'Chain');
};

/**
 * 회차 수집 성공 시 다음 회차를 이어서 등록합니다.
 * @param {object} item 방금 성공한 큐 아이템 (chainId 보유)
 * @param {object} payload 워커 결과 (nextEpisodeUrl, pageEpisodeNum, pageEpisodeTitle)
 * @param {{ canReuseWindow?: boolean }} options
 * @returns {{ id: string, url: string, gapMs: number } | null} 같은 창에서 바로 이어 받을 다음 회차 (없으면 null)
 */
const continueChain = (item, payload = {}, options = {}) => {
    const chain = getChain(item.chainId);
    if (!chain || chain.status !== 'running') return null;

    const nextRaw = payload.nextEpisodeUrl;
    if (!nextRaw) {
        // [v1.27.0 수정] 캡차 화면 등 정상 회차가 아닌 페이지에서는 다음화 링크가 없어 "마지막 화"로 오판하고 합본을 저장해 버렸습니다.
        // 목록에서 확인한 마지막 회차보다 앞이면 끝내지 않고 "멈춤"으로 두어, 사용자가 확인 후 이어서 받게 합니다.
        const seqNum = chain.startNum + (item.chainSeq || chain.count) - 1;
        const pageNum = parseInt(payload.pageEpisodeNum, 10);
        const currentNum = (pageNum > 0 && pageNum !== 0) ? Math.max(pageNum, seqNum) : seqNum;
        const limit = chain.endNum ?? chain.knownMaxNum;
        if (limit && currentNum < limit) {
            stallChain(chain.id, item, `${currentNum}화에서 다음화 링크를 찾지 못했습니다 (목록상 ${limit}화까지 있음). 수집 창에 캡차나 오류 화면이 떠 있었는지 확인한 뒤 "이어서 받기"를 눌러 주세요.`);
            return null;
        }
        // 마지막 회차 번호를 모르는데 이 회차에서 캡차나 실패를 겪었다면 마지막 화라고 단정하지 않음
        if (limit == null && (item.captchaSeen || (item.retryCount || 0) > 0)) {
            stallChain(chain.id, item, `${currentNum}화에서 다음화 링크를 찾지 못했습니다. 이 회차에서 캡차나 오류가 있었으므로 마지막 화인지 확인이 필요합니다. 더 있으면 "이어서 받기"를, 마지막 화가 맞으면 "지금 합본 저장"을 눌러 주세요.`);
            return null;
        }
        finishChain(chain.id, '다음화 링크가 없어 마지막 화로 판단했습니다');
        return null;
    }
    const nextNorm = normalizeEpisodeUrl(nextRaw, item.episodeUrl);
    const seen = new Set(chain.seen || []);
    if (seen.has(nextNorm)) {
        // 실패 후 재시도로 다시 성공한 회차 등: 다음 회차가 이미 등록되어 있으면 그대로 둠.
        // 체인의 다른 회차가 하나도 진행 중이 아닐 때만 "되돌아가는 링크(반복)"로 보고 종료.
        const activeOthers = (0,core_queue/* getQueue */.IS)().some(q => q.chainId === chain.id && q.id !== item.id && (q.status === 'pending' || q.status === 'processing'));
        if (!activeOthers && !(0,core_queue/* getQueue */.IS)().some(q => q.chainId === chain.id && normalizeEpisodeUrl(q.episodeUrl) === nextNorm && q.status !== 'completed')) {
            const lastNorm = (chain.seen || [])[chain.seen.length - 1];
            if (lastNorm === normalizeEpisodeUrl(item.episodeUrl) || nextNorm !== lastNorm) {
                finishChain(chain.id, '이미 받은 회차로 되돌아가는 링크를 감지해 멈췄습니다');
            }
        }
        return null;
    }
    if (chain.count >= MAX_CHAIN_LENGTH) {
        finishChain(chain.id, `안전 한도(${MAX_CHAIN_LENGTH}화)에 도달했습니다`);
        return null;
    }

    const nextNum = chain.startNum + chain.count;
    if (chain.endNum != null && nextNum > chain.endNum) {
        finishChain(chain.id, `지정한 끝 회차(${chain.endNum}화)까지 받았습니다`);
        return null;
    }

    const nextSeq = chain.count + 1;
    const numStr = String(nextNum);
    const nextUrl = new URL(nextRaw, item.episodeUrl).href;
    const nextId = (0,core_queue/* getQueueItemId */.G8)(chain.seriesTitle, numStr);

    let nextOrigin = chain.template.protocolDomain;
    try { nextOrigin = new URL(nextUrl).origin; } catch (e) {}
    (0,core_queue/* addEpisodesToQueue */.id)([{
        ...chain.template,
        protocolDomain: nextOrigin,
        title: `${numStr}화`,
        url: nextUrl,
        episodeNum: numStr,
        chainId: chain.id,
        chainSeq: nextSeq,
        mergeSessionId: chain.mergeSessionId
    }], chain.seriesTitle, { mergeSessionId: chain.mergeSessionId, ownerTabId: item.ownerTabId });

    if (chain.mergeSessionId && getMergeSession(chain.mergeSessionId)) {
        appendMergeItems(chain.mergeSessionId, [{ id: nextId, num: numStr, title: `${numStr}화`, url: nextUrl, seq: nextSeq }]);
    }

    patchChain(chain.id, (c) => ({ count: c.count + 1, seen: [...(c.seen || []), nextNorm], lastUrl: nextUrl, ownerTabId: core_queue/* TAB_ID */.Os }));

    // 같은 창에서 바로 이어 받기: 일시 정지·속도 조절 대기 중이면 창을 닫고 스케줄러가 나중에 새 창으로 이어감
    if (!options.canReuseWindow || (0,core_queue/* getQueuePaused */.kZ)() || (0,pacing/* getPacingWait */.qf)().waitMs > 0) return null;
    (0,core_queue/* updateQueueItem */.Gg)(nextId, { status: 'processing', stage: core_queue/* WORKER_STAGE */.WB.INIT, startedAt: Date.now() });
    return { id: nextId, url: nextUrl, gapMs: (0,pacing/* getEpisodeGapMs */.Yf)() };
};

;// ./src/core/worker-controller.js
/**
 * tokiSync - Unified Worker Controller
 * 수집 창(팝업) 연결과 결과 저장을 담당합니다. 대기열 상태는 이 모듈(부모 탭)만 바꿉니다.
 */
















// 🧠 인메모리 수집 콘텐츠 데이터 캐시 (GM Storage 512KB 용량 초과 및 ArrayBuffer 직렬화 실패 원천 차단)
const extractedDataCache = new Map();

// 대기열 전체 삭제 또는 중단 시 인메모리 캐시 강제 비우기
EventBus/* EventBus */.l.on(EventBus/* EVT */.c.QUEUE_RESET, () => extractedDataCache.clear());
EventBus/* EventBus */.l.on(EventBus/* EVT */.c.QUEUE_STOP_ALL, () => extractedDataCache.clear());

// 🛡️ 배치 제어용 중복 리스너 방지 로컬 변수 가드
let batchIpcCleanup = null;
let isBatchControllerInitialized = false;

// 🛡️ 배치 폴링 setInterval ID 추적 (중복 초기화 시 이전 인터벌 정리)
let _batchPollingInterval = null;

// [v1.27.0 수정] Tampermonkey의 window는 Proxy라서 없는 속성을 delete하면 TypeError가 나고,
// 그 오류로 START_EXTRACTION 전송이 끊겨 수집 창이 연결된 채 아무것도 하지 않았습니다.
// 내부 상태 표시는 window 속성 대신 모듈 변수로 관리합니다.
const readyWaiting = new Set();        // 안전 대기 중인 회차 ID
const readyNoticeShown = new Set();    // "시작하지 않은 이유" 안내를 이미 띄운 회차 ID
const stallNoticeShown = new Set();    // "25초째 연결 신호 없음" 안내를 이미 띄운 (회차ID_시작시각)
let lastUnmatchedNoticeAt = 0;
const lastProgressLog = new Map();     // 회차ID → 마지막으로 로그에 남긴 진행 단계

// Security: Batch worker nonce tracking (queueId -> nonce)
const batchWorkerNonces = new Map();

/**
 * 🚦 배치 전용 자율 분산형 멀티 워커 제어 엔진 (v1.21.0)
 * 여러 개의 자식 팝업 창으로부터 오는 IPC 이벤트를 독립적으로 라우팅하여 멀티태스킹 수행
 */
function initBatchWorkerController() {
    // [v1.27.0] 합본 세션 완료 감시 (큐 변화 시 디바운스 검사)
    installMergeWatcher();
    if (window.tokisync_batch_controller_initialized || isBatchControllerInitialized) {
        console.log('[WorkerController] 🚦 [배치 모드] 이미 초기화되어 중복 기동을 차단합니다.');
        return;
    }
    window.tokisync_batch_controller_initialized = true;
    isBatchControllerInitialized = true;

    console.log('[WorkerController] 🚦 [배치 모드] 백그라운드 영속성 IPC 라우터 활성화 완료');

    // 정기적인 자식 팝업 닫힘 실시간 감시 (Batch Liveness Guard) 및 60초 타임아웃 검사
    if (_batchPollingInterval) clearInterval(_batchPollingInterval);
    const batchClosedCounts = new Map();
    _batchPollingInterval = setInterval(() => {
        // [H8] 일시 정지(Pause) 상태인 동안에는 타임아웃 감시 및 회수를 잠시 유예합니다.
        if ((0,core_queue/* getQueuePaused */.kZ)()) {
            return;
        }

        const queue = (0,core_queue/* getQueue */.IS)();
        const now = Date.now();

        // 1. 60초(업로드 중인 경우 5분) 이상 무반응인 현재 탭 배치 워커 강제 타임아웃 회수
        queue.forEach(item => {
            if (item.isSingleVolume || (item.ownerTabId && item.ownerTabId !== core_queue/* TAB_ID */.Os)) return;
            const lastActive = item.lastActivity || item.startedAt;
            if (item.status === 'processing' && lastActive) {
                const isUploading = (item.stage === core_queue/* WORKER_STAGE */.WB.UPLOADING);
                const limit = isUploading ? 300000 : 60000;
                
                if (now - lastActive > limit) {
                    const limitSec = limit / 1000;
                    console.warn(`[WorkerController] ⚠️ [배치] ${limitSec}초 타임아웃 감지: ${item.id} (${item.episodeTitle}), Stage: ${item.stage}`);
                    const popupRef = core_queue/* activeWorkers */.mR.get(item.id);
                    try {
                        const actualRef = popupRef && (popupRef.ref || popupRef);
                        if (actualRef && !actualRef.closed) {
                            actualRef.close();
                        }
                    } catch (e) {}
                    core_queue/* activeWorkers */.mR.delete(item.id);
                    batchClosedCounts.delete(item.id);
                    // Security: Invalidate timed-out worker nonce
                    const timedOutNonce = batchWorkerNonces.get(item.id);
                    if (timedOutNonce) {
                        removeWorkerOrigin(item.id, timedOutNonce);
                        batchWorkerNonces.delete(item.id);
                    }

                    const nextRetry = (item.retryCount || 0) + 1;
                    (0,core_queue/* updateQueueItem */.Gg)(item.id, {
                        status: nextRetry >= 3 ? 'failed' : 'pending',
                        retryCount: nextRetry,
                        errorMsg: `에피소드 ${isUploading ? '업로드' : '수집'} 처리 시간이 ${limitSec}초를 초과하여 타임아웃되었습니다.`
                    });

                    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                        msg: `❌ [배치 타임아웃] [${item.episodeTitle}] ${isUploading ? '업로드' : '수집'} 시간 초과(${limitSec}초). 복구를 단행합니다.`,
                        tag: 'Queue',
                        level: 'error'
                    });
                    (0,core_queue/* runSchedulerOnce */.gi)();
                }
            }
        });

        // 1-0. [v1.27.0] 캡차 화면이 60초 넘게 남아 있으면 대기열 일시 정지 + 알림 (수집 창은 유지)
        const stuckCaptcha = queue.find(item => item.status === 'processing' && item.ownerTabId === core_queue/* TAB_ID */.Os
            && item.captchaSince && now - item.captchaSince > 60000 && (item.progressPercent || 0) < 10);
        if (stuckCaptcha) {
            (0,core_queue/* updateQueueItem */.Gg)(stuckCaptcha.id, { captchaSince: 0, lastActivity: now });
            (0,core_queue/* setQueuePaused */.EB)(true);
            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.NOTIFY_ERROR, { urgent: true, msg: `사이트가 보안 확인(캡차)을 요구하고 있어 다운로드를 일시 정지했습니다. (${stuckCaptcha.episodeTitle})\n\n1) 열려 있는 수집 창에서 보안 확인을 마치세요.\n2) 대시보드에서 "재개"를 누르면 그 창에서 이어서 받습니다.` });
            return;
        }

        // 1-1. [v1.27.0] 수집 창이 열렸지만 연결(핸드셰이크)이 25초 넘게 진전이 없으면 1회 안내
        queue.forEach(item => {
            if (item.status !== 'processing' || item.ownerTabId !== core_queue/* TAB_ID */.Os) return;
            if (item.stage !== core_queue/* WORKER_STAGE */.WB.INIT || (item.progressPercent || 0) > 0) return;
            const started = item.startedAt || item.lastActivity;
            if (!started || now - started < 25000) return;
            const flag = `tokisync_stall_notice_${item.id}_${started}`;
            if (stallNoticeShown.has(flag)) return;
            stallNoticeShown.add(flag);
            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                msg: `⚠️ [${item.episodeTitle}] 수집 창이 열렸지만 25초째 연결 신호가 없습니다. 수집 창에 캡차·오류 페이지가 떠 있는지, 팝업이 다른 사이트로 넘어갔는지 확인해 주세요.`,
                tag: 'Queue',
                level: 'warn'
            });
        });

        // 2. 수동 종료 감시
        for (const [id, popupRef] of core_queue/* activeWorkers */.mR.entries()) {
            const actualRef = popupRef && (popupRef.ref || popupRef);
            if (actualRef && actualRef.closed) {
                const closedCount = (batchClosedCounts.get(id) || 0) + 1;
                batchClosedCounts.set(id, closedCount);

                if (closedCount >= 5) {
                    console.warn(`[WorkerController] ⚠️ [배치] 자식 팝업 수동 종료 확정: ${id}`);
                    core_queue/* activeWorkers */.mR.delete(id);
                    batchClosedCounts.delete(id);
                    // Security: Invalidate manually closed worker nonce
                    const manualNonce = batchWorkerNonces.get(id);
                    if (manualNonce) {
                        removeWorkerOrigin(id, manualNonce);
                        batchWorkerNonces.delete(id);
                    }

                    const item = queue.find(i => i.id === id);
                    if (item && item.status === 'processing') {
                        // [H8] 업로드 중(95%~)이거나 이미 완료된 회차는 팝업 닫힘을 정상 종료로 취급하여 복구 차단
                        if (item.stage === core_queue/* WORKER_STAGE */.WB.UPLOADING || item.stage === core_queue/* WORKER_STAGE */.WB.COMPLETED) {
                            core_queue/* activeWorkers */.mR.delete(id);
                            batchClosedCounts.delete(id);
                            return;
                        }

                        const nextRetry = (item.retryCount || 0) + 1;
                        (0,core_queue/* updateQueueItem */.Gg)(id, {
                            status: nextRetry >= 3 ? 'failed' : 'pending',
                            retryCount: nextRetry,
                            errorMsg: '자식 팝업 창이 비정상적으로 강제 종료되었습니다.'
                        });
                        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                            msg: `❌ [배치 수동종료] [${item.episodeTitle}] 자식 팝업이 종료되어 복구를 단행합니다.`,
                            tag: 'Queue',
                            level: 'error'
                        });
                        (0,core_queue/* runSchedulerOnce */.gi)();
                    }
                }
            } else {
                batchClosedCounts.set(id, 0);
            }
        }
    }, 2000);

    const handleBatchSuccess = async (matchedId, payload, sourceWindow) => {
        console.log(`[WorkerController] 🎉 [배치] 수집 완료 처리 (ID: ${matchedId})`);

        // 1. 큐에서 상세 정보 획득
        const queue = (0,core_queue/* getQueue */.IS)();
        const item = (0,core_queue/* withSharedData */.a4)(queue.find(i => i.id === matchedId));

        if (!item) {
            console.error(`[WorkerController] 대기열에서 매칭되는 아이템을 찾을 수 없습니다: ${matchedId}`);
            return;
        }

        const ackPayload = { queueId: matchedId };

        // [v1.27.0] 순차 연속 받기: 실제 페이지에서 읽은 회차 제목으로 보정하고, 다음화를 먼저 등록한 뒤
        //           가능하면 같은 수집 창에서 "다음화"로 넘어가 이어 받습니다(창을 닫았다 여는 대신).
        let reuseNext = null;
        const listTitle = item.episodeTitle;
        if (item.chainId) {
            const pageTitle = (0,title_clean/* stripSiteBrand */.dl)((payload.pageEpisodeTitle || '').trim());
            if (pageTitle && pageTitle !== 'UnknownEpisode' && !(0,title_clean/* isGenericEpisodeTitle */.j2)(pageTitle, item.title)) {
                item.episodeTitle = pageTitle;
                (0,core_queue/* updateQueueItem */.Gg)(matchedId, { episodeTitle: pageTitle });
                if (item.mergeSessionId) updateMergeItemMeta(item.mergeSessionId, matchedId, { title: pageTitle });
            }
            try {
                reuseNext = continueChain(item, payload, { canReuseWindow: !!(sourceWindow && !sourceWindow.closed) });
            } catch (chainErr) {
                console.warn('[WorkerController] 연속 받기 다음화 등록 실패:', chainErr);
            }
            if (reuseNext) {
                core_queue/* activeWorkers */.mR.set(reuseNext.id, sourceWindow);
                ackPayload.nextUrl = reuseNext.url;
                ackPayload.nextGapMs = reuseNext.gapMs;
                EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                    msg: `➡️ [연속 받기] 같은 창에서 다음화로 이동합니다 (${(reuseNext.gapMs / 1000).toFixed(1)}초 뒤)`,
                    tag: 'Chain',
                    level: 'info'
                });
            }
        }

        // 자식에게 즉시 수신 ACK 신호 전송 및 (재사용하지 않으면) 즉시 팝업 닫기 회수
        if (sourceWindow) {
            try {
                if (!sourceWindow.closed) {
                    sendToWorker(sourceWindow, 'IPC_ACK', ackPayload);
                    if (!reuseNext) sourceWindow.close(); // 즉시 close 강제
                }
            } catch (ackErr) {
                console.warn('[WorkerController] [배치] 자식 팝업 close 또는 ACK 전송 실패:', ackErr);
            }
        }
        core_queue/* _activeProcessing */.xx.add(matchedId);
        core_queue/* activeWorkers */.mR.delete(matchedId);
        lastProgressLog.delete(matchedId);
        batchClosedCounts.delete(matchedId);
        // Security: Invalidate batch worker nonce
        const batchNonce = batchWorkerNonces.get(matchedId);
        if (batchNonce) {
            removeWorkerOrigin(matchedId, batchNonce);
            batchWorkerNonces.delete(matchedId);
        }

        // [P0] 수집된 무거운 바이너리/본문 데이터는 영속 스토리지 대신 인메모리 캐시에 보관
        extractedDataCache.set(matchedId, {
            content: payload.content || null,
            images: payload.images || null
        });

        // 큐 스토리지에는 단순 상태 메타데이터만 기재하여 스토리지 락과 초과 크기 에러 방지
        (0,core_queue/* updateQueueItem */.Gg)(matchedId, {
            stage: core_queue/* WORKER_STAGE */.WB.UPLOADING,
            progressPercent: 95
        });
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);

        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
            msg: `📦 [${item.episodeTitle}] 파일(CBZ/EPUB) 조립 준비 중...`,
            tag: 'Downloader:Batch',
            level: 'info'
        });

        try {
            const { category, destination, novelFormat, episodeNum, rootFolder, title } = item;
            // [v1.27.0] 목차·파일명에 쓸 회차 제목: 사이트 이름 제거 + "웹툰 미리보기"처럼 실제 제목이 아니면 "○화"
            const episodeTitle = (0,title_clean/* cleanEpisodeTitle */.nA)(item.episodeTitle, episodeNum, title);
            const chapterTitle = (0,title_clean/* pickTocTitle */._Q)(listTitle, payload.pageEpisodeTitle, episodeNum, title);
            const isNovel = (category === 'Novel' || category === 'novel');

            let blob;
            const extension = isNovel ? novelFormat : 'cbz';

            // 2. 미디어 타입별 조립(Build) 진행 (인메모리 캐시에서 우선 획득)
            const cachedMedia = extractedDataCache.get(matchedId) || {};
            const finalContent = cachedMedia.content || payload.content;
            const finalImages = cachedMedia.images || payload.images;

            // [v1.27.0] 합본 세션 판별: 소설 범위 합본은 본문 텍스트만 보관하고 개별 EPUB 빌드를 생략합니다.
            const mergeSession = item.mergeSessionId ? getMergeSession(item.mergeSessionId) : null;
            if (item.mergeSessionId && !mergeSession) {
                throw new Error('합본 세션이 폐기되어 결과를 보관할 수 없습니다.');
            }
            if (mergeSession && mergeSession.kind === 'novelVolume') {
                if (!finalContent) {
                    throw new Error("수집된 소설 본문 데이터가 없습니다.");
                }
                await storeMergeEpisode(item, {
                    kind: 'text',
                    text: finalContent.trim(),
                    title: chapterTitle,
                    num: episodeNum
                });
                EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                    msg: `🗃️ [${episodeTitle}] 합본용 본문 보관 완료 (${(finalContent.length / 1024).toFixed(0)}KB)`,
                    tag: 'Merge',
                    level: 'info'
                });
            } else {
                if (isNovel) {
                    if (!finalContent) {
                        throw new Error("수집된 소설 본문 데이터가 없습니다.");
                    }
                    const builder = novelFormat === 'txt' ? new TxtBuilder() : new EpubBuilder();
                    builder.addChapter(chapterTitle, finalContent.trim());

                    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                        msg: `🔨 [${episodeTitle}] ${novelFormat.toUpperCase()} 압축 조립 중... (${(finalContent.length / 1024).toFixed(0)}KB)`,
                        level: 'info',
                        tag: 'Builder'
                    });

                    const innerZip = await builder.build({
                        series: title || rootFolder,
                        title: episodeTitle,
                        number: episodeNum,
                        writer: (0,core_author/* cleanAuthor */.n)(item.seriesMetadata?.author, title), // [v1.27.0] 저자란에 사이트/규칙 이름 대신 작가명(없으면 빈칸)
                        author: (0,core_author/* cleanAuthor */.n)(item.seriesMetadata?.author, title)
                    });
                    blob = await innerZip.generateAsync({ type: "blob" });
                } else {
                    if (!finalImages || !Array.isArray(finalImages)) {
                        throw new Error("수집된 만화 이미지 데이터가 없습니다.");
                    }
                    const builder = new CbzBuilder();
                    const resolvedImages = finalImages.map(img => {
                        const mimeType = imageMime(img.ext);
                        return {
                            url: img.url,
                            blob: img.data ? new Blob([img.data], { type: mimeType }) : new Blob([]),
                            ext: img.ext || '.jpg',
                            isMissing: !!img.isMissing
                        };
                    });
                    builder.addChapter(episodeTitle, resolvedImages);

                    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                        msg: `🔨 [${episodeTitle}] CBZ 압축 중... (이미지 ${resolvedImages.length}개)`,
                        level: 'info',
                        tag: 'Builder'
                    });

                    const innerZip = await builder.build({
                        series: title || rootFolder,
                        title: episodeTitle,
                        number: episodeNum,
                        writer: (0,core_author/* cleanAuthor */.n)(item.seriesMetadata?.author, title), // [v1.27.0] 저자란에 사이트/규칙 이름 대신 작가명(없으면 빈칸)
                        author: (0,core_author/* cleanAuthor */.n)(item.seriesMetadata?.author, title)
                    });
                    blob = await innerZip.generateAsync({ type: "blob" });
                }

                // 3. 파일 이름 결정
                // local / native: 사용자 설정 localNameTemplate 동적 파싱 적용 + 작품명(문서 이름) 자동 포함 보장
                const template = (0,core_config/* getConfig */.zj)().localNameTemplate || "{number:4} - {title}";
                const rawSeriesCandidate = item.seriesMetadata?.originalSeriesTitle || title || rootFolder || '';
                const cleanSeries = (0,title_clean/* stripSiteBrand */.dl)(rawSeriesCandidate.replace(/^\[[^\]]+\]\s*/, '').replace(/^Unknown\s*Series$/i, '').trim());
                const rawEpTitle = (0,title_clean/* stripSiteBrand */.dl)((episodeTitle || '').trim()) || (episodeTitle || '').trim();
                const hasSeriesInTitle = !cleanSeries || rawEpTitle.includes(cleanSeries);
                const effectiveEpTitle = (!template.includes('{series}') && !hasSeriesInTitle)
                    ? `${cleanSeries} ${rawEpTitle}`.trim()
                    : rawEpTitle;

                let fullFilename = template
                    .replace(/\{number:(\d)\}/g, (_, p) => String(episodeNum ?? '').padStart(parseInt(p, 10), '0'))
                    .replace(/\{number\}/g, String(episodeNum ?? '').padStart(4, '0'))
                    .replace(/\{rawNumber\}/g, String(episodeNum ?? ''))
                    .replace(/\{series\}/g, cleanSeries)
                    .replace(/\{title\}/g, effectiveEpTitle);

                if (cleanSeries && !fullFilename.includes(cleanSeries)) {
                    fullFilename = `${cleanSeries} - ${fullFilename}`.trim();
                }

                // [v1.27.0] 최종 파일명에서도 사이트 이름 제거 (템플릿·이전 데이터에 섞여 들어온 경우 대비)
                fullFilename = (0,title_clean/* stripSiteBrandFromFilename */.qt)(fullFilename) || fullFilename;
                console.log(`[WorkerController] [배치 저장] 파일 조립 완료 (정책: ${destination}). 전송 시작: ${fullFilename}.${extension}`);
            
                EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                    msg: mergeSession
                        ? `🗃️ [${episodeTitle}] 합본용 보관 중... (${(blob.size / 1024 / 1024).toFixed(1)} MB)`
                        : `💾 [${episodeTitle}] 파일 저장 중... (${(blob.size / 1024 / 1024).toFixed(1)} MB)`,
                    tag: 'Downloader:Batch',
                    level: 'info'
                });

                // [H8] 업로드 중 lastActivity keepalive — 30초마다 갱신하여 300초 타임아웃 오발사 방지
                const keepalive = setInterval(() => {
                    (0,core_queue/* touchQueueItem */.Yv)(matchedId);
                }, 30000);
                try {
                    if (mergeSession) {
                        // [v1.27.0] 합본 세션 소속: 개별 저장 대신 합본 저장소에 보관 (모든 회차 완료 후 일괄 합본)
                        await storeMergeEpisode(item, {
                            kind: 'blob',
                            blob,
                            filename: `${fullFilename}.${extension}`,
                            title: episodeTitle,
                            num: episodeNum
                        });
                    } else {
                        await (0,utils/* saveFile */.OJ)(blob, fullFilename, destination === 'native' ? 'native' : 'local', extension, { folderName: rootFolder });
                    }
                } finally {
                    clearInterval(keepalive);
                }
            }

            // 4. 업로드 완료 후 최종 성공 전이 및 캐시 삭제
            (0,core_queue/* updateQueueItem */.Gg)(matchedId, {
                status: 'completed',
                progressPercent: 100,
                stage: core_queue/* WORKER_STAGE */.WB.COMPLETED
            });
            extractedDataCache.delete(matchedId); // 인메모리 캐시 클린업
            core_queue/* _activeProcessing */.xx.delete(matchedId);
            console.log(`[WorkerController] 🎉 [배치] 업로드 및 완료 처리 성공 (ID: ${matchedId})`);
            if (item.mergeSessionId) scheduleMergeCheck();
            try { (0,pacing/* reportPacingSuccess */.kU)(); } catch (e) {}

        } catch (uploadErr) {
            core_queue/* _activeProcessing */.xx.delete(matchedId);
            console.error(`[WorkerController] ❌ [배치] 업로드 처리 중 예외 발생:`, uploadErr);
            
            // [v1.21.8] 사용자의 정지 클릭으로 이미 failed로 빠졌는지 확인
            const freshQueue = (0,core_queue/* getQueue */.IS)();
            const freshItem = freshQueue.find(i => i.id === matchedId);
            const isStopped = freshItem && freshItem.status === 'failed' && freshItem.errorMsg?.includes('중단');

            const nextRetry = (item.retryCount || 0) + 1;
            const finalStatus = (isStopped || nextRetry >= 3) ? 'failed' : 'pending';
            (0,core_queue/* updateQueueItem */.Gg)(matchedId, {
                status: finalStatus,
                retryCount: nextRetry,
                errorMsg: isStopped ? '사용자에 의해 수집이 강제로 중단되었습니다.' : (uploadErr.message || '파일 조립·저장 실패')
            });
            extractedDataCache.delete(matchedId); // 실패 또는 재시도 전이 시 캐시 클린업


            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                msg: `❌ [배치 저장 실패] [${item.episodeTitle}] ${uploadErr.message || '오류 발생'} (시도: ${nextRetry}/3)`,
                tag: 'Queue',
                level: 'error'
            });
        }

        const popupRef = core_queue/* activeWorkers */.mR.get(matchedId);
        if (popupRef) {
            // [자가 종료 가드] 자식이 스스로 닫히는 것을 기다리되, 3초 후에도 열려있다면 부모가 직접 닫고 activeWorkers에서 제거
            setTimeout(() => {
                try {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef && !actualRef.closed) {
                        console.log(`[WorkerController] 🛡️ [자가 종료 가드] 3초 초과 자식 팝업 강제 폐쇄: ${matchedId}`);
                        actualRef.close();
                    }
                } catch (e) {}
                core_queue/* activeWorkers */.mR.delete(matchedId);
            }, 3000);
        }

        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);

        // 작품 단위 완료 시 대기열 자동 청소
        const currentQueue = (0,core_queue/* getQueue */.IS)();
        const completedItem = currentQueue.find(i => i.id === matchedId) || item;
        const seriesName = completedItem?.title;
        const hasSeriesActive = seriesName
            ? currentQueue.some(i => i.title === seriesName && (i.status === 'pending' || i.status === 'processing'))
            : currentQueue.some(i => i.status === 'pending' || i.status === 'processing');

        if (!hasSeriesActive && completedItem) {
            const hasSeriesFailed = currentQueue.some(i => i.title === seriesName && i.status === 'failed');
            if (seriesName && !hasSeriesFailed) {
                (0,core_queue/* removeSeriesFromQueue */.Ly)(seriesName);
                EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
            }
        }

        // 다음 릴레이 스케줄 기동
        (0,core_queue/* runSchedulerOnce */.gi)();
    };

    if (batchIpcCleanup) {
        try {
            batchIpcCleanup();
        } catch (e) {
            console.warn('[WorkerController] 기존 배치 IPC 리스너 해제 실패:', e);
        }
        batchIpcCleanup = null;
    }

    batchIpcCleanup = registerIpcListener(async (msg) => {
        const { type, payload, sourceEvent } = msg;
        if (!sourceEvent || !sourceEvent.source) return;

        // 1. WORKER_READY: 자식 워커 핸드셰이킹 수신
        if (type === 'WORKER_READY') {
            const { targetUrl } = payload || {};
            let matchedId = null;

            for (const [id, popupRef] of core_queue/* activeWorkers */.mR.entries()) {
                const actualRef = popupRef.ref || popupRef;
                if (actualRef === sourceEvent.source) {
                    matchedId = id;
                    break;
                }
            }

            if (!matchedId && targetUrl) {
                const normalizeUrl = (u) => {
                    try { return decodeURIComponent(u || '').replace(/\/+$/, ''); } catch (_) { return (u || '').replace(/\/+$/, ''); }
                };
                const normTarget = normalizeUrl(targetUrl);
                const queue = (0,core_queue/* getQueue */.IS)();
                let matchedItem = queue.find(item => 
                    (item.status === 'pending' || item.status === 'processing') && 
                    normalizeUrl(item.episodeUrl) === normTarget
                );
                // 활성 창이 1개뿐일 때의 대체 매칭: 수집 창이 아닌 창(대시보드·about:blank 등)을 잘못 연결하지 않도록
                // 보낸 창 주소가 http(s)이고, 같은 사이트 계열이며, 기존 창 참조가 닫혔거나 일치하지 않을 때만 허용
                if (!matchedItem && core_queue/* activeWorkers */.mR.size === 1 && /^https?:/i.test(targetUrl)) {
                    const [onlyActiveId] = core_queue/* activeWorkers */.mR.keys();
                    const candidate = queue.find(item => item.id === onlyActiveId && item.status === 'processing');
                    const fam = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, '').replace(/\d+/g, ''); } catch (_) { return ''; } };
                    if (candidate && fam(candidate.episodeUrl) && fam(candidate.episodeUrl) === fam(targetUrl)) {
                        matchedItem = candidate;
                    }
                }
                if (matchedItem) {
                    matchedId = matchedItem.id;
                    core_queue/* activeWorkers */.mR.set(matchedId, sourceEvent.source);
                    console.log(`[WorkerController] ♻️ URL 매칭 성공 ➡️ Window 참조 복원 갱신 (ID: ${matchedId})`);
                }
            }

            if (matchedId) {
                if (!batchWorkerNonces.has(matchedId)) {
                    const batchNonce = registerWorkerOrigin(matchedId, 'null');
                    batchWorkerNonces.set(matchedId, batchNonce);
                }
                const queue = (0,core_queue/* getQueue */.IS)();
                const item = (0,core_queue/* withSharedData */.a4)(queue.find(i => i.id === matchedId));
                
                if (item) {
                    // 🛡️ 안전 대기 중 동일 에피소드의 READY 중복 처리 방어 가드
                    if (readyWaiting.has(matchedId)) {
                        console.log(`[WorkerController] [배치] ID: ${matchedId} 는 이미 안전 대기 중입니다. 중복 READY 유입 차단.`);
                        return;
                    }
                    readyWaiting.add(matchedId);
                    (0,core_queue/* updateQueueItem */.Gg)(matchedId, { lastActivity: Date.now() });

                    const config = (0,core_config/* getConfig */.zj)();
                    const multiplier = core_config/* SLEEP_MULTIPLIERS */.dx[config.sleepMode] || core_config/* SLEEP_MULTIPLIERS */.dx.cautious;
                    const initialDelay = 3000 * multiplier;
                    
                    console.log(`[WorkerController] 📢 [배치] READY 수신 (ID: ${matchedId}) ➡️ 안전 대기 기동 (${(initialDelay/1000).toFixed(1)}초)...`);
                    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                        msg: `⏳ 새 에피소드 연결 성공 ➡️ 안전 대기 중... (${(initialDelay/1000).toFixed(1)}초)`,
                        tag: 'Queue:Batch',
                        level: 'info'
                    });
                    
                    try {
                        await new Promise(r => setTimeout(r, initialDelay));
                    } finally {
                        readyWaiting.delete(matchedId);
                    }
                    
                    // 대기 완료 후 중단 여부 재체크
                    const freshQueue = (0,core_queue/* getQueue */.IS)();
                    const freshItem = freshQueue.find(i => i.id === matchedId);
                    if (!freshItem || freshItem.status !== 'processing' || (0,core_queue/* getQueuePaused */.kZ)()) {
                        console.log('[WorkerController] ⏹️ 첫 통신 대기 후 중단/일시정지 감지 -> 주입 취소');
                        // [v1.27.0] 수집 창이 열린 채 멈춘 이유를 사용자에게 1회 안내
                        const reason = (0,core_queue/* getQueuePaused */.kZ)()
                            ? '대기열이 일시 정지 상태입니다. 대시보드에서 "재개"를 누르면 이 창에서 이어서 받습니다.'
                            : `이 회차의 상태가 '${freshItem ? freshItem.status : '삭제됨'}'이라 수집을 시작하지 않았습니다.`;
                        if (!readyNoticeShown.has(matchedId)) {
                            readyNoticeShown.add(matchedId);
                            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, { msg: `⏸️ [${item.episodeTitle}] ${reason}`, tag: 'Queue', level: 'warn' });
                        }
                        return;
                    }
                    readyNoticeShown.delete(matchedId);

                    console.log(`[WorkerController] 📢 [배치] 안전 대기 완료 ➡️ START_EXTRACTION 주입 (ID: ${matchedId})`);
                    
                    const batchNonce = batchWorkerNonces.get(matchedId);
                    sendToWorker(sourceEvent.source, 'START_EXTRACTION', {
                        queueId: item.id,
                        targetType: (item.category === 'Novel' || item.category === 'novel') ? 'novel' : 'comic',
                        seriesTitle: item.title,
                        rootFolder: item.rootFolder || item.title || 'UnknownSeries',
                        episodeTitle: item.episodeTitle,
                        episodeNum: item.episodeNum,
                        destination: item.destination || 'local',
                        novelFormat: item.novelFormat || 'epub',
                        matchedRule: item.matchedRule || {},
                        protocolDomain: item.protocolDomain || window.location.origin,
                        scanSpeedMultiplier: config.scanSpeed / 750,
                        speedMultiplier: multiplier, // 속도 배율 전달
                        localNameTemplate: config.localNameTemplate || "{number:4} - {title}",
                        sessionNonce: batchNonce // Security: session token for IPC validation
                    }, batchNonce);
                }
            } else {
                console.warn('[WorkerController] [배치] WORKER_READY 수신했으나 매칭되는 activeWorkers 항목을 찾지 못했습니다.', targetUrl);
                if (Date.now() - lastUnmatchedNoticeAt > 30000) {
                    lastUnmatchedNoticeAt = Date.now();
                    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                        msg: `⚠️ 열린 수집 창(${targetUrl || '주소 미상'})이 대기열의 어떤 회차와도 연결되지 않습니다. 이전 작업에서 남은 창이면 닫아 주세요.`,
                        tag: 'Queue',
                        level: 'warn'
                    });
                }
            }
        }

        // 2. CAPTCHA_DETECTED: WAF/보안 방어막 대기 상태
        if (type === 'CAPTCHA_DETECTED') {
            const { queueId } = payload || {};
            let matchedId = queueId;

            if (!matchedId) {
                for (const [id, popupRef] of core_queue/* activeWorkers */.mR.entries()) {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef === sourceEvent.source) { matchedId = id; break; }
                }
            }

            if (matchedId) {
                console.warn(`[WorkerController] ⚠️ [배치] WAF 캡차 차단막 감지 (ID: ${matchedId})`);
                // [v1.27.0] 다른 수집 창이 계속 요청하지 않도록 대기열 전체 쿨다운 + 일시 정지
                //           (수집 창은 닫지 않음: 사용자가 그 창에서 보안 확인을 마친 뒤 "재개"를 누르면 같은 창에서 이어 받음)
                (0,pacing/* reportBlockSignal */.ay)('캡차(보안 확인) 화면 감지');
                // 클라우드플레어 "잠시만 기다리세요" 화면은 대부분 몇 초 안에 자동 통과되므로 바로 멈추지 않고,
                // 60초가 지나도 남아 있으면 배치 감시 루프에서 일시 정지 + 알림 (captchaSince 기록)
                const queue = (0,core_queue/* getQueue */.IS)();
                const item = queue.find(i => i.id === matchedId);
                if (item) {
                    if (!item.captchaSince) (0,core_queue/* updateQueueItem */.Gg)(matchedId, { captchaSince: Date.now(), captchaSeen: true });
                    // [Liveness Guard 오작동 방지] 단일 모드는 캡차 감지 시 타임아웃을 5분으로
                    // 연장하지만, 배치 모드는 이 신호를 받고도 lastActivity를 갱신하지 않아
                    // 60초 타임아웃 감시에 그대로 걸려 캡차 해제를 기다리는 정상 회차까지
                    // 강제로 닫히고 재시도(팝업 재오픈)되는 문제가 있었다.
                    (0,core_queue/* updateQueueItem */.Gg)(matchedId, { lastActivity: Date.now() });
                    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                        msg: `[배치] ⚠️ [캡차 대기] [${item.episodeTitle}] 브라우저 창에서 보안 해제를 수행해 주세요.`,
                        tag: 'Downloader:Batch',
                        level: 'warn'
                    });
                }
            }
        }

        // 2-1. WORKER_LOG: 자식 워커 커스텀 실시간 로그 출력
        if (type === 'WORKER_LOG') {
            const { msg, level, queueId } = payload || {};
            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                msg: msg,
                tag: 'Worker:Batch',
                level: level || 'info'
            });

            // [H8] Liveness Jitter 방어: 로그 수신 시 수집 시간(lastActivity)을 갱신하여 60초 배치 타임아웃 오작동 차단
            let matchedId = queueId;
            if (!matchedId) {
                for (const [id, popupRef] of core_queue/* activeWorkers */.mR.entries()) {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef === sourceEvent.source) { matchedId = id; break; }
                }
            }
            if (matchedId) (0,core_queue/* touchQueueItem */.Yv)(matchedId);
        }

        // 3. WORKER_PROGRESS: 자식 워커 실시간 진행률 UI 반영
        if (type === 'WORKER_PROGRESS') {
            const { percent, stage, queueId } = payload || {};
            let matchedId = queueId;

            if (!matchedId) {
                for (const [id, popupRef] of core_queue/* activeWorkers */.mR.entries()) {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef === sourceEvent.source) { matchedId = id; break; }
                }
            }

            if (matchedId) {
                const item = (0,core_queue/* getQueue */.IS)().find(i => i.id === matchedId);
                if (item) {
                    // 캡차가 풀려 진행이 시작되면 캡차 대기 표시 해제
                    if (item.captchaSince && (percent || 0) >= 10) (0,core_queue/* updateQueueItem */.Gg)(matchedId, { captchaSince: 0 });
                    (0,core_queue/* touchQueueItem */.Yv)(matchedId, { progressPercent: percent, stage });

                    // 로그는 단계가 바뀌거나 20% 이상 진행했을 때만 남김 (이미지마다 한 줄씩 쌓이지 않게)
                    const last = lastProgressLog.get(matchedId);
                    if (!last || last.stage !== stage || Math.abs(percent - last.percent) >= 20 || percent >= 100) {
                        lastProgressLog.set(matchedId, { stage, percent });
                        let stageText = '대기 중';
                        if (stage === core_queue/* WORKER_STAGE */.WB.DOM_READY) stageText = '페이지 로딩';
                        else if (stage === core_queue/* WORKER_STAGE */.WB.SCROLLING) stageText = '스크롤 스캔';
                        else if (stage === core_queue/* WORKER_STAGE */.WB.PARSING) stageText = '미디어 파싱';
                        else if (stage === core_queue/* WORKER_STAGE */.WB.DOWNLOADING) stageText = '다운로드';
                        else if (stage === core_queue/* WORKER_STAGE */.WB.UPLOADING) stageText = '데이터 전송';
                        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                            msg: `[${item.episodeTitle}] -> ${stageText} (${Math.round(percent)}%)`,
                            tag: 'Downloader:Batch',
                            level: 'info'
                        });
                    }
                }
            }
        }

        // 4. TASK_COMPLETED: 표준 postMessage 방식 수집 완료
        if (type === 'TASK_COMPLETED') {
            const { queueId } = payload || {};
            let matchedId = queueId;

            if (!matchedId) {
                for (const [id, popupRef] of core_queue/* activeWorkers */.mR.entries()) {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef === sourceEvent.source) { matchedId = id; break; }
                }
            }

            if (matchedId) {
                await handleBatchSuccess(matchedId, payload, sourceEvent.source);
            }
        }

        // 5. TASK_COMPLETED_FALLBACK: GM Storage 폴백 완료
        if (type === 'TASK_COMPLETED_FALLBACK') {
            const { queueId } = payload || {};
            let matchedId = queueId;

            if (!matchedId) {
                for (const [id, popupRef] of core_queue/* activeWorkers */.mR.entries()) {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef === sourceEvent.source) { matchedId = id; break; }
                }
            }

            if (matchedId) {
                console.log(`[WorkerController] [배치] TASK_COMPLETED_FALLBACK 수신완료 (ID: ${matchedId})`);
                const key = `tokisync_fallback_${matchedId}`;
                const rawPayload = GM_getValue(key);
                if (rawPayload) {
                    GM_deleteValue(key); // 삭제
                    await handleBatchSuccess(matchedId, rawPayload, sourceEvent.source);
                } else {
                    console.error('[WorkerController] [배치] 폴백 데이터 획득 실패');
                }
            }
        }

        // 6. TASK_FAILED: 예외 및 복구 불능 실패 보고
        if (type === 'TASK_FAILED') {
            const { errorMsg, queueId } = payload || {};
            let matchedId = queueId;

            if (!matchedId) {
                for (const [id, popupRef] of core_queue/* activeWorkers */.mR.entries()) {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef === sourceEvent.source) { matchedId = id; break; }
                }
            }

            if (matchedId) {
                console.error(`[WorkerController] ❌ [배치] 수집 실패 (ID: ${matchedId}): ${errorMsg}`);
                
                const popupRef = core_queue/* activeWorkers */.mR.get(matchedId);
                if (popupRef) {
                    const actualRef = popupRef.ref || popupRef;
                    try {
                        if (actualRef && !actualRef.closed) {
                            actualRef.close();
                        }
                    } catch (e) {}
                    core_queue/* activeWorkers */.mR.delete(matchedId);
                    // Security: Invalidate failed worker nonce
                    const failedNonce = batchWorkerNonces.get(matchedId);
                    if (failedNonce) {
                        removeWorkerOrigin(matchedId, failedNonce);
                        batchWorkerNonces.delete(matchedId);
                    }
                }

                const queue = (0,core_queue/* getQueue */.IS)();
                const item = queue.find(i => i.id === matchedId);
                if (item) {
                    // [v1.21.8] 사용자의 정지 클릭으로 이미 failed로 빠졌는지 확인
                    const isStopped = item.status === 'failed' && item.errorMsg?.includes('중단');
                    const nextRetry = (item.retryCount || 0) + 1;
                    (0,core_queue/* updateQueueItem */.Gg)(matchedId, {
                        status: (isStopped || nextRetry >= 3) ? 'failed' : 'pending',
                        retryCount: nextRetry,
                        errorMsg: isStopped ? '사용자에 의해 수집이 강제로 중단되었습니다.' : (errorMsg || '자식 워커가 에러를 보고함')
                    });
                    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
                }

                (0,core_queue/* runSchedulerOnce */.gi)();
            }
        }
    }, {
        listenerId: 'batch_controller',
        // [v1.27.0] 도메인이 바뀐 수집 창도 "내가 연 창"이면 신뢰 (이어받기 시 핸드셰이크 차단 방지)
        trustSource: (src) => {
            for (const ref of core_queue/* activeWorkers */.mR.values()) {
                if ((ref && (ref.ref || ref)) === src) return true;
            }
            return false;
        }
    });
}

;// ./src/core/waitlist.js
/**
 * 대기리스트: 받을 작품을 여러 개 담아 두면 앞 작품이 끝난 뒤 다음 작품을 순서대로 받습니다.
 *
 * - 담을 때 시작 주소와 파서 규칙까지 저장하므로, 담은 뒤에는 그 작품 탭을 닫아도 됩니다.
 * - 이 탭에서 받기를 시작했을 때(armed)만 다음 작품으로 넘어갑니다.
 * - 앞 작품이 캡차·실패 등으로 멈추면 넘어가지 않고 기다립니다 (사이트에 요청을 더 보내지 않기 위함).
 */







const KEY = 'TOKI_WAITLIST';
const LOCK_KEY = 'TOKI_WAITLIST_LOCK';
const LOCK_STALE_MS = 15000;

const read = () => {
    try { return (typeof GM_getValue !== 'undefined' && GM_getValue(KEY, [])) || []; } catch (e) { return []; }
};
const write = (list) => {
    if (typeof GM_setValue !== 'undefined') GM_setValue(KEY, list);
    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
};

const getWaitlist = () => read();

/** @returns {boolean} 담았으면 true, 같은 작품이 이미 있으면 false */
const addToWaitlist = (plan) => {
    const list = read();
    if (list.some(e => e.plan.seriesTitle === plan.seriesTitle)) return false;
    list.push({ id: `wait_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, addedAt: Date.now(), plan });
    write(list);
    return true;
};

const removeFromWaitlist = (id) => write(read().filter(e => e.id !== id));

const moveUpInWaitlist = (id) => {
    const list = read();
    const i = list.findIndex(e => e.id === id);
    if (i <= 0) return;
    [list[i - 1], list[i]] = [list[i], list[i - 1]];
    write(list);
};

// 사용자가 멈춘 작품을 두고 "다음 작품 시작"을 누른 경우: 그 작품은 더 기다리지 않음
const passedOver = new Set();

// 합본·순서대로 받기가 아닌 일반 받기에서 끝내 실패한 회차.
// 대기열은 모두 끝나면 실패 항목도 바로 지우므로, 지워지는 시점에 여기에 옮겨 둠 (새로 받기를 시작하면 비움)
const failedDownloads = new Set();
const failedKeys = (items) => items
    .filter(q => q.status === 'failed' && q.ownerTabId === core_queue/* TAB_ID */.Os && !q.mergeSessionId)
    .map(q => `${q.id}@${q.lastActivity || 0}`);

/** 이 탭에서 시작했지만 끝까지 받지 못하고 멈춘 작업 (끝남이 아닌데 받을 회차가 없음) */
const stoppedWorkIds = () => [
    ...getMergeSessions().filter(s => s.ownerTabId === core_queue/* TAB_ID */.Os && s.status === MERGE_STATUS.ATTENTION),
    ...getChains().filter(c => c.ownerTabId === core_queue/* TAB_ID */.Os && c.status !== 'done')
].map(x => x.id).concat([...failedDownloads], failedKeys((0,core_queue/* getQueue */.IS)()));

/**
 * 다음 작품을 시작해도 되는지
 * @returns {'busy'|'blocked'|'idle'} busy=받는 중, blocked=이 탭의 앞 작품이 멈춰 확인 필요, idle=시작 가능
 */
const getWorkStatus = () => {
    const queue = (0,core_queue/* getQueue */.IS)();
    const isActive = (q) => q.status === 'pending' || q.status === 'processing';
    if (queue.some(q => isActive(q) && (0,core_queue/* isTabAlive */.zf)(q.ownerTabId))) return 'busy';
    const sessions = getMergeSessions().filter(s => (0,core_queue/* isTabAlive */.zf)(s.ownerTabId));
    if (sessions.some(s => s.status === MERGE_STATUS.RUNNING || s.status === MERGE_STATUS.SAVING)) return 'busy';
    return stoppedWorkIds().some(id => !passedOver.has(id)) ? 'blocked' : 'idle';
};

let armed = false;
let launch = null;
let timer = null;
let advancing = false;

const isWaitlistArmed = () => armed;

/** 이 탭에서 받기를 시작했음을 알림 → 끝나면 대기리스트의 다음 작품으로 넘어감 */
const armWaitlist = () => {
    armed = true;
    failedDownloads.clear();
    if (!timer) timer = setInterval(() => { advanceWaitlist().catch(e => console.warn('[Waitlist] 진행 확인 실패:', e)); }, 3000);
};

const disarm = () => {
    armed = false;
    if (timer) clearInterval(timer);
    timer = null;
    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
};

/** @param {(plan: object, options: { auto: boolean }) => void} launcher 저장해 둔 작품을 실제로 시작하는 함수 */
const initWaitlist = (launcher) => {
    launch = launcher;
    // 사용자가 수집을 중단하거나 대기열을 비우면 다음 작품도 자동으로 시작하지 않음
    EventBus/* EventBus */.l.on(EventBus/* EVT */.c.QUEUE_STOP_ALL, disarm);
    EventBus/* EventBus */.l.on(EventBus/* EVT */.c.QUEUE_RESET, disarm);
    EventBus/* EventBus */.l.on(EventBus/* EVT */.c.QUEUE_FAILED_CLEARED, ({ items }) => {
        failedKeys(items).forEach(key => { if (!passedOver.has(key)) failedDownloads.add(key); });
    });
    // 다른 탭에서 담거나 뺀 내용을 대시보드에 반영
    if (typeof GM_addValueChangeListener !== 'undefined') {
        GM_addValueChangeListener(KEY, (k, o, n, remote) => { if (remote) EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS); });
    }
};

// 두 탭이 같은 작품을 동시에 시작하지 않도록: 이름을 적고 잠시 뒤에도 내 이름이면 진행
const acquireLock = async () => {
    const cur = GM_getValue(LOCK_KEY, null);
    if (cur && cur.tab !== core_queue/* TAB_ID */.Os && Date.now() - cur.at < LOCK_STALE_MS) return false;
    GM_setValue(LOCK_KEY, { tab: core_queue/* TAB_ID */.Os, at: Date.now() });
    await new Promise(r => setTimeout(r, 500));
    const now = GM_getValue(LOCK_KEY, null);
    return !!now && now.tab === core_queue/* TAB_ID */.Os;
};

/** 앞 작품이 끝났으면 다음 작품 시작 */
const advanceWaitlist = async () => {
    if (!armed || advancing || !launch || (0,core_queue/* getQueuePaused */.kZ)()) return;
    const status = getWorkStatus();
    if (status === 'busy') return;
    const waiting = read().length;
    if (status === 'blocked' || waiting === 0) {
        if (status === 'blocked' && waiting > 0) {
            logger.logger.warn(`⏸️ [대기리스트] 앞 작품이 끝까지 받아지지 않아 다음 작품(${waiting}개)을 시작하지 않고 기다립니다. 앞 작품을 이어받거나, 대시보드에서 "다음 작품 시작"을 눌러 주세요.`, 'Waitlist');
        }
        disarm();
        return;
    }
    await startNext({ auto: true });
};

/** 맨 앞 작품을 꺼내 시작 (대시보드의 "다음 작품 시작" 버튼에서도 사용) */
const startNext = async ({ auto = false } = {}) => {
    if (advancing) return false;
    advancing = true;
    try {
        if (!await acquireLock()) return false;
        if (getWorkStatus() === 'busy') return false;
        const [entry, ...rest] = read();
        if (!entry) return false;
        stoppedWorkIds().forEach(id => passedOver.add(id));
        write(rest);
        try {
            launch(entry.plan, { auto });
        } catch (e) {
            write([entry, ...read()]);
            disarm();
            throw e;
        }
        logger.logger.info(`🗒️ [대기리스트] 다음 작품을 시작합니다: ${entry.plan.seriesTitle} (남은 작품 ${rest.length}개)`, 'Waitlist');
        return true;
    } finally {
        advancing = false;
        const lock = GM_getValue(LOCK_KEY, null);
        if (lock && lock.tab === core_queue/* TAB_ID */.Os) GM_setValue(LOCK_KEY, null);
    }
};

;// ./src/core/downloader.js
















/**
 * "1,2,4-10,15" 형식 문자열을 에피소드 번호 Set으로 변환
 * @param {string} spec - 범위 문자열. 빈 값이거나 번호가 없으면 null
 * @returns {Set<number>|null}
 */
function parseRangeSpec(spec) {
    if (!spec || !spec.trim()) return null;
    const nums = new Set();
    const parts = spec.split(',');
    for (const part of parts) {
        const trimmed = part.trim();
        const rangeMatch = trimmed.match(/^(\d+)-(\d+)$/);
        if (rangeMatch) {
            const from = parseInt(rangeMatch[1]);
            const to   = parseInt(rangeMatch[2]);
            for (let n = Math.min(from, to); n <= Math.max(from, to); n++) nums.add(n);
        } else if (/^\d+$/.test(trimmed)) {
            nums.add(parseInt(trimmed));
        }
    }
    return nums.size > 0 ? nums : null;
}

/** 회차 범위 지정 받기 */
async function tokiDownload(rangeSpec, policy = 'zipOfCbzs') {
    const rangeSet = parseRangeSpec(rangeSpec);
    if (!rangeSet) {
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.NOTIFY_ERROR, { msg: '받을 회차 번호를 입력해 주세요. (예: 1-10)' });
        return;
    }
    let isAsyncDelegate = false;
    
    // --- 🚨 대기열 스마트 자동 정리 및 동시 작업(Multi-Series Queue) 지원 ---
    // [v1.27.0] 소유 탭이 사라진 고아 항목과 합본 세션 소속 항목은 자동 정리 대상에서 제외합니다.
    //           (고아 항목은 대시보드의 "중단된 작업" 패널에서 이어받기/비우기로 처리)
    // 다른 작품이 수집 중이어도 그대로 두고 대기열에 추가합니다 (동시 작업 허용).
    (0,core_queue/* removeCompletedAndFailedItems */.US)({ keepMergeItems: true });
    // ------------------------------------------------

    logger.logger.show();
    logger.logger.info(`다운로드 시작 (정책: ${policy})...`);
    // [v1.27.0 수정] 이전 캡차/수동 일시 정지 상태가 저장되어 남아 있으면 새 다운로드도 수집 창만 열린 채 멈췄습니다.
    //               새 다운로드는 사용자의 명시적 시작이므로 일시 정지를 해제합니다.
    if ((0,core_queue/* getQueuePaused */.kZ)()) {
        (0,core_queue/* setQueuePaused */.EB)(false);
        logger.logger.info('▶️ 이전에 걸려 있던 일시 정지를 해제하고 시작합니다.', 'Queue');
    }
    // [v1.27.0 수정] 이전 캡차 신호로 걸린 쉬는 시간(최대 15분)이 저장되어 남아 있으면 새 다운로드도 첫 회차 뒤 멈춘 것처럼 보였습니다.
    //               사용자가 직접 시작한 경우에는 남은 쉬는 시간을 해제합니다 (속도 단계는 유지).
    if ((0,pacing/* getPacingWait */.qf)().waitMs > 0) {
        (0,pacing/* clearPacingCooldown */.HM)();
        logger.logger.info('▶️ 이전 캡차로 걸려 있던 쉬는 시간을 해제하고 시작합니다.', 'Queue');
    }

    // Auto-start Anti-Sleep mode (실제 재생 성공 여부를 확인한 뒤 로그 출력)
    (0,anti_sleep/* startSilentAudio */.yS)().then(ok => {
        if (ok) logger.logger.success('[Anti-Sleep] 백그라운드 유지 모드 활성화');
        else logger.logger.warn('[Anti-Sleep] 브라우저가 자동재생을 막아 백그라운드 유지 모드가 꺼져 있습니다. 페이지를 한 번 클릭하면 자동으로 다시 시도합니다.', 'Anti-Sleep');
    });
    const siteInfo = await detectSite();
    if (!siteInfo) {
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.NOTIFY_ERROR, { msg: "지원하지 않는 사이트이거나 다운로드 페이지가 아닙니다." });
        return;
    }

    const parser = await ParserFactory.getParser();
    if (!parser) {
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.NOTIFY_ERROR, { msg: "파서를 초기화할 수 없습니다." });
        return;
    }

    const { category, matchedRule } = siteInfo;
    const siteName = matchedRule?.name || "TokiSync Parser";
    logger.logger.info(`적용 중인 파서 규칙: [${siteName}] (${matchedRule?.id || 'unknown'})`);
    const isNovel = (category === 'Novel' || category === 'novel');

    try {
        const buildingPolicy = (0,core_config/* normalizePolicy */.ws)(policy) === 'zipOfCbzs' ? 'zipOfCbzs' : 'individual';
        const destination = policy === 'native' ? 'native' : 'local';
        const configNovelFormat = (0,core_config/* getConfig */.zj)().novelFormat || 'epub';
        // Get List
        // [v1.27.0] 대시보드에서 "전체 회차 불러오기"로 최근(10분 이내) 스캔한 목록이 있으면 재사용하여
        //           다운로드마다 전체 페이지를 다시 요청하지 않습니다.
        const hasFreshScan = typeof parser.hasFreshAllPageCache === 'function' && parser.hasFreshAllPageCache(10 * 60 * 1000);
        logger.logger.info(hasFreshScan ? '📄 최근 불러온 전체 회차 목록을 재사용합니다.' : '📄 전체 페이지 회차 목록을 스캔 중입니다...', 'Downloader');
        let list = await parser.getListItems({ allPages: true, forceRefresh: !hasFreshScan });

        // 실제 회차 번호를 매겨 둠 (0화/프롤로그, 순번이 밀린 목록 포함). 같은 번호가 여러 개면 "_2"를 붙여 구분
        const numbered = (0,episode_num/* numberEpisodes */.C9)(list.map((li) => {
            const el = li.element || li;
            return { ...parser.parseListItem(el), el };
        })).map((p, idx) => ({ ...p, idx })).sort((a, b) => (a.n - b.n) || (b.idx - a.idx));
        const usedNums = new Map();
        numbered.forEach(({ el, n, rawNum }) => {
            const base = `${n}${(String(rawNum).match(/_.*$/) || [''])[0]}`;
            const count = (usedNums.get(base) || 0) + 1;
            usedNums.set(base, count);
            if (el && typeof el === 'object') el._tokiEffectiveNum = count === 1 ? base : `${base}_${count}`;
        });
        list = numbered.filter(p => rangeSet.has(p.n)).map(p => p.el);
        logger.logger.log(`범위 필터 적용 및 오름차순 정렬 완료: ${rangeSpec} → ${list.length}개 항목`);

        // Log episode range
        if (list.length > 0) {
            const first = parser.parseListItem(list[0]);
            const last = parser.parseListItem(list[list.length - 1]);
            logger.logger.info(`총 ${list.length}개 항목 처리 예정. (${first.title} ~ ${last.title})`, 'Downloader');
        } else {
            logger.logger.log(`총 0개 항목 처리 예정.`, 'Downloader');
        }

        if (list.length === 0) {
            const msg = numbered.length === 0
                ? '회차 목록을 찾지 못했습니다. 작품 목록 페이지에서 실행했는지 확인해 주세요.'
                : `목록 ${numbered.length}개 중 입력한 범위(${rangeSpec})에 맞는 회차가 없습니다.`;
            logger.logger.warn(msg, 'Downloader');
            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.NOTIFY_ERROR, { msg });
            return;
        }

        // Folder Name (Title) & Common Title Extraction
        const first = parser.parseListItem(list[0]);
        const last = parser.parseListItem(list[list.length - 1]);
        
        // [v1.9.4] Extract Series ID via Parser rules with robust fallback
        const seriesId = parser.getSeriesId();

        // Determine Root Folder Name & Series Title
        const explicitSeriesTitle = (parser.getSeriesTitle() || '').trim();
        const rootFolder = parser.getFormattedTitle(seriesId, first.title, last.title, utils/* getCommonPrefix */.iL);
        const seriesTitle = (0,title_clean/* stripSiteBrand */.dl)((explicitSeriesTitle || rootFolder.replace(/^\[[a-zA-Z0-9_\-]+\]\s*/, ''))
            .replace(/^Unknown\s*Series$/i, '')
            .trim()) || 'UnknownSeries';
        // [v1.7.0] Collect detailed metadata for Phase 3 Persistence
        const seriesMetadata = {
            ...parser.getSeriesMetadata(),
            id: seriesId,
            sourceId: seriesId,
            vendorId: parser.rule?.id || parser.getSeriesMetadata().vendorId || (matchedRule?.name || "").toLowerCase().replace(/[^a-z0-9]/g, ''),
            title: seriesTitle || rootFolder,
            originalSeriesTitle: parser.getSeriesTitle() || "",
            thumbnail: parser.getThumbnailUrl() || "",
            vendor: parser.getSeriesMetadata().vendor || (matchedRule?.name || "").toLowerCase().replace(/[^a-z0-9]/g, '')
        };

        // [v1.27.0] 합본 정책 판별
        // - 소설 + "범위 합본"            → novelVolume (EPUB/TXT 한 권)
        // - 챕터 묶음(zipOfCbzs) 정책      → zipOfFiles (회차 파일을 ZIP으로 묶음, 만화는 분할 단위 적용)
        // v1.26.4 이후 zipOfCbzs도 배치 큐로 넘어가면서 실제로는 회차별 개별 저장만 되던 문제를 함께 해결합니다.
        const currentNovelMode = (0,core_config/* getConfig */.zj)().novelMode;
        const mergeKind = (isNovel && currentNovelMode === 'singleVolume')
            ? 'novelVolume'
            : (buildingPolicy === 'zipOfCbzs' ? 'zipOfFiles' : null);
        const pendingEpisodes = [];
        for (let i = 0; i < list.length; i++) {
            const item = parser.parseListItem(list[i].element || list[i]);
            const numStr = item.num ? item.num.toString() : '';

            pendingEpisodes.push({
                title: item.title,
                url: item.src || item.url || (list[i].element || list[i]).href || location.href,
                episodeNum: numStr,
                category: category,
                rootFolder: rootFolder,
                destination,
                novelFormat: configNovelFormat,
                matchedRule: parser.rule,
                protocolDomain: parser.protocolDomain || window.location.origin,
                seriesMetadata: seriesMetadata
            });
        }

        // 동일 회차가 이미 다른 작업으로 대기/진행 중이면 중복 등록 차단 (합본 세션 결과 누락 방지)
        const pendingIds = new Set(pendingEpisodes.map(ep => (0,core_queue/* getQueueItemId */.G8)(seriesTitle, ep.episodeNum)));
        const conflicting = (0,core_queue/* getQueue */.IS)().filter(q => pendingIds.has(q.id) && (q.status === 'pending' || q.status === 'processing'));
        if (conflicting.length > 0) {
            logger.logger.warn(`⚠️ 선택한 회차 중 ${conflicting.length}개가 이미 대기열에서 처리 중입니다. 기존 작업이 끝난 뒤 다시 시도하거나 대시보드에서 정리해 주세요.`, 'Queue');
            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.NOTIFY_ERROR, { msg: `선택한 회차 중 ${conflicting.length}개가 이미 대기열에서 처리 중입니다.\n기존 작업이 끝난 뒤 다시 시도하거나, 대시보드에서 중단된 작업을 정리해 주세요.` });
            return;
        }

        // 합본 세션 생성
        let mergeSessionId = '';
        if (mergeKind) {
            const template = {
                category,
                rootFolder,
                destination,
                novelFormat: configNovelFormat,
                matchedRule: parser.rule,
                protocolDomain: parser.protocolDomain || window.location.origin,
                seriesMetadata
            };
            const session = createMergeSession({
                kind: mergeKind,
                seriesTitle,
                displayTitle: (explicitSeriesTitle || seriesTitle || rootFolder),
                rootFolder,
                category,
                novelFormat: configNovelFormat,
                siteName,
                destination,
                partSize: isNovel ? 0 : (0,core_config/* getConfig */.zj)().mergePartSize,
                origin: window.location.origin,
                items: pendingEpisodes.map(ep => ({
                    id: (0,core_queue/* getQueueItemId */.G8)(seriesTitle, ep.episodeNum),
                    num: ep.episodeNum,
                    title: ep.title,
                    url: ep.url
                })),
                template
            });
            mergeSessionId = session.id;
            const kindLabel = mergeKind === 'novelVolume' ? `소설 단행본(${configNovelFormat.toUpperCase()})` : '챕터 묶음(ZIP)';
            logger.logger.info(`📚 [합본] ${kindLabel} 작업 생성: ${pendingEpisodes.length}화 수집 후 한 번에 저장합니다. (중간에 탭을 닫아도 이어받기 가능)`, 'Merge');
        }

        const mappedEpisodes = pendingEpisodes.map(ep => ({
            ...ep,
            mergeSessionId
        }));
        const injected = (0,core_queue/* addEpisodesToQueue */.id)(mappedEpisodes, seriesTitle, { ownerTabId: core_queue/* TAB_ID */.Os, isSingleVolume: false, mergeSessionId });
        logger.logger.log(`🗂️ [공통 큐] 수집 대상 ${injected}개 에피소드를 대기열에 선등록 완료.`, 'Queue');

        // 배치 큐 파이프라인 기동
        isAsyncDelegate = startBatchPipeline(pendingEpisodes.map(ep => ({
            id: (0,core_queue/* getQueueItemId */.G8)(seriesTitle, ep.episodeNum),
            url: ep.url,
            title: ep.title
        })));
        if (!isAsyncDelegate && mergeSessionId) {
            logger.logger.warn('⚠️ 수집 창을 열지 못해 합본 작업이 대기 상태로 남았습니다. 팝업 차단을 해제한 뒤 대시보드에서 "이어받기"를 눌러 주세요.', 'Merge');
        }
        armWaitlist();
        return; // 큐 엔진에 스케줄 위임 후 early exit
    } catch (error) {
        console.error(error);
        logger.logger.error(`다운로드 루틴 오류 발생: ${error.message}`, 'System');
        EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.NOTIFY_ERROR, { msg: `다운로드 중 오류가 발생했습니다: ${error.message}` });
    } finally {
        if (!isAsyncDelegate) {
            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
            // 이 탭에서 진행 중인 배치 작업이 없을 때만 Anti-Sleep 종료
            const hasMyActive = (0,core_queue/* getQueue */.IS)().some(i => i.ownerTabId === core_queue/* TAB_ID */.Os && (i.status === 'pending' || i.status === 'processing'));
            if (!hasMyActive) (0,anti_sleep/* stopSilentAudio */.Cv)();
        } else {
            console.log('[Anti-Sleep] 비동기 멀티큐 배치 위임으로 안티 슬립 상태를 지속 유지합니다.');
        }
        // (v1.27.0) 기존 finally의 document.querySelector('iframe').remove()는 사이트 자체 iframe까지 지울 수 있어 제거했습니다.
    }
}

/**
 * 배치 큐 파이프라인 기동: 팝업 차단 회피용 자식 창 사전 확보(Pre-open) + 배치 컨트롤러/스케줄러 초기화
 * @param {Array<{id:string,url:string,title:string}>} targets 사전 확보 후보 (대기열 순서)
 * @returns {boolean} 스케줄러 위임 성공 여부
 */
function startBatchPipeline(targets = []) {
    logger.logger.log(`🚦 [멀티큐] 배치 수집기 가동 준비...`, 'Queue');
    const maxWorkers = (0,pacing/* getEffectiveMaxWorkers */.xM)((0,core_queue/* getMaxWorkers */.Oj)());
    const openCount = Math.max(0, Math.min(maxWorkers - core_queue/* activeWorkers */.mR.size, targets.length));
    if (openCount > 0) {
        logger.logger.log(`🛡️ 팝업 차단 회피를 위한 자식 창 ${openCount}개 선제 확보(Pre-open) 중... (동시 수집 ${maxWorkers}개)`, 'Queue');
    }

    const width = 400;
    const height = 600;
    const leftBase = window.screen.width - width - 50;
    const topBase = 100;
    let opened = 0;

    for (let i = 0; i < openCount; i++) {
        const target = targets[i];
        const slot = core_queue/* activeWorkers */.mR.size;
        const workerName = `tokisync_novel_worker_${target.id}`.replace(/[^a-zA-Z0-9_]/g, '');
        logger.logger.log(`🚀 [Pre-open #${i + 1}] 자식 팝업 창 생성: ${target.title}`);
        const popupRef = window.open(
            target.url,
            workerName,
            `width=${width},height=${height},left=${leftBase - slot * 60},top=${topBase + slot * 60},noopener=false,scrollbars=yes,resizable=yes`
        );
        if (popupRef) {
            core_queue/* activeWorkers */.mR.set(target.id, popupRef);
            (0,core_queue/* updateQueueItem */.Gg)(target.id, { status: 'processing', stage: core_queue/* WORKER_STAGE */.WB.INIT, startedAt: Date.now() });
            opened++;
        } else {
            logger.logger.error(`❌ [Pre-open #${i + 1}] 브라우저 팝업 차단으로 자식 창 확보에 실패했습니다. 이 사이트의 팝업을 허용해 주세요.`, 'Queue');
            EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.NOTIFY_ERROR, { urgent: true, msg: '브라우저가 수집 창(팝업)을 차단했습니다.\n주소창 오른쪽의 팝업 차단 아이콘에서 이 사이트의 팝업을 "항상 허용"으로 바꾼 뒤 다시 시도해 주세요.' });
            break;
        }
    }

    // [v1.27.0 이어받기 수정] 사전 확보가 팝업 차단으로 실패해도 스케줄러는 반드시 기동합니다.
    // (기존: 사전 확보 실패 시 스케줄러를 띄우지 않아 이어받은 회차가 대기 상태로 영원히 멈춤)
    initBatchWorkerController();
    (0,core_queue/* initQueueScheduler */.$8)();
    (0,core_queue/* runSchedulerOnce */.gi)();
    if (opened === 0 && openCount > 0) {
        logger.logger.warn('⚠️ 수집 창을 미리 열지 못했습니다. 팝업을 허용하면 스케줄러가 30초 간격으로 다시 시도합니다.', 'Queue');
    } else {
        logger.logger.success(`🚦 멀티큐 스케줄러 기동 완료.`, 'Queue');
    }
    return true;
}

/**
 * [v1.27.0] 중단된 작업 이어받기 (고아 대기열 항목 + 합본 세션)
 * @param {{ sessionId?: string, forceOrigin?: boolean }} options sessionId가 있으면 해당 합본 세션만, 없으면 모든 고아 항목.
 *        forceOrigin=true면 사용자가 고른 현재 도메인으로 회차 주소를 바꿔 이어받음 (다른 계열 미러 도메인 포함)
 * @returns {Promise<number>} 다시 수집할 회차 수
 */
async function resumeQueuedWork(options = {}) {
    const targetOrigin = window.location.origin;
    const forceOrigin = !!options.forceOrigin;
    let count = 0;
    // 일시 정지·쉬는 시간이 남아 있으면 이어받아도 진행되지 않으므로 해제 (사용자가 직접 누른 이어받기)
    if ((0,core_queue/* getQueuePaused */.kZ)()) (0,core_queue/* setQueuePaused */.EB)(false);
    if ((0,pacing/* getPacingWait */.qf)().waitMs > 0) (0,pacing/* clearPacingCooldown */.HM)();
    if (options.sessionId) {
        count = await resumeMergeSession(options.sessionId, { targetOrigin, forceOrigin });
    } else {
        // 고아 합본 세션 먼저 이어받기 → 나머지 고아 항목
        for (const session of getMergeSessions()) {
            if (session.ownerTabId !== core_queue/* TAB_ID */.Os && !(0,core_queue/* isTabAlive */.zf)(session.ownerTabId)) {
                count += await resumeMergeSession(session.id, { targetOrigin, forceOrigin });
            }
        }
        count += (0,core_queue/* reclaimOrphanItems */.G7)({ targetOrigin, forceOrigin });
        // 이 탭 소유지만 스케줄러가 없는(새로고침 전 작업) 대기/진행 항목도 이어받기
        count += (0,core_queue/* reclaimOrphanItems */.G7)({ ids: (0,core_queue/* getQueue */.IS)().filter(q => q.ownerTabId === core_queue/* TAB_ID */.Os && !q.mergeSessionId && (q.status === 'pending' || q.status === 'processing') && !core_queue/* activeWorkers */.mR.has(q.id)).map(q => q.id), targetOrigin, forceOrigin });
    }
    // [v1.27.0] "멈춤" 상태인 순서대로 받기는 멈춘 회차를 다시 열어 다음화부터 이어 받음
    const stalled = getChains().filter(c => c.status === 'stalled'
        && (options.sessionId ? c.mergeSessionId === options.sessionId : (options.chainId ? c.id === options.chainId : true)));
    stalled.forEach(c => { if (reopenStalledChain(c.id)) count++; });
    // [v1.27.0] 합본 세션을 이어받았는데 받을 회차가 남지 않은 순서대로 받기는 마지막 회차부터 다시 열어 다음화를 확인
    //           (이어받기를 누르자마자 합본이 저장되던 문제 방지)
    if (options.sessionId) {
        getChains().filter(c => c.mergeSessionId === options.sessionId && c.status !== 'stalled')
            .forEach(c => { if (reopenChainFromLast(c.id)) count++; });
    }

    (0,anti_sleep/* startSilentAudio */.yS)();
    const targets = (0,core_queue/* getQueue */.IS)()
        .filter(q => q.status === 'pending' && q.ownerTabId === core_queue/* TAB_ID */.Os)
        .map(q => ({ id: q.id, url: q.episodeUrl, title: q.episodeTitle }));
    if (targets.length > 0) {
        startBatchPipeline(targets);
        armWaitlist();
    }
    EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS);
    return count;
}

/**
 * [v1.27.0] 순차 연속 받기: 지정한 회차부터 같은 수집 창에서 "다음화"를 따라가며 마지막 화(또는 끝 회차)까지 받습니다.
 * 시작에 필요한 정보를 모두 담은 계획을 만듭니다. 대기리스트에 저장했다가 다른 작품 페이지에서도 시작할 수 있습니다.
 * @param {{ startUrl: string, startNum?: number, endNum?: number|null, knownMaxNum?: number|null, seriesTitleHint?: string }} options
 */
async function prepareChain(options = {}) {
    const { startUrl, startNum = 1, endNum = null, knownMaxNum = null, seriesTitleHint = '' } = options;
    if (!startUrl) throw new Error('시작할 회차 주소를 찾지 못했습니다.');
    const config = (0,core_config/* getConfig */.zj)();
    const siteInfo = await detectSite();
    const parser = await ParserFactory.getParser();
    if (!siteInfo || !parser) throw new Error('지원하지 않는 사이트이거나 파서를 초기화할 수 없습니다.');
    const { category, matchedRule } = siteInfo;
    const isNovel = (category === 'Novel' || category === 'novel');

    let viewerMeta = null;
    try { viewerMeta = parser.getViewerMetadata ? parser.getViewerMetadata(document) : null; } catch (e) {}
    const explicitSeriesTitle = (parser.getSeriesTitle() || '').trim();
    const seriesTitle = (0,title_clean/* stripSiteBrand */.dl)((explicitSeriesTitle || seriesTitleHint || (viewerMeta && viewerMeta.seriesTitle) || '')
        .replace(/^\[[^\]]+\]\s*/, '')
        .replace(/^Unknown\s*Series$/i, '')
        .trim()) || 'UnknownSeries';

    let seriesMetadata = {};
    try { seriesMetadata = { ...(parser.getSeriesMetadata ? parser.getSeriesMetadata() : {}) }; } catch (e) {}
    seriesMetadata.title = seriesTitle;

    return {
        seriesTitle,
        startUrl,
        startNum: (0,episode_num/* toEpisodeInt */.Us)(startNum) ?? 1,
        endNum,
        knownMaxNum,
        mergeKind: (isNovel && config.novelMode === 'singleVolume')
            ? 'novelVolume'
            : (config.policy === 'zipOfCbzs' ? 'zipOfFiles' : null),
        partSize: isNovel ? 0 : config.mergePartSize,
        siteName: matchedRule?.name || 'TokiSync Parser',
        origin: window.location.origin,
        template: {
            category,
            rootFolder: seriesTitle,
            destination: config.policy === 'native' ? 'native' : 'local',
            novelFormat: config.novelFormat || 'epub',
            matchedRule: parser.rule,
            protocolDomain: parser.protocolDomain || window.location.origin,
            seriesMetadata
        }
    };
}

/** 같은 작품의 순서대로 받기가 이미 진행 중인지 */
const isChainRunning = (seriesTitle) => {
    const queue = (0,core_queue/* getQueue */.IS)();
    return getChains().some(c => c.seriesTitle === seriesTitle && c.status === 'running'
        && queue.some(q => q.chainId === c.id && (q.status === 'pending' || q.status === 'processing')));
};

/**
 * 계획대로 순서대로 받기 시작
 * @param {{ auto?: boolean }} options auto=true면 대기리스트가 자동으로 시작한 것: 일시 정지·쉬는 시간을 그대로 지킴
 */
function launchChain(plan, { auto = false } = {}) {
    const { seriesTitle, startUrl, startNum, endNum, knownMaxNum, template, mergeKind } = plan;
    if (isChainRunning(seriesTitle)) throw new Error(`"${seriesTitle}"의 순서대로 받기가 이미 진행 중입니다.`);
    if (!auto) logger.logger.show();

    let mergeSessionId = '';
    if (mergeKind) {
        mergeSessionId = createMergeSession({
            kind: mergeKind,
            seriesTitle,
            displayTitle: seriesTitle,
            rootFolder: seriesTitle,
            category: template.category,
            novelFormat: template.novelFormat,
            siteName: plan.siteName,
            destination: template.destination,
            partSize: plan.partSize,
            origin: plan.origin,
            items: [{ id: (0,core_queue/* getQueueItemId */.G8)(seriesTitle, String(startNum)), num: String(startNum), title: `${startNum}화`, url: startUrl, seq: 1 }],
            template
        }).id;
    }

    const { firstItemId } = createChain({ seriesTitle, startUrl, startNum, endNum, knownMaxNum, template, mergeSessionId });
    logger.logger.info(`🔗 [순서대로 받기] ${seriesTitle}: ${startNum}화부터 ${endNum != null ? `${endNum}화까지` : '마지막 화까지'} 같은 창에서 다음화를 따라가며 받습니다.${mergeKind ? ' (끝나면 합본 저장)' : ''}`, 'Chain');

    (0,anti_sleep/* startSilentAudio */.yS)().then(ok => {
        if (!ok) logger.logger.warn('[Anti-Sleep] 브라우저가 자동재생을 막아 백그라운드 유지 모드가 꺼져 있습니다. 페이지를 한 번 클릭하면 다시 시도합니다.', 'Anti-Sleep');
    });
    if (auto) {
        initBatchWorkerController();
        (0,core_queue/* initQueueScheduler */.$8)();
        (0,core_queue/* runSchedulerOnce */.gi)();
    } else {
        if ((0,core_queue/* getQueuePaused */.kZ)()) (0,core_queue/* setQueuePaused */.EB)(false);
        if ((0,pacing/* getPacingWait */.qf)().waitMs > 0) (0,pacing/* clearPacingCooldown */.HM)();
        startBatchPipeline([{ id: firstItemId, url: startUrl, title: `${startNum}화` }]);
    }
    armWaitlist();
}

// EXTERNAL MODULE: ./src/core/save-folder.js
var save_folder = __webpack_require__(825);
// EXTERNAL MODULE: ./src/core/ui/index.js + 6 modules
var ui = __webpack_require__(467);
// EXTERNAL MODULE: ./src/core/extractor.js
var extractor = __webpack_require__(929);
// EXTERNAL MODULE: ./src/core/parsers/SubscriptionManager.js
var SubscriptionManager = __webpack_require__(330);
;// ./src/core/popup-close.js
/**
 * 스스로 닫히지 못한 수집 창을 원래 탭이 대신 닫음.
 *
 * 수집 창의 window.close()는 캡차 등으로 여러 페이지를 거친 뒤 브라우저가 무시할 수 있습니다.
 * 원래 탭이 새로고침되어 창 참조를 잃은 경우에도, 요청을 보낸 창(event.source)을 바로 닫으므로 회수됩니다.
 */



/** 수집 창에서 호출: 스스로 닫고, 그래도 남아 있으면 원래 탭에 닫아 달라고 요청 */
const closeWorkerWindow = () => {
    window.close();
    // 정상적으로 닫히면 아래 타이머는 실행되지 않음
    [700, 4000].forEach(ms => setTimeout(() => sendToParent('WORKER_CLOSE_REQUEST'), ms));
};

/** 원래 탭에서 호출: 닫기 요청을 받아 처리. 요청한 창 자신만 닫으므로 출처가 달라도(미러 도메인) 허용 */
const installWorkerCloser = () => registerIpcListener(({ type, sourceEvent }) => {
    if (type !== 'WORKER_CLOSE_REQUEST') return;
    const popup = sourceEvent && sourceEvent.source;
    if (!popup || popup === window || popup.closed) return;
    console.log('[WorkerController] 스스로 닫히지 못한 수집 창을 닫습니다.');
    popup.close();
}, { listenerId: 'worker_closer', trustSource: () => true });

;// ./src/core/main.js




















async function main() {
    console.log("🚀 TokiDownloader Loaded (v1.27.2)");

    // -- 0. Bootstrap UI Instances --
    const _logbox = ui/* LogBox */.ej.getInstance();
    installWorkerCloser();

    // ── Console Log Interceptor ──
    const _origConsole = {
        log: console.log.bind(console),
        warn: console.warn.bind(console),
        error: console.error.bind(console)
    };
    let _forwarding = false;
    let _consoleActive = true;

    const CONSOLE_WHITELIST = [
        '[TokiSync', '[WorkerController', '[Local]', '[Native]',
        '[Builder]', '[Cache]', '[Captcha]', '[ScrollEngine',
        '[Bridge]', '[Debug ', '[Notification]'
    ];

    function _fmtArg(a) {
        if (a instanceof Error) return a.stack || a.message;
        if (typeof a === 'object') {
            try { return JSON.stringify(a); } catch (_) { return String(a); }
        }
        return String(a);
    }

    function _makeHandler(level) {
        return function (...args) {
            _origConsole[level].apply(console, args);
            if (_forwarding || !_consoleActive) return;
            const msg = args.map(_fmtArg).join(' ');
            if (!CONSOLE_WHITELIST.some(p => msg.startsWith(p))) return;
            if (/^\[(info|warn|error|success|critical|debug)\]/.test(msg)) return;
            _forwarding = true;
            try {
                EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.LOG, {
                    msg,
                    level: level === 'log' ? 'info' : level,
                    tag: 'Console'
                });
            } finally {
                _forwarding = false;
            }
        };
    }

    console.log = _makeHandler('log');
    console.warn = _makeHandler('warn');
    console.error = _makeHandler('error');

    _logbox._consoleInterceptor = {
        setActive: (a) => { _consoleActive = a; },
        getActive: () => _consoleActive
    };

    // -- Helper Functions for Menu Actions --

    const openViewer = () => {
         const config = (0,core_config/* getViewerConfig */.De)();
         const viewerUrl = "https://alienayleen.github.io/tokiSync/";
         const win = window.open(viewerUrl, "_blank");
         
         if(win) {
             let attempts = 0;
             const interval = setInterval(() => {
                 attempts++;
                 win.postMessage({ type: 'TOKI_CONFIG', config: config }, '*');
                 if(attempts > 10) clearInterval(interval);
             }, 500);
         } else {
             alert("팝업 차단을 해제해주세요.");
         }
    };

    // -- 1. GM Menus (Must be registered early to prevent deadlocks) --
    if (typeof GM_registerMenuCommand !== 'undefined') {
        GM_registerMenuCommand('⚙️ 설정 (Settings)', () => logger.logger.openDashboard('settings'));
        GM_registerMenuCommand('🌐 Viewer 열기', openViewer);
    }

    // -- 2. Pre-detection & Core States --
    const siteInfo = await detectSite();
    if(!siteInfo) {
        console.warn('[TokiSync] 사이트 매칭 실패. 탬퍼몽키 메뉴를 통해 설정을 확인하세요.');
        return; 
    }

    // [v1.27.0] 탭 생존 신호 기록 (다른 탭이 이 탭의 작업을 고아로 오인하지 않도록) + 합본 완료 감시
    (0,core_queue/* startTabHeartbeat */.YQ)();
    installMergeWatcher();
    initWaitlist(launchChain);
    (0,save_folder/* refreshSaveFolder */.PV)().then(() => EventBus/* EventBus */.l.emit(EventBus/* EVT */.c.UPDATE_PROGRESS));

    // [v1.27.0] 이전에 멈춘 작업이 있으면 페이지 로드 시 알려줌 (생존 신호 판정이 끝나도록 잠시 뒤 검사)
    setTimeout(() => {
        try {
            const orphanCount = (0,core_queue/* getOrphanItems */.Vl)().filter(o => !o.mergeSessionId).length;
            const stalledSessions = getMergeSessions().filter(sess => {
                const prog = getMergeSessionProgress(sess);
                return (!prog.isMine && !prog.ownerAlive) || sess.status === MERGE_STATUS.ATTENTION;
            }).length;
            if (orphanCount > 0 || stalledSessions > 0) {
                logger.logger.warn(`⏸️ 이어받을 수 있는 작업이 있습니다 (개별 ${orphanCount}화, 합본 ${stalledSessions}건). 대시보드 다운로드 탭에서 "이어받기"를 눌러 주세요.`, 'Queue');
            }
        } catch (e) {
            console.warn('[TokiSync] 중단 작업 검사 실패:', e);
        }
    }, 1500);

    // [v1.27.0] 전체 회차 스캔 결과 (범위 미리보기용)
    let scannedEpisodeNums = null;

    const planFrom = (start, endNum) => prepareChain({ startUrl: start.url, startNum: start.num, endNum, knownMaxNum: start.knownMaxNum || null, seriesTitleHint: start.seriesTitle || '' });

    // -- 1. Initialize MenuModal --
    new ui/* MenuModal */.fo({
        downloadRange: (spec) => tokiDownload(spec, (0,core_config/* getConfig */.zj)().policy),
        openViewer: openViewer,
        getConfig: core_config/* getConfig */.zj,
        setConfig: core_config/* setConfig */.Nk,
        // ── [v1.27.0] 전체 회차 불러오기 ─────────────────────────
        scanEpisodes: async (onProgress) => {
            const parser = await ParserFactory.getParser();
            if (!parser) throw new Error('파서를 찾을 수 없습니다. 작품 목록 페이지에서 실행해 주세요.');
            const firstPage = await parser.getListItems({ allPages: false });
            const list = await parser.getListItems({ allPages: true, forceRefresh: true, onProgress });
            const nums = (0,episode_num/* numberEpisodes */.C9)(list.map(li => parser.parseListItem(li.element || li))).map(p => p.n);
            scannedEpisodeNums = nums;
            const uniq = Array.from(new Set(nums)).sort((a, b) => a - b);
            const min = uniq.length ? uniq[0] : null;
            const max = uniq.length ? uniq[uniq.length - 1] : null;
            const gaps = [];
            if (uniq.length > 1) {
                for (let i = 1; i < uniq.length; i++) {
                    const prev = uniq[i - 1], cur = uniq[i];
                    if (cur - prev > 1) gaps.push(cur - prev === 2 ? `${prev + 1}` : `${prev + 1}~${cur - 1}`);
                }
            }
            return {
                count: list.length,
                firstPageCount: firstPage.length,
                min, max,
                gaps,
                zeroCount: nums.filter(n => n === 0).length
            };
        },
        previewRange: (spec) => {
            if (!scannedEpisodeNums) return null;
            const set = parseRangeSpec(spec);
            if (!set) return null;
            const matched = scannedEpisodeNums.filter(n => set.has(n)).length;
            return { matched, total: scannedEpisodeNums.length, requested: set.size };
        },
        getLatestRangeSpec: (n) => {
            if (!scannedEpisodeNums || scannedEpisodeNums.length === 0) return '';
            const uniq = Array.from(new Set(scannedEpisodeNums)).sort((a, b) => b - a).slice(0, n);
            if (uniq.length === 0) return '';
            return `${uniq[uniq.length - 1]}-${uniq[0]}`;
        },
        // ── [v1.27.0] 순서대로 받기 (1화부터 다음화를 따라가며) ─────
        resolveChainStart: async (wantedNum = null) => {
            const parser = await ParserFactory.getParser();
            if (!parser) throw new Error('파서를 찾을 수 없습니다.');
            const list = await parser.getListItems({ allPages: false });
            const want = (0,episode_num/* toEpisodeInt */.Us)(wantedNum); // 0(프롤로그)도 지정한 회차로 봄. 비우면 null
            const numbered = (items, complete = true) => (0,episode_num/* numberEpisodes */.C9)((items || []).map(li => parser.parseListItem(li.element || li)), { complete }).filter(p => p.src);
            const maxOf = (items) => items.reduce((mx, p) => Math.max(mx, p.n), 0) || null;
            const startAt = (item, source, extra = {}) => ({ url: item.src, num: item.n, title: item.title, source, ...extra });
            const viaDropdown = async () => {
                try {
                    return typeof parser._collectViaViewerDropdown === 'function' ? numbered(await parser._collectViaViewerDropdown(list)) : [];
                } catch (e) {
                    console.warn('[TokiSync] 회차 드롭다운 탐색 실패:', e);
                    return [];
                }
            };
            // 뷰어(회차) 페이지에서 실행한 경우: 현재 화부터
            if (!list || list.length === 0) {
                const meta = parser.getViewerMetadata ? parser.getViewerMetadata(document) : {};
                const num = parseInt(meta.episodeNum, 10) || ((0,episode_num/* isPrologueTitle */.M_)(meta.episodeTitle) ? 0 : 1);
                return { url: location.href, num, title: meta.episodeTitle || '현재 화', source: 'current', seriesTitle: meta.seriesTitle || '' };
            }
            const parsed = numbered(list, false);
            // 목록 첫 페이지는 보통 최신 회차를 보여 주므로 가장 큰 번호를 "목록상 마지막 화"로 기억 (마지막 화 오판 방지)
            const knownMaxNum = maxOf(parsed);

            // [v1.27.0] 지정한 회차부터: 지금 목록 → 전체 회차 목록(다른 페이지 포함) → 뷰어 회차 선택 목록 순으로 주소 찾기
            if (want !== null) {
                const inPage = (0,episode_num/* findEpisode */.LW)(parsed, want);
                if (inPage) return startAt(inPage, 'list', { knownMaxNum });
                try {
                    const all = numbered(await parser.getListItems({ allPages: true }));
                    const hit = (0,episode_num/* findEpisode */.LW)(all, want);
                    if (hit) return startAt(hit, 'allPages', { knownMaxNum: maxOf(all) || knownMaxNum });
                } catch (e) {
                    console.warn('[TokiSync] 전체 회차 목록 탐색 실패:', e);
                }
                const hit = (0,episode_num/* findEpisode */.LW)(await viaDropdown(), want);
                if (hit) return startAt(hit, 'dropdown', { knownMaxNum });
                const name = want === 0 ? '0화(프롤로그)' : `${want}화`;
                throw new Error(`${name} 주소를 목록에서 찾지 못했습니다. ${name} 페이지를 직접 연 다음, 시작 회차 칸을 비우고 버튼을 누르면 그 화부터 시작합니다.`);
            }

            // 비워 두면 맨 처음부터: 프롤로그(0화)가 있으면 프롤로그, 없으면 1화
            const firstOf = (items) => {
                const zero = (0,episode_num/* findEpisode */.LW)(items, 0);
                return zero && (0,episode_num/* isPrologueTitle */.M_)(zero.title) ? zero : (0,episode_num/* findEpisode */.LW)(items, 1);
            };
            const one = firstOf(parsed);
            if (one) return startAt(one, 'list', { knownMaxNum });
            // 목록에 1화가 없으면: "첫화/첫회/1화" 버튼 → 뷰어 회차 선택 드롭다운 → 목록의 가장 앞 회차 순으로 시도
            const firstBtn = Array.from(document.querySelectorAll('a[href]')).find(a => {
                const t = (a.textContent || '').replace(/\s+/g, '');
                return /^(첫화|첫회|첫편|첫화보기|첫회보기|1화보기|1화)$/.test(t);
            });
            if (firstBtn) return { url: firstBtn.href, num: 1, title: '1화', source: 'firstButton', knownMaxNum };
            const earliest = (items) => {
                const known = items.filter(p => p.n > 0);
                return known.length ? known.reduce((a, b) => (b.n < a.n ? b : a)) : { ...items[items.length - 1], n: 1 };
            };
            const dropdown = await viaDropdown();
            if (dropdown.length) return startAt(firstOf(dropdown) || earliest(dropdown), 'dropdown', { knownMaxNum });
            return startAt(earliest(parsed), 'listMin', { warn: true, knownMaxNum });
        },
        startChain: async (start, endNum) => launchChain(await planFrom(start, endNum)),
        // ── [v1.27.0] 대기리스트 ─────────────────────────────────
        addToWaitlist: async (start, endNum) => {
            const plan = await planFrom(start, endNum);
            if (isChainRunning(plan.seriesTitle)) throw new Error(`"${plan.seriesTitle}"은(는) 이미 받고 있습니다.`);
            if (!addToWaitlist(plan)) throw new Error(`"${plan.seriesTitle}"은(는) 이미 대기리스트에 있습니다.`);
            return { title: plan.seriesTitle, count: getWaitlist().length, idle: getWorkStatus() !== 'busy' };
        },
        startWaitlist: async () => {
            if (getWorkStatus() === 'busy') throw new Error('지금 받는 작품이 끝나면 자동으로 시작합니다.');
            if (!await startNext()) throw new Error('다른 탭에서 먼저 시작했거나 대기리스트가 비어 있습니다.');
        },
        removeFromWaitlist: removeFromWaitlist,
        moveUpInWaitlist: moveUpInWaitlist,
        // ── [v1.27.0] 중단된 작업 / 합본 세션 상태 ───────────────
        getWorkState: () => {
            const orphans = (0,core_queue/* getOrphanItems */.Vl)();
            const orphanTitles = Array.from(new Set(orphans.filter(o => !o.mergeSessionId).map(o => o.title)));
            // [v1.27.0] 현재 페이지와 다른 계열 도메인(예: sbxh ↔ toki37)에서 시작한 작업인지
            const hostOf = (u) => { try { return new URL(u).hostname; } catch (e) { return ''; } };
            const hereHost = window.location.hostname;
            const isForeign = (u) => { const h = hostOf(u); return !!h && !(0,core_queue/* isSameSiteFamily */.ie)(h, hereHost); };
            const orphanForeignHosts = Array.from(new Set(orphans.filter(o => !o.mergeSessionId && isForeign(o.episodeUrl)).map(o => hostOf(o.episodeUrl))));
            const queue = (0,core_queue/* getQueue */.IS)();
            const chains = getChains();
            const sessions = getMergeSessions().map(sess => {
                const prog = getMergeSessionProgress(sess, queue);
                const chain = chains.find(c => c.mergeSessionId === sess.id);
                return {
                    id: sess.id,
                    title: sess.displayTitle || sess.seriesTitle,
                    kind: sess.kind,
                    format: sess.kind === 'novelVolume' ? (sess.novelFormat || 'epub').toUpperCase() : 'ZIP',
                    status: sess.status,
                    isOrphan: !prog.isMine && !prog.ownerAlive,
                    isOtherTab: !prog.isMine && prog.ownerAlive,
                    sameOrigin: !sess.origin || sess.origin === window.location.origin,
                    originHost: hostOf(sess.origin || (sess.template && sess.template.protocolDomain) || ''),
                    foreignDomain: isForeign(sess.origin || (sess.template && sess.template.protocolDomain) || ''),
                    chainStatus: chain ? chain.status : null,
                    chainReason: chain ? chain.stopReason : '',
                    ...prog,
                    missingItems: undefined
                };
            });
            return {
                orphanCount: orphans.filter(o => !o.mergeSessionId).length,
                orphanTitles,
                orphanForeignHosts,
                // 합본이 아닌(개별 저장) 순서대로 받기 중 멈춘 것
                stalledChains: chains.filter(c => c.status === 'stalled' && !c.mergeSessionId).map(c => ({ id: c.id, title: c.seriesTitle, reason: c.stopReason })),
                currentHost: hereHost,
                waitlist: getWaitlist().map(({ id, plan }) => ({ id, title: plan.seriesTitle, startNum: plan.startNum, endNum: plan.endNum })),
                waitlistStatus: getWorkStatus(),
                waitlistArmed: isWaitlistArmed(),
                saveFolder: (0,save_folder/* getSaveFolderState */.Z$)(),
                sessions,
                antiSleep: (0,anti_sleep/* getAntiSleepState */.DY)(),
                pacing: (0,pacing/* getPacingSummary */.z9)(),
                hasMyActive: queue.some(q => q.ownerTabId === core_queue/* TAB_ID */.Os && (q.status === 'pending' || q.status === 'processing'))
            };
        },
        resumeNow: () => { (0,pacing/* clearPacingCooldown */.HM)(); (0,core_queue/* runSchedulerOnce */.gi)(); },
        resetSpeed: () => { (0,pacing/* resetPacing */.Md)(); (0,core_queue/* runSchedulerOnce */.gi)(); },
        resumeWork: (sessionId, opts = {}) => resumeQueuedWork({ ...(sessionId ? { sessionId } : {}), ...(opts.chainId ? { chainId: opts.chainId } : {}), forceOrigin: !!opts.forceOrigin }),
        finishChain: (chainId) => { finishChainManually(chainId); removeChain(chainId); },
        discardOrphans: () => (0,core_queue/* discardOrphanItems */.fb)((0,core_queue/* getOrphanItems */.Vl)().filter(o => !o.mergeSessionId).map(o => o.id)),
        saveMergeNow: (sessionId) => finalizeMergeSession(sessionId, { allowPartial: true }),
        discardMerge: async (sessionId) => {
            getChains().filter(c => c.mergeSessionId === sessionId).forEach(c => removeChain(c.id));
            await discardMergeSession(sessionId);
        },
        testNativeDownload: async () => {
            try {
                const testBlob = new Blob(["TokiSync Native Mode Test File"], { type: "text/plain" });
                await (0,utils/* saveFile */.OJ)(testBlob, "test", "native", "txt", { folderName: "_Test" });
                return true;
            } catch (e) {
                console.error("[Native Test Failed]", e);
                return false;
            }
        },
        testExtraction: async () => {
            try {
                logger.logger.show();
                logger.logger.log('🧪 추출 테스트 시작...', 'Debug');
                
                const parser = await ParserFactory.getParser();
                if (!parser) {
                    logger.logger.error('❌ 파서를 찾을 수 없습니다.', 'Debug');
                    return;
                }

                const siteInfo = await detectSite();
                // 현재 페이지(document)를 대상으로 추출 테스트
                const result = await (0,extractor.extractEpisodeData)(document, parser, siteInfo, false);
                
                console.log('[Debug Result]', result);
                
                if (result.urls && result.urls.length > 0) {
                    logger.logger.success(`✅ 이미지 추출 성공: ${result.urls.length}개`, 'Debug');
                } else if (result.content) {
                    logger.logger.success(`✅ 소설 추출 성공: ${result.content.length}자`, 'Debug');
                } else {
                    logger.logger.warn('⚠️ 추출된 데이터가 없습니다. (뷰어 페이지가 아닐 수 있음)', 'Debug');
                }
                
                if (result.seriesTitle && result.seriesTitle !== "UnknownSeries") {
                    logger.logger.log(`📚 작품명: ${result.seriesTitle}`, 'Debug');
                    logger.logger.log(`🔖 에피소드: ${result.episodeTitle} (${result.episodeNum})`, 'Debug');
                }

            } catch (e) {
                logger.logger.error(`❌ 테스트 실패: ${e.message}`, 'Debug');
                console.error(e);
            }
        },
    });



    // -- 3. Bridge Listener --
    window.addEventListener("message", async (event) => {
        if (event.data.type === 'TOKI_BRIDGE_REQUEST') {
            const { requestId, url, options } = event.data;
            const sourceWindow = event.source;
            const origin = event.origin;

            if (!origin.includes("github.io") && !origin.includes("localhost") && !origin.includes("127.0.0.1")) {
                console.warn("[Bridge] Blocked request from unknown origin:", origin);
                return;
            }

            console.log(`[Bridge] Proxying request: ${url}`);

            try {
                GM_xmlhttpRequest({
                    method: options.method || 'GET',
                    url: url,
                    headers: options.headers,
                    data: options.data,
                    responseType: options.responseType || undefined,
                    onload: async (res) => {
                        let payload = null;
                        if (res.response instanceof Blob) {
                            payload = await (0,utils/* blobToArrayBuffer */._L)(res.response);
                        } else {
                            payload = res.responseText;
                        }

                        sourceWindow.postMessage({
                            type: 'TOKI_BRIDGE_RESPONSE',
                            requestId: requestId,
                            payload: payload,
                            contentType: res.responseHeaders.match(/content-type:\s*(.*)/i)?.[1]
                        }, origin, [payload instanceof ArrayBuffer ? payload : undefined].filter(Boolean));
                    },
                    onerror: (err) => {
                        sourceWindow.postMessage({
                            type: 'TOKI_BRIDGE_RESPONSE',
                            requestId: requestId,
                            error: 'Network Error'
                        }, origin);
                    }
                });
            } catch (e) {
                console.error("[Bridge] Error:", e);
                sourceWindow.postMessage({
                    type: 'TOKI_BRIDGE_RESPONSE',
                    requestId: requestId,
                    error: e.message
                }, origin);
            }
        }
    });

    // Background subscription check (silent)
    SubscriptionManager/* SubscriptionManager */.v.checkOnce();
}

;// ./src/core/novel-decryptor.js
/**
 * tokiSync - Novel API Decryptor (Plan C Engine)
 *
 * JWT 토큰 디코딩 + 동적 Nonce 추출 + XOR 복호화 기반 API 직접 수집.
 * 팝업 IPC(Plan B)가 실패한 경우의 긴급 폴백 전용 모듈.
 *
 * 팝업 워커 IPC(Plan B)는 worker-controller.js 참조.
 */

// =============================================================
// 🛠️ 암호학 유틸리티 (내부 전용)
// =============================================================

function b64urlDecode(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - str.length % 4);
    const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

function b64urlEncode(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmacSign(secret, message) {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
        'raw', enc.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
    return b64urlEncode(new Uint8Array(sig));
}

function xorDecrypt(payloadB64, token) {
    const payload = b64urlDecode(payloadB64);
    const xorKey = token.split('.')[0];
    const key = new TextEncoder().encode(xorKey);
    const result = new Uint8Array(payload.length);
    for (let i = 0; i < payload.length; i++) {
        result[i] = payload[i] ^ key[i % key.length];
    }
    return new TextDecoder('utf-8').decode(result);
}

function getCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
}

async function resetNvCookie(cookieName) {
    console.log(`[Decryptor] ${cookieName} 쿠키 리셋 중...`);
    document.cookie = `${cookieName}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
    await fetch('/api/nv-issue', { method: 'POST', credentials: 'same-origin' });
    console.log(`[Decryptor] ${cookieName} 쿠키 재발급 완료`);
}

function getIdsFromUrl(url) {
    const match = url.match(/\/novel\/([^/?#]+)\/([^/?#]+)/);
    if (!match) return null;
    return { novelId: match[1], episodeId: match[2] };
}

function getValidNonce(token) {
    try {
        const base64UrlPayload = token.split('.')[0];
        const base64Payload = base64UrlPayload.replace(/-/g, '+').replace(/_/g, '/');
        const binStr = atob(base64Payload);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) {
            bytes[i] = binStr.charCodeAt(i);
        }
        const tokenData = JSON.parse(new TextDecoder('utf-8').decode(bytes));

        if (tokenData && tokenData.nonce) {
            console.log('[Decryptor] 신형 토큰 — 내장 Nonce 추출:', tokenData.nonce);
            return tokenData.nonce;
        }
    } catch (e) {
        console.warn('[Decryptor] 토큰 디코딩 오류 — 랜덤 Nonce 생성:', e);
    }
    return b64urlEncode(crypto.getRandomValues(new Uint8Array(24)));
}

// 이스케이프 대응 토큰 정규식
const RE_TOKEN = /\\?"token\\?":\\?"(eyJ[A-Za-z0-9_-]+[A-Za-z0-9_=.-]*)\\?"/;

// =============================================================
// 🏛️ Plan C Engine: API 직접 복호화
// =============================================================

/**
 * JWT + HMAC Proof 기반 소설 API 직접 복호화 수집.
 * Plan B(팝업 IPC) 실패 시 긴급 폴백으로만 사용.
 * @param {string} episodeUrl
 * @param {Object} config - { endpoint, cookieName, clientHeader }
 * @param {boolean} _isRetry
 */
async function fetchNovelTextViaApi(episodeUrl, config = {}, _isRetry = false) {
    const endpoint = config.endpoint || '/api/novel-content';
    const cookieName = config.cookieName || 'nv';
    const clientHeader = config.clientHeader || 'shadow-v2';

    try {
        const ids = getIdsFromUrl(episodeUrl);
        if (!ids) return null;

        // 1. 페이지에서 Fresh Token 추출
        const html = await fetch(episodeUrl, { credentials: 'same-origin' }).then(r => r.text());
        const tokenMatch = html.match(RE_TOKEN);
        if (!tokenMatch) {
            console.warn('[Decryptor] 토큰 추출 실패 — API 호출 중단');
            return null;
        }
        const token = tokenMatch[1];

        // 2. 세션 쿠키 확인 및 발급
        let cookie = getCookie(cookieName);
        if (!cookie) {
            console.log('[Decryptor] 쿠키 없음 — nv-issue 시도');
            await fetch('/api/nv-issue', { method: 'POST', credentials: 'same-origin' });
            cookie = getCookie(cookieName);
        }
        if (!cookie) return null;

        // 3. Proof 생성 (동적 Nonce 연동)
        const nonce = getValidNonce(token);
        const proof = await hmacSign(cookie, `${token}.${nonce}.${navigator.userAgent}`);

        // 4. API 호출
        const resp = await fetch(endpoint, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'content-type': 'application/json',
                'x-novel-client': clientHeader
            },
            body: JSON.stringify({ novelId: ids.novelId, episodeId: ids.episodeId, token, nonce, proof })
        });

        // 5. 실패 시 쿠키 리셋 후 1회 재시도
        if (!resp.ok) {
            if (!_isRetry) {
                console.warn(`[Decryptor] API 실패 (${resp.status}) — 세션 차단 의심, 쿠키 리셋 후 재시도`);
                await resetNvCookie(cookieName);
                return fetchNovelTextViaApi(episodeUrl, config, true);
            }
            console.error(`[Decryptor] 재시도 후에도 실패 (${resp.status})`);
            return null;
        }

        const data = await resp.json();
        if (!data.ok || !data.payload) return null;

        // 6. XOR 복호화 및 URI 디코딩 정제
        let resultString = xorDecrypt(data.payload, token);
        if (!resultString) return null;

        if (resultString.startsWith('%')) {
            resultString = decodeURIComponent(resultString);
        }

        return resultString;

    } catch (e) {
        console.error('[Decryptor] 복호화 예외 발생:', e);
        return null;
    }
}

;// ./src/core/worker-extractor.js
/**
 * tokiSync - Self-contained Worker Extractor
 * Executes extraction and forwards raw content back to the parent controller.
 */











// 🛡️ 자립형 워커 엔진 중복 실행 방지 가드용 변수
let isWorkerExtractorInitialized = false;
let workerIpcCleanup = null;

/**
 * [v1.27.0] 보안 확인(캡차) 화면 판별
 * - 클라우드플레어 챌린지/Turnstile, reCAPTCHA, hCaptcha는 요소만으로 판별
 * - 그누보드 등 사이트 자체 캡차(자동입력 방지 문자)는 회차 본문/이미지가 없을 때만 캡차로 판단
 *   (정상 회차 페이지의 비회원 댓글 작성란에도 캡차 입력칸이 있을 수 있기 때문)
 */
function detectCaptchaPage(doc, viewerCfg = {}) {
    if (!doc) return false;
    // [v1.27.0 수정] 정상 회차 페이지의 비회원 댓글 작성란(그누보드)에는 캡차 입력칸·reCAPTCHA가 들어 있는 경우가 많아
    // beta.7에서 소설 회차(본문이 Shadow DOM 안에 있어 겉으로는 비어 보임)를 캡차 화면으로 오판했습니다.
    // 댓글 영역 안의 캡차는 무시하고, 회차 본문 영역이 있으면 사이트 자체 캡차로 보지 않습니다.
    const COMMENT_AREA = '#bo_vc, #bo_vc_w, form[name="fviewcomment"], [id*="comment" i], [class*="comment" i], [id*="cmt" i], [class*="cmt" i]';
    const outsideComments = (el) => !!el && !(el.closest && el.closest(COMMENT_AREA));
    const qAll = (sel) => { try { return Array.from(doc.querySelectorAll(sel)); } catch (e) { return []; } };
    const qOutside = (sel) => qAll(sel).find(outsideComments) || null;

    const title = String(doc.title || '');
    if (/Just a moment|Attention Required|잠시만 기다리/i.test(title)) return true;
    if (qOutside('#cf-challenge-running') || qOutside('.cf-browser-verification') || qOutside('#challenge-running') || qOutside('#challenge-form')
        || qOutside('.cf-turnstile') || qOutside('iframe[src*="challenges.cloudflare.com"]')) return true;

    // 회차 본문/이미지 영역이 존재하면(내용이 아직 비어 있어도) 정상 회차 페이지로 판단
    const contentSels = [viewerCfg.novelContent, viewerCfg.imageContainer, 'article.novel-viewer', '#novel_content', '.novel-epub-rendered', '.theme-novel-content', '.vw-imgs', '#toon_content_imgs', '.view-padding']
        .filter(Boolean).join(', ');
    let hasViewer = false;
    try { hasViewer = !!(contentSels && doc.querySelector(contentSels)); } catch (e) {}
    if (!hasViewer) {
        try { hasViewer = ((0,utils/* extractDeepNovelText */.vx)(doc, contentSels ? [contentSels] : []) || '').length > 50; } catch (e) {}
    }
    if (hasViewer) return false;

    // 본문 영역이 전혀 없는 페이지에서만: 캡차 위젯·자체 캡차 폼(댓글 영역 밖)을 캡차 화면으로 판단
    if (qOutside('.g-recaptcha') || qOutside('iframe[src*="recaptcha"]') || qOutside('.h-captcha') || qOutside('iframe[src*="hcaptcha"]')) return true;
    const captchaEl = qOutside('form[action*="captcha" i]') || qOutside('input[name*="captcha" i]') || qOutside('img[src*="captcha" i]') || qOutside('#captcha');
    if (/캡[챠차]|captcha|보안\s*확인|자동\s*입력\s*방지/i.test(title)) return true;
    const bodyText = String((doc.body && doc.body.innerText) || (doc.body && doc.body.textContent) || '').replace(/\s+/g, ' ');
    return !!captchaEl && bodyText.length < 3000;
}

/**
 * [v1.27.0] 뷰어 페이지에서 "다음화" 링크 주소 찾기 (순차 연속 받기용)
 * - 규칙의 viewer.nextEpisode 셀렉터 → id/class/rel에 next가 들어간 링크 → "다음화/다음 회/다음편" 텍스트 링크 순
 * - href가 없거나(#, javascript:) 비활성(disabled)이거나 현재 주소와 같은 링크는 제외
 */
function findNextEpisodeUrl(doc, viewerCfg = {}) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return null;
    const here = (() => { try { return new URL(doc.URL || location.href); } catch (e) { return null; } })();
    const usable = (a) => {
        if (!a) return null;
        const raw = (a.getAttribute && a.getAttribute('href')) || '';
        if (!raw || raw === '#' || /^javascript:/i.test(raw)) return null;
        const disabledAttr = !!(a.getAttribute && (a.getAttribute('aria-disabled') === 'true' || (a.hasAttribute && a.hasAttribute('disabled'))));
        if (disabledAttr || /(^|\s)(disabled|disable)(\s|$)/i.test(String(a.className || ''))) return null;
        try {
            const u = new URL(raw, here ? here.href : undefined);
            if (here && u.origin === here.origin && u.pathname === here.pathname && u.search === here.search) return null;
            if (here && u.origin !== here.origin) {
                const fam = (h) => h.toLowerCase().replace(/^www\./, '').replace(/\d+/g, '');
                if (fam(u.hostname) !== fam(here.hostname)) return null;
            }
            return u.href;
        } catch (e) {
            return null;
        }
    };

    const selectors = [];
    if (viewerCfg.nextEpisode) selectors.push(...String(viewerCfg.nextEpisode).split(',').map(x => x.trim()).filter(Boolean));
    selectors.push('a#goNextBtn', 'a[rel="next"]', 'a[id*="next" i]', 'a[class*="next" i]');
    for (const sel of selectors) {
        let els = [];
        try { els = Array.from(doc.querySelectorAll(sel)); } catch (e) { continue; }
        for (const el of els) {
            const a = el.tagName === 'A' ? el : (el.closest ? el.closest('a') : null);
            // 댓글/목록 페이지네이션의 "next"는 제외 (회차 이동 문구 또는 화살표형 버튼만 허용)
            const text = (a && (a.textContent || '').replace(/\s+/g, '')) || '';
            if (/page|pagination|comment|cmt/i.test(`${a && a.className} ${a && a.id}`) && !/화|회|편/.test(text)) continue;
            const href = usable(a);
            if (href) return href;
        }
    }
    const textRe = /^(?:다음화|다음회|다음편|다음에피소드|다음이야기|다음)(?:보기)?[▶›>→]*$|^[▶›>→]*다음화/;
    const anchors = Array.from(doc.querySelectorAll('a[href]'));
    for (const a of anchors) {
        const text = (a.textContent || '').replace(/\s+/g, '');
        if (!text || text.length > 12) continue;
        if (!/다음화|다음회|다음편|다음에피소드/.test(text) && !textRe.test(text)) continue;
        if (/^다음$/.test(text) && a.closest && a.closest('[class*="pag" i], [class*="comment" i], #bo_vc')) continue;
        const href = usable(a);
        if (href) return href;
    }
    return null;
}

// Define localized stage reporting helper
function reportProgress(queueId, percent, stage) {
    // Send lightweight progress update to parent UI
    sendToParent('WORKER_PROGRESS', {
        queueId,
        percent: Math.min(100, Math.max(0, Math.round(percent))),
        stage
    });
}

/**
 * [v1.27.0] 같은 창에서 다음 회차로 이동: 페이지의 실제 "다음화" 링크를 눌러 자연스럽게 넘어가고,
 * 링크가 없거나 SPA 라우팅으로 페이지가 새로 로드되지 않으면 주소 이동으로 강제 전환합니다.
 */
function navigateToEpisode(nextUrl) {
    const norm = (u) => {
        try { const x = new URL(u, location.href); x.hash = ''; return `${x.origin}${x.pathname.replace(/\/+$/, '')}${x.search}`; } catch (e) { return u; }
    };
    const target = norm(nextUrl);
    const link = Array.from(document.querySelectorAll('a[href]')).find(a => norm(a.href) === target && (a.target || '_self') !== '_blank');
    // 페이지가 새로 로드되면 이 타이머는 사라지고, SPA처럼 문서가 유지되면 5초 뒤 강제 이동
    setTimeout(() => { location.href = nextUrl; }, 5000);
    if (link) {
        try {
            link.click();
            return;
        } catch (e) {}
    }
    location.href = nextUrl;
}

/**
 * Main execution of the Self-contained Worker
 */
function initWorkerExtractor() {
    if (window.tokisync_worker_extractor_initialized || isWorkerExtractorInitialized) {
        console.log("[TokiSync:Worker] 📢 이미 워커 엔진이 기동되어 중복 실행을 차단합니다.");
        return;
    }
    window.tokisync_worker_extractor_initialized = true;
    isWorkerExtractorInitialized = true;

    console.log("🚀 [TokiSync:Worker] 자립형 워커 엔진 시동 완료 (수집 전담 모드)");

    // Establish Handshake Heartbeat every second until parent injects instructions
    let handshakeInterval = setInterval(() => {
        console.log("[TokiSync:Worker] 📢 READY 핸드셰이킹 하트비트 전송 중...");
        sendToParent('WORKER_READY', {
            targetUrl: window.location.href,
            timestamp: Date.now()
        });
    }, 1000);

    let isExtracting = false;

    // Register listener for commands from parent
    if (workerIpcCleanup) {
        try {
            workerIpcCleanup();
        } catch (e) {
            console.warn('[TokiSync:Worker] 기존 워커 IPC 리스너 해제 실패:', e);
        }
        workerIpcCleanup = null;
    }

    const cleanupIpc = () => {
        if (workerIpcCleanup) {
            workerIpcCleanup();
            workerIpcCleanup = null;
        }
    };

    workerIpcCleanup = registerIpcListener(async (msg) => {
        if (msg.type === 'EMERGENCY_STOP') {
            console.warn('[TokiSync:Worker] ⏹️ 긴급 정지 명령 수신 (EMERGENCY_STOP)');
            cleanupIpc();
            (0,anti_sleep/* stopSilentAudio */.Cv)();
            closeWorkerWindow();
            return;
        }

        if (msg.type === 'START_EXTRACTION') {
            const { queueId } = msg.payload;

            // 안티 슬립 오디오 기동 (백그라운드 스로틀링 회피)
            try {
                (0,anti_sleep/* startSilentAudio */.yS)();
            } catch (e) {
                console.warn('[TokiSync:Worker] 안티 슬립 기동 실패 (무시 가능):', e.message);
            }

            // CF Challenge / 사이트 자체 캡차 Check ([v1.27.0] 캡차 화면을 회차로 오인해 수집·"마지막 화" 판단하던 문제 방지)
            const startViewerCfg = (msg.payload && msg.payload.matchedRule && msg.payload.matchedRule.viewer) || {};
            const isCloudflare = detectCaptchaPage(document, startViewerCfg);

            if (isCloudflare) {
                console.warn("⚠️ [TokiSync:Worker] 보안 확인(캡차) 화면 감지 - 대기 모드 진입");
                sendToParent('CAPTCHA_DETECTED', { queueId });
                return;
            }

            if (isExtracting) return;
            isExtracting = true;

            // [v1.27.0] 수집 창이 최소화/가려진 상태(hidden)이면 브라우저가 렌더링과 타이머를 늦춰
            //           지연 로딩 이미지가 뜨지 않거나 타임아웃이 날 수 있으므로 부모 대시보드에 경고를 중계합니다.
            const reportHidden = () => {
                if (document.visibilityState === 'hidden') {
                    sendToParent('WORKER_LOG', {
                        queueId,
                        msg: '⚠️ 수집 창이 최소화되었거나 다른 창에 가려져 있습니다. 브라우저가 이 창의 렌더링을 멈추면 이미지 로딩이 지연·실패할 수 있으니, 수집 창을 화면에 보이게 두세요.',
                        level: 'warn'
                    });
                }
            };
            reportHidden();
            document.addEventListener('visibilitychange', reportHidden);

            // Stop Handshake Heartbeat
            if (handshakeInterval) {
                clearInterval(handshakeInterval);
                handshakeInterval = null;
            }

            const { 
                targetType, 
                seriesTitle, 
                rootFolder, 
                episodeTitle, 
                episodeNum, 
                matchedRule,
                protocolDomain,
                scanSpeedMultiplier = 1.0,
                speedMultiplier = 1.0,
                sessionNonce
            } = msg.payload;

            console.log(`🚀 [TokiSync:Worker] 동작 지시문 수신 (ID: ${queueId}, 유형: ${targetType})`);
            reportProgress(queueId, 10, core_queue/* WORKER_STAGE */.WB.DOM_READY);

            // Reconstruct parser instance using injected matchedRule
            const parser = new GenericParser.GenericParser(protocolDomain || window.location.origin, matchedRule);
            const viewerCfg = parser.rule.viewer || {};

            // 생명주기 제어 변수 및 헬퍼 선제 선언 (try-catch 양쪽 스코프 공유)
            let ackTimeout = null;
            let stateListenerId = null;
            let fallbackInterval = null;
            let ackCleanup = null;

            const closeSelf = () => {
                if (ackTimeout) clearTimeout(ackTimeout);
                if (fallbackInterval) clearInterval(fallbackInterval);
                if (stateListenerId && typeof GM_removeValueChangeListener !== 'undefined') {
                    try {
                        GM_removeValueChangeListener(stateListenerId);
                    } catch (e) {}
                }
                if (ackCleanup) {
                    try { ackCleanup(); } catch (e) {}
                }
                cleanupIpc();
                (0,anti_sleep/* stopSilentAudio */.Cv)();
                console.log(`[TokiSync:Worker] 🏁 자체 파기(window.close)를 집행합니다.`);
                closeWorkerWindow();
            };

            try {
                let content = "";
                let resolvedImages = [];

                // --- 1. SOSEL EXTRACTION ---
                if (targetType === 'novel') {
                    reportProgress(queueId, 20, core_queue/* WORKER_STAGE */.WB.DOM_READY);

                    // [v1.21.9] 소설 가상 스크롤 시뮬레이션 작동 (인간 행동 분석 우회)
                    console.log("[TokiSync:Worker] 소설 가상 스크롤 시뮬레이션 작동...");
                    sendToParent('WORKER_LOG', { msg: `소설 가상 스크롤 시뮬레이션 시작...`, level: 'info' });
                    reportProgress(queueId, 30, core_queue/* WORKER_STAGE */.WB.SCROLLING);

                    const findScrollContainer = () => {
                        const candidates = [
                            document.querySelector('.viewer-container'),
                            document.querySelector('.episode-body'),
                            document.querySelector('main'),
                            document.body,
                            document.documentElement
                        ];
                        return candidates.find(el => el && el.scrollHeight > el.clientHeight) || document.documentElement;
                    };

                    const container = findScrollContainer();
                    console.log(`[TokiSync:Worker] 감지된 스크롤 컨테이너:`, container.tagName, container.className);
                    sendToParent('WORKER_LOG', { msg: `스크롤 컨테이너 감지: <${container.tagName.toLowerCase()}> (전체 높이: ${container.scrollHeight}px)`, level: 'info' });

                    const totalHeight = container.scrollHeight || 3000;
                    const scrollSteps = 5;
                    const behavior = 'smooth';

                    for (let step = 1; step <= scrollSteps; step++) {
                        // 중단 여부 체크 (스토리지에서 큐 상태 확인)
                        const queue = (0,core_queue/* getQueue */.IS)();
                        const currentItem = queue.find(q => q.id === queueId);
                        if (!currentItem || currentItem.status === 'failed') {
                            console.warn('[TokiSync:Worker] ⏹️ 소설 가상 스크롤 중 대기열 중단 감지 -> 즉시 정지');
                            cleanupIpc();
                            (0,anti_sleep/* stopSilentAudio */.Cv)();
                            closeWorkerWindow();
                            return;
                        }

                        const targetY = (totalHeight / scrollSteps) * step;
                        
                        // 1. 강제 스크롤 대입 및 scrollTo 병행
                        if (container === document.documentElement || container === document.body) {
                            window.scrollTo({ top: targetY });
                            document.documentElement.scrollTop = targetY;
                            document.body.scrollTop = targetY;
                        } else {
                            container.scrollTo({ top: targetY });
                            container.scrollTop = targetY;
                        }

                        // 2. 키보드 이벤트 시뮬레이션 디스패치 (PageDown, ArrowDown)
                        const simulateKey = (target, keyStr, code) => {
                            try {
                                target.dispatchEvent(new KeyboardEvent('keydown', { key: keyStr, keyCode: code, which: code, bubbles: true, cancelable: true }));
                                target.dispatchEvent(new KeyboardEvent('keypress', { key: keyStr, keyCode: code, which: code, bubbles: true, cancelable: true }));
                                target.dispatchEvent(new KeyboardEvent('keyup', { key: keyStr, keyCode: code, which: code, bubbles: true, cancelable: true }));
                            } catch (e) {}
                        };
                        simulateKey(container, 'PageDown', 34);
                        simulateKey(container, 'ArrowDown', 40);
                        simulateKey(window, 'PageDown', 34);
                        simulateKey(window, 'ArrowDown', 40);

                        container.dispatchEvent(new Event('scroll'));
                        window.dispatchEvent(new Event('scroll'));

                        sendToParent('WORKER_LOG', { msg: `가상 스크롤 진행 중: ${Math.round((step / scrollSteps) * 100)}%`, level: 'info' });
                        if ((0,utils/* extractDeepNovelText */.vx)(document, ['.theme-novel-content', '.novel-epub-rendered', viewerCfg.novelContent || '#novel_content']).length >= 100) {
                            break;
                        }
                        await (0,utils/* sleep */.yy)(400 * speedMultiplier);
                    }

                    // 최종 스크롤 아래로 고정
                    if (container === document.documentElement || container === document.body) {
                        window.scrollTo({ top: totalHeight });
                        document.documentElement.scrollTop = totalHeight;
                        document.body.scrollTop = totalHeight;
                    } else {
                        container.scrollTo({ top: totalHeight });
                        container.scrollTop = totalHeight;
                    }
                    
                    // 최종 키보드 이벤트 디스패치
                    const finalSimulateKey = (target, keyStr, code) => {
                        try {
                            target.dispatchEvent(new KeyboardEvent('keydown', { key: keyStr, keyCode: code, which: code, bubbles: true, cancelable: true }));
                            target.dispatchEvent(new KeyboardEvent('keyup', { key: keyStr, keyCode: code, which: code, bubbles: true, cancelable: true }));
                        } catch (e) {}
                    };
                    finalSimulateKey(container, 'PageDown', 34);
                    finalSimulateKey(window, 'PageDown', 34);

                    container.dispatchEvent(new Event('scroll'));
                    window.dispatchEvent(new Event('scroll'));
                    await (0,utils/* sleep */.yy)(300 * speedMultiplier);

                    let attempt = 0;
                    const maxAttempts = 20;

                    // Poll Shadow DOM & Light DOM for novel text (하위 중첩 Shadow Root까지 관통 추출하며 실제 본문 50자 이상이 렌더링될 때까지 대기)
                    const novelSel = viewerCfg.novelContent || '#novel_content';
                    const candidateSelectors = ['.theme-novel-content', '.novel-epub-rendered', novelSel];

                    while (attempt < maxAttempts) {
                        attempt++;
                        console.log(`[TokiSync:Worker] 소설 본문(Shadow/Light DOM) 폴링 중... (${attempt}/${maxAttempts})`);

                        const extracted = (0,utils/* extractDeepNovelText */.vx)(document, candidateSelectors);
                        if (extracted && extracted.trim().length >= 50) {
                            reportProgress(queueId, 50, core_queue/* WORKER_STAGE */.WB.PARSING);
                            content = extracted.trim();
                            break;
                        }
                        await (0,utils/* sleep */.yy)(250 * speedMultiplier);
                    }

                    // Fallback to Plan C: Decryption API
                    if ((!content || content.trim().length < 100) && viewerCfg.decryptApi) {
                        console.warn("[TokiSync:Worker] Shadow DOM 추출 실패 - Plan C API 복호화 폴백 구동");
                        content = await fetchNovelTextViaApi(window.location.href, viewerCfg.decryptApi);
                    }

                    if (!content || content.trim().length < 100) {
                        throw new Error("소설 본문 추출에 실패했습니다. (Shadow DOM/API 복호화 무반응)");
                    }

                    reportProgress(queueId, 85, core_queue/* WORKER_STAGE */.WB.PARSING);
                } 
                // --- 2. MANHWA EXTRACTION ---
                else {
                    console.log("[TokiSync:Worker] 웹툰 콘텐츠 DOM 렌더링 대기 중...");
                    reportProgress(queueId, 20, core_queue/* WORKER_STAGE */.WB.DOM_READY);

                    // Wait for comic content inside DOM
                    const contentDoc = await (0,utils/* waitForContent */.UF)(window, Math.round(10000 * scanSpeedMultiplier), viewerCfg);
                    if (!contentDoc) {
                        console.warn("[TokiSync:Worker] 10초 내 콘텐츠 렌더링 미감지. 갈무리 강행.");
                    }

                    // 1.5s DOM Stabilization delay
                    reportProgress(queueId, 30, core_queue/* WORKER_STAGE */.WB.DOM_READY);
                    await (0,utils/* sleep */.yy)(1500);

                    console.log("[TokiSync:Worker] 스크롤 로드 및 이미지 다운로드 활성화");
                    reportProgress(queueId, 40, core_queue/* WORKER_STAGE */.WB.SCROLLING);

                    // Physical scroll down
                    await (0,utils/* scrollToLoad */.Vs)(document, 25000, viewerCfg, scanSpeedMultiplier);

                    // Downloader helper with concurrency 5
                    const runImageDownloads = async (imageUrls) => {
                        const downloaded = [];
                        // [v1.27.0] 자동 속도 단계에 따라 이미지 동시 다운로드 수를 1~5개로 조절 (청크마다 다시 읽음)
                        let CONCURRENCY_LIMIT = (0,pacing/* getImageConcurrency */.Fh)();
                        let processedCount = 0;
                        let blockSignalSent = false;

                        reportProgress(queueId, 0, core_queue/* WORKER_STAGE */.WB.DOWNLOADING);

                        for (let i = 0; i < imageUrls.length; i += CONCURRENCY_LIMIT) {
                            CONCURRENCY_LIMIT = (0,pacing/* getImageConcurrency */.Fh)();
                            if (i > 0 && (0,pacing/* getPacingState */.wH)().level >= 3) {
                                await (0,utils/* sleep */.yy)(300 + Math.floor(Math.random() * 500));
                            }
                            // [v1.21.8] 다운로드 루프 중 중단 여부 체크 (스토리지에서 큐 상태 확인)
                            const queue = (0,core_queue/* getQueue */.IS)();
                            const currentItem = queue.find(q => q.id === queueId);
                            if (!currentItem || currentItem.status === 'failed') {
                                console.warn('[TokiSync:Worker] ⏹️ 이미지 다운로드 중 대기열 중단 감지 -> 즉시 정지');
                                cleanupIpc();
                                (0,anti_sleep/* stopSilentAudio */.Cv)();
                                closeWorkerWindow();
                                return [];
                            }

                            const chunk = imageUrls.slice(i, i + CONCURRENCY_LIMIT);
                            const chunkPromises = chunk.map(async (url, index) => {
                                const globalIndex = i + index;
                                try {
                                    const imgBlob = await (0,utils/* fetchBlobWithXHR */.Kt)(url, window.location.href);
                                    const arrayBuffer = await (0,utils/* blobToArrayBuffer */._L)(imgBlob);
                                    processedCount++;

                                    const percent = (processedCount / imageUrls.length) * 100;
                                    reportProgress(queueId, percent, core_queue/* WORKER_STAGE */.WB.DOWNLOADING);

                                    return {
                                        url,
                                        index: globalIndex,
                                        data: arrayBuffer,
                                        size: imgBlob.size,
                                        type: imgBlob.type
                                     };
                                } catch (err) {
                                    console.error(`[TokiSync:Worker] 이미지 다운로드 실패 (${url}):`, err);
                                    if (!blockSignalSent && (0,pacing/* isBlockStatus */.CC)(err && err.status)) {
                                        blockSignalSent = true;
                                        (0,pacing/* reportBlockSignal */.ay)(`이미지 서버가 ${err.status} 응답으로 요청을 제한함`, { retryAfterMs: err.retryAfterMs || 0 });
                                        sendToParent('WORKER_LOG', { queueId, msg: `⚠️ 이미지 서버가 ${err.status} 응답을 보냈습니다. 자동으로 속도를 낮추고 잠시 쉽니다.`, level: 'warn' });
                                    }
                                    processedCount++;
                                    const percent = (processedCount / imageUrls.length) * 100;
                                    reportProgress(queueId, percent, core_queue/* WORKER_STAGE */.WB.DOWNLOADING);

                                    return {
                                        url,
                                        index: globalIndex,
                                        data: null,
                                        error: err.message
                                    };
                                }
                            });

                            const chunkResults = await Promise.all(chunkPromises);
                            downloaded.push(...chunkResults);
                        }
                        return downloaded;
                    };

                    // Execute initial fetch & download
                    let finalImages = parser.getImageList(document);
                    console.log(`🎯 [TokiSync:Worker] 1차 이미지 주소 ${finalImages.length}개 추출 완료.`);
                    let downloadedData = await runImageDownloads(finalImages.map(img => img.url));

                    // Deep Fallback: Trigger 15s retry if >50% placeholder dummy detected
                    const suspiciousCount = downloadedData.filter(d => !d.data || d.size < 30000).length;
                    if (suspiciousCount > finalImages.length / 2) {
                        console.warn(`⚠️ [Deep Fallback] 다수 더미 파일 감지 (${suspiciousCount}/${finalImages.length}) - 15초 정밀 재스크롤 시도`);
                        reportProgress(queueId, 35, core_queue/* WORKER_STAGE */.WB.SCROLLING);
                        await (0,utils/* sleep */.yy)(2000);
                        
                        await (0,utils/* scrollToLoad */.Vs)(document, 15000, viewerCfg, scanSpeedMultiplier);
                        
                        finalImages = parser.getImageList(document);
                        console.log(`🎯 [Deep Fallback] 2차 이미지 주소 ${finalImages.length}개 재추출 완료.`);
                        downloadedData = await runImageDownloads(finalImages.map(img => img.url));
                    }

                    // [v1.27.0 수정] 이미지가 하나도 없는 회차를 성공으로 치면 차단·오류 화면이 빈 회차로 저장되고
                    //   다음화 링크도 없어 "마지막 화"로 오판합니다 → 실패로 보고해 다시 시도하게 함
                    if (!downloadedData.some(d => d && d.data)) {
                        throw new Error(finalImages.length === 0
                            ? '회차 이미지를 찾지 못했습니다. (캡차·차단 화면이거나 페이지 구조가 다를 수 있음)'
                            : `이미지 ${finalImages.length}장을 모두 받지 못했습니다.`);
                    }

                    // Placeholders Bypass Integration
                    const mergedData = downloadedData.map((downloadedItem, idx) => {
                        const originalInfo = finalImages[idx];
                        if ((!downloadedItem.data || downloadedItem.size < 100) && originalInfo && !originalInfo.isDummy) {
                            console.log(`[Worker] Dummy placeholder bypassed back to verified URL: ${downloadedItem.url}`);
                        }
                        return downloadedItem;
                    });

                    console.log(`🎯 [TokiSync:Worker] 이미지 조립 준비 (부모 스레드 전달용)`);
                    reportProgress(queueId, 85, core_queue/* WORKER_STAGE */.WB.PARSING);

                    resolvedImages = mergedData.map(img => {
                        return {
                            url: img.url,
                            data: img.data, // ArrayBuffer 유지 (Transferable)
                            ext: detectImageExt(img.data, img.type, img.url),
                            isMissing: !img.data
                        };
                    });
                }

                // --- 3. DATA TRANSMISSION & ACK LIFECYCLE ---
                console.log(`[TokiSync:Worker] 데이터 전송 기동 - 부모 스레드로 전달 시작`);
                reportProgress(queueId, 95, core_queue/* WORKER_STAGE */.WB.UPLOADING);

                let completed = false;

                const sendData = async () => {
                    const payload = { queueId };
                    const transferables = [];

                    // [v1.27.0] 순차 연속 받기용: 다음화 링크와 현재 페이지의 실제 회차 정보
                    try {
                        payload.nextEpisodeUrl = findNextEpisodeUrl(document, viewerCfg);
                        const meta = parser.getViewerMetadata ? parser.getViewerMetadata(document) : null;
                        if (meta) {
                            payload.pageEpisodeTitle = meta.episodeTitle;
                            payload.pageEpisodeNum = meta.episodeNum;
                        }
                    } catch (metaErr) {
                        console.warn('[TokiSync:Worker] 다음화/메타데이터 탐지 실패 (무시):', metaErr);
                    }

                    if (targetType === 'novel') {
                        payload.content = content.trim();
                    } else {
                        payload.images = resolvedImages;
                        resolvedImages.forEach(img => {
                            if (img.data) {
                                transferables.push(img.data);
                            }
                        });
                    }

                    try {
                        console.log(`[TokiSync:Worker] 1차 시도: postMessage 기반 전송 개시...`);
                        sendToParent('TASK_COMPLETED', payload, sessionNonce, transferables);
                        console.log(`[TokiSync:Worker] postMessage 송신 완료. 부모의 ACK를 기다립니다.`);
                    } catch (ipcErr) {
                        console.warn(`[TokiSync:Worker] ⚠️ postMessage 실패 (샌드박스 차단 의심) -> GM_setValue 2차 폴백 구동:`, ipcErr);
                        
                        await new Promise((resolve) => {
                            GM_setValue(`tokisync_fallback_${queueId}`, payload);
                            // 전송 알림
                            sendToParent('TASK_COMPLETED_FALLBACK', { queueId });
                            resolve();
                        });
                    }
                };

                // 부모의 ACK 응답을 받기 위한 이벤트 리스너 등록
                const checkStateAndClose = (queueData) => {
                    try {
                        const items = Array.isArray(queueData) ? queueData : [];
                        const myItem = items.find(i => i.id === queueId);
                        if (myItem && (myItem.status === 'completed' || myItem.status === 'failed')) {
                            console.log(`[TokiSync:Worker] 🎯 중앙 스토리지에서 상태 감지 완료: ${myItem.status}`);
                            closeSelf();
                        }
                    } catch (e) {
                        console.error('[TokiSync:Worker] 상태 감지 분석 오류:', e);
                    }
                };

                ackCleanup = registerIpcListener(async (ackMsg) => {
                    if (ackMsg.type === 'IPC_ACK' && ackMsg.payload?.queueId === queueId) {
                        console.log(`[TokiSync:Worker] 🎉 부모의 ACK 수신 완료! 중앙 스토리지 완료/실패 대기 개시...`);
                        if (ackTimeout) clearTimeout(ackTimeout);
                        ackCleanup();

                        // [v1.27.0] 순차 연속 받기: 창을 닫지 않고 같은 창에서 다음화로 이동
                        if (ackMsg.payload?.nextUrl) {
                            const nextUrl = ackMsg.payload.nextUrl;
                            const gapMs = Math.max(0, parseInt(ackMsg.payload.nextGapMs, 10) || 0);
                            cleanupIpc();
                            sendToParent('WORKER_LOG', { queueId, msg: `➡️ 다음화로 이동 준비 (${(gapMs / 1000).toFixed(1)}초 대기)`, level: 'info' });
                            await (0,utils/* sleep */.yy)(gapMs);
                            navigateToEpisode(nextUrl);
                            return;
                        }

                        // 즉시 1회 검사
                        checkStateAndClose((0,core_queue/* getQueue */.IS)());

                        // 1. GM Storage 리스너 등록
                        if (typeof GM_addValueChangeListener !== 'undefined') {
                            stateListenerId = GM_addValueChangeListener('TOKI_DOWNLOAD_QUEUE', (key, oldValue, newValue, remote) => {
                                try {
                                    const parsed = typeof newValue === 'string' ? JSON.parse(newValue) : newValue;
                                    checkStateAndClose(parsed);
                                } catch (e) {
                                    checkStateAndClose(newValue);
                                }
                            });
                        }

                        // 2. 일반 환경 Fallback 폴링 가동
                        //    저장소 변경 알림을 쓸 수 있으면 놓친 경우만 대비해 3초에 한 번만 확인
                        fallbackInterval = setInterval(() => {
                            checkStateAndClose((0,core_queue/* getQueue */.IS)());
                        }, stateListenerId ? 3000 : 500);
                    }
                }, `worker_ack_${queueId}`);

                // ACK 대기 타임아웃 (15초간 부모 무반응 시 강제 종료)
                ackTimeout = setTimeout(() => {
                    console.warn(`[TokiSync:Worker] ⚠️ 부모 ACK 대기 타임아웃 (15초). 세션을 강제 종료합니다.`);
                    ackCleanup();
                    closeSelf();
                }, 15000);

                await sendData();

                } catch (err) {
                    console.error(`[TokiSync:Worker] ❌ 에피소드 수집 중 치명적 오류 발생:`, err);
                    // Notify parent that task failed
                    sendToParent('TASK_FAILED', { queueId, errorMsg: err.message });
                    closeSelf();
                }
            }
        }, 'worker_extractor');
    }

;// ./src/core/listeners.js
/**
 * EventBus Listeners for TokiSync
 * Handles cross-layer events (UI → Core/Parser) that were previously direct imports.
 * This module is auto-loaded at startup via index.js.
 */




// ── Parser Verify (FormRuleEditor 🔍 button) ──
EventBus/* EventBus */.l.on(EventBus/* EVT */.c.PARSE_VERIFY, async ({ _requestId, targetId, rule, domain }) => {
    try {
        const { GenericParser } = await Promise.resolve(/* import() */).then(__webpack_require__.bind(__webpack_require__, 443));
        const parser = new GenericParser(domain, rule);
        let msg = '';

        if (targetId === 'rule-meta-title') {
            const val = parser.getSeriesTitle();
            if (val) msg = `✓ 추출 성공: "${val}"`;
            else throw new Error('타이틀을 추출하지 못했습니다. 셀렉터가 틀렸거나 페이지에 없습니다.');
        }
        else if (targetId === 'rule-meta-author') {
            const val = parser.getSeriesMetadata().author;
            if (val) msg = `✓ 추출 성공: "${val}"`;
            else throw new Error('작가를 추출하지 못했습니다.');
        }
        else if (targetId === 'rule-meta-thumb-selector') {
            const val = parser.getThumbnailUrl();
            if (val) msg = `✓ 추출 성공: ${val}`;
            else throw new Error('썸네일 이미지 URL을 추출하지 못했습니다.');
        }
        else if (targetId === 'rule-list-container' || targetId === 'rule-list-item') {
            const items = await parser.getListItems({ allPages: false });
            if (items && items.length > 0) msg = `✓ 검증 성공: 총 ${items.length}개의 회차 아이템 감지됨.`;
            else throw new Error('회차 아이템을 전혀 찾지 못했습니다. 목록 컨테이너나 아이템 셀렉터를 다시 확인하세요.');
        }
        else if (targetId === 'rule-list-num') {
            const items = await parser.getListItems({ allPages: false });
            if (!items || items.length === 0) throw new Error('회차 목록(container/item)을 먼저 찾을 수 있어야 세부 필드를 검증할 수 있습니다.');
            const firstItem = parser.parseListItem(items[0].element || items[0]);
            if (firstItem.num !== undefined && firstItem.num !== null) msg = `✓ 첫 항목 회차 번호 파싱 성공: "${firstItem.num}"`;
            else throw new Error('회차 번호(num) 추출 실패.');
        }
        else if (targetId === 'rule-list-link-selector' || targetId === 'rule-list-title') {
            const items = await parser.getListItems({ allPages: false });
            if (!items || items.length === 0) throw new Error('회차 목록(container/item)을 먼저 찾을 수 있어야 세부 필드를 검증할 수 있습니다.');
            const firstItem = parser.parseListItem(items[0].element || items[0]);
            if (targetId === 'rule-list-link-selector') {
                if (firstItem.src) msg = `✓ 첫 항목 링크: ${firstItem.src}`;
                else throw new Error('회차 링크(href) 추출 실패.');
            } else {
                if (firstItem.title) msg = `✓ 첫 항목 제목: "${firstItem.title}"`;
                else throw new Error('회차 제목(innerText) 추출 실패.');
            }
        }
        else if (targetId === 'rule-viewer-imageContainer' || targetId === 'rule-viewer-imageItem') {
            const isNovel = (rule.category === 'Novel' || rule.category === 'novel');
            if (isNovel) {
                const content = parser.getNovelContent(document);
                if (content && content.trim().length > 0) msg = `✓ 본문 텍스트 검증 성공: (총 ${content.trim().length}자 추출됨) -> "${content.trim().substring(0, 50)}..."`;
                else throw new Error('소설 본문 텍스트를 추출하지 못했습니다.');
            } else {
                const imgs = parser.getImageList(document);
                if (imgs && imgs.length > 0) msg = `✓ 뷰어 이미지 검증 성공: 총 ${imgs.length}개 이미지 감지됨 (첫 이미지: ${imgs[0].url || 'src없음'})`;
                else throw new Error('뷰어 내에서 이미지를 검출하지 못했습니다.');
            }
        }
        else if (targetId === 'rule-viewer-exclude') {
            if (!rule.viewer?.exclude) msg = 'ℹ 제외 셀렉터가 비어 있습니다.';
            else {
                const targets = document.querySelectorAll(rule.viewer.exclude);
                msg = `✓ 검증 완료: 총 ${targets.length}개의 제외 대상 요소를 매칭했습니다.`;
            }
        }

        EventBus/* EventBus */.l.respond(EventBus/* EVT */.c.PARSE_VERIFY, _requestId, { ok: true, data: { msg } });
    } catch (err) {
        EventBus/* EventBus */.l.respond(EventBus/* EVT */.c.PARSE_VERIFY, _requestId, { ok: false, error: err.message });
    }
});

// ── Parser Test (FormRuleEditor 🧪 button) ──
EventBus/* EventBus */.l.on(EventBus/* EVT */.c.PARSE_TEST, async ({ _requestId, url, rule, category }) => {
    try {
        const [{ GenericParser }, { extractEpisodeData }] = await Promise.all([
            Promise.resolve(/* import() */).then(__webpack_require__.bind(__webpack_require__, 443)),
            Promise.resolve(/* import() */).then(__webpack_require__.bind(__webpack_require__, 929))
        ]);
        const domain = new URL(url).origin;
        const parser = new GenericParser(domain, rule);
        const result = await extractEpisodeData(document, parser, { site: 'test', category: category || 'Webtoon' }, false);

        const html = `
            <div class="toki-text-success" style="font-weight:800;">성공! (Virtual Match)</div>
            <div>• 제목: <strong>${result.title || '미추출'}</strong></div>
            <div>• 총 에피소드 수: <strong>${result.urls?.length || (result.content ? '1 (Text)' : '0')}개</strong></div>
        `;
        EventBus/* EventBus */.l.respond(EventBus/* EVT */.c.PARSE_TEST, _requestId, { ok: true, data: { html } });
    } catch (e) {
        EventBus/* EventBus */.l.respond(EventBus/* EVT */.c.PARSE_TEST, _requestId, { ok: false, error: e.message });
    }
});

// ── Parser Cache Clear ──
EventBus/* EventBus */.l.on(EventBus/* EVT */.c.RULE_CACHE_CLEAR, () => {
    ParserFactory.clearCache();
});

;// ./src/core/index.js




(async function () {
    'use strict';

    // 🛡️ Iframe 내부 실행 방지 가드 (중복 실행 및 중복 로그 출력 차단)
    if (window.self !== window.top) {
        return;
    }

    // ── 🔒 [초고도 스텔스 섀도 DOM 개방 및 클로킹 엔진] ────────────────
    try {
        const originalAttachShadow = Element.prototype.attachShadow;
        const originalToString = Function.prototype.toString;
        const originalCreateElement = Document.prototype.createElement;

        if (originalAttachShadow) {
            // A. 초스텔스 개방 가로채기 함수 정의
            const customAttachShadow = function attachShadow(init) {
                if (init && init.mode === 'closed') {
                    init.mode = 'open';
                    console.log('[TokiSync] 🔒 닫힌 Shadow DOM -> Open 모드로 은밀 개방 완료');
                }
                const root = originalAttachShadow.apply(this, arguments);
                try {
                    if (!window.__tokisync_shadow_roots) window.__tokisync_shadow_roots = [];
                    if (root && !window.__tokisync_shadow_roots.includes(root)) {
                        window.__tokisync_shadow_roots.push(root);
                    }
                } catch (e) {}
                return root;
            };

            // B. 네이티브 프로토타입 체인 완벽 일치 (hasOwnProperty('toString') 방어)
            Object.setPrototypeOf(customAttachShadow, Function.prototype);
            
            // C. 글로벌 toString() 킹핀 클로킹 (자기 자신 및 가로채기 함수 위장)
            const patchedToString = function toString() {
                if (this === customAttachShadow) {
                    return 'function attachShadow() { [native code] }';
                }
                if (this === patchedToString) {
                    return 'function toString() { [native code] }';
                }
                return originalToString.apply(this, arguments);
            };
            
            Object.setPrototypeOf(patchedToString, Function.prototype);
            Function.prototype.toString = patchedToString;

            // D. 네이티브 디스크립터 완벽 동기화
            Object.defineProperty(Element.prototype, 'attachShadow', {
                value: customAttachShadow,
                writable: true,
                enumerable: true,
                configurable: true
            });

            // E. Iframe 우회 차단 감지 격파 (동적 생성 iframe 프로토타입 오염)
            Document.prototype.createElement = function (tagName) {
                const element = originalCreateElement.apply(this, arguments);
                if (tagName && tagName.toLowerCase() === 'iframe') {
                    // iframe이 생성되어 DOM에 부착되는 시점을 추적하여 동기화 주입
                    const observer = new MutationObserver(() => {
                        try {
                            if (element.contentWindow && element.contentWindow.Element) {
                                const iframeAttach = element.contentWindow.Element.prototype.attachShadow;
                                if (iframeAttach && iframeAttach !== customAttachShadow) {
                                    Object.defineProperty(element.contentWindow.Element.prototype, 'attachShadow', {
                                        value: customAttachShadow,
                                        writable: true,
                                        enumerable: true,
                                        configurable: true
                                    });
                                }
                            }
                        } catch (err) {}
                        observer.disconnect();
                    });
                    observer.observe(document.documentElement, { childList: true, subtree: true });
                }
                return element;
            };
            
            Object.setPrototypeOf(Document.prototype.createElement, Function.prototype);
        }
    } catch (e) {
        console.warn('[TokiSync] 초스텔스 섀도 DOM 엔진 로드 실패:', e.message);
    }
    // ───────────────────────────────────────────────────────────────

    // 1. 모든 console.log 덮어쓰기 제거
    // 2. window.tokiQueue, downloadTokiLogs 등 모든 전역 노출 차단
    // 3. window.fetch, sendBeacon, XHR Proxy 가로채기 전면 비활성화 (스텔스 유지)
    // 4. window.name 및 sessionStorage 워커 각인 흔적 배제

    // window.opener가 존재하고 워커 전용 창 이름(tokisync_*)일 때만 워커로 판별하여 기동 (새 탭 열기 시 오작동 차단)
    if (window.opener && /^tokisync_/i.test(window.name || '')) {
        const startWorker = () => {
            try {
                initWorkerExtractor();
            } catch (e) {
                console.error('[TokiSync:Worker] Worker 초기화 실패:', e);
            }
        };
        if (document.readyState === 'complete') {
            startWorker();
        } else {
            window.addEventListener('load', startWorker);
        }
        return; // 부모 창의 메인 수집 로직 실행 차단 (Early Exit)
    }

    console.log('[TokiSync] 🛡️ 스텔스(Stealth) 순수 무취 실행 모드가 활성화되었습니다.');

    const startMain = async () => {
        setTimeout(async () => {
            try {
                // 핵심 수집 기능만 순수하게 기동
                await main();
            } catch (e) {
                console.error('[TokiSync] Main execution error:', e);
            }
        }, 500); // SPA 사이트 Hydration 대비 버퍼 500ms
    };

    if (document.readyState === 'complete') {
        startMain();
    } else {
        window.addEventListener('load', startMain);
    }
})();
/******/ })()
;