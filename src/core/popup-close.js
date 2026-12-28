/**
 * 스스로 닫히지 못한 수집 창을 원래 탭이 대신 닫음.
 *
 * 수집 창의 window.close()는 캡차 등으로 여러 페이지를 거친 뒤 브라우저가 무시할 수 있습니다.
 * 원래 탭이 새로고침되어 창 참조를 잃은 경우에도, 요청을 보낸 창(event.source)을 바로 닫으므로 회수됩니다.
 */

import { registerIpcListener, sendToParent } from './ipc-broker.js';

/** 수집 창에서 호출: 스스로 닫고, 그래도 남아 있으면 원래 탭에 닫아 달라고 요청 */
export const closeWorkerWindow = () => {
    window.close();
    // 정상적으로 닫히면 아래 타이머는 실행되지 않음
    [700, 4000].forEach(ms => setTimeout(() => sendToParent('WORKER_CLOSE_REQUEST'), ms));
};

/** 원래 탭에서 호출: 닫기 요청을 받아 처리. 요청한 창 자신만 닫으므로 출처가 달라도(미러 도메인) 허용 */
export const installWorkerCloser = () => registerIpcListener(({ type, sourceEvent }) => {
    if (type !== 'WORKER_CLOSE_REQUEST') return;
    const popup = sourceEvent && sourceEvent.source;
    if (!popup || popup === window || popup.closed) return;
    console.log('[WorkerController] 스스로 닫히지 못한 수집 창을 닫습니다.');
    popup.close();
}, { listenerId: 'worker_closer', trustSource: () => true });
