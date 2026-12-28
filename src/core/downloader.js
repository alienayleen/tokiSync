import { getCommonPrefix } from './utils.js';
import { ParserFactory } from './parsers/ParserFactory.js';
import { detectSite } from './detector.js';
import { logger } from './logger.js';
import { getConfig, normalizePolicy } from './config.js';
import { EventBus, EVT } from './EventBus.js';
import { startSilentAudio, stopSilentAudio } from './anti_sleep.js';
import { initBatchWorkerController } from './worker-controller.js';
import { setQueuePaused, getQueuePaused, addEpisodesToQueue, initQueueScheduler, runSchedulerOnce, activeWorkers, WORKER_STAGE, updateQueueItem, getQueue, getQueueItemId, removeCompletedAndFailedItems, TAB_ID, getMaxWorkers, reclaimOrphanItems, isTabAlive } from './queue.js';
import { createMergeSession, resumeMergeSession, getMergeSessions } from './merge-session.js';
import { getEffectiveMaxWorkers, clearPacingCooldown, getPacingWait } from './pacing.js';
import { createChain, getChains, reopenStalledChain, reopenChainFromLast } from './chain.js';
import { stripSiteBrand } from './title-clean.js';
import { numberEpisodes, toEpisodeInt } from './episode-num.js';
import { armWaitlist } from './waitlist.js';

/**
 * "1,2,4-10,15" 형식 문자열을 에피소드 번호 Set으로 변환
 * @param {string} spec - 범위 문자열. 빈 값이거나 번호가 없으면 null
 * @returns {Set<number>|null}
 */
