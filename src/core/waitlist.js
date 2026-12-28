/**
 * 대기리스트: 받을 작품을 여러 개 담아 두면 앞 작품이 끝난 뒤 다음 작품을 순서대로 받습니다.
 *
 * - 담을 때 시작 주소와 파서 규칙까지 저장하므로, 담은 뒤에는 그 작품 탭을 닫아도 됩니다.
 * - 이 탭에서 받기를 시작했을 때(armed)만 다음 작품으로 넘어갑니다.
 * - 앞 작품이 캡차·실패 등으로 멈추면 넘어가지 않고 기다립니다 (사이트에 요청을 더 보내지 않기 위함).
 */

import { getQueue, getQueuePaused, isTabAlive, TAB_ID } from './queue.js';
import { getChains } from './chain.js';
import { getMergeSessions, MERGE_STATUS } from './merge-session.js';
import { logger } from './logger.js';
import { EventBus, EVT } from './EventBus.js';

const KEY = 'TOKI_WAITLIST';
const LOCK_KEY = 'TOKI_WAITLIST_LOCK';
const LOCK_STALE_MS = 15000;

const read = () => {
    try { return (typeof GM_getValue !== 'undefined' && GM_getValue(KEY, [])) || []; } catch (e) { return []; }
};
const write = (list) => {
    if (typeof GM_setValue !== 'undefined') GM_setValue(KEY, list);
    EventBus.emit(EVT.UPDATE_PROGRESS);
};

export const getWaitlist = () => read();

