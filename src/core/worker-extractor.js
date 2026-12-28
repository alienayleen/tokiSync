/**
 * tokiSync - Self-contained Worker Extractor
 * Executes extraction and forwards raw content back to the parent controller.
 */

import { sleep, waitForContent, scrollToLoad, fetchBlobWithXHR, blobToArrayBuffer, deepQuerySelector, extractDeepNovelText } from './utils.js';
import { WORKER_STAGE, getQueue } from './queue.js';
import { registerIpcListener, sendToParent } from './ipc-broker.js';
import { closeWorkerWindow } from './popup-close.js';
import { detectImageExt } from './image-type.js';
import { GenericParser } from './parsers/GenericParser.js';
import { fetchNovelTextViaApi } from './novel-decryptor.js';
import { startSilentAudio, stopSilentAudio } from './anti_sleep.js';
import { getImageConcurrency, reportBlockSignal, isBlockStatus, getPacingState } from './pacing.js';

// 🛡️ 자립형 워커 엔진 중복 실행 방지 가드용 변수
let isWorkerExtractorInitialized = false;
let workerIpcCleanup = null;

/**
 * [v1.27.0] 보안 확인(캡차) 화면 판별
 * - 클라우드플레어 챌린지/Turnstile, reCAPTCHA, hCaptcha는 요소만으로 판별
 * - 그누보드 등 사이트 자체 캡차(자동입력 방지 문자)는 회차 본문/이미지가 없을 때만 캡차로 판단
 *   (정상 회차 페이지의 비회원 댓글 작성란에도 캡차 입력칸이 있을 수 있기 때문)
 */
