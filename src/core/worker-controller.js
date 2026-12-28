/**
 * tokiSync - Unified Worker Controller
 * Manages single popup lifecycle and IPC routing for sequential download mode.
 */

import { fetchNovelTextViaApi } from './novel-decryptor.js';
import { registerIpcListener, sendToWorker, registerWorkerOrigin, removeWorkerOrigin, validateNonce } from './ipc-broker.js';
import { updateQueueItem, WORKER_STAGE, activeWorkers, getQueue, runSchedulerOnce, getQueuePaused, setQueuePaused, _activeProcessing, TAB_ID, removeSeriesFromQueue } from './queue.js';
import { EventBus, EVT } from './EventBus.js';
import { getConfig, SLEEP_MULTIPLIERS } from './config.js';
import { refreshCacheAfterUpload } from './gas.js';
import { EpubBuilder } from './epub.js';
import { CbzBuilder } from './cbz.js';
import { TxtBuilder } from './txt.js';
import { saveFile } from './utils.js';
import { getMergeSession, storeMergeEpisode, scheduleMergeCheck, installMergeWatcher, updateMergeItemMeta } from './merge-session.js';
import { continueChain } from './chain.js';
import { stripSiteBrand, stripSiteBrandFromFilename, cleanEpisodeTitle, isGenericEpisodeTitle } from './title-clean.js';
import { reportPacingSuccess, reportBlockSignal } from './pacing.js';

// Reference for the single worker popup (used in sequential mode)
let activeWorkerRef = null;

// Security: Current session nonce for single worker mode
let activeWorkerNonce = null;
let activeWorkerId = null;

// 🧠 인메모리 수집 콘텐츠 데이터 캐시 (GM Storage 512KB 용량 초과 및 ArrayBuffer 직렬화 실패 원천 차단)
const extractedDataCache = new Map();

// 대기열 전체 삭제 또는 중단 시 인메모리 캐시 강제 비우기
EventBus.on(EVT.QUEUE_RESET, () => extractedDataCache.clear());
EventBus.on(EVT.QUEUE_STOP_ALL, () => extractedDataCache.clear());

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

// Security: Batch worker nonce tracking (queueId -> nonce)
const batchWorkerNonces = new Map();

/**
 * Close active single worker popup window
 */
export function closeActiveWorker() {
    if (activeWorkerRef && !activeWorkerRef.closed) {
        console.log('[WorkerController] 단일 워커 팝업 세션 수동 폐쇄');
        activeWorkerRef.close();
    }
    // Security: Clean up nonce and origin registration
    if (activeWorkerId) {
        activeWorkers.delete(activeWorkerId);
        removeWorkerOrigin(activeWorkerId, activeWorkerNonce);
        activeWorkerId = null;
    }
    activeWorkerNonce = null;
    activeWorkerRef = null;
}

/**
 * Run a single collection attempt via the Worker Popup
 */
