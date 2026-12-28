/**
 * 회차 번호 도우미: 0화(프롤로그)를 "번호 없음"과 구분해 다루고, 목록 순번과 제목 번호가 어긋난 목록을 맞춥니다.
 */

/** 정수 회차 번호 (0 포함). 읽을 수 없으면 null */
export const toEpisodeInt = (value) => {
    const n = parseInt(String(value ?? '').trim(), 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
};

/** 제목이 프롤로그(0화)인지 */
export const isPrologueTitle = (title) => /프롤로그|prologue|(^|[^\d])0+\s*(화|회|편)/i.test(String(title || ''));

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
export const numberEpisodes = (parsed, { complete = true } = {}) => {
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
export const findEpisode = (list, want) => {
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
