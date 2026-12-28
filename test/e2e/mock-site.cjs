/**
 * TokiSync E2E용 가짜 웹툰/소설 사이트
 * - /webtoon/100            : 작품 목록 (blacktoon_webtoon 규칙 구조)
 * - /webtoon/100/ep{N}      : 회차 뷰어 (이미지 3장, #goNextBtn 다음화 링크)
 * - /img/{N}-{k}.png        : 1x1 PNG
 * 옵션: prologue ('zero': 번호 칸이 빈 프롤로그가 1화 앞에 있음 | 'ordinal': 번호 칸이 순번이라 프롤로그=1, 1화=2), block429Ep (해당 회차의 이미지 요청에 429 응답), captchaEp (해당 회차를 캡차 화면으로)
 */
const http = require('http');

const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
);

async function createMockSite(options = {}) {
    const total = options.total || 3;
    const seriesTitle = options.seriesTitle || '테스트웹툰';
    const hits = [];
    const first = options.prologue ? 0 : 1;
    const episodes = Array.from({ length: total - first + 1 }, (_, i) => total - i); // 최신 회차가 앞
    const epName = (n) => (n === 0 ? '프롤로그' : `${n}화`);
    const listNo = (n) => (options.prologue === 'ordinal' ? n + 1 : (n === 0 ? '' : n));

    // 실제 사이트처럼 제목 곳곳에 사이트 이름이 섞여 있음 (저장 파일명에서 지워지는지 확인용)
    const listPage = () => `<!doctype html><html><head><meta charset="utf-8"><title>${seriesTitle} - 뉴토끼469</title>
<meta name="subject" content="${seriesTitle}"></head><body>
<h1 class="hero-v2-title">[뉴토끼] ${seriesTitle}</h1>
<ul class="ep-list-v2">
${episodes.map(n => `  <li class="ep-row-v2"><a class="ep-row-v2-link" href="/webtoon/100/ep${n}"><span class="ep-row-v2-no">${listNo(n)}</span><span class="ep-row-v2-title"><strong>${seriesTitle} ${epName(n)} - 뉴토끼469</strong></span></a></li>`).join('\n')}
</ul></body></html>`;

    // 그누보드식 자체 캡차 화면 (자동입력 방지 문자). customCaptchaEp 회차를 처음 열 때 1회 표시 후 몇 초 뒤 정상 화면으로(사용자가 푼 상황)
    const customCaptcha = (n) => {
        // 풀릴 때까지 계속 나오는 캡차 화면 (시험에서 options.stuckCaptchaEp = null로 바꾸면 풀린 것으로 봄)
        if (options.stuckCaptchaEp === n) {
            return `<!doctype html><html><head><meta charset="utf-8"><title>캡챠 인증</title></head><body>
<form action="/bbs/captcha_check.php" method="post"><input type="text" name="captcha_key" id="captcha_key"><p>자동입력 방지 문자를 입력해 주세요.</p></form></body></html>`;
        }
        // 캡차인지 알아볼 단서가 없는 차단 화면 (본문·이미지·다음화 링크 없음)을 1회 표시
        if (options.unknownBlockEp === n && !options._unknownBlockServed) {
            options._unknownBlockServed = true;
            return `<!doctype html><html><head><meta charset="utf-8"><title>접속 확인</title></head><body><p>접속을 확인하고 있습니다.</p></body></html>`;
        }
        if (options.customCaptchaEp === n && !options._customCaptchaServed) {
            options._customCaptchaServed = true;
            return `<!doctype html><html><head><meta charset="utf-8"><title>캡챠 인증</title><meta http-equiv="refresh" content="${options.captchaRefreshSec || 8}"></head><body>
<form action="/bbs/captcha_check.php" method="post"><img id="captcha_img" src="/plugin/kcaptcha/kcaptcha_image.php"><input type="text" name="captcha_key" id="captcha_key">
<p>자동입력 방지 문자를 입력해 주세요.</p><button type="submit">확인</button></form></body></html>`;
        }
        return null;
    };
    // missingNextOnceEp 회차는 처음 한 번 다음화 링크 없이 제공 (깨진 페이지 상황)
    const dropNextOnce = (n) => {
        if (options.missingNextOnceEp === n && !options._missingNextServed) {
            options._missingNextServed = true;
            return true;
        }
        return false;
    };

    // 실제 그누보드 회차 페이지처럼 비회원 댓글 작성란에 캡차 입력칸이 있음 (정상 페이지를 캡차 화면으로 오판하지 않는지 확인용)
    const commentForm = () => `<section id="bo_vc"><h2>댓글목록</h2></section>
<aside id="bo_vc_w"><form name="fviewcomment" action="/bbs/write_comment_update.php" method="post">
<textarea id="wr_content" name="wr_content"></textarea>
<div id="captcha" class="captcha"><img src="/plugin/kcaptcha/kcaptcha_image.php" class="captcha_img" alt=""><input type="text" name="captcha_key" id="captcha_key"><span>자동등록방지 숫자를 입력하세요</span></div>
<button type="submit">댓글등록</button></form></aside>`;

    const viewerPage = (n) => {
        const cc = customCaptcha(n);
        if (cc) return cc;
        if (options.captchaEp === n && !options._captchaSolved) {
            // 클라우드플레어 "Just a moment" 화면처럼 몇 초 뒤 자동 통과(새로고침). captchaStuck이면 계속 확인 화면
            if (!options.captchaStuck) options._captchaSolved = true;
            return `<!doctype html><html><head><meta charset="utf-8"><title>Just a moment...</title><meta http-equiv="refresh" content="${options.captchaRefreshSec || 8}"></head><body><div id="challenge-running">checking</div></body></html>`;
        }
        const next = (n < total && !dropNextOnce(n)) ? `<a id="goNextBtn" href="/webtoon/100/ep${n + 1}">다음화 ▶</a>` : `<a id="goNextBtn" href="#" class="disabled">다음화</a>`;
        return `<!doctype html><html><head><meta charset="utf-8"><title>${seriesTitle} ${epName(n)} | 뉴토끼469</title>
<meta property="og:title" content="${seriesTitle}"></head><body>
<div class="crumb"><a href="/webtoon/100">${seriesTitle}</a> <strong>${epName(n)}</strong></div>
<h1>${seriesTitle} ${epName(n)} - 뉴토끼469</h1>
<div class="vw-imgs">${[1, 2, 3].map(k => `<img src="/img/${n}-${k}.png" width="300" height="400">`).join('')}</div>
${next}
${commentForm()}
</body></html>`;
    };

    const novelTitle = options.novelTitle || '테스트소설';
    const novelListPage = () => `<!doctype html><html><head><meta charset="utf-8"><title>${novelTitle} | 북토끼300</title>
<meta name="subject" content="${novelTitle}"></head><body>
<h1 class="hero-v2-title">${novelTitle} - 북토끼300</h1>${options.authorInfo ? `\n<div class="view-content">${novelTitle} 작가 홍길동 장르 판타지 발행구분 완결 ${novelTitle} 작품 소개가 준비 중입니다. 북마크 첫회보기 소설목록 (0)</div>` : ''}
<ul class="novel-eps">
${episodes.map(n => `  <li class="ep-row-v2"><a href="/novel/200/${n}"><span class="ne-num">${listNo(n)}</span><span class="ne-title">${options.genericTitles ? '웹툰 미리보기' : `[북토끼] ${novelTitle} ${epName(n)}`}</span></a></li>`).join('\n')}
</ul></body></html>`;
    const novelViewerPage = (n) => {
        const cc = customCaptcha(n);
        if (cc) return cc;
        if (options.captchaEp === n && !options._captchaSolved) {
            if (!options.captchaStuck) options._captchaSolved = true;
            return `<!doctype html><html><head><meta charset="utf-8"><title>Just a moment...</title><meta http-equiv="refresh" content="${options.captchaRefreshSec || 8}"></head><body><div id="challenge-running">checking</div></body></html>`;
        }
        const next = (n < total && !dropNextOnce(n)) ? `<a id="goNextBtn" href="/novel/200/${n + 1}">다음화 ▶</a>` : `<a id="goNextBtn" href="#" class="disabled">다음화</a>`;
        const paras = [1, 2, 3, 4].map(k => `<p>${novelTitle} ${n}화의 ${k}번째 문단입니다. 본문이 충분히 길어야 추출 조건(50자 이상)을 만족합니다.</p>`).join('');
        return `<!doctype html><html><head><meta charset="utf-8"><title>${novelTitle} ${n}화</title>
<meta property="og:title" content="${novelTitle}"></head><body>
<div class="crumb"><a href="/novel/200">${novelTitle}</a> <strong>${epName(n)}</strong></div>
<h1 class="ne-h1">${options.genericTitles ? '뉴토끼 - 웹툰 미리보기' : `${novelTitle} ${epName(n)}${options.authorInfo && n === 2 ? ' - 새로운 시작' : ''} (북토끼300)`}</h1>
<article class="novel-viewer"><div class="theme-novel-content"></div></article>
<script>// 실제 사이트처럼 로드 직후 자바스크립트로 본문을 닫힌 Shadow DOM에 렌더링 (스크립트의 attachShadow 후킹은 그 전에 적용됨)
window.addEventListener('load', function () { setTimeout(function () { var host = document.querySelector('.theme-novel-content'); var sr = host.attachShadow({ mode: 'closed' }); sr.innerHTML = ${JSON.stringify('<style>p{margin:0 0 1em}</style>')} + ${JSON.stringify(paras)}; }, 300); });</script>
${next}
${commentForm()}
</body></html>`;
    };

    // 실제 Tampermonkey처럼 도메인과 무관하게 하나로 공유되는 GM 저장소 (모든 포트/호스트가 같은 메모리 사용)
    const gmStore = new Map();
    const gmChanges = [];
    let gmSeq = 0;
    const readBody = (req) => new Promise(r => { let b = ''; req.on('data', c => { b += c; }); req.on('end', () => r(b)); });
    const json = (res, obj) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

    const handler = async (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        let m;
        if (url.pathname === '/__gm/get') {
            const k = url.searchParams.get('k');
            return json(res, gmStore.has(k) ? { has: true, v: gmStore.get(k) } : { has: false });
        }
        if (url.pathname === '/__gm/set' || url.pathname === '/__gm/del') {
            const body = JSON.parse(await readBody(req) || '{}');
            const old = gmStore.has(body.k) ? gmStore.get(body.k) : undefined;
            if (url.pathname === '/__gm/set') gmStore.set(body.k, body.v); else gmStore.delete(body.k);
            gmChanges.push({ seq: ++gmSeq, k: body.k, old, nv: url.pathname === '/__gm/set' ? body.v : undefined, writer: body.writer });
            if (gmChanges.length > 5000) gmChanges.splice(0, gmChanges.length - 5000);
            return json(res, { seq: gmSeq });
        }
        if (url.pathname === '/__gm/changes') {
            const since = parseInt(url.searchParams.get('since') || '0', 10);
            return json(res, { seq: gmSeq, changes: gmChanges.filter(c => c.seq > since) });
        }
        hits.push(`${req.headers.host}${url.pathname}`);
        if (url.pathname === '/webtoon/100' || url.pathname === '/webtoon/100/') {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
            return res.end(listPage());
        }
        // 소설 (blacktoon_novel 규칙 구조): 목록 /novel/200, 회차 /novel/200/{n}
        if (url.pathname === '/novel/200' || url.pathname === '/novel/200/') {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
            return res.end(novelListPage());
        }
        if ((m = url.pathname.match(/^\/novel\/200\/(\d+)$/))) {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
            return res.end(novelViewerPage(parseInt(m[1], 10)));
        }
        if ((m = url.pathname.match(/^\/webtoon\/100\/ep(\d+)$/))) {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
            return res.end(viewerPage(parseInt(m[1], 10)));
        }
        if ((m = url.pathname.match(/^\/img\/(\d+)-(\d+)\.png$/))) {
            if (options.block429Ep === parseInt(m[1], 10)) {
                res.writeHead(429, { 'retry-after': '1' });
                return res.end('too many');
            }
            if (options.mislabeledImages && m[2] !== '1') {
                // 주소는 .png, 서버 표기는 jpeg인데 내용은 gif/webp
                res.writeHead(200, { 'content-type': 'image/jpeg', 'access-control-allow-origin': '*' });
                return res.end(Buffer.from((m[2] === '2' ? 'GIF89a' : 'RIFF\x10\0\0\0WEBP').padEnd(200, '\0'), 'latin1'));
            }
            res.writeHead(200, { 'content-type': 'image/png', 'access-control-allow-origin': '*' });
            return res.end(PNG);
        }
        res.writeHead(404);
        res.end('not found');
    };

    // 서로 다른 호스트명(127.0.0.1 / localhost)으로 같은 사이트를 두 도메인에서 제공 → 미러 도메인 전환 시험용
    const listen = (host) => new Promise(resolve => {
        const srv = http.createServer((req, res) => { handler(req, res).catch(e => { res.writeHead(500); res.end(String(e)); }); });
        srv.listen(0, host, () => resolve(srv));
    });
    const serverA = await listen('127.0.0.1');
    const serverB = await listen('localhost');
    const server = { close: () => { serverA.close(); serverB.close(); } };
    return {
        server,
        origin: `http://127.0.0.1:${serverA.address().port}`,
        originB: `http://localhost:${serverB.address().port}`,
        hits,
        options
    };
}

module.exports = { createMockSite };