async function fetchMediaViaWorkerSingleAttempt(episodeUrl, targetType = 'novel', config = {}) {
    const timeoutDuration = config.timeout || 45000;

    return new Promise((resolve) => {
        let timeoutId = null;
        let handshakeTimeoutId = null;
        let cleanupIpc = null;
        let livenessInterval = null;
        const queueId = config.queueId || `${location.pathname.split('/')[2] || '0'}_${location.pathname.split('/')[3] || '0'}`;

        const cleanup = () => {
            if (cleanupIpc) { cleanupIpc(); cleanupIpc = null; }
            if (timeoutId) { clearTimeout(timeoutId); timeoutId = null; }
            if (handshakeTimeoutId) { clearTimeout(handshakeTimeoutId); handshakeTimeoutId = null; }
            if (livenessInterval) { clearInterval(livenessInterval); livenessInterval = null; }
        };

        const handleSuccess = async (payload, sourceWindow) => {
            cleanup();

            // Security: Invalidate session nonce after successful completion
            if (activeWorkerId) {
                removeWorkerOrigin(activeWorkerId, activeWorkerNonce);
                activeWorkerId = null;
            }
            activeWorkerNonce = null;

            // 즉각 ACK 응답 전송 (자식이 안전하게 종료하도록 피드백)
            if (sourceWindow && !sourceWindow.closed) {
                try {
                    sendToWorker(sourceWindow, 'IPC_ACK', { queueId });
                } catch (ackErr) {
                    console.warn('[WorkerController] ACK 전송 실패 (무시):', ackErr);
                }
            }

            // WAF Jitter 대기
            const localCfg = getConfig();
            const localMultiplier = SLEEP_MULTIPLIERS[localCfg.sleepMode] || SLEEP_MULTIPLIERS.cautious;
            const jitterDelay = (1500 + Math.random() * 1000) * localMultiplier;
            const delaySec = (jitterDelay / 1000).toFixed(1);
            console.log(`[WorkerController] WAF 지터 대기 (${delaySec}초)...`);
            EventBus.emit(EVT.LOG, {
                msg: `[단일] ⏳ [대기] 다음 화 이동 전 안전 슬립 중... (${delaySec}초)`,
                tag: 'Queue:Single',
                level: 'info'
            });
            await new Promise(r => setTimeout(r, jitterDelay));

            // 데이터와 함께 성공 상태 반환
            resolve({
                success: true,
                content: payload.content || null,
                images: payload.images || null
            });
        };

        let isSingleReadyHandled = false;

        // Register consolidated IPC Listener
        cleanupIpc = registerIpcListener(async (msg) => {
            const { type, payload, sourceEvent } = msg;
            const sourceWindow = sourceEvent?.source || activeWorkerRef;

            // 1. Handshake Ready Received ➡️ Inject Action Instructions (중복 하트비트 3회 반복 유입 차단 가드)
            if (type === 'WORKER_READY') {
                if (isSingleReadyHandled) return;
                isSingleReadyHandled = true;

                if (handshakeTimeoutId) {
                    console.log('[WorkerController] 🎉 단일 워커 핸드셰이킹 성공 (30초 세이프티 해제)');
                    clearTimeout(handshakeTimeoutId);
                    handshakeTimeoutId = null;
                }

                if (activeWorkerRef && !activeWorkerRef.closed) {
                    if (queueId) updateQueueItem(queueId, { lastActivity: Date.now() });
                    const localCfg = getConfig();
                    const localMultiplier = SLEEP_MULTIPLIERS[localCfg.sleepMode] || SLEEP_MULTIPLIERS.cautious;
                    const initialDelay = 3000 * localMultiplier;

                    console.log(`[WorkerController] 📢 READY 수신 ➡️ 안전 대기 기동 (${(initialDelay/1000).toFixed(1)}초)...`);
                    EventBus.emit(EVT.LOG, {
                        msg: `⏳ 새 에피소드 연결 성공 ➡️ 안전 대기 중... (${(initialDelay/1000).toFixed(1)}초)`,
                        tag: 'Queue:Single',
                        level: 'info'
                    });

                    await new Promise(r => setTimeout(r, initialDelay));

                    if (activeWorkerRef && !activeWorkerRef.closed) {
                        console.log(`[WorkerController] 📢 안전 대기 완료 ➡️ 지시 주입 (유형: ${targetType})`);
                        sendToWorker(activeWorkerRef, 'START_EXTRACTION', {
                            queueId: queueId,
                            targetType: targetType,
                            seriesTitle: config.seriesTitle || 'UnknownSeries',
                            rootFolder: config.rootFolder || config.seriesTitle || 'UnknownSeries',
                            episodeTitle: config.episodeTitle || 'UnknownEpisode',
                            episodeNum: config.episodeNum || '0000',
                            folderId: config.folderId || '',
                            destination: config.destination || 'local',
                            novelFormat: config.novelFormat || 'epub',
                            matchedRule: config.matchedRule || {},
                            protocolDomain: config.protocolDomain || window.location.origin,
                            scanSpeedMultiplier: config.scanSpeedMultiplier || 1.0,
                            speedMultiplier: localMultiplier, // 속도 배율 전달
                            localNameTemplate: config.localNameTemplate || "{number:4} - {title}",
                            sessionNonce: activeWorkerNonce // Security: session token for IPC validation
                        }, activeWorkerNonce);
                    }
                }
            }

            // 2. CAPTCHA detected ➡️ Extend timeout to 5 minutes
            if (type === 'CAPTCHA_DETECTED') {
                console.warn('[WorkerController] ⚠️ 캡차/CF 감지 ➡️ 타임아웃 5분으로 확장');
                reportBlockSignal('캡차(보안 확인) 화면 감지');
                if (timeoutId) {
                    clearTimeout(timeoutId);
                    timeoutId = setTimeout(() => {
                        cleanup();
                        console.error('[WorkerController] 캡차 타임아웃 (5분)');
                        closeActiveWorker();
                        resolve({ success: false });
                    }, 300000);
                }
            }

            // 3. Child Progress reporting ➡️ Forward to logger
            if (type === 'WORKER_PROGRESS') {
                const { percent, stage } = payload;
                
                let stageText = '대기 중';
                if (stage === WORKER_STAGE.DOM_READY) stageText = '페이지 로딩';
                else if (stage === WORKER_STAGE.SCROLLING) stageText = '스크롤 스캔';
                else if (stage === WORKER_STAGE.PARSING) stageText = '미디어 파싱';
                else if (stage === WORKER_STAGE.DOWNLOADING) stageText = '다운로드';
                else if (stage === WORKER_STAGE.UPLOADING) stageText = '데이터 전송';
                else if (stage === WORKER_STAGE.COMPLETED) stageText = '완료';

                EventBus.emit(EVT.LOG, {
                    msg: `[${config.episodeTitle || '에피소드'}] -> ${stageText} (${Math.round(percent)}%)`,
                    tag: 'Downloader:Single',
                    level: 'info'
                });
            }

            // 3-1. Child Custom Log reporting ➡️ Forward to logger
            if (type === 'WORKER_LOG') {
                const { msg, level } = payload || {};
                EventBus.emit(EVT.LOG, {
                    msg: msg,
                    tag: 'Worker:Single',
                    level: level || 'info'
                });
            }

            // 4. Task completed successfully via standard postMessage
            if (type === 'TASK_COMPLETED' && payload?.queueId === queueId) {
                console.log('[WorkerController] TASK_COMPLETED 수신완료 (표준 채널)');
                await handleSuccess(payload, sourceWindow);
            }

            // 5. Task completed with GM Storage Fallback (크로스도메인 2중 폴백)
            if (type === 'TASK_COMPLETED_FALLBACK' && payload?.queueId === queueId) {
                console.log('[WorkerController] TASK_COMPLETED_FALLBACK 수신완료 (GM Storage 채널)');
                const key = `tokisync_fallback_${queueId}`;
                const rawPayload = GM_getValue(key);
                if (rawPayload) {
                    GM_deleteValue(key); // 즉각 파기
                    await handleSuccess(rawPayload, sourceWindow);
                } else {
                    console.error('[WorkerController] GM Storage 폴백 데이터를 읽지 못했습니다.');
                    cleanup();
                    resolve({ success: false });
                }
            }

            // 6. Task failed with error
            if (type === 'TASK_FAILED' && payload?.queueId === queueId) {
                cleanup();
                console.error(`[WorkerController] 자식 워커가 에러를 보고함: ${payload.errorMsg}`);
                resolve({ success: false, errorMsg: payload.errorMsg });
            }
        }, `single_attempt_${queueId}`);

        // Liveness Guard
        livenessInterval = setInterval(() => {
            if (activeWorkerRef && activeWorkerRef.closed) {
                console.warn('[WorkerController] ⚠️ 단일 워커 팝업 수동 종료 감지 (즉시 예외 복구)');
                cleanup();
                closeActiveWorker();
                resolve({ success: false });
            }
        }, 1000);

        // 30s Handshake Safety
        handshakeTimeoutId = setTimeout(() => {
            cleanup();
            console.error('[WorkerController] ⚠️ 30초 핸드셰이킹 타임아웃 (리다이렉션 차단 의심)');
            closeActiveWorker();
            resolve({ success: false });
        }, 30000);

        // General Timeout
        timeoutId = setTimeout(() => {
            cleanup();
            console.error(`[WorkerController] 수집 타임아웃 (${timeoutDuration / 1000}초)`);
            closeActiveWorker();
            resolve({ success: false });
        }, timeoutDuration);

        // Start clean single worker Popup window
        try {
            closeActiveWorker();
            console.log('[WorkerController] 신규 단일 워커 팝업 기동:', episodeUrl);
            const singleWorkerName = `tokisync_single_${queueId}`.replace(/[^a-zA-Z0-9_]/g, '');
            activeWorkerRef = window.open(
                episodeUrl,
                singleWorkerName,
                'width=400,height=600,left=0,top=0,noopener=false,scrollbars=yes,resizable=yes'
            );
            if (!activeWorkerRef) {
                throw new Error('브라우저 팝업 차단이 감지되었습니다.');
            }
            // Security: Register worker origin and generate session nonce
            activeWorkerId = queueId;
            activeWorkers.set(activeWorkerId, activeWorkerRef);
            activeWorkerNonce = registerWorkerOrigin(activeWorkerId, 'null'); // about:blank popups have origin="null"
            console.log(`[WorkerController] 보안 세션 논스 생성 완료 (ID: ${activeWorkerId})`);
        } catch (err) {
            cleanup();
            console.error('[WorkerController] 워커 팝업 기동 실패:', err);
            closeActiveWorker();
            alert(`[TokiSync 팝업 차단 알림]\n\n브라우저 주소창 우측에서 [팝업 및 리다이렉트 항상 허용]으로 설정해 주셔야 합니다.\n(오류: ${err.message})`);
            resolve({ success: false });
        }
    });
}