export function detectCaptchaPage(doc, viewerCfg = {}) {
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
        try { hasViewer = (extractDeepNovelText(doc, contentSels ? [contentSels] : []) || '').length > 50; } catch (e) {}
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
export function findNextEpisodeUrl(doc, viewerCfg = {}) {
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
export function initWorkerExtractor() {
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
            stopSilentAudio();
            closeWorkerWindow();
            return;
        }

        if (msg.type === 'START_EXTRACTION') {
            const { queueId } = msg.payload;

            // 안티 슬립 오디오 기동 (백그라운드 스로틀링 회피)
            try {
                startSilentAudio();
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
            reportProgress(queueId, 10, WORKER_STAGE.DOM_READY);

            // Reconstruct parser instance using injected matchedRule
            const parser = new GenericParser(protocolDomain || window.location.origin, matchedRule);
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
                stopSilentAudio();
                console.log(`[TokiSync:Worker] 🏁 자체 파기(window.close)를 집행합니다.`);
                closeWorkerWindow();
            };

            try {
                let content = "";
                let resolvedImages = [];

                // --- 1. SOSEL EXTRACTION ---
                if (targetType === 'novel') {
                    reportProgress(queueId, 20, WORKER_STAGE.DOM_READY);

                    // [v1.21.9] 소설 가상 스크롤 시뮬레이션 작동 (인간 행동 분석 우회)
                    console.log("[TokiSync:Worker] 소설 가상 스크롤 시뮬레이션 작동...");
                    sendToParent('WORKER_LOG', { msg: `소설 가상 스크롤 시뮬레이션 시작...`, level: 'info' });
                    reportProgress(queueId, 30, WORKER_STAGE.SCROLLING);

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
                        const queue = getQueue();
                        const currentItem = queue.find(q => q.id === queueId);
                        if (!currentItem || currentItem.status === 'failed') {
                            console.warn('[TokiSync:Worker] ⏹️ 소설 가상 스크롤 중 대기열 중단 감지 -> 즉시 정지');
                            cleanupIpc();
                            stopSilentAudio();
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
                        if (extractDeepNovelText(document, ['.theme-novel-content', '.novel-epub-rendered', viewerCfg.novelContent || '#novel_content']).length >= 100) {
                            break;
                        }
                        await sleep(400 * speedMultiplier);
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
                    await sleep(300 * speedMultiplier);

                    let attempt = 0;
                    const maxAttempts = 20;

                    // Poll Shadow DOM & Light DOM for novel text (하위 중첩 Shadow Root까지 관통 추출하며 실제 본문 50자 이상이 렌더링될 때까지 대기)
                    const novelSel = viewerCfg.novelContent || '#novel_content';
                    const candidateSelectors = ['.theme-novel-content', '.novel-epub-rendered', novelSel];

                    while (attempt < maxAttempts) {
                        attempt++;
                        console.log(`[TokiSync:Worker] 소설 본문(Shadow/Light DOM) 폴링 중... (${attempt}/${maxAttempts})`);

                        const extracted = extractDeepNovelText(document, candidateSelectors);
                        if (extracted && extracted.trim().length >= 50) {
                            reportProgress(queueId, 50, WORKER_STAGE.PARSING);
                            content = extracted.trim();
                            break;
                        }
                        await sleep(250 * speedMultiplier);
                    }

                    // Fallback to Plan C: Decryption API
                    if ((!content || content.trim().length < 100) && viewerCfg.decryptApi) {
                        console.warn("[TokiSync:Worker] Shadow DOM 추출 실패 - Plan C API 복호화 폴백 구동");
                        content = await fetchNovelTextViaApi(window.location.href, viewerCfg.decryptApi);
                    }

                    if (!content || content.trim().length < 100) {
                        throw new Error("소설 본문 추출에 실패했습니다. (Shadow DOM/API 복호화 무반응)");
                    }

                    reportProgress(queueId, 85, WORKER_STAGE.PARSING);
                } 
                // --- 2. MANHWA EXTRACTION ---
                else {
                    console.log("[TokiSync:Worker] 웹툰 콘텐츠 DOM 렌더링 대기 중...");
                    reportProgress(queueId, 20, WORKER_STAGE.DOM_READY);

                    // Wait for comic content inside DOM
                    const contentDoc = await waitForContent(window, Math.round(10000 * scanSpeedMultiplier), viewerCfg);
                    if (!contentDoc) {
                        console.warn("[TokiSync:Worker] 10초 내 콘텐츠 렌더링 미감지. 갈무리 강행.");
                    }

                    // 1.5s DOM Stabilization delay
                    reportProgress(queueId, 30, WORKER_STAGE.DOM_READY);
                    await sleep(1500);

                    console.log("[TokiSync:Worker] 스크롤 로드 및 이미지 다운로드 활성화");
                    reportProgress(queueId, 40, WORKER_STAGE.SCROLLING);

                    // Physical scroll down
                    await scrollToLoad(document, 25000, viewerCfg, scanSpeedMultiplier);

                    // Downloader helper with concurrency 5
                    const runImageDownloads = async (imageUrls) => {
                        const downloaded = [];
                        // [v1.27.0] 자동 속도 단계에 따라 이미지 동시 다운로드 수를 1~5개로 조절 (청크마다 다시 읽음)
                        let CONCURRENCY_LIMIT = getImageConcurrency();
                        let processedCount = 0;
                        let blockSignalSent = false;

                        reportProgress(queueId, 0, WORKER_STAGE.DOWNLOADING);

                        for (let i = 0; i < imageUrls.length; i += CONCURRENCY_LIMIT) {
                            CONCURRENCY_LIMIT = getImageConcurrency();
                            if (i > 0 && getPacingState().level >= 3) {
                                await sleep(300 + Math.floor(Math.random() * 500));
                            }
                            // [v1.21.8] 다운로드 루프 중 중단 여부 체크 (스토리지에서 큐 상태 확인)
                            const queue = getQueue();
                            const currentItem = queue.find(q => q.id === queueId);
                            if (!currentItem || currentItem.status === 'failed') {
                                console.warn('[TokiSync:Worker] ⏹️ 이미지 다운로드 중 대기열 중단 감지 -> 즉시 정지');
                                cleanupIpc();
                                stopSilentAudio();
                                closeWorkerWindow();
                                return [];
                            }

                            const chunk = imageUrls.slice(i, i + CONCURRENCY_LIMIT);
                            const chunkPromises = chunk.map(async (url, index) => {
                                const globalIndex = i + index;
                                try {
                                    const imgBlob = await fetchBlobWithXHR(url, window.location.href);
                                    const arrayBuffer = await blobToArrayBuffer(imgBlob);
                                    processedCount++;

                                    const percent = (processedCount / imageUrls.length) * 100;
                                    reportProgress(queueId, percent, WORKER_STAGE.DOWNLOADING);

                                    return {
                                        url,
                                        index: globalIndex,
                                        data: arrayBuffer,
                                        size: imgBlob.size,
                                        type: imgBlob.type
                                     };
                                } catch (err) {
                                    console.error(`[TokiSync:Worker] 이미지 다운로드 실패 (${url}):`, err);
                                    if (!blockSignalSent && isBlockStatus(err && err.status)) {
                                        blockSignalSent = true;
                                        reportBlockSignal(`이미지 서버가 ${err.status} 응답으로 요청을 제한함`, { retryAfterMs: err.retryAfterMs || 0 });
                                        sendToParent('WORKER_LOG', { queueId, msg: `⚠️ 이미지 서버가 ${err.status} 응답을 보냈습니다. 자동으로 속도를 낮추고 잠시 쉽니다.`, level: 'warn' });
                                    }
                                    processedCount++;
                                    const percent = (processedCount / imageUrls.length) * 100;
                                    reportProgress(queueId, percent, WORKER_STAGE.DOWNLOADING);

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
                        reportProgress(queueId, 35, WORKER_STAGE.SCROLLING);
                        await sleep(2000);
                        
                        await scrollToLoad(document, 15000, viewerCfg, scanSpeedMultiplier);
                        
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
                    reportProgress(queueId, 85, WORKER_STAGE.PARSING);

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
                reportProgress(queueId, 95, WORKER_STAGE.UPLOADING);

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
                            await sleep(gapMs);
                            navigateToEpisode(nextUrl);
                            return;
                        }

                        // 즉시 1회 검사
                        checkStateAndClose(getQueue());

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
                            checkStateAndClose(getQueue());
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
