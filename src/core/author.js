/**
 * 작가명 정리: 사이트의 작품 정보 칸에는 "작품명 작가 명초 장르 로맨스 …"처럼 여러 정보가 섞여 있어 작가명만 골라냅니다.
 */

import { stripSiteBrand } from './title-clean.js';

const NEXT_LABEL = '장르|발행구분|발행|연재|완결|분류|태그|출판사?|플랫폼|상태|조회|추천|북마크|작품|줄거리|소개|첫회보기|소설목록|업데이트|최신화';
const RE_LABELED = new RegExp(`(?:작가|저자|글쓴이|지은이)(?!의|님)\\s*[:：]?\\s*(.+?)\\s*(?:\\s(?:${NEXT_LABEL})|장르|발행구분|[\\n|]|$)`);
const RE_NOT_NAME = new RegExp(`(?:^|\\s)(?:${NEXT_LABEL})(?=\\s|$)|unknown|미상`, 'i');
const MAX_LEN = 40;

/** @returns {string} 작가명. 알아낼 수 없으면 빈 문자열 */
export const cleanAuthor = (raw, seriesTitle = '') => {
    const text = stripSiteBrand(String(raw || '')).trim();
    const m = RE_LABELED.exec(text);
    // 작품명에 "작가"가 들어 있으면 뒤쪽 "작가"가 실제 표시
    const name = (m ? m[1].split(/(?:^|\s)작가\s*[:：]?\s+/).pop() : text).replace(/\s+/g, ' ').trim();
    const same = seriesTitle && name.replace(/\s/g, '') === String(seriesTitle).replace(/\s/g, '');
    return (!name || name.length > MAX_LEN || same || RE_NOT_NAME.test(name)) ? '' : name;
};

const KEY = 'TOKI_AUTHORS';
const MAX_SAVED = 300;

/** 작품 페이지에서 읽은 작가명을 기억해, 회차 페이지에서 시작해 작가 정보가 없을 때 사용 */
export const rememberAuthor = (seriesTitle, author) => {
    const key = stripSiteBrand(String(seriesTitle || '')).replace(/\s+/g, '');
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
