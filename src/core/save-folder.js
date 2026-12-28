/**
 * 저장 폴더 지정: 사용자가 고른 컴퓨터 폴더에 파일을 바로 저장합니다. (File System Access API)
 *
 * - Chrome·Edge 등에서만 됩니다. 지원하지 않거나 권한이 없으면 null을 돌려주고, 호출한 쪽이 일반 다운로드로 저장합니다.
 * - 폴더 정보는 사이트 주소(origin)별로 보관되므로 다른 도메인에서는 다시 골라야 합니다.
 * - 폴더 선택창과 권한 요청은 클릭한 창(대시보드)에서만 띄울 수 있어 popupWindow를 받습니다.
 */

const DB_NAME = 'tokisync_folder';
const STORE = 'handles';
const KEY = 'dir';
const MODE = { mode: 'readwrite' };

// permission: 'none'(지정 안 함) | 'granted' | 'prompt' | 'denied'
let state = { name: '', permission: 'none' };
export const getSaveFolderState = () => state;

const idb = (win, mode, fn) => new Promise((resolve, reject) => {
    const factory = win && win.indexedDB;
    if (!factory) return reject(new Error('IndexedDB를 사용할 수 없습니다.'));
    const timer = setTimeout(() => reject(new Error('IndexedDB 응답 없음')), 4000);
    const done = (cb) => (v) => { clearTimeout(timer); cb(v); };
    const req = factory.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => done(reject)(req.error);
    req.onsuccess = () => {
        const db = req.result;
        try {
            const tx = db.transaction(STORE, mode);
            const r = fn(tx.objectStore(STORE));
            tx.oncomplete = () => { db.close(); done(resolve)(r.result); };
            tx.onerror = tx.onabort = () => { db.close(); done(reject)(tx.error); };
        } catch (e) {
            db.close();
            done(reject)(e);
        }
    };
});

const mainWindow = () => (typeof window !== 'undefined' ? window : null);
const loadHandle = (win = mainWindow()) => idb(win, 'readonly', s => s.get(KEY));

/** 저장된 폴더와 권한 상태를 다시 읽음 */
export const refreshSaveFolder = async () => {
    try {
        const handle = await loadHandle();
        state = handle ? { name: handle.name || '선택한 폴더', permission: await handle.queryPermission(MODE) } : { name: '', permission: 'none' };
    } catch (e) {
        state = { name: '', permission: 'none' };
    }
    return state;
};

export const isSaveFolderSupported = (popupWindow) => !!popupWindow && typeof popupWindow.showDirectoryPicker === 'function';

/** 폴더 선택창을 띄워 저장 폴더로 지정 (취소하면 기존 상태 유지) */
export const pickSaveFolder = async (popupWindow) => {
    if (!isSaveFolderSupported(popupWindow)) throw new Error('이 브라우저는 폴더 지정을 지원하지 않습니다. Chrome이나 Edge에서 사용해 주세요.');
    let handle;
    try {
        handle = await popupWindow.showDirectoryPicker({ id: 'tokisync', mode: 'readwrite' });
    } catch (e) {
        if (e && e.name === 'AbortError') return state;
        throw e;
    }
    await idb(mainWindow(), 'readwrite', s => s.put(handle, KEY));
    return refreshSaveFolder();
};

/** 새로고침 뒤 풀린 폴더 권한을 다시 허용받음 */
export const allowSaveFolder = async (popupWindow) => {
    const handle = await loadHandle(popupWindow);
    if (handle) await handle.requestPermission(MODE);
    return refreshSaveFolder();
};

export const clearSaveFolder = async () => {
    await idb(mainWindow(), 'readwrite', s => s.delete(KEY));
    return refreshSaveFolder();
};

const exists = (dir, name) => dir.getFileHandle(name).then(() => true, (e) => {
    if (e && e.name === 'NotFoundError') return false;
    throw e;
});

/**
 * 지정한 폴더에 저장. 같은 이름이 있으면 덮어쓰지 않고 "이름 (1).확장자"로 저장
 * @returns {Promise<string|null>} 저장한 파일 이름. 폴더를 쓸 수 없으면 null
 */
export const saveToFolder = async (filename, blob) => {
    let dir;
    try {
        dir = await loadHandle();
    } catch (e) {
        return null;
    }
    if (!dir) return null;
    await refreshSaveFolder();
    if (state.permission !== 'granted') return null;

    const safe = filename.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '_');
    const dot = safe.lastIndexOf('.');
    const base = dot > 0 ? safe.slice(0, dot) : safe;
    const ext = dot > 0 ? safe.slice(dot) : '';
    let name = safe;
    for (let i = 1; await exists(dir, name); i++) name = `${base} (${i})${ext}`;

    try {
        const file = await dir.getFileHandle(name, { create: true });
        const out = await file.createWritable();
        await out.write(blob);
        await out.close();
        return name;
    } catch (e) {
        // 쓰다 만 빈 파일이 남지 않게 지우고 일반 다운로드로 넘김
        try { await dir.removeEntry(name); } catch (_) {}
        throw e;
    }
};
