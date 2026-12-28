import { tokiDownload, parseRangeSpec, resumeQueuedWork, prepareChain, launchChain, isChainRunning } from './downloader.js';
import { getChains, removeChain, finishChainManually } from './chain.js';
import { startTabHeartbeat, getOrphanItems, discardOrphanItems, getQueue, TAB_ID, runSchedulerOnce, isSameSiteFamily } from './queue.js';
import { getPacingSummary, clearPacingCooldown, resetPacing } from './pacing.js';
import { getMergeSessions, getMergeSessionProgress, finalizeMergeSession, discardMergeSession, installMergeWatcher, MERGE_STATUS } from './merge-session.js';
import { initWaitlist, getWaitlist, addToWaitlist, removeFromWaitlist, moveUpInWaitlist, startNext, getWorkStatus, isWaitlistArmed } from './waitlist.js';
import { getSaveFolderState, refreshSaveFolder } from './save-folder.js';
import { numberEpisodes, findEpisode, isPrologueTitle, toEpisodeInt } from './episode-num.js';
import { getAntiSleepState } from './anti_sleep.js';
import { detectSite } from './detector.js';
import { getConfig, getViewerConfig, setConfig } from './config.js';
import { MenuModal, LogBox } from './ui/index.js';
import { logger } from './logger.js';
import { extractEpisodeData } from './extractor.js';
import { ParserFactory } from './parsers/ParserFactory.js';
import { SubscriptionManager } from './parsers/SubscriptionManager.js';
import { EventBus, EVT } from './EventBus.js';
import { installWorkerCloser } from './popup-close.js';
import { blobToArrayBuffer, saveFile } from './utils.js';