export function parseRangeSpec(spec) {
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
export async function tokiDownload(rangeSpec, policy = 'zipOfCbzs') {
    const rangeSet = parseRangeSpec(rangeSpec);
    if (!rangeSet) {
        EventBus.emit(EVT.NOTIFY_ERROR, { msg: '받을 회차 번호를 입력해 주세요. (예: 1-10)' });
        return;
    }
    let isAsyncDelegate = false;
    
    // --- 🚨 대기열 스마트 자동 정리 및 동시 작업(Multi-Series Queue) 지원 ---
    // [v1.27.0] 소유 탭이 사라진 고아 항목과 합본 세션 소속 항목은 자동 정리 대상에서 제외합니다.
    //           (고아 항목은 대시보드의 "중단된 작업" 패널에서 이어받기/비우기로 처리)
    // 다른 작품이 수집 중이어도 그대로 두고 대기열에 추가합니다 (동시 작업 허용).
    removeCompletedAndFailedItems({ keepMergeItems: true });
    // ------------------------------------------------

    logger.show();
    logger.info(`다운로드 시작 (정책: ${policy})...`);
    // [v1.27.0 수정] 이전 캡차/수동 일시 정지 상태가 저장되어 남아 있으면 새 다운로드도 수집 창만 열린 채 멈췄습니다.
    //               새 다운로드는 사용자의 명시적 시작이므로 일시 정지를 해제합니다.
    if (getQueuePaused()) {
        setQueuePaused(false);
        logger.info('▶️ 이전에 걸려 있던 일시 정지를 해제하고 시작합니다.', 'Queue');
    }
    // [v1.27.0 수정] 이전 캡차 신호로 걸린 쉬는 시간(최대 15분)이 저장되어 남아 있으면 새 다운로드도 첫 회차 뒤 멈춘 것처럼 보였습니다.
    //               사용자가 직접 시작한 경우에는 남은 쉬는 시간을 해제합니다 (속도 단계는 유지).
    if (getPacingWait().waitMs > 0) {
        clearPacingCooldown();
        logger.info('▶️ 이전 캡차로 걸려 있던 쉬는 시간을 해제하고 시작합니다.', 'Queue');
    }

    // Auto-start Anti-Sleep mode (실제 재생 성공 여부를 확인한 뒤 로그 출력)
    startSilentAudio().then(ok => {
        if (ok) logger.success('[Anti-Sleep] 백그라운드 유지 모드 활성화');
        else logger.warn('[Anti-Sleep] 브라우저가 자동재생을 막아 백그라운드 유지 모드가 꺼져 있습니다. 페이지를 한 번 클릭하면 자동으로 다시 시도합니다.', 'Anti-Sleep');
    });
    const siteInfo = await detectSite();
    if (!siteInfo) {
        EventBus.emit(EVT.NOTIFY_ERROR, { msg: "지원하지 않는 사이트이거나 다운로드 페이지가 아닙니다." });
        return;
    }

    const parser = await ParserFactory.getParser();
    if (!parser) {
        EventBus.emit(EVT.NOTIFY_ERROR, { msg: "파서를 초기화할 수 없습니다." });
        return;
    }

    const { category, matchedRule } = siteInfo;
    const siteName = matchedRule?.name || "TokiSync Parser";
    logger.info(`적용 중인 파서 규칙: [${siteName}] (${matchedRule?.id || 'unknown'})`);
    const isNovel = (category === 'Novel' || category === 'novel');

    try {
        const buildingPolicy = normalizePolicy(policy) === 'zipOfCbzs' ? 'zipOfCbzs' : 'individual';
        const destination = policy === 'native' ? 'native' : 'local';
        const configNovelFormat = getConfig().novelFormat || 'epub';
        // Get List
        // [v1.27.0] 대시보드에서 "전체 회차 불러오기"로 최근(10분 이내) 스캔한 목록이 있으면 재사용하여
        //           다운로드마다 전체 페이지를 다시 요청하지 않습니다.
        const hasFreshScan = typeof parser.hasFreshAllPageCache === 'function' && parser.hasFreshAllPageCache(10 * 60 * 1000);
        logger.info(hasFreshScan ? '📄 최근 불러온 전체 회차 목록을 재사용합니다.' : '📄 전체 페이지 회차 목록을 스캔 중입니다...', 'Downloader');
        let list = await parser.getListItems({ allPages: true, forceRefresh: !hasFreshScan });

        // 실제 회차 번호를 매겨 둠 (0화/프롤로그, 순번이 밀린 목록 포함). 같은 번호가 여러 개면 "_2"를 붙여 구분
        const numbered = numberEpisodes(list.map((li) => {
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
        logger.log(`범위 필터 적용 및 오름차순 정렬 완료: ${rangeSpec} → ${list.length}개 항목`);

        // Log episode range
        if (list.length > 0) {
            const first = parser.parseListItem(list[0]);
            const last = parser.parseListItem(list[list.length - 1]);
            logger.info(`총 ${list.length}개 항목 처리 예정. (${first.title} ~ ${last.title})`, 'Downloader');
        } else {
            logger.log(`총 0개 항목 처리 예정.`, 'Downloader');
        }

        if (list.length === 0) {
            const msg = numbered.length === 0
                ? '회차 목록을 찾지 못했습니다. 작품 목록 페이지에서 실행했는지 확인해 주세요.'
                : `목록 ${numbered.length}개 중 입력한 범위(${rangeSpec})에 맞는 회차가 없습니다.`;
            logger.warn(msg, 'Downloader');
            EventBus.emit(EVT.NOTIFY_ERROR, { msg });
            return;
        }

        // Folder Name (Title) & Common Title Extraction
        const first = parser.parseListItem(list[0]);
        const last = parser.parseListItem(list[list.length - 1]);
        
        // [v1.9.4] Extract Series ID via Parser rules with robust fallback
        const seriesId = parser.getSeriesId();

        // Determine Root Folder Name & Series Title
        const explicitSeriesTitle = (parser.getSeriesTitle() || '').trim();
        const rootFolder = parser.getFormattedTitle(seriesId, first.title, last.title, getCommonPrefix);
        const seriesTitle = stripSiteBrand((explicitSeriesTitle || rootFolder.replace(/^\[[a-zA-Z0-9_\-]+\]\s*/, ''))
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
        const currentNovelMode = getConfig().novelMode;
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
        const pendingIds = new Set(pendingEpisodes.map(ep => getQueueItemId(seriesTitle, ep.episodeNum)));
        const conflicting = getQueue().filter(q => pendingIds.has(q.id) && (q.status === 'pending' || q.status === 'processing'));
        if (conflicting.length > 0) {
            logger.warn(`⚠️ 선택한 회차 중 ${conflicting.length}개가 이미 대기열에서 처리 중입니다. 기존 작업이 끝난 뒤 다시 시도하거나 대시보드에서 정리해 주세요.`, 'Queue');
            EventBus.emit(EVT.NOTIFY_ERROR, { msg: `선택한 회차 중 ${conflicting.length}개가 이미 대기열에서 처리 중입니다.\n기존 작업이 끝난 뒤 다시 시도하거나, 대시보드에서 중단된 작업을 정리해 주세요.` });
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
                partSize: isNovel ? 0 : getConfig().mergePartSize,
                origin: window.location.origin,
                items: pendingEpisodes.map(ep => ({
                    id: getQueueItemId(seriesTitle, ep.episodeNum),
                    num: ep.episodeNum,
                    title: ep.title,
                    url: ep.url
                })),
                template
            });
            mergeSessionId = session.id;
            const kindLabel = mergeKind === 'novelVolume' ? `소설 단행본(${configNovelFormat.toUpperCase()})` : '챕터 묶음(ZIP)';
            logger.info(`📚 [합본] ${kindLabel} 작업 생성: ${pendingEpisodes.length}화 수집 후 한 번에 저장합니다. (중간에 탭을 닫아도 이어받기 가능)`, 'Merge');
        }

        const mappedEpisodes = pendingEpisodes.map(ep => ({
            ...ep,
            mergeSessionId
        }));
        const injected = addEpisodesToQueue(mappedEpisodes, seriesTitle, { ownerTabId: TAB_ID, isSingleVolume: false, mergeSessionId });
        logger.log(`🗂️ [공통 큐] 수집 대상 ${injected}개 에피소드를 대기열에 선등록 완료.`, 'Queue');

        // 배치 큐 파이프라인 기동
        isAsyncDelegate = startBatchPipeline(pendingEpisodes.map(ep => ({
            id: getQueueItemId(seriesTitle, ep.episodeNum),
            url: ep.url,
            title: ep.title
        })));
        if (!isAsyncDelegate && mergeSessionId) {
            logger.warn('⚠️ 수집 창을 열지 못해 합본 작업이 대기 상태로 남았습니다. 팝업 차단을 해제한 뒤 대시보드에서 "이어받기"를 눌러 주세요.', 'Merge');
        }
        armWaitlist();
        return; // 큐 엔진에 스케줄 위임 후 early exit
    } catch (error) {
        console.error(error);
        logger.error(`다운로드 루틴 오류 발생: ${error.message}`, 'System');
        EventBus.emit(EVT.NOTIFY_ERROR, { msg: `다운로드 중 오류가 발생했습니다: ${error.message}` });
    } finally {
        if (!isAsyncDelegate) {
            EventBus.emit(EVT.UPDATE_PROGRESS);
            // 이 탭에서 진행 중인 배치 작업이 없을 때만 Anti-Sleep 종료
            const hasMyActive = getQueue().some(i => i.ownerTabId === TAB_ID && (i.status === 'pending' || i.status === 'processing'));
            if (!hasMyActive) stopSilentAudio();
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
export function startBatchPipeline(targets = []) {
    logger.log(`🚦 [멀티큐] 배치 수집기 가동 준비...`, 'Queue');
    const maxWorkers = getEffectiveMaxWorkers(getMaxWorkers());
    const openCount = Math.max(0, Math.min(maxWorkers - activeWorkers.size, targets.length));
    if (openCount > 0) {
        logger.log(`🛡️ 팝업 차단 회피를 위한 자식 창 ${openCount}개 선제 확보(Pre-open) 중... (동시 수집 ${maxWorkers}개)`, 'Queue');
    }

    const width = 400;
    const height = 600;
    const leftBase = window.screen.width - width - 50;
    const topBase = 100;
    let opened = 0;

    for (let i = 0; i < openCount; i++) {
        const target = targets[i];
        const slot = activeWorkers.size;
        const workerName = `tokisync_novel_worker_${target.id}`.replace(/[^a-zA-Z0-9_]/g, '');
        logger.log(`🚀 [Pre-open #${i + 1}] 자식 팝업 창 생성: ${target.title}`);
        const popupRef = window.open(
            target.url,
            workerName,
            `width=${width},height=${height},left=${leftBase - slot * 60},top=${topBase + slot * 60},noopener=false,scrollbars=yes,resizable=yes`
        );
        if (popupRef) {
            activeWorkers.set(target.id, popupRef);
            updateQueueItem(target.id, { status: 'processing', stage: WORKER_STAGE.INIT, startedAt: Date.now() });
            opened++;
        } else {
            logger.error(`❌ [Pre-open #${i + 1}] 브라우저 팝업 차단으로 자식 창 확보에 실패했습니다. 이 사이트의 팝업을 허용해 주세요.`, 'Queue');
            EventBus.emit(EVT.NOTIFY_ERROR, { urgent: true, msg: '브라우저가 수집 창(팝업)을 차단했습니다.\n주소창 오른쪽의 팝업 차단 아이콘에서 이 사이트의 팝업을 "항상 허용"으로 바꾼 뒤 다시 시도해 주세요.' });
            break;
        }
    }

    // [v1.27.0 이어받기 수정] 사전 확보가 팝업 차단으로 실패해도 스케줄러는 반드시 기동합니다.
    // (기존: 사전 확보 실패 시 스케줄러를 띄우지 않아 이어받은 회차가 대기 상태로 영원히 멈춤)
    initBatchWorkerController();
    initQueueScheduler();
    runSchedulerOnce();
    if (opened === 0 && openCount > 0) {
        logger.warn('⚠️ 수집 창을 미리 열지 못했습니다. 팝업을 허용하면 스케줄러가 30초 간격으로 다시 시도합니다.', 'Queue');
    } else {
        logger.success(`🚦 멀티큐 스케줄러 기동 완료.`, 'Queue');
    }
    return true;
}

/**
 * [v1.27.0] 중단된 작업 이어받기 (고아 대기열 항목 + 합본 세션)
 * @param {{ sessionId?: string, forceOrigin?: boolean }} options sessionId가 있으면 해당 합본 세션만, 없으면 모든 고아 항목.
 *        forceOrigin=true면 사용자가 고른 현재 도메인으로 회차 주소를 바꿔 이어받음 (다른 계열 미러 도메인 포함)
 * @returns {Promise<number>} 다시 수집할 회차 수
 */
export async function resumeQueuedWork(options = {}) {
    const targetOrigin = window.location.origin;
    const forceOrigin = !!options.forceOrigin;
    let count = 0;
    // 일시 정지·쉬는 시간이 남아 있으면 이어받아도 진행되지 않으므로 해제 (사용자가 직접 누른 이어받기)
    if (getQueuePaused()) setQueuePaused(false);
    if (getPacingWait().waitMs > 0) clearPacingCooldown();
    if (options.sessionId) {
        count = await resumeMergeSession(options.sessionId, { targetOrigin, forceOrigin });
    } else {
        // 고아 합본 세션 먼저 이어받기 → 나머지 고아 항목
        for (const session of getMergeSessions()) {
            if (session.ownerTabId !== TAB_ID && !isTabAlive(session.ownerTabId)) {
                count += await resumeMergeSession(session.id, { targetOrigin, forceOrigin });
            }
        }
        count += reclaimOrphanItems({ targetOrigin, forceOrigin });
        // 이 탭 소유지만 스케줄러가 없는(새로고침 전 작업) 대기/진행 항목도 이어받기
        count += reclaimOrphanItems({ ids: getQueue().filter(q => q.ownerTabId === TAB_ID && !q.mergeSessionId && (q.status === 'pending' || q.status === 'processing') && !activeWorkers.has(q.id)).map(q => q.id), targetOrigin, forceOrigin });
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

    startSilentAudio();
    const targets = getQueue()
        .filter(q => q.status === 'pending' && q.ownerTabId === TAB_ID)
        .map(q => ({ id: q.id, url: q.episodeUrl, title: q.episodeTitle }));
    if (targets.length > 0) {
        startBatchPipeline(targets);
        armWaitlist();
    }
    EventBus.emit(EVT.UPDATE_PROGRESS);
    return count;
}

/**
 * [v1.27.0] 순차 연속 받기: 지정한 회차부터 같은 수집 창에서 "다음화"를 따라가며 마지막 화(또는 끝 회차)까지 받습니다.
 * 시작에 필요한 정보를 모두 담은 계획을 만듭니다. 대기리스트에 저장했다가 다른 작품 페이지에서도 시작할 수 있습니다.
 * @param {{ startUrl: string, startNum?: number, endNum?: number|null, knownMaxNum?: number|null, seriesTitleHint?: string }} options
 */
export async function prepareChain(options = {}) {
    const { startUrl, startNum = 1, endNum = null, knownMaxNum = null, seriesTitleHint = '' } = options;
    if (!startUrl) throw new Error('시작할 회차 주소를 찾지 못했습니다.');
    const config = getConfig();
    const siteInfo = await detectSite();
    const parser = await ParserFactory.getParser();
    if (!siteInfo || !parser) throw new Error('지원하지 않는 사이트이거나 파서를 초기화할 수 없습니다.');
    const { category, matchedRule } = siteInfo;
    const isNovel = (category === 'Novel' || category === 'novel');

    let viewerMeta = null;
    try { viewerMeta = parser.getViewerMetadata ? parser.getViewerMetadata(document) : null; } catch (e) {}
    const explicitSeriesTitle = (parser.getSeriesTitle() || '').trim();
    const seriesTitle = stripSiteBrand((explicitSeriesTitle || seriesTitleHint || (viewerMeta && viewerMeta.seriesTitle) || '')
        .replace(/^\[[^\]]+\]\s*/, '')
        .replace(/^Unknown\s*Series$/i, '')
        .trim()) || 'UnknownSeries';

    let seriesMetadata = {};
    try { seriesMetadata = { ...(parser.getSeriesMetadata ? parser.getSeriesMetadata() : {}) }; } catch (e) {}
    seriesMetadata.title = seriesTitle;

    return {
        seriesTitle,
        startUrl,
        startNum: toEpisodeInt(startNum) ?? 1,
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
export const isChainRunning = (seriesTitle) => {
    const queue = getQueue();
    return getChains().some(c => c.seriesTitle === seriesTitle && c.status === 'running'
        && queue.some(q => q.chainId === c.id && (q.status === 'pending' || q.status === 'processing')));
};

/**
 * 계획대로 순서대로 받기 시작
 * @param {{ auto?: boolean }} options auto=true면 대기리스트가 자동으로 시작한 것: 일시 정지·쉬는 시간을 그대로 지킴
 */
export function launchChain(plan, { auto = false } = {}) {
    const { seriesTitle, startUrl, startNum, endNum, knownMaxNum, template, mergeKind } = plan;
    if (isChainRunning(seriesTitle)) throw new Error(`"${seriesTitle}"의 순서대로 받기가 이미 진행 중입니다.`);
    if (!auto) logger.show();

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
            items: [{ id: getQueueItemId(seriesTitle, String(startNum)), num: String(startNum), title: `${startNum}화`, url: startUrl, seq: 1 }],
            template
        }).id;
    }

    const { firstItemId } = createChain({ seriesTitle, startUrl, startNum, endNum, knownMaxNum, template, mergeSessionId });
    logger.info(`🔗 [순서대로 받기] ${seriesTitle}: ${startNum}화부터 ${endNum != null ? `${endNum}화까지` : '마지막 화까지'} 같은 창에서 다음화를 따라가며 받습니다.${mergeKind ? ' (끝나면 합본 저장)' : ''}`, 'Chain');

    startSilentAudio().then(ok => {
        if (!ok) logger.warn('[Anti-Sleep] 브라우저가 자동재생을 막아 백그라운드 유지 모드가 꺼져 있습니다. 페이지를 한 번 클릭하면 다시 시도합니다.', 'Anti-Sleep');
    });
    if (auto) {
        initBatchWorkerController();
        initQueueScheduler();
        runSchedulerOnce();
    } else {
        if (getQueuePaused()) setQueuePaused(false);
        if (getPacingWait().waitMs > 0) clearPacingCooldown();
        startBatchPipeline([{ id: firstItemId, url: startUrl, title: `${startNum}화` }]);
    }
    armWaitlist();
}