/**
 * Manage retries for worker popup collection
 */
async function fetchMediaViaWorker(episodeUrl, targetType = 'novel', config = {}) {
    const MAX_RETRIES = 3;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        console.log(`[WorkerController] 🚀 수집 시도 (${attempt}/${MAX_RETRIES}) — URL: ${episodeUrl}`);

        if (attempt > 1) {
            console.warn('[WorkerController] ⚠️ 이전 시도 실패 — 워커 세션 재설정');
            closeActiveWorker();
            await new Promise(r => setTimeout(r, 1500));
        }

        try {
            const result = await fetchMediaViaWorkerSingleAttempt(episodeUrl, targetType, config);
            if (result.success) {
                console.log(`[WorkerController] 🎉 수집 성공 (${attempt}/${MAX_RETRIES})`);
                return result; // 리턴된 데이터 세트 반환 ({ success: true, content, images })
            }
            console.warn(`[WorkerController] ⚠️ 수집 실패 (${attempt}/${MAX_RETRIES}) — 작업 불완성`);
        } catch (err) {
            console.error(`[WorkerController] ❌ 수집 예외 (${attempt}/${MAX_RETRIES}):`, err);
        }
    }

    console.error(`[WorkerController] 🛑 총 ${MAX_RETRIES}회 전부 실패 — URL: ${episodeUrl}`);
    return { success: false };
}

// =============================================================
// 공개 진입점 (Gateway) — downloader.js 전용
// =============================================================

/**
 * 소설 본문 수집 (Plan B: 자립형 팝업 ➡️ Plan C: API 복호화 폴백)
 */
export async function fetchNovelText(episodeUrl, config = {}) {
    console.log('[WorkerController] 소설 수집 개시 (1차 팝업 추출 시도)');
    const firstTry = await fetchMediaViaWorkerSingleAttempt(episodeUrl, 'novel', config);
    if (firstTry.success && firstTry.content) {
        return firstTry.content;
    }

    // 1차 팝업 실패 시 즉시 Plan C(API 복호화) 폴백을 먼저 시도하여 불필요한 3회 팝업 새로고침 방지
    if (config.decryptApi || config.endpoint) {
        console.log('[WorkerController] 1차 팝업 미응답 ➡️ Plan C(API 직접 복호화) 즉시 시도');
        const apiContent = await fetchNovelTextViaApi(episodeUrl, config.decryptApi || config);
        if (apiContent && apiContent.trim().length >= 50) {
            closeActiveWorker();
            return apiContent;
        }
    }

    // API 폴백도 없거나 실패한 경우에만 1회 추가 팝업 재시도
    closeActiveWorker();
    await new Promise(r => setTimeout(r, 1000));
    const retryResult = await fetchMediaViaWorkerSingleAttempt(episodeUrl, 'novel', config);
    if (retryResult.success && retryResult.content) {
        return retryResult.content;
    }

    return null;
}

/**
 * 만화/웹툰 이미지 수집 (Plan B: 자립형 팝업)
 */
export async function fetchComicImages(episodeUrl, config = {}) {
    console.log('[WorkerController] 만화 이미지 수집 개시 (Plan B — 자립형 팝업)');
    const result = await fetchMediaViaWorker(episodeUrl, 'comic', config);
    if (result.success && result.images) {
        return result.images; // 추출된 이미지 어레이 반환 [{ url, data: ArrayBuffer, ext, isMissing }, ...]
    }
    return null;
}

/**
 * 🚦 배치/드라이브 전용 자율 분산형 멀티 워커 제어 엔진 (v1.21.0)
 * 여러 개의 자식 팝업 창으로부터 오는 IPC 이벤트를 독립적으로 라우팅하여 멀티태스킹 수행
 */