export async function main() {
    console.log("🚀 TokiDownloader Loaded (v1.27.2)");

    // -- 0. Bootstrap UI Instances --
    const _logbox = LogBox.getInstance();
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
                EventBus.emit(EVT.LOG, {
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
         const config = getViewerConfig();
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
        GM_registerMenuCommand('⚙️ 설정 (Settings)', () => logger.openDashboard('settings'));
        GM_registerMenuCommand('🌐 Viewer 열기', openViewer);
    }

    // -- 2. Pre-detection & Core States --
    const siteInfo = await detectSite();
    if(!siteInfo) {
        console.warn('[TokiSync] 사이트 매칭 실패. 탬퍼몽키 메뉴를 통해 설정을 확인하세요.');
        return; 
    }

    // [v1.27.0] 탭 생존 신호 기록 (다른 탭이 이 탭의 작업을 고아로 오인하지 않도록) + 합본 완료 감시
    startTabHeartbeat();
    installMergeWatcher();
    initWaitlist(launchChain);
    refreshSaveFolder().then(() => EventBus.emit(EVT.UPDATE_PROGRESS));

    // [v1.27.0] 이전에 멈춘 작업이 있으면 페이지 로드 시 알려줌 (생존 신호 판정이 끝나도록 잠시 뒤 검사)
    setTimeout(() => {
        try {
            const orphanCount = getOrphanItems().filter(o => !o.mergeSessionId).length;
            const stalledSessions = getMergeSessions().filter(sess => {
                const prog = getMergeSessionProgress(sess);
                return (!prog.isMine && !prog.ownerAlive) || sess.status === MERGE_STATUS.ATTENTION;
            }).length;
            if (orphanCount > 0 || stalledSessions > 0) {
                logger.warn(`⏸️ 이어받을 수 있는 작업이 있습니다 (개별 ${orphanCount}화, 합본 ${stalledSessions}건). 대시보드 다운로드 탭에서 "이어받기"를 눌러 주세요.`, 'Queue');
            }
        } catch (e) {
            console.warn('[TokiSync] 중단 작업 검사 실패:', e);
        }
    }, 1500);

    // [v1.27.0] 전체 회차 스캔 결과 (범위 미리보기용)
    let scannedEpisodeNums = null;

    const planFrom = (start, endNum) => prepareChain({ startUrl: start.url, startNum: start.num, endNum, knownMaxNum: start.knownMaxNum || null, seriesTitleHint: start.seriesTitle || '' });

    // -- 1. Initialize MenuModal --
    new MenuModal({
        downloadRange: (spec) => tokiDownload(spec, getConfig().policy),
        openViewer: openViewer,
        getConfig: getConfig,
        setConfig: setConfig,
        // ── [v1.27.0] 전체 회차 불러오기 ─────────────────────────
        scanEpisodes: async (onProgress) => {
            const parser = await ParserFactory.getParser();
            if (!parser) throw new Error('파서를 찾을 수 없습니다. 작품 목록 페이지에서 실행해 주세요.');
            const firstPage = await parser.getListItems({ allPages: false });
            const list = await parser.getListItems({ allPages: true, forceRefresh: true, onProgress });
            const nums = numberEpisodes(list.map(li => parser.parseListItem(li.element || li))).map(p => p.n);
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
            const want = toEpisodeInt(wantedNum); // 0(프롤로그)도 지정한 회차로 봄. 비우면 null
            const numbered = (items, complete = true) => numberEpisodes((items || []).map(li => parser.parseListItem(li.element || li)), { complete }).filter(p => p.src);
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
                const num = parseInt(meta.episodeNum, 10) || (isPrologueTitle(meta.episodeTitle) ? 0 : 1);
                return { url: location.href, num, title: meta.episodeTitle || '현재 화', source: 'current', seriesTitle: meta.seriesTitle || '' };
            }
            const parsed = numbered(list, false);
            // 목록 첫 페이지는 보통 최신 회차를 보여 주므로 가장 큰 번호를 "목록상 마지막 화"로 기억 (마지막 화 오판 방지)
            const knownMaxNum = maxOf(parsed);

            // [v1.27.0] 지정한 회차부터: 지금 목록 → 전체 회차 목록(다른 페이지 포함) → 뷰어 회차 선택 목록 순으로 주소 찾기
            if (want !== null) {
                const inPage = findEpisode(parsed, want);
                if (inPage) return startAt(inPage, 'list', { knownMaxNum });
                try {
                    const all = numbered(await parser.getListItems({ allPages: true }));
                    const hit = findEpisode(all, want);
                    if (hit) return startAt(hit, 'allPages', { knownMaxNum: maxOf(all) || knownMaxNum });
                } catch (e) {
                    console.warn('[TokiSync] 전체 회차 목록 탐색 실패:', e);
                }
                const hit = findEpisode(await viaDropdown(), want);
                if (hit) return startAt(hit, 'dropdown', { knownMaxNum });
                const name = want === 0 ? '0화(프롤로그)' : `${want}화`;
                throw new Error(`${name} 주소를 목록에서 찾지 못했습니다. ${name} 페이지를 직접 연 다음, 시작 회차 칸을 비우고 버튼을 누르면 그 화부터 시작합니다.`);
            }

            // 비워 두면 맨 처음부터: 프롤로그(0화)가 있으면 프롤로그, 없으면 1화
            const firstOf = (items) => {
                const zero = findEpisode(items, 0);
                return zero && isPrologueTitle(zero.title) ? zero : findEpisode(items, 1);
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
        removeFromWaitlist,
        moveUpInWaitlist,
        // ── [v1.27.0] 중단된 작업 / 합본 세션 상태 ───────────────
        getWorkState: () => {
            const orphans = getOrphanItems();
            const orphanTitles = Array.from(new Set(orphans.filter(o => !o.mergeSessionId).map(o => o.title)));
            // [v1.27.0] 현재 페이지와 다른 계열 도메인(예: sbxh ↔ toki37)에서 시작한 작업인지
            const hostOf = (u) => { try { return new URL(u).hostname; } catch (e) { return ''; } };
            const hereHost = window.location.hostname;
            const isForeign = (u) => { const h = hostOf(u); return !!h && !isSameSiteFamily(h, hereHost); };
            const orphanForeignHosts = Array.from(new Set(orphans.filter(o => !o.mergeSessionId && isForeign(o.episodeUrl)).map(o => hostOf(o.episodeUrl))));
            const queue = getQueue();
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
                saveFolder: getSaveFolderState(),
                sessions,
                antiSleep: getAntiSleepState(),
                pacing: getPacingSummary(),
                hasMyActive: queue.some(q => q.ownerTabId === TAB_ID && (q.status === 'pending' || q.status === 'processing'))
            };
        },
        resumeNow: () => { clearPacingCooldown(); runSchedulerOnce(); },
        resetSpeed: () => { resetPacing(); runSchedulerOnce(); },
        resumeWork: (sessionId, opts = {}) => resumeQueuedWork({ ...(sessionId ? { sessionId } : {}), ...(opts.chainId ? { chainId: opts.chainId } : {}), forceOrigin: !!opts.forceOrigin }),
        finishChain: (chainId) => { finishChainManually(chainId); removeChain(chainId); },
        discardOrphans: () => discardOrphanItems(getOrphanItems().filter(o => !o.mergeSessionId).map(o => o.id)),
        saveMergeNow: (sessionId) => finalizeMergeSession(sessionId, { allowPartial: true }),
        discardMerge: async (sessionId) => {
            getChains().filter(c => c.mergeSessionId === sessionId).forEach(c => removeChain(c.id));
            await discardMergeSession(sessionId);
        },
        testNativeDownload: async () => {
            try {
                const testBlob = new Blob(["TokiSync Native Mode Test File"], { type: "text/plain" });
                await saveFile(testBlob, "test", "native", "txt", { folderName: "_Test" });
                return true;
            } catch (e) {
                console.error("[Native Test Failed]", e);
                return false;
            }
        },
        testExtraction: async () => {
            try {
                logger.show();
                logger.log('🧪 추출 테스트 시작...', 'Debug');
                
                const parser = await ParserFactory.getParser();
                if (!parser) {
                    logger.error('❌ 파서를 찾을 수 없습니다.', 'Debug');
                    return;
                }

                const siteInfo = await detectSite();
                // 현재 페이지(document)를 대상으로 추출 테스트
                const result = await extractEpisodeData(document, parser, siteInfo, false);
                
                console.log('[Debug Result]', result);
                
                if (result.urls && result.urls.length > 0) {
                    logger.success(`✅ 이미지 추출 성공: ${result.urls.length}개`, 'Debug');
                } else if (result.content) {
                    logger.success(`✅ 소설 추출 성공: ${result.content.length}자`, 'Debug');
                } else {
                    logger.warn('⚠️ 추출된 데이터가 없습니다. (뷰어 페이지가 아닐 수 있음)', 'Debug');
                }
                
                if (result.seriesTitle && result.seriesTitle !== "UnknownSeries") {
                    logger.log(`📚 작품명: ${result.seriesTitle}`, 'Debug');
                    logger.log(`🔖 에피소드: ${result.episodeTitle} (${result.episodeNum})`, 'Debug');
                }

            } catch (e) {
                logger.error(`❌ 테스트 실패: ${e.message}`, 'Debug');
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
                            payload = await blobToArrayBuffer(res.response);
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
    SubscriptionManager.checkOnce();
}