/** @returns {boolean} 담았으면 true, 같은 작품이 이미 있으면 false */
export const addToWaitlist = (plan) => {
    const list = read();
    if (list.some(e => e.plan.seriesTitle === plan.seriesTitle)) return false;
    list.push({ id: `wait_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, addedAt: Date.now(), plan });
    write(list);
    return true;
};

export const removeFromWaitlist = (id) => write(read().filter(e => e.id !== id));

export const moveUpInWaitlist = (id) => {
    const list = read();
    const i = list.findIndex(e => e.id === id);
    if (i <= 0) return;
    [list[i - 1], list[i]] = [list[i], list[i - 1]];
    write(list);
};

// 사용자가 멈춘 작품을 두고 "다음 작품 시작"을 누른 경우: 그 작품은 더 기다리지 않음
const passedOver = new Set();

// 합본·순서대로 받기가 아닌 일반 받기에서 끝내 실패한 회차.
// 대기열은 모두 끝나면 실패 항목도 바로 지우므로, 지워지는 시점에 여기에 옮겨 둠 (새로 받기를 시작하면 비움)
const failedDownloads = new Set();
const failedKeys = (items) => items
    .filter(q => q.status === 'failed' && q.ownerTabId === TAB_ID && !q.mergeSessionId)
    .map(q => `${q.id}@${q.lastActivity || 0}`);

/** 이 탭에서 시작했지만 끝까지 받지 못하고 멈춘 작업 (끝남이 아닌데 받을 회차가 없음) */
const stoppedWorkIds = () => [
    ...getMergeSessions().filter(s => s.ownerTabId === TAB_ID && s.status === MERGE_STATUS.ATTENTION),
    ...getChains().filter(c => c.ownerTabId === TAB_ID && c.status !== 'done')
].map(x => x.id).concat([...failedDownloads], failedKeys(getQueue()));

/**
 * 다음 작품을 시작해도 되는지
 * @returns {'busy'|'blocked'|'idle'} busy=받는 중, blocked=이 탭의 앞 작품이 멈춰 확인 필요, idle=시작 가능
 */
export const getWorkStatus = () => {
    const queue = getQueue();
    const isActive = (q) => q.status === 'pending' || q.status === 'processing';
    if (queue.some(q => isActive(q) && isTabAlive(q.ownerTabId))) return 'busy';
    const sessions = getMergeSessions().filter(s => isTabAlive(s.ownerTabId));
    if (sessions.some(s => s.status === MERGE_STATUS.RUNNING || s.status === MERGE_STATUS.SAVING)) return 'busy';
    return stoppedWorkIds().some(id => !passedOver.has(id)) ? 'blocked' : 'idle';
};

let armed = false;
let launch = null;
let timer = null;
let advancing = false;

export const isWaitlistArmed = () => armed;

/** 이 탭에서 받기를 시작했음을 알림 → 끝나면 대기리스트의 다음 작품으로 넘어감 */
export const armWaitlist = () => {
    armed = true;
    failedDownloads.clear();
    if (!timer) timer = setInterval(() => { advanceWaitlist().catch(e => console.warn('[Waitlist] 진행 확인 실패:', e)); }, 3000);
};

const disarm = () => {
    armed = false;
    if (timer) clearInterval(timer);
    timer = null;
    EventBus.emit(EVT.UPDATE_PROGRESS);
};

/** @param {(plan: object, options: { auto: boolean }) => void} launcher 저장해 둔 작품을 실제로 시작하는 함수 */
export const initWaitlist = (launcher) => {
    launch = launcher;
    // 사용자가 수집을 중단하거나 대기열을 비우면 다음 작품도 자동으로 시작하지 않음
    EventBus.on(EVT.QUEUE_STOP_ALL, disarm);
    EventBus.on(EVT.QUEUE_RESET, disarm);
    EventBus.on(EVT.QUEUE_FAILED_CLEARED, ({ items }) => {
        failedKeys(items).forEach(key => { if (!passedOver.has(key)) failedDownloads.add(key); });
    });
    // 다른 탭에서 담거나 뺀 내용을 대시보드에 반영
    if (typeof GM_addValueChangeListener !== 'undefined') {
        GM_addValueChangeListener(KEY, (k, o, n, remote) => { if (remote) EventBus.emit(EVT.UPDATE_PROGRESS); });
    }
};

// 두 탭이 같은 작품을 동시에 시작하지 않도록: 이름을 적고 잠시 뒤에도 내 이름이면 진행
const acquireLock = async () => {
    const cur = GM_getValue(LOCK_KEY, null);
    if (cur && cur.tab !== TAB_ID && Date.now() - cur.at < LOCK_STALE_MS) return false;
    GM_setValue(LOCK_KEY, { tab: TAB_ID, at: Date.now() });
    await new Promise(r => setTimeout(r, 500));
    const now = GM_getValue(LOCK_KEY, null);
    return !!now && now.tab === TAB_ID;
};

/** 앞 작품이 끝났으면 다음 작품 시작 */
export const advanceWaitlist = async () => {
    if (!armed || advancing || !launch || getQueuePaused()) return;
    const status = getWorkStatus();
    if (status === 'busy') return;
    const waiting = read().length;
    if (status === 'blocked' || waiting === 0) {
        if (status === 'blocked' && waiting > 0) {
            logger.warn(`⏸️ [대기리스트] 앞 작품이 끝까지 받아지지 않아 다음 작품(${waiting}개)을 시작하지 않고 기다립니다. 앞 작품을 이어받거나, 대시보드에서 "다음 작품 시작"을 눌러 주세요.`, 'Waitlist');
        }
        disarm();
        return;
    }
    await startNext({ auto: true });
};

/** 맨 앞 작품을 꺼내 시작 (대시보드의 "다음 작품 시작" 버튼에서도 사용) */
export const startNext = async ({ auto = false } = {}) => {
    if (advancing) return false;
    advancing = true;
    try {
        if (!await acquireLock()) return false;
        if (getWorkStatus() === 'busy') return false;
        const [entry, ...rest] = read();
        if (!entry) return false;
        stoppedWorkIds().forEach(id => passedOver.add(id));
        write(rest);
        try {
            launch(entry.plan, { auto });
        } catch (e) {
            write([entry, ...read()]);
            disarm();
            throw e;
        }
        logger.info(`🗒️ [대기리스트] 다음 작품을 시작합니다: ${entry.plan.seriesTitle} (남은 작품 ${rest.length}개)`, 'Waitlist');
        return true;
    } finally {
        advancing = false;
        const lock = GM_getValue(LOCK_KEY, null);
        if (lock && lock.tab === TAB_ID) GM_setValue(LOCK_KEY, null);
    }
};