export function initBatchWorkerController() {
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
        if (getQueuePaused()) {
            return;
        }

        const queue = getQueue();
        const now = Date.now();

        // 1. 60초(업로드 중인 경우 5분) 이상 무반응인 현재 탭 배치 워커 강제 타임아웃 회수
        queue.forEach(item => {
            if (item.isSingleVolume || (item.ownerTabId && item.ownerTabId !== TAB_ID)) return;
            const lastActive = item.lastActivity || item.startedAt;
            if (item.status === 'processing' && lastActive) {
                const isUploading = (item.stage === WORKER_STAGE.UPLOADING);
                const limit = isUploading ? 300000 : 60000;
                
                if (now - lastActive > limit) {
                    const limitSec = limit / 1000;
                    console.warn(`[WorkerController] ⚠️ [배치] ${limitSec}초 타임아웃 감지: ${item.id} (${item.episodeTitle}), Stage: ${item.stage}`);
                    const popupRef = activeWorkers.get(item.id);
                    try {
                        const actualRef = popupRef && (popupRef.ref || popupRef);
                        if (actualRef && !actualRef.closed) {
                            actualRef.close();
                        }
                    } catch (e) {}
                    activeWorkers.delete(item.id);
                    batchClosedCounts.delete(item.id);
                    // Security: Invalidate timed-out worker nonce
                    const timedOutNonce = batchWorkerNonces.get(item.id);
                    if (timedOutNonce) {
                        removeWorkerOrigin(item.id, timedOutNonce);
                        batchWorkerNonces.delete(item.id);
                    }

                    const nextRetry = (item.retryCount || 0) + 1;
                    updateQueueItem(item.id, {
                        status: nextRetry >= 3 ? 'failed' : 'pending',
                        retryCount: nextRetry,
                        errorMsg: `에피소드 ${isUploading ? '업로드' : '수집'} 처리 시간이 ${limitSec}초를 초과하여 타임아웃되었습니다.`
                    });

                    EventBus.emit(EVT.LOG, {
                        msg: `❌ [배치 타임아웃] [${item.episodeTitle}] ${isUploading ? '업로드' : '수집'} 시간 초과(${limitSec}초). 복구를 단행합니다.`,
                        tag: 'Queue',
                        level: 'error'
                    });
                    runSchedulerOnce();
                }
            }
        });

        // 1-0. [v1.27.0] 캡차 화면이 60초 넘게 남아 있으면 대기열 일시 정지 + 알림 (수집 창은 유지)
        const stuckCaptcha = queue.find(item => item.status === 'processing' && item.ownerTabId === TAB_ID
            && item.captchaSince && now - item.captchaSince > 60000 && (item.progressPercent || 0) < 10);
        if (stuckCaptcha) {
            updateQueueItem(stuckCaptcha.id, { captchaSince: 0, lastActivity: now });
            setQueuePaused(true);
            EventBus.emit(EVT.NOTIFY_ERROR, { msg: `사이트가 보안 확인(캡차)을 요구하고 있어 다운로드를 일시 정지했습니다. (${stuckCaptcha.episodeTitle})\n\n1) 열려 있는 수집 창에서 보안 확인을 마치세요.\n2) 대시보드에서 "재개"를 누르면 그 창에서 이어서 받습니다.` });
            return;
        }

        // 1-1. [v1.27.0] 수집 창이 열렸지만 연결(핸드셰이크)이 25초 넘게 진전이 없으면 1회 안내
        queue.forEach(item => {
            if (item.status !== 'processing' || item.ownerTabId !== TAB_ID) return;
            if (item.stage !== WORKER_STAGE.INIT || (item.progressPercent || 0) > 0) return;
            const started = item.startedAt || item.lastActivity;
            if (!started || now - started < 25000) return;
            const flag = `tokisync_stall_notice_${item.id}_${started}`;
            if (stallNoticeShown.has(flag)) return;
            stallNoticeShown.add(flag);
            EventBus.emit(EVT.LOG, {
                msg: `⚠️ [${item.episodeTitle}] 수집 창이 열렸지만 25초째 연결 신호가 없습니다. 수집 창에 캡차·오류 페이지가 떠 있는지, 팝업이 다른 사이트로 넘어갔는지 확인해 주세요.`,
                tag: 'Queue',
                level: 'warn'
            });
        });

        // 2. 수동 종료 감시
        for (const [id, popupRef] of activeWorkers.entries()) {
            const actualRef = popupRef && (popupRef.ref || popupRef);
            if (actualRef && actualRef.closed) {
                const closedCount = (batchClosedCounts.get(id) || 0) + 1;
                batchClosedCounts.set(id, closedCount);

                if (closedCount >= 5) {
                    console.warn(`[WorkerController] ⚠️ [배치] 자식 팝업 수동 종료 확정: ${id}`);
                    activeWorkers.delete(id);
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
                        if (item.stage === WORKER_STAGE.UPLOADING || item.stage === WORKER_STAGE.COMPLETED) {
                            activeWorkers.delete(id);
                            batchClosedCounts.delete(id);
                            return;
                        }

                        const nextRetry = (item.retryCount || 0) + 1;
                        updateQueueItem(id, {
                            status: nextRetry >= 3 ? 'failed' : 'pending',
                            retryCount: nextRetry,
                            errorMsg: '자식 팝업 창이 비정상적으로 강제 종료되었습니다.'
                        });
                        EventBus.emit(EVT.LOG, {
                            msg: `❌ [배치 수동종료] [${item.episodeTitle}] 자식 팝업이 종료되어 복구를 단행합니다.`,
                            tag: 'Queue',
                            level: 'error'
                        });
                        runSchedulerOnce();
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
        const queue = getQueue();
        const item = queue.find(i => i.id === matchedId);

        if (!item) {
            console.error(`[WorkerController] 대기열에서 매칭되는 아이템을 찾을 수 없습니다: ${matchedId}`);
            return;
        }

        const ackPayload = { queueId: matchedId };

        // [v1.27.0] 순차 연속 받기: 실제 페이지에서 읽은 회차 제목으로 보정하고, 다음화를 먼저 등록한 뒤
        //           가능하면 같은 수집 창에서 "다음화"로 넘어가 이어 받습니다(창을 닫았다 여는 대신).
        let reuseNext = null;
        if (item.chainId) {
            const pageTitle = stripSiteBrand((payload.pageEpisodeTitle || '').trim());
            if (pageTitle && pageTitle !== 'UnknownEpisode' && !isGenericEpisodeTitle(pageTitle, item.title)) {
                item.episodeTitle = pageTitle;
                updateQueueItem(matchedId, { episodeTitle: pageTitle });
                if (item.mergeSessionId) updateMergeItemMeta(item.mergeSessionId, matchedId, { title: pageTitle });
            }
            try {
                reuseNext = continueChain(item, payload, { canReuseWindow: !!(sourceWindow && !sourceWindow.closed) });
            } catch (chainErr) {
                console.warn('[WorkerController] 연속 받기 다음화 등록 실패:', chainErr);
            }
            if (reuseNext) {
                activeWorkers.set(reuseNext.id, sourceWindow);
                ackPayload.nextUrl = reuseNext.url;
                ackPayload.nextGapMs = reuseNext.gapMs;
                EventBus.emit(EVT.LOG, {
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
        _activeProcessing.add(matchedId);
        activeWorkers.delete(matchedId);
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
        updateQueueItem(matchedId, {
            stage: WORKER_STAGE.UPLOADING,
            progressPercent: 95
        });
        EventBus.emit(EVT.UPDATE_PROGRESS);

        EventBus.emit(EVT.LOG, {
            msg: `📦 [${item.episodeTitle}] 업로드 파일(CBZ/EPUB) 압축 조립 준비 중...`,
            tag: 'Downloader:Batch',
            level: 'info'
        });

        try {
            const { category, destination, novelFormat, episodeNum, rootFolder, title, matchedRule, localNameTemplate } = item;
            // [v1.27.0] 목차·파일명에 쓸 회차 제목: 사이트 이름 제거 + "웹툰 미리보기"처럼 실제 제목이 아니면 "○화"
            const episodeTitle = cleanEpisodeTitle(item.episodeTitle, episodeNum, title);
            const isNovel = (category === 'Novel' || category === 'novel');
            const siteName = matchedRule?.name || "TokiSync Parser";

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
                    title: episodeTitle,
                    num: episodeNum
                });
                EventBus.emit(EVT.LOG, {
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
                    builder.addChapter(episodeTitle, finalContent.trim());

                    EventBus.emit(EVT.LOG, {
                        msg: `🔨 [${episodeTitle}] ${novelFormat.toUpperCase()} 압축 조립 중... (${(finalContent.length / 1024).toFixed(0)}KB)`,
                        level: 'info',
                        tag: 'Builder'
                    });

                    const innerZip = await builder.build({
                        series: title || rootFolder,
                        title: episodeTitle,
                        number: episodeNum,
                        writer: stripSiteBrand(item.seriesMetadata?.author || ''), // [v1.27.0] 저자란에 사이트/규칙 이름 대신 작가명(없으면 빈칸)
                        author: stripSiteBrand(item.seriesMetadata?.author || '') || undefined
                    });
                    blob = await innerZip.generateAsync({ type: "blob" });
                } else {
                    if (!finalImages || !Array.isArray(finalImages)) {
                        throw new Error("수집된 만화 이미지 데이터가 없습니다.");
                    }
                    const builder = new CbzBuilder();
                    const resolvedImages = finalImages.map(img => {
                        const mimeType = img.ext?.includes('png') ? 'image/png' : (img.ext?.includes('webp') ? 'image/webp' : 'image/jpeg');
                        return {
                            url: img.url,
                            blob: img.data ? new Blob([img.data], { type: mimeType }) : new Blob([]),
                            ext: img.ext || '.jpg',
                            isMissing: !!img.isMissing
                        };
                    });
                    builder.addChapter(episodeTitle, resolvedImages);

                    EventBus.emit(EVT.LOG, {
                        msg: `🔨 [${episodeTitle}] CBZ 압축 중... (이미지 ${resolvedImages.length}개)`,
                        level: 'info',
                        tag: 'Builder'
                    });

                    const innerZip = await builder.build({
                        series: title || rootFolder,
                        title: episodeTitle,
                        number: episodeNum,
                        writer: stripSiteBrand(item.seriesMetadata?.author || ''), // [v1.27.0] 저자란에 사이트/규칙 이름 대신 작가명(없으면 빈칸)
                        author: stripSiteBrand(item.seriesMetadata?.author || '') || undefined
                    });
                    blob = await innerZip.generateAsync({ type: "blob" });
                }

                // 3. 파일 이름 및 폴더명 결정 (destination 기반 분기)
                let fullFilename = "";
                let targetFolderName = rootFolder;

                if (destination === 'drive_kavita') {
                    const cleanSeries = rootFolder.replace(/^\[[^\]]+\]\s*/, '');
                    targetFolderName = cleanSeries;

                    // Kavita 표준 스캐너 100% 매칭 규격: {cleanSeries} - c{paddedNum} (3자리 패딩)
                    const paddedNum = (episodeNum || '').toString().padStart(3, '0');
                    fullFilename = `${cleanSeries} - c${paddedNum}`;
                } else if (destination === 'drive') {
                    // drive (레거시): 기존 명명법 강제 적용
                    const legacyPaddedNum = (episodeNum || '').toString().padStart(4, '0');
                    fullFilename = `${rootFolder} ${legacyPaddedNum}화`;
                } else {
                    // local / native: 사용자 설정 localNameTemplate 동적 파싱 적용 + 작품명(문서 이름) 자동 포함 보장
                    const template = getConfig().localNameTemplate || "{number:4} - {title}";
                    const rawSeriesCandidate = item.seriesMetadata?.originalSeriesTitle || title || rootFolder || '';
                    const cleanSeries = stripSiteBrand(rawSeriesCandidate.replace(/^\[[^\]]+\]\s*/, '').replace(/^Unknown\s*Series$/i, '').trim());
                    const rawEpTitle = stripSiteBrand((episodeTitle || '').trim()) || (episodeTitle || '').trim();
                    const hasSeriesInTitle = !cleanSeries || rawEpTitle.includes(cleanSeries);
                    const effectiveEpTitle = (!template.includes('{series}') && !hasSeriesInTitle)
                        ? `${cleanSeries} ${rawEpTitle}`.trim()
                        : rawEpTitle;

                    fullFilename = template
                        .replace(/\{number:(\d)\}/g, (_, p) => (episodeNum || '').toString().padStart(parseInt(p, 10), '0'))
                        .replace(/\{number\}/g, (episodeNum || '').toString().padStart(4, '0'))
                        .replace(/\{rawNumber\}/g, (episodeNum || '').toString())
                        .replace(/\{series\}/g, cleanSeries)
                        .replace(/\{title\}/g, effectiveEpTitle);

                    if (cleanSeries && !fullFilename.includes(cleanSeries)) {
                        fullFilename = `${cleanSeries} - ${fullFilename}`.trim();
                    }
                }

                // [v1.27.0] 최종 파일명에서도 사이트 이름 제거 (템플릿·이전 데이터에 섞여 들어온 경우 대비)
                fullFilename = stripSiteBrandFromFilename(fullFilename) || fullFilename;
                console.log(`[WorkerController] [배치 저장] 파일 조립 완료 (정책: ${destination}). 전송 시작: ${fullFilename}.${extension}`);
            
                const isLocal = (destination === 'local' || destination === 'native');
                EventBus.emit(EVT.LOG, {
                    msg: mergeSession
                        ? `🗃️ [${episodeTitle}] 합본용 보관 중... (${(blob.size / 1024 / 1024).toFixed(1)} MB)`
                        : isLocal
                        ? `💾 [${episodeTitle}] 로컬 파일 저장 개시... (${(blob.size / 1024 / 1024).toFixed(1)} MB)`
                        : `🚀 [${episodeTitle}] 구글 드라이브 업로드 전송 시작... (${(blob.size / 1024 / 1024).toFixed(1)} MB)`,
                    tag: 'Downloader:Batch',
                    level: 'info'
                });

                // saveFile은 'local'/'native'/'drive' 3개 타입만 처리하므로 drive_kavita는 'drive'로 변환 전달
                const saveType = (destination === 'drive_kavita') ? 'drive' : destination;

                // [H8] 업로드 중 lastActivity keepalive — 30초마다 갱신하여 300초 타임아웃 오발사 방지
                const keepalive = setInterval(() => {
                    updateQueueItem(matchedId, { lastActivity: Date.now() });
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
                        await saveFile(blob, fullFilename, saveType, extension, {
                            folderId: item.folderId,
                            folderName: targetFolderName,
                            category: category,
                            destination: destination
                        });
                    }
                } finally {
                    clearInterval(keepalive);
                }
            }

            // 4. 업로드 완료 후 최종 성공 전이 및 캐시 삭제
            updateQueueItem(matchedId, {
                status: 'completed',
                progressPercent: 100,
                stage: WORKER_STAGE.COMPLETED
            });
            extractedDataCache.delete(matchedId); // 인메모리 캐시 클린업
            _activeProcessing.delete(matchedId);
            console.log(`[WorkerController] 🎉 [배치] 업로드 및 완료 처리 성공 (ID: ${matchedId})`);
            if (item.mergeSessionId) scheduleMergeCheck();
            try { reportPacingSuccess(); } catch (e) {}

        } catch (uploadErr) {
            _activeProcessing.delete(matchedId);
            console.error(`[WorkerController] ❌ [배치] 업로드 처리 중 예외 발생:`, uploadErr);
            
            // [v1.21.8] 사용자의 정지 클릭으로 이미 failed로 빠졌는지 확인
            const freshQueue = getQueue();
            const freshItem = freshQueue.find(i => i.id === matchedId);
            const isStopped = freshItem && freshItem.status === 'failed' && freshItem.errorMsg?.includes('중단');

            const nextRetry = (item.retryCount || 0) + 1;
            const finalStatus = (isStopped || nextRetry >= 3) ? 'failed' : 'pending';
            updateQueueItem(matchedId, {
                status: finalStatus,
                retryCount: nextRetry,
                errorMsg: isStopped ? '사용자에 의해 수집이 강제로 중단되었습니다.' : (uploadErr.message || '파일 빌드 및 업로드 실패')
            });
            extractedDataCache.delete(matchedId); // 실패 또는 재시도 전이 시 캐시 클린업


            EventBus.emit(EVT.LOG, {
                msg: `❌ [배치 업로드 실패] [${item.episodeTitle}] ${uploadErr.message || '오류 발생'} (시도: ${nextRetry}/3)`,
                tag: 'Queue',
                level: 'error'
            });
        }

        const popupRef = activeWorkers.get(matchedId);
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
                activeWorkers.delete(matchedId);
            }, 3000);
        }

        EventBus.emit(EVT.UPDATE_PROGRESS);

        // 작품 단위 완료 시 드라이브 캐시 최종 갱신 및 대기열 자동 청소
        const currentQueue = getQueue();
        const completedItem = currentQueue.find(i => i.id === matchedId) || item;
        const seriesName = completedItem?.title;
        const hasSeriesActive = seriesName
            ? currentQueue.some(i => i.title === seriesName && (i.status === 'pending' || i.status === 'processing'))
            : currentQueue.some(i => i.status === 'pending' || i.status === 'processing');

        if (!hasSeriesActive && completedItem) {
            if (completedItem.destination === 'drive' || completedItem.destination === 'drive_kavita') {
                const cleanFolder = (completedItem.rootFolder || '').replace(/^\[[^\]]+\]\s*/, '');
                const targetFolder = completedItem.destination === 'drive_kavita' ? cleanFolder : completedItem.rootFolder;
                console.log(`[WorkerController] ☁️ [${seriesName}] 수집 완료 -> 드라이브 캐시 갱신 시작: ${targetFolder}`);
                refreshCacheAfterUpload(
                    targetFolder,
                    completedItem.category,
                    completedItem.seriesMetadata || {}
                ).catch(e =>
                    console.warn(`[WorkerController] 캐시 갱신 실패: ${e.message}`)
                );
            }
            const hasSeriesFailed = currentQueue.some(i => i.title === seriesName && i.status === 'failed');
            if (seriesName && !hasSeriesFailed) {
                removeSeriesFromQueue(seriesName);
                EventBus.emit(EVT.UPDATE_PROGRESS);
            }
        }

        // 다음 릴레이 스케줄 기동
        runSchedulerOnce();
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

            for (const [id, popupRef] of activeWorkers.entries()) {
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
                const queue = getQueue();
                let matchedItem = queue.find(item => 
                    (item.status === 'pending' || item.status === 'processing') && 
                    normalizeUrl(item.episodeUrl) === normTarget
                );
                // 활성 창이 1개뿐일 때의 대체 매칭: 수집 창이 아닌 창(대시보드·about:blank 등)을 잘못 연결하지 않도록
                // 보낸 창 주소가 http(s)이고, 같은 사이트 계열이며, 기존 창 참조가 닫혔거나 일치하지 않을 때만 허용
                if (!matchedItem && activeWorkers.size === 1 && /^https?:/i.test(targetUrl)) {
                    const [onlyActiveId] = activeWorkers.keys();
                    const candidate = queue.find(item => item.id === onlyActiveId && item.status === 'processing');
                    const fam = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, '').replace(/\d+/g, ''); } catch (_) { return ''; } };
                    if (candidate && fam(candidate.episodeUrl) && fam(candidate.episodeUrl) === fam(targetUrl)) {
                        matchedItem = candidate;
                    }
                }
                if (matchedItem) {
                    matchedId = matchedItem.id;
                    activeWorkers.set(matchedId, sourceEvent.source);
                    console.log(`[WorkerController] ♻️ URL 매칭 성공 ➡️ Window 참조 복원 갱신 (ID: ${matchedId})`);
                }
            }

            if (matchedId) {
                if (!batchWorkerNonces.has(matchedId)) {
                    const batchNonce = registerWorkerOrigin(matchedId, 'null');
                    batchWorkerNonces.set(matchedId, batchNonce);
                }
                const queue = getQueue();
                const item = queue.find(i => i.id === matchedId);
                
                if (item) {
                    // 🛡️ 안전 대기 중 동일 에피소드의 READY 중복 처리 방어 가드
                    if (readyWaiting.has(matchedId)) {
                        console.log(`[WorkerController] [배치] ID: ${matchedId} 는 이미 안전 대기 중입니다. 중복 READY 유입 차단.`);
                        return;
                    }
                    readyWaiting.add(matchedId);
                    updateQueueItem(matchedId, { lastActivity: Date.now() });

                    const config = getConfig();
                    const multiplier = SLEEP_MULTIPLIERS[config.sleepMode] || SLEEP_MULTIPLIERS.cautious;
                    const initialDelay = 3000 * multiplier;
                    
                    console.log(`[WorkerController] 📢 [배치] READY 수신 (ID: ${matchedId}) ➡️ 안전 대기 기동 (${(initialDelay/1000).toFixed(1)}초)...`);
                    EventBus.emit(EVT.LOG, {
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
                    const freshQueue = getQueue();
                    const freshItem = freshQueue.find(i => i.id === matchedId);
                    if (!freshItem || freshItem.status !== 'processing' || getQueuePaused()) {
                        console.log('[WorkerController] ⏹️ 첫 통신 대기 후 중단/일시정지 감지 -> 주입 취소');
                        // [v1.27.0] 수집 창이 열린 채 멈춘 이유를 사용자에게 1회 안내
                        const reason = getQueuePaused()
                            ? '대기열이 일시 정지 상태입니다. 대시보드에서 "재개"를 누르면 이 창에서 이어서 받습니다.'
                            : `이 회차의 상태가 '${freshItem ? freshItem.status : '삭제됨'}'이라 수집을 시작하지 않았습니다.`;
                        if (!readyNoticeShown.has(matchedId)) {
                            readyNoticeShown.add(matchedId);
                            EventBus.emit(EVT.LOG, { msg: `⏸️ [${item.episodeTitle}] ${reason}`, tag: 'Queue', level: 'warn' });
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
                        folderId: item.folderId || '',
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
                    EventBus.emit(EVT.LOG, {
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
                for (const [id, popupRef] of activeWorkers.entries()) {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef === sourceEvent.source) { matchedId = id; break; }
                }
            }

            if (matchedId) {
                console.warn(`[WorkerController] ⚠️ [배치] WAF 캡차 차단막 감지 (ID: ${matchedId})`);
                // [v1.27.0] 다른 수집 창이 계속 요청하지 않도록 대기열 전체 쿨다운 + 일시 정지
                //           (수집 창은 닫지 않음: 사용자가 그 창에서 보안 확인을 마친 뒤 "재개"를 누르면 같은 창에서 이어 받음)
                reportBlockSignal('캡차(보안 확인) 화면 감지');
                // 클라우드플레어 "잠시만 기다리세요" 화면은 대부분 몇 초 안에 자동 통과되므로 바로 멈추지 않고,
                // 60초가 지나도 남아 있으면 배치 감시 루프에서 일시 정지 + 알림 (captchaSince 기록)
                const queue = getQueue();
                const item = queue.find(i => i.id === matchedId);
                if (item) {
                    if (!item.captchaSince) updateQueueItem(matchedId, { captchaSince: Date.now(), captchaSeen: true });
                    // [Liveness Guard 오작동 방지] 단일 모드는 캡차 감지 시 타임아웃을 5분으로
                    // 연장하지만, 배치 모드는 이 신호를 받고도 lastActivity를 갱신하지 않아
                    // 60초 타임아웃 감시에 그대로 걸려 캡차 해제를 기다리는 정상 회차까지
                    // 강제로 닫히고 재시도(팝업 재오픈)되는 문제가 있었다.
                    updateQueueItem(matchedId, { lastActivity: Date.now() });
                    EventBus.emit(EVT.LOG, {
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
            EventBus.emit(EVT.LOG, {
                msg: msg,
                tag: 'Worker:Batch',
                level: level || 'info'
            });

            // [H8] Liveness Jitter 방어: 로그 수신 시 수집 시간(lastActivity)을 갱신하여 60초 배치 타임아웃 오작동 차단
            let matchedId = queueId;
            if (!matchedId) {
                for (const [id, popupRef] of activeWorkers.entries()) {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef === sourceEvent.source) { matchedId = id; break; }
                }
            }
            if (matchedId) {
                updateQueueItem(matchedId, { lastActivity: Date.now() });
            }
        }

        // 3. WORKER_PROGRESS: 자식 워커 실시간 진행률 UI 반영
        if (type === 'WORKER_PROGRESS' && payload && payload.queueId && (payload.percent || 0) >= 10) {
            const pItem = getQueue().find(i => i.id === payload.queueId);
            if (pItem && pItem.captchaSince) updateQueueItem(payload.queueId, { captchaSince: 0 });
        }
        if (type === 'WORKER_PROGRESS') {
            const { percent, stage, queueId } = payload || {};
            let matchedId = queueId;

            if (!matchedId) {
                for (const [id, popupRef] of activeWorkers.entries()) {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef === sourceEvent.source) { matchedId = id; break; }
                }
            }

            if (matchedId) {
                const queue = getQueue();
                const item = queue.find(i => i.id === matchedId);
                if (item) {
                    // 진행률 업데이트 시에도 lastActivity를 현재 시간으로 강제 명시하여 타임아웃을 유예
                    updateQueueItem(matchedId, { progressPercent: percent, stage: stage, lastActivity: Date.now() });
                    
                    let stageText = '대기 중';
                    if (stage === WORKER_STAGE.DOM_READY) stageText = '페이지 로딩';
                    else if (stage === WORKER_STAGE.SCROLLING) stageText = '스크롤 스캔';
                    else if (stage === WORKER_STAGE.PARSING) stageText = '미디어 파싱';
                    else if (stage === WORKER_STAGE.DOWNLOADING) stageText = '다운로드';
                    else if (stage === WORKER_STAGE.UPLOADING) stageText = '데이터 전송';
                    else if (stage === WORKER_STAGE.COMPLETED) stageText = '완료';

                    EventBus.emit(EVT.LOG, {
                        msg: `[${item.episodeTitle}] -> ${stageText} (${Math.round(percent)}%)`,
                        tag: 'Downloader:Batch',
                        level: 'info'
                    });
                    EventBus.emit(EVT.UPDATE_PROGRESS);
                }
            }
        }

        // 4. TASK_COMPLETED: 표준 postMessage 방식 수집 완료
        if (type === 'TASK_COMPLETED') {
            const { queueId } = payload || {};
            let matchedId = queueId;

            if (!matchedId) {
                for (const [id, popupRef] of activeWorkers.entries()) {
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
                for (const [id, popupRef] of activeWorkers.entries()) {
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
                for (const [id, popupRef] of activeWorkers.entries()) {
                    const actualRef = popupRef.ref || popupRef;
                    if (actualRef === sourceEvent.source) { matchedId = id; break; }
                }
            }

            if (matchedId) {
                console.error(`[WorkerController] ❌ [배치] 수집 실패 (ID: ${matchedId}): ${errorMsg}`);
                
                const popupRef = activeWorkers.get(matchedId);
                if (popupRef) {
                    const actualRef = popupRef.ref || popupRef;
                    try {
                        if (actualRef && !actualRef.closed) {
                            actualRef.close();
                        }
                    } catch (e) {}
                    activeWorkers.delete(matchedId);
                    // Security: Invalidate failed worker nonce
                    const failedNonce = batchWorkerNonces.get(matchedId);
                    if (failedNonce) {
                        removeWorkerOrigin(matchedId, failedNonce);
                        batchWorkerNonces.delete(matchedId);
                    }
                }

                const queue = getQueue();
                const item = queue.find(i => i.id === matchedId);
                if (item) {
                    // [v1.21.8] 사용자의 정지 클릭으로 이미 failed로 빠졌는지 확인
                    const isStopped = item.status === 'failed' && item.errorMsg?.includes('중단');
                    const nextRetry = (item.retryCount || 0) + 1;
                    updateQueueItem(matchedId, {
                        status: (isStopped || nextRetry >= 3) ? 'failed' : 'pending',
                        retryCount: nextRetry,
                        errorMsg: isStopped ? '사용자에 의해 수집이 강제로 중단되었습니다.' : (errorMsg || '자식 워커가 에러를 보고함')
                    });
                    EventBus.emit(EVT.UPDATE_PROGRESS);
                }

                // 배치 최종 실패 마감 시 처리
                const currentQueue = getQueue();
                const hasActive = currentQueue.some(i => i.status === 'pending' || i.status === 'processing');
                if (!hasActive) {
                    const failedItem = currentQueue.find(i => i.id === matchedId);
                    if (failedItem && (failedItem.destination === 'drive' || failedItem.destination === 'drive_kavita')) {
                        const cleanFolder = failedItem.rootFolder.replace(/^\[[^\]]+\]\s*/, '');
                        const targetFolder = failedItem.destination === 'drive_kavita' ? cleanFolder : failedItem.rootFolder;
                        console.log(`[WorkerController] ☁️ 전 대기열 수집 종료(실패 포함) -> 드라이브 캐시 갱신 시작: ${targetFolder}`);
                        refreshCacheAfterUpload(
                            targetFolder,
                            failedItem.category,
                            failedItem.seriesMetadata || {}
                        ).catch(e =>
                            console.warn(`[WorkerController] 캐시 갱신 실패: ${e.message}`)
                        );
                    }
                }

                runSchedulerOnce();
            }
        }
    }, {
        listenerId: 'batch_controller',
        // [v1.27.0] 도메인이 바뀐 수집 창도 "내가 연 창"이면 신뢰 (이어받기 시 핸드셰이크 차단 방지)
        trustSource: (src) => {
            for (const ref of activeWorkers.values()) {
                if ((ref && (ref.ref || ref)) === src) return true;
            }
            return false;
        }
    });
}
