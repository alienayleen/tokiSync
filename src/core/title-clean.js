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
export function stripSiteBrand(text) {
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
export function stripSiteBrandFromFilename(filename) {
    if (!filename || typeof filename !== 'string') return filename;
    const m = filename.match(/^(.*?)(\.[A-Za-z0-9]{1,5})?$/);
    const base = stripSiteBrand(m ? m[1] : filename) || (m ? m[1] : filename);
    return `${base}${(m && m[2]) || ''}`;
}

/**
 * 본문 맨 앞 몇 줄 중 사이트 이름만 있거나 "제목 - 뉴토끼" 같은 머리글 줄에서 사이트 이름 제거
 * (본문 중간은 건드리지 않음)
 */
export function stripSiteBrandFromBodyHead(text, headLines = 3) {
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
export function stripSiteBrandFromMeta(metadata = {}) {
    const out = { ...metadata };
    ['series', 'title', 'author', 'writer'].forEach(k => {
        if (typeof out[k] === 'string') out[k] = stripSiteBrand(out[k]) || (k === 'author' || k === 'writer' ? '' : out[k]);
    });
    return out;
}
