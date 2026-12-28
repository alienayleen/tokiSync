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
export const detectImageExt = (buffer, contentType = '', url = '') =>
    fromBytes(buffer)
    || fromName((/image\/([\w+.-]+)/i.exec(contentType || '') || [])[1])
    || fromName((/\.(\w+)(?:[?#]|$)/.exec(url || '') || [])[1])
    || '.jpg';

export const imageMime = (ext) => MIME[ext] || 'image/jpeg';
