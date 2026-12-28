/**
 * TokiSync E2E 시험 (실제 Chromium + 빌드 번들 + 가짜 사이트)
 * 사용: node test/e2e/run-e2e.cjs [scenario]
 *   scenario: range (기본) | captcha | captcha-stuck | chain | chain-from | chain-resume-done | chain-captcha | chain-captcha-giveup | chain-unknown-block | chain-stall | resume | domain-switch | stale-cooldown
 *             | chain-zero (0화 지정) | chain-zero-ordinal (순번이 밀린 목록, 시작 칸 비움) | range-zero | waitlist | save-folder
 *   novel-<scenario>: 소설 목록/뷰어로 같은 시나리오 실행 (예: novel-resume)
 *   E2E_SLEEP=slow: 대기 속도 설정을 바꿔 실행
 * 사전 조건: npm run build:core (dist/tokiSync.user.js)
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { createMockSite } = require('./mock-site.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const BUNDLE = fs.readFileSync(path.join(ROOT, 'dist', 'tokiSync.user.js'), 'utf8');
const SHIM = fs.readFileSync(path.join(__dirname, 'gm-shim.js'), 'utf8');
// 실제 스크립트 머리말의 @require(jszip 3.x)와 같은 역할
const JSZIP = fs.readFileSync(require.resolve('jszip/dist/jszip.min.js'), 'utf8');
const scenario = process.argv[2] || 'range';
// novel-* 시나리오는 소설 목록/뷰어 사용 (blacktoon_novel 규칙)
const IS_NOVEL = scenario.startsWith('novel-');
const LIST_PATH = IS_NOVEL ? '/novel/200' : '/webtoon/100';
const baseScenario = IS_NOVEL ? scenario.slice('novel-'.length) : scenario;
const LOG_FILE = path.join(process.env.E2E_LOG_DIR || __dirname, `e2e-${scenario}.log`);

const logs = [];
const pageErrors = [];
const log = (line) => { logs.push(line); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function waitFor(fn, timeoutMs, label) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        const v = await fn();
        if (v) return v;
        await sleep(300);
    }
    throw new Error(`시간 초과: ${label}`);
}

(async () => {
    const site = await createMockSite({ total: 3, ...(baseScenario === 'captcha' ? { captchaEp: 1 } : {}), ...(baseScenario === 'captcha-stuck' ? { captchaEp: 1, captchaStuck: true } : {}), ...(baseScenario === 'chain-captcha' ? { customCaptchaEp: 2 } : {}), ...(baseScenario === 'chain-captcha-giveup' ? { stuckCaptchaEp: 2 } : {}), ...(baseScenario === 'chain-unknown-block' ? { unknownBlockEp: 2 } : {}), ...(baseScenario === 'chain-stall' ? { missingNextOnceEp: 2 } : {}), ...(/-zero$/.test(baseScenario) ? { prologue: 'zero' } : {}), ...(baseScenario === 'chain-zero-ordinal' ? { prologue: 'ordinal' } : {}), ...(baseScenario === 'epub-info' ? { authorInfo: true } : {}), ...(baseScenario === 'image-type' ? { mislabeledImages: true } : {}), ...(baseScenario === 'generic-chain' ? { genericTitles: true } : {}) });
    const browser = await chromium.launch();
    const context = await browser.newContext({ acceptDownloads: true });
    // Tampermonkey처럼 http(s) 문서마다 1회 주입 (about:blank 대시보드 창에는 주입하지 않음)
    // Chromium은 팝업이 초기 about:blank에서 같은 origin 주소로 넘어갈 때 window 객체를 재사용하므로
    // addInitScript가 다시 실행되지 않는다 → domcontentloaded에서 미주입 문서에 직접 주입해 보완
    // Tampermonkey 샌드박스처럼 스크립트가 보는 window를 Proxy로 감쌈:
    //  - 없는 속성 delete 시 false 반환 → strict 모드 코드에서 TypeError (실제 TM과 동일, beta.2~3 회귀 재현용)
    //  - 메서드는 실제 window에 바인딩
    const TM_WINDOW_PROXY = `new Proxy(window, {
        get(t, k) { if (${baseScenario === 'close-stuck'} && k === 'close' && t.opener) return () => {}; const v = Reflect.get(t, k); return (typeof v === 'function' && typeof k === 'string' && !/^[A-Z]/.test(k)) ? v.bind(t) : v; },
        set(t, k, v) { t[k] = v; return true; },
        deleteProperty(t, k) { if (!(k in t)) return false; return delete t[k]; }
    })`;
    const INJECT = `if (/^https?:/.test(location.protocol) && !window.__tokiInjected) { window.__tokiInjected = true;\n${SHIM}\n${JSZIP}\n(function (window) {\n${BUNDLE}\n})(${TM_WINDOW_PROXY});\n}`;
    await context.addInitScript({ content: INJECT });
    const ensureInjected = (p) => p.on('domcontentloaded', () => { p.evaluate(INJECT).catch(() => {}); });

    const downloads = [];
    let page;
    const savedFiles = async () => (page ? await page.evaluate(() => GM_getValue('__E2E_SAVED_FILES', [])).catch(() => []) : []);
    const attach = (p, label) => {
        p.on('console', m => log(`[${label}] ${m.type()}: ${m.text()}`));
        p.on('pageerror', e => { pageErrors.push(`[${label}] ${e.message}`); log(`[${label}] PAGEERROR: ${e.message}`); });
        p.on('dialog', d => { log(`[${label}] DIALOG(${d.type()}): ${d.message()}`); d.accept().catch(() => {}); });
        p.on('download', d => { downloads.push(d.suggestedFilename()); log(`[${label}] DOWNLOAD: ${d.suggestedFilename()} (${d.url().slice(0, 60)})`); });
    };
    let popupCount = 0;
    page = await context.newPage();
    attach(page, 'main');
    context.on('page', p => { attach(p, `popup${++popupCount}`); ensureInjected(p); });
    await page.goto(`${site.origin}${LIST_PATH}`);
    // 설정: 개별 저장, 빠른 속도 (테스트 시간 단축)
    // E2E_SLEEP=slow 등으로 대기 속도 설정을 바꿔 시험할 수 있음 (기본 cautious)
    await page.evaluate((sleepMode) => {
        GM_setValue('TOKI_DOWNLOAD_POLICY', 'individual');
        GM_setValue('TOKI_PACING_STATE', { level: 0, okStreak: 0, softFailStreak: 0, backoffCount: 0, cooldownUntil: 0, cooldownReason: '', lastSignalAt: 0, sinceRest: 0, restUntil: 0 });
        GM_setValue('TOKI_SLEEP_MODE', sleepMode);
    }, process.env.E2E_SLEEP || 'cautious');
    await page.reload();
    await sleep(1500);

    const openDashboard = async (page_ = page) => {
        // 대시보드 창이 늦게 뜨는 경우가 있어 1회 재시도 (메뉴 등록 전 호출 대비)
        let dash = null;
        for (let attempt = 0; attempt < 2 && !dash; attempt++) {
            try {
                [dash] = await Promise.all([
                    context.waitForEvent('page', { timeout: 15000 }),
                    page_.evaluate(() => window.__gmMenu['⚙️ 설정 (Settings)']())
                ]);
            } catch (e) {
                if (attempt === 1) throw e;
                await sleep(1500);
            }
        }
        await dash.waitForLoadState();
        await sleep(800);
        // 메뉴의 "설정"으로 열면 설정 탭이 기본이므로 다운로드 탭으로 전환
        await dash.click('[data-tab="download"]').catch(() => {});
        await sleep(300);
        return dash;
    };

    let result = { scenario, ok: false };
    try {
        if (baseScenario === 'stale-cooldown') {
            // 이전 캡차로 15분 쉬는 시간 + 일시 정지가 남아 있는 상태에서 새 범위 다운로드를 시작해도 끝까지 받아야 함
            await page.evaluate(() => {
                GM_setValue('TOKI_PACING_STATE', { level: 4, okStreak: 0, softFailStreak: 0, backoffCount: 4, cooldownUntil: Date.now() + 15 * 60 * 1000, cooldownReason: '캡차(보안 확인) 화면 감지', lastSignalAt: Date.now(), sinceRest: 0, restUntil: 0 });
                GM_setValue('TOKI_QUEUE_PAUSED', true);
            });
            const dash = await openDashboard();
            await dash.fill('#toki-range-input', '1-2');
            await dash.click('#toki-btn-down-range');
            await waitFor(async () => (await savedFiles()).length >= 2, 240000, '쉬는 시간이 남아 있던 상태에서 회차 2개 저장');
            result.ok = true;
        } else if (baseScenario === 'range' || baseScenario === 'captcha') {
            const dash = await openDashboard();
            await dash.click('[data-tab="download"]').catch(() => {});
            await dash.fill('#toki-range-input', '1-2');
            await dash.click('#toki-btn-down-range');
            await waitFor(async () => (await savedFiles()).length >= 2, 120000, '회차 2개 저장');
            result.ok = true;
        } else if (baseScenario === 'captcha-stuck') {
            // 확인 화면이 풀리지 않으면 60초 뒤 대기열 일시 정지 + 알림이 떠야 함
            const dash = await openDashboard();
            await dash.fill('#toki-range-input', '1');
            await dash.click('#toki-btn-down-range');
            await waitFor(() => page.evaluate(() => GM_getValue('TOKI_QUEUE_PAUSED', false)), 120000, '캡차 지속 시 일시 정지');
            await waitFor(() => logs.some(l => l.includes('DIALOG') && l.includes('보안 확인')), 10000, '캡차 알림 표시');
            result.ok = true;
        } else if (baseScenario === 'generic-chain') {
            // 회차 제목이 전부 "웹툰 미리보기"인 작품: 합본 목차가 "1화, 2화, 3화"여야 함
            await page.evaluate((novel) => { if (novel) { GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'txt'); } else { GM_setValue('TOKI_DOWNLOAD_POLICY', 'zipOfCbzs'); } }, IS_NOVEL);
            const dash = await openDashboard();
            await dash.click('#toki-btn-chain-start');
            await waitFor(async () => (await savedFiles()).some(n => /\((1-3화)\)\.(zip|txt|epub)$/.test(n)), 200000, '합본 저장');
            await sleep(800);
            const name = (await savedFiles()).find(n => /\.txt$/.test(n));
            const text = name ? await page.evaluate((n) => GM_getValue(`__E2E_TEXT_${n}`, ''), name) : '';
            const heads = text.match(/^=== .* ===$/gm) || [];
            result.txtHeads = heads;
            if (IS_NOVEL && heads.join('|') !== '=== 1화 ===|=== 2화 ===|=== 3화 ===') throw new Error(`목차 제목이 1화/2화/3화가 아님: ${heads.join(' / ')}`);
            result.ok = true;
        } else if (baseScenario === 'chain-from') {
            // 지정한 회차(2화)부터 다음화로 끝까지 → (2-3화) 합본
            await page.evaluate((novel) => { if (novel) { GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'txt'); } else { GM_setValue('TOKI_DOWNLOAD_POLICY', 'zipOfCbzs'); } }, IS_NOVEL);
            const dash = await openDashboard();
            await dash.fill('#toki-chain-start', '2');
            await dash.click('#toki-btn-chain-start');
            await waitFor(async () => (await savedFiles()).some(n => /\((2-3화)\)\.(zip|txt|epub)$/.test(n)), 200000, '2화부터 3화까지 합본 저장');
            const ep1Hits = site.hits.filter(h => /\/(ep)?1$/.test(h));
            if (ep1Hits.length) throw new Error(`1화를 받음: ${ep1Hits.join(', ')}`);
            result.ok = true;
        } else if (baseScenario === 'chain-resume-done') {
            // 순서대로 받기가 1화에서 "끝남"으로 기록되고 대기열이 빈 상태에서 이어받기 →
            // 바로 1화짜리 합본을 저장하지 않고, 마지막 회차를 다시 열어 다음화를 찾아 3화까지 받아야 함
            await page.evaluate((novel) => { if (novel) { GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'txt'); } else { GM_setValue('TOKI_DOWNLOAD_POLICY', 'zipOfCbzs'); } }, IS_NOVEL);
            let dash = await openDashboard();
            await dash.click('#toki-btn-chain-start');
            await waitFor(() => page.evaluate(() => Object.values(GM_getValue('TOKI_MERGE_SESSIONS', {})).some(s => (s.storedIds || []).length >= 1)), 90000, '1화 보관');
            for (const p of context.pages()) { if (p !== page) await p.close().catch(() => {}); }
            await page.evaluate(() => {
                const chains = GM_getValue('TOKI_CHAINS', {});
                const sessions = GM_getValue('TOKI_MERGE_SESSIONS', {});
                const sess = Object.values(sessions)[0];
                Object.values(chains).forEach(c => {
                    c.status = 'done'; c.stopReason = '다음화 링크가 없어 마지막 화로 판단했습니다';
                    c.count = 1; c.seen = c.seen.slice(0, 1); c.lastUrl = sess.items[0].url;
                });
                sess.items = sess.items.slice(0, 1);
                sess.storedIds = sess.storedIds.slice(0, 1);
                GM_setValue('TOKI_CHAINS', chains);
                GM_setValue('TOKI_MERGE_SESSIONS', sessions);
                GM_setValue('TOKI_DOWNLOAD_QUEUE', GM_getValue('TOKI_DOWNLOAD_QUEUE', []).filter(q => !q.chainId));
            });
            await page.reload();
            await sleep(2500);
            dash = await openDashboard();
            await waitFor(() => dash.$('[data-work-action="resume-session"]'), 10000, '이어받기 버튼 표시');
            await dash.click('[data-work-action="resume-session"]');
            await waitFor(async () => (await savedFiles()).some(n => /\((1-3화)\)\.(zip|txt|epub)$/.test(n)), 200000, '이어받은 뒤 3화까지 합본 저장');
            const files = await savedFiles();
            if (files.some(n => /\((1화)\)/.test(n))) throw new Error(`이어받기 직후 1화짜리 합본이 먼저 저장됨: ${files.join(', ')}`);
            result.ok = true;
        } else if (baseScenario === 'chain-captcha-giveup' || baseScenario === 'chain-unknown-block') {
            // chain-captcha-giveup: 2화 캡차에서 수집 창이 닫혀 재시도를 모두 소진 → 캡차가 풀린 뒤 이어받기 → 2화만 받고 저장하지 말고 3화까지 받아야 함
            // chain-unknown-block: 2화에서 캡차로 알아볼 수 없는 차단 화면 → 빈 회차를 성공으로 치지 말고 다시 시도해 3화까지 받아야 함
            await page.evaluate((novel) => { if (novel) { GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'txt'); } else { GM_setValue('TOKI_DOWNLOAD_POLICY', 'zipOfCbzs'); } }, IS_NOVEL);
            let dash = await openDashboard();
            await dash.click('#toki-btn-chain-start');
            // 목록에서 마지막 회차 번호를 알 수 없는 경우로 가정 (마지막 화 판단이 가장 약한 조건)
            await waitFor(() => page.evaluate(() => {
                const c = GM_getValue('TOKI_CHAINS', {});
                if (!Object.keys(c).length) return false;
                Object.values(c).forEach(x => { x.knownMaxNum = null; });
                GM_setValue('TOKI_CHAINS', c);
                return true;
            }), 20000, '순서대로 받기 시작');
            if (baseScenario === 'chain-captcha-giveup') {
                await waitFor(() => page.evaluate(() => GM_getValue('TOKI_DOWNLOAD_QUEUE', []).some(q => q.episodeNum === '2' && q.captchaSince)), 120000, '2화 캡차 감지');
                // 이미 두 번 실패한 것으로 두고 수집 창을 닫음 → 세 번째 실패로 확정
                await page.evaluate(() => GM_setValue('TOKI_DOWNLOAD_QUEUE', GM_getValue('TOKI_DOWNLOAD_QUEUE', []).map(q => q.episodeNum === '2' ? { ...q, retryCount: 2 } : q)));
                for (const p of context.pages()) { if (p !== page && /\/(ep)?2$/.test(p.url())) await p.close().catch(() => {}); }
                await waitFor(() => page.evaluate(() => Object.values(GM_getValue('TOKI_MERGE_SESSIONS', {})).some(s => s.status === 'attention')), 60000, '합본 보류 상태');
                if ((await savedFiles()).length) throw new Error('이어받기 전에 합본이 저장됨');
                site.options.stuckCaptchaEp = null;
                await dash.close().catch(() => {});
                dash = await openDashboard();
                await waitFor(() => dash.$('[data-work-action="resume-session"]'), 10000, '이어받기 버튼 표시');
                await dash.click('[data-work-action="resume-session"]');
            }
            await waitFor(async () => (await savedFiles()).length > 0, 240000, '합본 저장');
            const files = await savedFiles();
            if (!files.some(n => /\(1-3화\)\.(zip|txt|epub)$/.test(n))) throw new Error(`3화까지 받기 전에 합본이 저장됨: ${files.join(', ')}`);
            result.ok = true;
        } else if (baseScenario === 'chain-captcha' || baseScenario === 'chain-stall') {
            // chain-captcha: 2화에서 사이트 자체 캡차 화면 → 풀린 뒤 이어서 3화까지 합본 (캡차 화면을 마지막 화로 오판하지 않아야 함)
            // chain-stall: 2화 페이지에 다음화 링크가 한 번 빠짐 → 목록상 3화까지 있으므로 "멈춤"(합본 보류) → 이어서 받기 → 3화까지 합본
            await page.evaluate((novel) => { if (novel) { GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'txt'); } else { GM_setValue('TOKI_DOWNLOAD_POLICY', 'zipOfCbzs'); } }, IS_NOVEL);
            let dash = await openDashboard();
            await dash.click('#toki-btn-chain-start');
            if (baseScenario === 'chain-stall') {
                await waitFor(() => page.evaluate(() => Object.values(GM_getValue('TOKI_CHAINS', {})).some(c => c.status === 'stalled')), 120000, '다음화 링크 누락 시 멈춤 상태');
                await sleep(4000);
                const early = await savedFiles();
                if (early.length) throw new Error(`멈춤 상태인데 합본이 저장됨: ${early.join(', ')}`);
                await dash.close().catch(() => {});
                dash = await openDashboard();
                await waitFor(() => dash.$('[data-work-action="resume-session"]'), 10000, '이어서 받기 버튼 표시');
                await dash.click('[data-work-action="resume-session"]');
            }
            await waitFor(async () => (await savedFiles()).some(n => /\((1-3화)\)\.(zip|txt|epub)$/.test(n)), 200000, '3화까지 합본 저장');
            const files = await savedFiles();
            if (files.some(n => /\((1-2화|1화)\)/.test(n))) throw new Error(`중간 회차에서 합본이 먼저 저장됨: ${files.join(', ')}`);
            result.ok = true;
        } else if (baseScenario === 'chain-zero' || baseScenario === 'chain-zero-ordinal' || baseScenario === 'range-zero') {
            // 프롤로그(0화)가 있는 작품: 0화부터 받아야 함
            await page.evaluate((novel) => { if (novel) { GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'txt'); } else { GM_setValue('TOKI_DOWNLOAD_POLICY', 'zipOfCbzs'); } }, IS_NOVEL);
            await page.reload();
            await sleep(1500);
            const dash = await openDashboard();
            if (baseScenario === 'range-zero') {
                await dash.fill('#toki-range-input', '0-1');
                await dash.click('#toki-btn-down-range');
            } else {
                if (baseScenario === 'chain-zero') await dash.fill('#toki-chain-start', '0');
                await dash.click('#toki-btn-chain-start');
            }
            const range = baseScenario === 'range-zero' ? '(0-1화)' : '(0-3화)';
            await waitFor(async () => (await savedFiles()).some(n => n.includes(range)), 200000, `${range} 합본 저장`);
            if (!site.hits.some(h => /\/(ep)?0$/.test(h))) throw new Error('0화 페이지를 열지 않음');
            result.ok = true;
        } else if (baseScenario === 'waitlist') {
            // 웹툰을 담아 바로 시작 → 다른 탭에서 소설을 담음 → 웹툰이 끝난 뒤에만 소설을 시작해 둘 다 저장
            await page.evaluate(() => { GM_setValue('TOKI_DOWNLOAD_POLICY', 'zipOfCbzs'); GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'txt'); });
            const dash = await openDashboard();
            await dash.click('#toki-btn-waitlist-add');
            await waitFor(() => site.hits.some(h => /ep1$/.test(h)), 60000, '첫 작품 시작');
            const pageB = await context.newPage();
            await pageB.goto(`${site.origin}/novel/200`);
            await sleep(1500);
            const dashB = await openDashboard(pageB);
            await dashB.click('#toki-btn-waitlist-add');
            await waitFor(() => page.evaluate(() => GM_getValue('TOKI_WAITLIST', []).length === 1), 20000, '두 번째 작품 담기');
            if (!await waitFor(() => dashB.$('[data-work-action="waitlist-remove"]'), 5000, '대기리스트 표시')) throw new Error('대기리스트가 보이지 않음');
            if (process.env.E2E_SHOT) await dashB.screenshot({ path: process.env.E2E_SHOT });
            // 담은 뒤에는 그 작품 탭을 닫아도 됨
            await dashB.close();
            await pageB.close();
            await waitFor(async () => (await savedFiles()).some(n => /테스트웹툰.*1-3화/.test(n)), 150000, '첫 작품 저장');
            if (site.hits.some(h => /\/novel\/200\/\d/.test(h))) throw new Error('첫 작품이 끝나기 전에 두 번째 작품을 시작함');
            await waitFor(async () => (await savedFiles()).some(n => /테스트소설.*1-3화/.test(n)), 150000, '두 번째 작품 저장');
            result.ok = true;
        } else if (baseScenario === 'save-folder') {
            // 폴더 선택창은 자동화할 수 없으므로 브라우저 내부 폴더(OPFS)를 고른 것으로 흉내 냄
            const dash = await openDashboard();
            await dash.evaluate(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('picked', { create: true }); });
            await dash.click('[data-tab="settings"]');
            await dash.click('#toki-btn-folder-pick');
            await waitFor(() => dash.evaluate(() => document.getElementById('toki-folder-status').textContent.includes('picked')), 10000, '폴더 지정 표시');
            await dash.click('[data-tab="download"]');
            const inFolder = () => page.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('picked'); const out = []; for await (const [n, h] of d.entries()) out.push([n, (await h.getFile()).size]); return out; });
            for (const count of [1, 2]) {
                await dash.fill('#toki-range-input', '1');
                await dash.click('#toki-btn-down-range');
                await waitFor(async () => (await inFolder()).filter(f => /\.cbz$/.test(f[0]) && f[1] > 0).length >= count, 90000, `폴더에 ${count}번째 저장`);
                await sleep(1500);
            }
            result.folder = await inFolder();
            if (!result.folder.some(f => / \(1\)\.cbz$/.test(f[0]))) throw new Error('같은 이름 파일을 덮어씀');
            if ((await savedFiles()).length) throw new Error('지정한 폴더가 아니라 다운로드로 저장됨');
            result.ok = true;
        } else if (baseScenario === 'chain') {
            await page.evaluate((novel) => { if (novel) { GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'txt'); } else { GM_setValue('TOKI_DOWNLOAD_POLICY', 'zipOfCbzs'); } }, IS_NOVEL);
            const dash = await openDashboard();
            await dash.click('#toki-btn-chain-start');
            await waitFor(async () => (await savedFiles()).some(n => /\((1-3화)\)\.(zip|txt|epub)$/.test(n)), 150000, '합본 ZIP 저장');
            result.ok = true;
        } else if (baseScenario === 'domain-switch') {
            // 도메인 A에서 합본 다운로드 → 1화 보관 후 도메인 A를 떠남 → 도메인 B 페이지에서 "현재 도메인으로 바꿔 이어받기"
            await page.evaluate((novel) => { if (novel) { GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'txt'); } else { GM_setValue('TOKI_DOWNLOAD_POLICY', 'zipOfCbzs'); } }, IS_NOVEL);
            let dash = await openDashboard();
            await dash.fill('#toki-range-input', '1-3');
            await dash.click('#toki-btn-down-range');
            await waitFor(() => page.evaluate(() => Object.values(GM_getValue('TOKI_MERGE_SESSIONS', {})).some(s => (s.storedIds || []).length >= 1)), 90000, '도메인 A에서 첫 회차 보관');
            for (const p of context.pages()) { if (p !== page) await p.close().catch(() => {}); }
            // 원래 탭(A)은 열어 둔 채(캡차로 멈춘 상황 가정) 도메인 B로 이동한 새 탭에서 가져오기
            await page.evaluate(() => GM_setValue('TOKI_QUEUE_PAUSED', true));
            const pageA = page;
            page = await context.newPage();
            attach(page, 'mainB');
            await page.goto(`${site.originB}${LIST_PATH}`);
            await sleep(2500);
            dash = await openDashboard();
            await waitFor(() => dash.$('[data-work-action="resume-session-here"]'), 10000, '현재 도메인으로 이어받기 버튼 표시');
            await dash.click('[data-work-action="resume-session-here"]');
            await pageA.close().catch(() => {});
            await waitFor(async () => (await savedFiles()).some(n => /\((1-3화)\)\.(zip|txt|epub)$/.test(n)), 150000, '도메인 B에서 이어받은 뒤 합본 ZIP 저장');
            const hostB = new URL(site.originB).host;
            const bEpisodes = site.hits.filter(h => h.startsWith(hostB) && /\/(ep)?\d+$/.test(h));
            result.domainBEpisodeHits = bEpisodes;
            if (!bEpisodes.some(h => /(ep)?[23]$/.test(h))) throw new Error('도메인 B에서 남은 회차를 받지 않음');
            result.ok = true;
        } else if (baseScenario === 'epub-info') {
            // novel-epub-info: 합본 EPUB의 목차(소제목 포함)와 저자란
            await page.evaluate(() => { GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'epub'); });
            const dash = await openDashboard();
            await dash.fill('#toki-range-input', '1-3');
            await dash.click('#toki-btn-down-range');
            const epub = await waitFor(() => page.evaluate(() => { const n = GM_getValue('__E2E_SAVED_FILES', []).find(f => /\.epub$/.test(f)); return n && GM_getValue(`__E2E_EPUB_${n}`, null); }), 200000, '합본 EPUB 저장');
            result.toc = [...epub.ncx.matchAll(/<navLabel><text>(.*?)<\/text>/g)].map(m => m[1]);
            result.author = (/<dc:creator[^>]*>(.*?)</.exec(epub.opf) || [])[1];
            if (result.toc.join('|') !== '1화|2화 - 새로운 시작|3화') throw new Error(`목차 오류: ${result.toc}`);
            if (result.author !== '홍길동') throw new Error(`저자란 오류: ${result.author}`);
            result.ok = true;
        } else if (baseScenario === 'image-type') {
            const dash = await openDashboard();
            await dash.fill('#toki-range-input', '1');
            await dash.click('#toki-btn-down-range');
            const files = await waitFor(() => page.evaluate(() => { const n = GM_getValue('__E2E_SAVED_FILES', [])[0]; return n && GM_getValue(`__E2E_ZIP_${n}`, null); }), 90000, 'CBZ 저장');
            result.files = files;
            const exts = files.filter(f => f.startsWith('image_')).map(f => f.split('.').pop()).join();
            if (exts !== 'png,gif,webp') throw new Error(`이미지 확장자 오류: ${files}`);
            result.ok = true;
        } else if (baseScenario === 'close-stuck') {
            // 수집 창의 window.close()가 듣지 않고, 원래 탭도 새로고침되어 창 참조를 잃은 상황 → 원래 탭이 대신 닫아야 함
            const dash = await openDashboard();
            await dash.fill('#toki-range-input', '1');
            await dash.click('#toki-btn-down-range');
            await waitFor(() => logs.some(l => /TokiSync:Worker/.test(l)) && site.hits.some(h => /ep1$/.test(h)), 60000, '수집 창 시작');
            await waitFor(() => page.evaluate(() => GM_getValue('TOKI_DOWNLOAD_QUEUE', []).some(q => q.status === 'processing' && q.progressPercent >= 10)), 60000, '수집 시작');
            await page.reload();
            await waitFor(() => logs.some(l => l.includes('자체 파기')), 90000, '수집 창의 닫기 시도');
            await waitFor(() => !context.pages().some(p => /\/ep1$/.test(p.url())), 10000, '남은 수집 창 회수');
            result.ok = true;
        } else if (baseScenario === 'dashboard') {
            // 대시보드 창은 하나만, 앞으로 끌어오지 않고, 알림창 대신 안쪽 알림, 원래 페이지를 떠나면 함께 닫힘
            const shot = async (d, name) => { if (process.env.E2E_SHOT_DIR) await d.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, `dash-${name}.png`) }); };
            const dashCount = async () => (await Promise.all(context.pages().map(p => p.evaluate(() => window.name).catch(() => '')))).filter(n => n.startsWith('TokiSync_Dashboard')).length;
            let dash = await openDashboard();
            result.size = await dash.evaluate(() => [innerWidth, innerHeight]);
            await dash.evaluate(() => { window.__focused = 0; window.focus = () => { window.__focused++; }; });
            for (const tab of ['settings', 'tools', 'logs', 'progress', 'download']) {
                await dash.click(`[data-tab="${tab}"]`);
                const over = await dash.evaluate(() => { const b = document.querySelector('.toki-modal-body'); return b.scrollWidth - b.clientWidth; });
                if (over > 0) throw new Error(`${tab} 탭이 가로로 ${over}px 넘침`);
                await shot(dash, tab);
            }
            await dash.fill('#toki-range-input', '99');
            await dash.click('#toki-btn-down-range');
            await waitFor(() => dash.$('#toki-notices .toki-notice'), 20000, '대시보드 안쪽 알림');
            await shot(dash, 'notice');
            if (logs.some(l => l.includes('DIALOG'))) throw new Error('일반 알림이 알림창으로 뜸');
            await dash.click('#toki-notices button');
            await dash.fill('#toki-range-input', '1-3');
            await dash.click('#toki-btn-down-range');
            await waitFor(() => dash.evaluate(() => !!document.querySelector('.toki-worker-progress-item')), 60000, '진행 표시');
            await shot(dash, 'running-download');
            await dash.click('[data-tab="progress"]');
            await shot(dash, 'running-progress');
            await waitFor(async () => (await savedFiles()).length >= 1, 120000, '첫 회차 저장');
            if (await dashCount() !== 1) throw new Error(`대시보드 창이 ${await dashCount()}개`);
            const focused = await dash.evaluate(() => window.__focused);
            if (focused) throw new Error(`대시보드가 앞으로 끌려 나옴 (${focused}회)`);
            await page.reload();
            await waitFor(async () => (await dashCount()) === 0, 10000, '원래 페이지를 떠나면 대시보드도 닫힘');
            const rect = await page.evaluate(() => GM_getValue('TOKI_DASHBOARD_RECT', null));
            if (!rect || rect.width !== result.size[0]) throw new Error(`창 크기가 저장되지 않음: ${JSON.stringify(rect)}`);
            await sleep(1500);
            dash = await openDashboard();
            await dash.waitForSelector('.toki-work-card');
            await shot(dash, 'resume');
            await dash.setViewportSize({ width: 360, height: 640 });
            await shot(dash, 'narrow');
            await dash.setViewportSize({ width: 540, height: 660 });
            await dash.emulateMedia({ colorScheme: 'dark' });
            await shot(dash, 'dark');
            await dash.click('[data-tab="progress"]');
            await shot(dash, 'dark-progress');
            result.ok = true;
        } else if (baseScenario === 'resume') {
            await page.evaluate((novel) => { if (novel) { GM_setValue('TOKI_NOVEL_MODE', 'singleVolume'); GM_setValue('TOKI_NOVEL_FORMAT', 'txt'); } else { GM_setValue('TOKI_DOWNLOAD_POLICY', 'zipOfCbzs'); } }, IS_NOVEL);
            let dash = await openDashboard();
            await dash.fill('#toki-range-input', '1-3');
            await dash.click('#toki-btn-down-range');
            // 첫 회차가 보관되면 원래 탭을 새로고침 (작업 중단 상황 재현)
            await waitFor(() => page.evaluate(() => Object.values(GM_getValue('TOKI_MERGE_SESSIONS', {})).some(s => (s.storedIds || []).length >= 1)), 90000, '첫 회차 보관');
            await dash.close().catch(() => {});
            await page.reload();
            await sleep(2500);
            dash = await openDashboard();
            await waitFor(() => dash.$('[data-work-action="resume-session"]'), 10000, '이어받기 버튼 표시');
            await dash.click('[data-work-action="resume-session"]');
            await waitFor(async () => (await savedFiles()).some(n => /\((1-3화)\)\.(zip|txt|epub)$/.test(n)), 150000, '이어받은 뒤 합본 ZIP 저장');
            result.ok = true;
        }
    } catch (e) {
        result.error = e.message;
    }
    result.downloads = await savedFiles();
    // [v1.27.0] 저장 파일명에 사이트 이름이 남아 있으면 실패
    const branded = result.downloads.filter(n => /뉴토끼|북토끼|마나토끼|newtoki|booktoki|manatoki/i.test(n));
    if (branded.length) {
        result.ok = false;
        result.error = `파일명에 사이트 이름이 남음: ${branded.join(', ')}`;
    }
    // 합본 TXT의 목차(소목차) 제목·머리글에 사이트 이름이 남았는지 검사
    for (const name of result.downloads.filter(n => /\.txt$/i.test(n) && !/리포트/.test(n))) {
        await sleep(500);
        const text = await page.evaluate((n) => GM_getValue(`__E2E_TEXT_${n}`, ''), name).catch(() => '');
        const heads = (text.match(/^=== .* ===$/gm) || []);
        result.txtHeads = heads;
        if (/뉴토끼|북토끼|마나토끼|newtoki|booktoki|manatoki/i.test(text)) {
            result.ok = false;
            result.error = `TXT 내용(목차 제목 등)에 사이트 이름이 남음: ${heads.join(' / ')}`;
        }
    }
    if (pageErrors.length) {
        result.ok = false;
        result.error = `페이지 오류 발생: ${pageErrors.slice(0, 3).join(' | ')}`;
    }
    result.pages = await Promise.all(context.pages().map(async p => `${p.url()} name=${await p.evaluate(() => window.name).catch(() => '?')} worker=${await p.evaluate(() => !!window.tokisync_worker_extractor_initialized).catch(() => '?')} shim=${await p.evaluate(() => !!window.__gmShimInstalled).catch(() => '?')}`));
    result.queue = await page.evaluate(() => GM_getValue('TOKI_DOWNLOAD_QUEUE', [])).catch(() => 'n/a');
    result.paused = await page.evaluate(() => GM_getValue('TOKI_QUEUE_PAUSED', false)).catch(() => 'n/a');
    fs.writeFileSync(LOG_FILE, logs.join('\n'), 'utf8');
    console.log(JSON.stringify({ pages: result.pages, ...result, queue: Array.isArray(result.queue) ? result.queue.map(q => `${q.episodeTitle}:${q.status}:${q.stage}:${q.errorMsg || ''}`) : result.queue, log: LOG_FILE }, null, 2));
    await browser.close();
    site.server.close();
    process.exit(result.ok ? 0 : 1);
})();
