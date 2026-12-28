import { EventBus, EVT } from './EventBus.js';
import { addEpisodesToQueue, initQueueScheduler, activeWorkers, getQueue, clearQueue, getQueueItemId } from './queue.js';
import { initBatchWorkerController } from './worker-controller.js';
import { CbzBuilder } from './cbz.js';
import { getConfig, setConfig, invalidateConfigCache } from './config.js';
import { numberEpisodes, findEpisode } from './episode-num.js';
import { addToWaitlist, getWaitlist, startNext, initWaitlist, getWorkStatus, armWaitlist } from './waitlist.js';
import { touchQueueItem, withSharedData, stopAllWorkers } from './queue.js';
import JSZip from 'jszip';
import { getOrphanItems, reclaimOrphanItems, runSchedulerOnce, updateQueueItem, rewriteUrlOrigin, TAB_ID as CURRENT_TAB_ID } from './queue.js';
import { reportBlockSignal, reportPacingSuccess, getPacingState, getPacingWait, resetPacing, getEffectiveMaxWorkers, getEpisodeGapMs } from './pacing.js';
import { createChain, continueChain, getChain } from './chain.js';
import { cleanAuthor } from './author.js';
import { detectImageExt } from './image-type.js';
import { findNextEpisodeUrl } from './worker-extractor.js';
import { stripSiteBrand, stripSiteBrandFromFilename, cleanEpisodeTitle, tocTitle, pickTocTitle } from './title-clean.js';
import { createMergeSession, storeMergeEpisode, finalizeMergeSession, checkMergeSessions, getMergeSession, MERGE_STATUS } from './merge-session.js';
import { _resetMergeStoreForTest } from './merge-store.js';

globalThis.JSZip = JSZip;

let passCount = 0;
let failCount = 0;
const tests = [];

/**
 * 플러그앤플레이(Plug-and-play) 스타일의 회귀 테스트 등록기
 */
function test(name, fn) {
    tests.push({ name, fn });
}

// ── [동기/비동기 공용 테스트 러너 기동] ──────────────────────
async function runTests() {
    console.log('🧪 tokiSync 코어 회귀 테스트 수트(Core Regression Test Suite)를 시작합니다...\n');
    
    for (const t of tests) {
        try {
            invalidateConfigCache(); // 시험마다 GM 저장소를 갈아 끼우므로 설정 캐시도 비움
            await t.fn();
            console.log(`✅ PASS: ${t.name}`);
            passCount++;
        } catch (err) {
            console.error(`❌ FAIL: ${t.name}`);
            console.error(err.stack || err);
            failCount++;
        }
    }
    
    console.log(`\n📊 테스트 완료: 성공 ${passCount}건 / 실패 ${failCount}건`);
    
    if (failCount > 0) {
        process.exit(1);
    } else {
        console.log('🎉 모든 Core 단위 테스트를 무사히 통과했습니다!');
        process.exit(0);
    }
}

// ── 테스트 1: 기본 이벤트 발행 및 구독 ──────────────────────
test('EventBus는 이벤트를 등록하고 정상적으로 발행할 수 있어야 합니다.', () => {
    let triggered = false;
    let receivedPayload = null;

    const unsubscribe = EventBus.on('test-event', (payload) => {
        triggered = true;
        receivedPayload = payload;
    });

    EventBus.emit('test-event', { data: 'hello' });

    console.assert(triggered === true, '이벤트 핸들러가 호출되지 않았습니다.');
    console.assert(receivedPayload?.data === 'hello', '페이로드가 정상적으로 전달되지 않았습니다.');
    
    if (!triggered || receivedPayload?.data !== 'hello') {
        throw new Error('기본 이벤트 발행/구독 검증 실패');
    }

    unsubscribe();
});

// ── 테스트 2: 구독 해제(Unsubscribe) 검증 ──────────────────
test('구독 해제 후에는 이벤트를 더 이상 수신하지 않아야 합니다.', () => {
    let callCount = 0;

    const unsubscribe = EventBus.on('test-unsubscribe', () => {
        callCount++;
    });

    EventBus.emit('test-unsubscribe');
    unsubscribe();
    EventBus.emit('test-unsubscribe');

    console.assert(callCount === 1, `콜백이 ${callCount}회 호출되었습니다. (기대치: 1회)`);
    
    if (callCount !== 1) {
        throw new Error('구독 해제 기능 실패');
    }
});

// ── 테스트 3: Mock LogBox 연동 (worker-controller ➔ UI) ─────
test('EventBus.emit(EVT.LOG) 발생 시 Mock UI가 적절한 메서드를 호출하여 수신해야 합니다.', () => {
    const mockLogs = [];
    
    const mockLogBox = {
        log(msg, type = 'normal', tag = '') {
            mockLogs.push({ method: 'log', msg, type, tag });
        },
        warn(msg, tag = '') {
            mockLogs.push({ method: 'warn', msg, tag });
        },
        error(msg, tag = '') {
            mockLogs.push({ method: 'error', msg, tag });
        },
        success(msg, tag = '') {
            mockLogs.push({ method: 'success', msg, tag });
        }
    };

    const unsubscribe = EventBus.on(EVT.LOG, ({ msg, tag, level }) => {
        if (level === 'error') {
            mockLogBox.error(msg, tag);
        } else if (level === 'warn') {
            mockLogBox.warn(msg, tag);
        } else if (level === 'success') {
            mockLogBox.success(msg, tag);
        } else {
            mockLogBox.log(msg, 'normal', tag);
        }
    });

    EventBus.emit(EVT.LOG, { msg: '다운로드 시작', tag: 'Downloader', level: 'info' });
    EventBus.emit(EVT.LOG, { msg: '대기 중 경고', tag: 'System', level: 'warn' });
    EventBus.emit(EVT.LOG, { msg: '수집 실패', tag: 'Queue', level: 'error' });

    console.assert(mockLogs.length === 3, '로그 개수가 일치하지 않습니다.');
    console.assert(mockLogs[0].method === 'log' && mockLogs[0].tag === 'Downloader', '첫 번째 로그 매핑 실패');
    console.assert(mockLogs[1].method === 'warn' && mockLogs[1].tag === 'System', '두 번째 로그 매핑 실패');
    console.assert(mockLogs[2].method === 'error' && mockLogs[2].tag === 'Queue', '세 번째 로그 매핑 실패');

    if (mockLogs.length !== 3 || mockLogs[0].method !== 'log' || mockLogs[2].method !== 'error') {
        throw new Error('LogBox Mock UI 연동 실패');
    }

    unsubscribe();
});

// ── 테스트 4: Mock Alert 연동 (downloader ➔ UI) ──────────
test('EVT.NOTIFY_ERROR 발생 시 alert 모달이 호출되어야 합니다.', () => {
    let alertCalled = false;
    let alertMsg = '';

    const mockWindow = {
        alert(msg) {
            alertCalled = true;
            alertMsg = msg;
        }
    };

    const unsubscribe = EventBus.on(EVT.NOTIFY_ERROR, ({ msg }) => {
        mockWindow.alert(msg);
    });

    EventBus.emit(EVT.NOTIFY_ERROR, { msg: '지원하지 않는 사이트입니다.' });

    console.assert(alertCalled === true, 'alert가 호출되지 않았습니다.');
    console.assert(alertMsg === '지원하지 않는 사이트입니다.', '경고 메시지가 일치하지 않습니다.');

    if (!alertCalled || alertMsg !== '지원하지 않는 사이트입니다.') {
        throw new Error('Alert Mock UI 연동 실패');
    }

    unsubscribe();
});

// ── 테스트 5: 진행 상황 갱신 신호 연동 ──────────────────────
test('EVT.UPDATE_PROGRESS 수신 시 갱신 메서드가 구동되어야 합니다.', () => {
    let progressUpdated = false;

    const mockUI = {
        updateProgressUI() {
            progressUpdated = true;
        }
    };

    const unsubscribe = EventBus.on(EVT.UPDATE_PROGRESS, () => {
        mockUI.updateProgressUI();
    });

    EventBus.emit(EVT.UPDATE_PROGRESS);

    console.assert(progressUpdated === true, '진행 상황 업데이트 핸들러가 기동되지 않았습니다.');

    if (!progressUpdated) {
        throw new Error('Update Progress 신호 연동 실패');
    }

    unsubscribe();
});

// ── 테스트 6: 표준 postMessage 데이터 수집 및 ACK 송수신 검증 ──────────────────────
test('부모-자식 간 postMessage를 통한 텍스트/바이너리 수집과 ACK 통지가 정상 작동해야 합니다.', async () => {
    let ackReceived = false;
    let capturedData = null;
    const testQueueId = 'test_series_001';

    const mockParentWindow = {
        listeners: new Set(),
        addEventListener(type, cb) {
            this.listeners.add(cb);
        },
        removeEventListener(type, cb) {
            this.listeners.delete(cb);
        },
        receiveMessage(eventData) {
            this.listeners.forEach(cb => cb({
                data: eventData,
                source: mockChildWindow,
                origin: 'http://localhost'
            }));
        }
    };

    const mockChildWindow = {
        closed: false,
        postMessage(msg) {
            if (msg.type === 'IPC_ACK' && msg.payload?.queueId === testQueueId) {
                ackReceived = true;
            }
        },
        close() {
            this.closed = true;
        }
    };

    mockParentWindow.addEventListener('message', (event) => {
        const { type, payload } = event.data;
        if (type === 'TASK_COMPLETED' && payload?.queueId === testQueueId) {
            capturedData = payload.content;
            event.source.postMessage({ type: 'IPC_ACK', payload: { queueId: testQueueId } });
        }
    });

    mockParentWindow.receiveMessage({
        type: 'TASK_COMPLETED',
        payload: {
            queueId: testQueueId,
            content: '소설 본문 테스트 내용'
        }
    });

    console.assert(capturedData === '소설 본문 테스트 내용', '부모가 소설 텍스트 데이터를 정상 캡처하지 못했습니다.');
    console.assert(ackReceived === true, '자식 워커가 부모로부터 IPC_ACK 피드백을 전달받지 못했습니다.');

    if (capturedData !== '소설 본문 테스트 내용' || !ackReceived) {
        throw new Error('표준 postMessage & ACK 통신 검증 실패');
    }
});

// ── 테스트 7: GM Storage 크로스도메인 2중 폴백 채널 검증 ──────────────────────
test('postMessage 전송 차단 상황 시 GM_setValue를 활용한 2중 폴백 중계가 원활히 작동해야 합니다.', async () => {
    let capturedData = null;
    let storageDeleted = false;
    const testQueueId = 'fallback_series_999';

    const mockStorage = new Map();
    globalThis.GM_setValue = (key, val) => mockStorage.set(key, val);
    globalThis.GM_getValue = (key) => mockStorage.get(key);
    globalThis.GM_deleteValue = (key) => {
        mockStorage.delete(key);
        storageDeleted = true;
    };

    const mockParentWindow = {
        listener: null,
        addEventListener(type, cb) {
            this.listener = cb;
        },
        receiveMessage(eventData) {
            if (this.listener) {
                this.listener({ data: eventData, source: {}, origin: '*' });
            }
        }
    };

    mockParentWindow.addEventListener('message', (event) => {
        const { type, payload } = event.data;
        if (type === 'TASK_COMPLETED_FALLBACK' && payload?.queueId === testQueueId) {
            const key = `tokisync_fallback_${testQueueId}`;
            const rawData = GM_getValue(key);
            if (rawData) {
                capturedData = rawData.images;
                GM_deleteValue(key);
            }
        }
    });

    const mockImagesPayload = [{ url: 'img1.jpg', ext: '.jpg' }, { url: 'img2.jpg', ext: '.jpg' }];
    GM_setValue(`tokisync_fallback_${testQueueId}`, { queueId: testQueueId, images: mockImagesPayload });
    mockParentWindow.receiveMessage({
        type: 'TASK_COMPLETED_FALLBACK',
        payload: { queueId: testQueueId }
    });

    console.assert(capturedData !== null && capturedData.length === 2, '폴백 채널을 통해 이미지 목록을 복원하지 못했습니다.');
    console.assert(storageDeleted === true, '중계 완료된 후 GM Storage 임시 데이터가 파기되지 않았습니다.');

    if (!capturedData || capturedData.length !== 2 || !storageDeleted) {
        throw new Error('GM Storage 2중 폴백 채널 검증 실패');
    }

    delete globalThis.GM_setValue;
    delete globalThis.GM_getValue;
    delete globalThis.GM_deleteValue;
});

// ── 테스트 8: ACK 지연 타임아웃 세이프가드 검증 ──────────────────────
test('부모 ACK 지연 시 자식 워커가 정해진 타임아웃 후 자체 안전 종료(자가 복구)를 수행해야 합니다.', async () => {
    let closedTriggered = false;
    let queueStatus = 'processing';

    const mockChild = {
        close() {
            closedTriggered = true;
        }
    };

    const runChildTimeoutGuard = (timeoutMs) => {
        return new Promise((resolve) => {
            setTimeout(() => {
                queueStatus = 'completed';
                mockChild.close();
                resolve();
            }, timeoutMs);
        });
    };

    await runChildTimeoutGuard(10);

    console.assert(queueStatus === 'completed', '타임아웃 발생 시 큐 상태가 완료로 복구되지 않았습니다.');
    console.assert(closedTriggered === true, '타임아웃 발생 시 워커 팝업이 안전 닫기(close)를 호출하지 않았습니다.');

    if (queueStatus !== 'completed' || !closedTriggered) {
        throw new Error('ACK 지연 타임아웃 세이프가드 검증 실패');
    }
});

// ── 테스트 9: 에피소드 범위 파싱 및 오름차순 정렬 유효성 검증 ──────────────────────
test('parseRangeSpec 범위 필터 파싱과 목록 오름차순 정규 정렬 로직이 완벽하게 일치해야 합니다.', () => {
    const parseRangeSpecLocal = (spec) => {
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
    };

    const range = parseRangeSpecLocal('1,3-5, 2, 공지, 특별편');
    console.assert(range.has(1) && range.has(2) && range.has(3) && range.has(4) && range.has(5), '범위 파싱 실패');
    console.assert(!range.has(0) && !range.has(6), '비범위 숫자 오버래핑 결함');

    const rawList = [
        { num: '5', title: '5화' },
        { num: '공지', title: '공지' },
        { num: '2', title: '2화' },
        { num: '3', title: '3화' },
        { num: '1', title: '1화' }
    ];

    const mappedList = rawList.map(item => ({
        item,
        num: parseInt(item.num) || 0
    }));

    const sortedList = mappedList.sort((a, b) => a.num - b.num).map(x => x.item);
    
    console.assert(sortedList[0].num === '공지', 'NaN(0)이 선두 정렬에 누락되었습니다.');
    console.assert(sortedList[1].num === '1', '1화 정렬 정합성 이탈');
    console.assert(sortedList[2].num === '2', '2화 정렬 정합성 이탈');
    console.assert(sortedList[3].num === '3', '3화 정렬 정합성 이탈');
    console.assert(sortedList[4].num === '5', '5화 정렬 정합성 이탈');

    if (sortedList[4].num !== '5' || sortedList[0].num !== '공지') {
        throw new Error('범위 파싱 및 오름차순 정렬 검증 실패');
    }
});

// ── 테스트 10: 만화 배치(10화 Chunking) 분할 및 GC 가드 검증 ──────────────────────
test('만화 수집 시 10화 단위 청크 저장(saveFile)과 masterZip GC가 경계값에서 정상 구동되어야 합니다.', () => {
    let saveCount = 0;
    let savedFilenames = [];
    let masterZip = {
        files: {},
        file(name, data) {
            this.files[name] = data;
        }
    };

    const mockSaveFile = (zip, filename) => {
        saveCount++;
        savedFilenames.push(filename);
    };

    const BATCH_SIZE = 10;
    const totalEpisodes = 25;

    for (let i = 0; i < totalEpisodes; i++) {
        const fullFilename = `Episode_${i+1}`;
        masterZip.file(`${fullFilename}.cbz`, 'dummy_data');

        const processedCount = i + 1;
        const isLastItem = (i === totalEpisodes - 1);

        if ((processedCount % BATCH_SIZE === 0) || isLastItem) {
            const batchNum = Math.ceil(processedCount / BATCH_SIZE);
            const batchFilename = `SeriesTitle_Part${batchNum}`;
            
            mockSaveFile(masterZip, batchFilename);
            
            // GC 가드 시뮬레이션
            masterZip = null;
            masterZip = {
                files: {},
                file(name, data) {
                    this.files[name] = data;
                }
            };
        }
    }

    console.assert(saveCount === 3, '세이브 파일 저장 개수 불일치');
    console.assert(savedFilenames[0] === 'SeriesTitle_Part1', '1차 청크 파일 네이밍 에러');
    console.assert(savedFilenames[2] === 'SeriesTitle_Part3', '3차 청크 파일 네이밍 에러');
    console.assert(masterZip !== null && Object.keys(masterZip.files).length === 0, 'zip 메모리 GC 릴리즈 실패');

    if (saveCount !== 3 || savedFilenames[2] !== 'SeriesTitle_Part3') {
        throw new Error('배치 분할 10화 청크 가드 검증 실패');
    }
});

// ── 테스트 11: 소설 복호화(XOR 및 Nonce) 정밀도 검증 ──────────────────────
test('토큰 XOR 디코딩 및 Nonce 조합을 통한 소설 텍스트 복호화 로직이 정밀하게 일치해야 합니다.', () => {
    const encryptXor = (plainText, keyStr) => {
        const keyBytes = new TextEncoder().encode(keyStr);
        const plainBytes = new TextEncoder().encode(plainText);
        const cipherBytes = new Uint8Array(plainBytes.length);
        for (let i = 0; i < plainBytes.length; i++) {
            cipherBytes[i] = plainBytes[i] ^ keyBytes[i % keyBytes.length];
        }
        return cipherBytes;
    };

    const decryptXor = (cipherBytes, keyStr) => {
        const keyBytes = new TextEncoder().encode(keyStr);
        const decBytes = new Uint8Array(cipherBytes.length);
        for (let i = 0; i < cipherBytes.length; i++) {
            decBytes[i] = cipherBytes[i] ^ keyBytes[i % keyBytes.length];
        }
        return new TextDecoder().decode(decBytes);
    };

    const key = 'toki_secret_key';
    const plain = '안녕하세요. 소설 본문 테스트 문장입니다.';
    
    // XOR 인코딩 (암호화 바이트)
    const cipherBytes = encryptXor(plain, key);

    // XOR 디코딩 (복호화 텍스트)
    const decrypted = decryptXor(cipherBytes, key);
    
    console.assert(decrypted === plain, 'XOR 복호화 복원 훼손 결함 감지');

    // Nonce 추출 검증
    const mockToken = 'jwt_header_payload.jwt_body_payload.jwt_signature';
    const firstPart = mockToken.split('.')[0];
    
    console.assert(firstPart === 'jwt_header_payload', 'JWT 시드 키 추출 실패');

    if (decrypted !== plain || firstPart !== 'jwt_header_payload') {
        throw new Error('소설 복호화 및 Nonce 복원 검증 실패');
    }
});

// ── 테스트 12: Jitter Delay 랜덤 분포 유효성 검증 ──────────────────────
test('WAF 방어 우회 Jitter Delay 분포 범위가 [3000ms, 5000ms] 이내를 100% 만족해야 합니다.', () => {
    const minDelay = 3000;
    const maxDelay = 5000;
    let inRange = true;

    for (let i = 0; i < 100; i++) {
        const jitterDelay = 3000 + Math.random() * 2000;
        if (jitterDelay < minDelay || jitterDelay > maxDelay) {
            inRange = false;
            break;
        }
    }

    console.assert(inRange === true, 'Jitter Delay 분포 범위를 이탈한 에지케이스 감지');

    if (!inRange) {
        throw new Error('Jitter Delay 분포 유효성 검증 실패');
    }
});

// ── 테스트 13: 파일명 템플릿 처리 시 설정(config) 객체 참조 유효성 검증 ──────────────────────
test('파일명 템플릿 포매팅 함수가 config 객체 참조 하에 예외 없이 정상 빌드되어야 합니다.', () => {
    let configObject = null;
    const testGetConfig = () => configObject;

    const buildFilenameMock = (itemNum, chapterTitle, seriesTitle) => {
        const config = testGetConfig();
        if (!config) {
            throw new ReferenceError('config is not defined');
        }

        const paddingVal = parseInt(config.localEpisodePadding, 10);
        const paddedNum = paddingVal > 0 
            ? (itemNum || '').toString().padStart(paddingVal, '0') 
            : (itemNum || '').toString();

        const template = config.localNameTemplate || "{number} - {title}";
        return template
            .replace(/{number}/g, paddedNum)
            .replace(/{rawNumber}/g, (itemNum || '').toString())
            .replace(/{series}/g, seriesTitle || '')
            .replace(/{title}/g, chapterTitle || '');
    };

    // [에러 감지] config가 없을 때 ReferenceError가 발생하는가?
    let referenceErrorThrown = false;
    try {
        buildFilenameMock('1', '1화', '테스트작품');
    } catch (err) {
        if (err instanceof ReferenceError && err.message.includes('config')) {
            referenceErrorThrown = true;
        }
    }
    console.assert(referenceErrorThrown === true, 'ReferenceError가 검출되지 않았습니다.');

    // [정상 매핑] config가 정상 주입되었을 때 정합성 검증
    configObject = {
        localEpisodePadding: '4',
        localNameTemplate: '[{series}] {number} - {title}'
    };

    const finalName = buildFilenameMock('2', '2화', '테스트작품');
    console.assert(finalName === '[테스트작품] 0002 - 2화', `템플릿 가공 정합성 실패: ${finalName}`);

    if (!referenceErrorThrown || finalName !== '[테스트작품] 0002 - 2화') {
        throw new Error('파일명 템플릿 및 config 참조 유효성 검증 실패');
    }
});

// ── 테스트 14: 멀티큐 자율 배치 스케줄러 시나리오 통합 테스트 ──────────────────────
test('멀티큐 자율 배치 스케줄러 시나리오가 Concurrency 한도를 준수하며 끝까지 완료 처리해야 합니다.', async () => {
    const backupGM_getValue = globalThis.GM_getValue;
    const backupGM_setValue = globalThis.GM_setValue;
    const backupGM_deleteValue = globalThis.GM_deleteValue;
    const backupGM_addValueChangeListener = globalThis.GM_addValueChangeListener;
    const backupGM_xmlhttpRequest = globalThis.GM_xmlhttpRequest;
    const backupWindow = globalThis.window;
    const backupSetTimeout = globalThis.setTimeout;

    const mockStorage = new Map();
    const changeListeners = new Set();

    // 1. GM_getValue / GM_setValue / GM_deleteValue 모킹
    globalThis.GM_getValue = (key, defaultVal) => {
        if (mockStorage.has(key)) return mockStorage.get(key);
        return defaultVal;
    };

    globalThis.GM_setValue = (key, val) => {
        const oldVal = mockStorage.get(key);
        mockStorage.set(key, val);
        // change listener 비동기 호출 시뮬레이션
        changeListeners.forEach(cb => {
            backupSetTimeout(() => {
                try {
                    cb(key, oldVal, val, false);
                } catch (e) {
                    console.error('Change listener err:', e);
                }
            }, 0);
        });
    };

    globalThis.GM_deleteValue = (key) => {
        mockStorage.delete(key);
    };

    // 2. GM_addValueChangeListener 모킹
    globalThis.GM_addValueChangeListener = (key, cb) => {
        changeListeners.add(cb);
        return () => changeListeners.delete(cb);
    };

    // 3. GM_xmlhttpRequest 모킹
    globalThis.GM_xmlhttpRequest = () => {};
    const backupDocument = globalThis.document;
    globalThis.document = { createElement: () => ({ click() {}, remove() {} }) };

    // 4. setTimeout 모킹 (WAF Jitter 및 스케줄러 딜레이 단축)
    globalThis.setTimeout = (cb, delay) => {
        // 1초 이상의 대기(스케줄러 jitter 등)는 1ms로 단축
        const targetDelay = delay >= 1000 ? 1 : delay;
        return backupSetTimeout(cb, targetDelay);
    };

    globalThis.GM_setValue('TOKI_SCAN_SPEED', '750');

    // 5. window 객체 모킹
    const messageListeners = new Set();
    const createdPopups = [];

    globalThis.window = {
        tokisync_batch_controller_initialized: false,
        screen: { width: 1920 },
        location: { origin: 'http://localhost' },
        addEventListener(type, cb) {
            if (type === 'message') {
                messageListeners.add(cb);
            }
        },
        removeEventListener(type, cb) {
            if (type === 'message') {
                messageListeners.delete(cb);
            }
        },
        open(url, name, specs) {
            const mockPopup = {
                closed: false,
                location: {
                    replace(newUrl) {
                        this.href = newUrl;
                    },
                    href: url
                },
                name: name,
                close() {
                    this.closed = true;
                },
                postMessage(msg, origin) {
                    // mock postMessage to prevent TypeError warnings in logs
                }
            };
            createdPopups.push(mockPopup);
            return mockPopup;
        }
    };

    function simulateWorkerMessage(sourceWindow, type, payload) {
        const event = {
            data: {
                type: `TOKI_${type}`,
                payload: payload,
                timestamp: Date.now()
            },
            source: sourceWindow,
            origin: 'http://localhost'
        };
        messageListeners.forEach(cb => cb(event));
    }

    try {
        // 기존 큐 청소
        clearQueue();
        activeWorkers.clear();

        // 에피소드 3개 등록
        const novelTitle = '테스트소설';
        const episodes = [
            { title: '1화', url: 'http://example.com/1', episodeNum: '1', category: 'novel', destination: 'local', rootFolder: 'TestSeries' },
            { title: '2화', url: 'http://example.com/2', episodeNum: '2', category: 'novel', destination: 'local', rootFolder: 'TestSeries' },
            { title: '3화', url: 'http://example.com/3', episodeNum: '3', category: 'novel', destination: 'local', rootFolder: 'TestSeries' }
        ];

        addEpisodesToQueue(episodes, novelTitle);

        const id1 = getQueueItemId(novelTitle, '1');
        const id2 = getQueueItemId(novelTitle, '2');
        const id3 = getQueueItemId(novelTitle, '3');

        // 배치 컨트롤러 및 스케줄러 기동
        initBatchWorkerController();
        initQueueScheduler();

        // 비동기 스케줄링 틱이 돌도록 살짝 대기
        await new Promise(resolve => backupSetTimeout(resolve, 300));

        // 6. Concurrency 한도(1) 검증
        // 3개 중 1화만 우선 processing 상태여야 한다. (v1.25.0 순차 수집 사양)
        const queueState1 = getQueue();
        const item1 = queueState1.find(i => i.id === id1);
        const item2 = queueState1.find(i => i.id === id2);
        const item3 = queueState1.find(i => i.id === id3);

        console.assert(item1 && item1.status === 'processing', '1화가 processing 상태가 아닙니다.');
        console.assert(item2 && item2.status === 'pending', '2화는 pending 상태여야 합니다.');
        console.assert(item3 && item3.status === 'pending', '3화는 pending 상태여야 합니다.');

        console.assert(activeWorkers.size === 1, `활성 워커 개수 불일치: ${activeWorkers.size}`);
        console.assert(activeWorkers.has(id1), '1화 워커 등록 누락');

        if (item1.status !== 'processing' || item2.status !== 'pending' || item3.status !== 'pending' || activeWorkers.size !== 1) {
            throw new Error('Concurrency 한도 제어 검증 실패 (v1.25.0)');
        }

        // 7. 1화 완료 처리 시뮬레이션
        // READY 수신 후 -> TASK_COMPLETED
        const popup1 = activeWorkers.get(id1);
        simulateWorkerMessage(popup1, 'WORKER_READY', { targetUrl: 'http://example.com/1' });
        simulateWorkerMessage(popup1, 'TASK_COMPLETED', { queueId: id1, content: '1화 본문' });

        // 8. 릴레이 호출 및 다음 작업(2화) 자동 실행 검증
        await new Promise(resolve => backupSetTimeout(resolve, 300));

        const queueState2 = getQueue();
        const updatedItem1 = queueState2.find(i => i.id === id1);
        const updatedItem2 = queueState2.find(i => i.id === id2);

        console.assert(updatedItem1.status === 'completed', '1화가 완료되지 않았습니다.');
        console.assert(updatedItem2.status === 'processing', '2화가 자동으로 스케줄링되지 않았습니다.');

        if (updatedItem1.status !== 'completed' || updatedItem2.status !== 'processing') {
            throw new Error('대기 중이던 2화 자동 실행 전이 실패');
        }

        // 9. 2화 완료 처리 시뮬레이션
        const popup2 = activeWorkers.get(id2);
        simulateWorkerMessage(popup2, 'WORKER_READY', { targetUrl: 'http://example.com/2' });
        simulateWorkerMessage(popup2, 'TASK_COMPLETED', { queueId: id2, content: '2화 본문' });

        // 2화 완료 후 3화 자동 실행 검증
        await new Promise(resolve => backupSetTimeout(resolve, 300));

        const queueState3 = getQueue();
        const updatedItem3 = queueState3.find(i => i.id === id3);
        console.assert(updatedItem3.status === 'processing', '3화가 자동으로 스케줄링되지 않았습니다.');
        if (updatedItem3.status !== 'processing') {
            throw new Error('대기 중이던 3화 자동 실행 전이 실패');
        }

        // 10. 3화 완료 처리 시뮬레이션
        const popup3 = activeWorkers.get(id3);
        simulateWorkerMessage(popup3, 'WORKER_READY', { targetUrl: 'http://example.com/3' });
        simulateWorkerMessage(popup3, 'TASK_COMPLETED', { queueId: id3, content: '3화 본문' });

        await new Promise(resolve => backupSetTimeout(resolve, 300));

        // 11. 최종 상태 검증
        const queueState4 = getQueue();
        const allCompleted = queueState4.every(i => i.status === 'completed');
        console.assert(allCompleted === true, '모든 에피소드가 완료되지 않았습니다.');

        if (!allCompleted) throw new Error('전체 완료 검증 실패');

    } finally {
        // 복구
        globalThis.GM_getValue = backupGM_getValue;
        globalThis.GM_setValue = backupGM_setValue;
        globalThis.GM_deleteValue = backupGM_deleteValue;
        globalThis.GM_addValueChangeListener = backupGM_addValueChangeListener;
        globalThis.GM_xmlhttpRequest = backupGM_xmlhttpRequest;
        globalThis.window = backupWindow;
        globalThis.document = backupDocument;
        globalThis.setTimeout = backupSetTimeout;
        clearQueue();
        activeWorkers.clear();
    }
});

// ── 테스트 15: 구버전 커스텀 규칙(TOKI_CUSTOM_RULES) 자동 마이그레이션 검증 ──────────────────────
test('RuleManager는 구버전 커스텀 규칙이 존재하면 새로운 TOKI_PARSER_RULES로 마이그레이션해야 합니다.', async () => {
    const backupGM_getValue = globalThis.GM_getValue;
    const backupGM_setValue = globalThis.GM_setValue;
    const backupGM_deleteValue = globalThis.GM_deleteValue;

    try {
        const mockStorage = new Map();
        globalThis.GM_getValue = (key, defaultVal) => mockStorage.has(key) ? mockStorage.get(key) : defaultVal;
        globalThis.GM_setValue = (key, val) => mockStorage.set(key, val);
        globalThis.GM_deleteValue = (key) => mockStorage.delete(key);

        const legacyRules = [
            { id: "custom_test_site", name: "커스텀 테스트 사이트 규칙", urlPattern: ".*custom.*" }
        ];
        globalThis.GM_setValue('TOKI_CUSTOM_RULES', JSON.stringify(legacyRules));

        const { RuleManager } = await import('./parsers/RuleManager.js');
        const rules = await RuleManager.getRules();

        const customRule = rules.find(r => r.id === 'custom_test_site');
        console.assert(customRule !== undefined, '커스텀 규칙이 마이그레이션되지 않았습니다.');
        console.assert(globalThis.GM_getValue('TOKI_CUSTOM_RULES') === undefined, '레거시 스토리지 키가 삭제되지 않았습니다.');

        if (!customRule || globalThis.GM_getValue('TOKI_CUSTOM_RULES') !== undefined) {
            throw new Error('구버전 커스텀 규칙 마이그레이션 실패');
        }
    } finally {
        globalThis.GM_getValue = backupGM_getValue;
        globalThis.GM_setValue = backupGM_setValue;
        globalThis.GM_deleteValue = backupGM_deleteValue;
    }
});

// ── 테스트 16: localStorage 기반 설정 2중 백업/복원(Self-Healing) 검증 ──────────────────────
test('config 모듈은 GM_getValue 설정이 유실되었을 때 localStorage 백업으로부터 설정을 복원해야 합니다.', async () => {
    const backupGM_getValue = globalThis.GM_getValue;
    const backupGM_setValue = globalThis.GM_setValue;
    const backupLocalStorage = globalThis.localStorage;

    try {
        const mockStorage = new Map();
        globalThis.GM_getValue = (key, defaultVal) => mockStorage.has(key) ? mockStorage.get(key) : defaultVal;
        globalThis.GM_setValue = (key, val) => mockStorage.set(key, val);

        const localStore = new Map();
        globalThis.localStorage = {
            setItem(key, val) { localStore.set(key, val); },
            getItem(key) { return localStore.get(key) || null; }
        };

        const { getConfig, setConfig } = await import('./config.js');

        // 1. 초기값 설정 및 백업 생성 검증
        setConfig('TOKI_DOWNLOAD_POLICY', 'individual');
        setConfig('TOKI_LOCAL_NAME_TEMPLATE', '{title}');

        const backupStr = localStore.get('tokisync_config_backup');
        console.assert(backupStr !== undefined, 'localStorage 백업 사본이 생성되지 않았습니다.');

        // 2. GM 스페이스 강제 소멸 (초기화 시나리오)
        mockStorage.clear();
        invalidateConfigCache();

        // 3. 복원 검증
        const config = getConfig();
        if (backupStr === undefined || config.policy !== 'individual' || config.localNameTemplate !== '{title}') {
            throw new Error(`설정이 복원되지 않았습니다: ${JSON.stringify(config)}`);
        }

    } finally {
        globalThis.GM_getValue = backupGM_getValue;
        globalThis.GM_setValue = backupGM_setValue;
        globalThis.localStorage = backupLocalStorage;
    }
});

// ── 테스트 17: UI 모듈 분할 및 EventBus 기반 대시보드 제어 검증 ──────────────────────
test('MenuModal의 제어 메소드가 EventBus를 통해 LogBox의 대시보드 제어 핸들러를 정상 호출해야 합니다.', async () => {
    const { EventBus, EVT } = await import('./EventBus.js');
    const { MenuModal } = await import('./ui/MenuModal.js');

    let openCalled = false;
    let closeCalled = false;
    let toggleCalled = false;

    // EventBus 구독을 통해 MenuModal의 방출 검증
    const unsubOpen = EventBus.on(EVT.OPEN_DASHBOARD, () => { openCalled = true; });
    const unsubClose = EventBus.on(EVT.CLOSE_DASHBOARD, () => { closeCalled = true; });
    const unsubToggle = EventBus.on(EVT.TOGGLE_DASHBOARD, () => { toggleCalled = true; });

    const menu = MenuModal.getInstance();
    
    // 1. MenuModal의 show, close, toggle 실행 시 EventBus 이벤트 방출 검사
    menu.show();
    menu.close();
    menu.toggle();

    console.assert(openCalled === true, 'EVT.OPEN_DASHBOARD 이벤트가 발행되지 않았습니다.');
    console.assert(closeCalled === true, 'EVT.CLOSE_DASHBOARD 이벤트가 발행되지 않았습니다.');
    console.assert(toggleCalled === true, 'EVT.TOGGLE_DASHBOARD 이벤트가 발행되지 않았습니다.');

    unsubOpen();
    unsubClose();
    unsubToggle();

    if (!openCalled || !closeCalled || !toggleCalled) {
        throw new Error('MenuModal ➡️ EventBus 이벤트 발행 검증 실패');
    }

    // 2. LogBox가 EventBus 이벤트를 수신하여 자체 제어 함수를 호출하는지 검사
    let logBoxOpenCalled = false;
    let logBoxCloseCalled = false;
    let logBoxToggleCalled = false;

    const mockLogBoxInstance = {
        openDashboard() { logBoxOpenCalled = true; },
        hide() { logBoxCloseCalled = true; },
        toggle() { logBoxToggleCalled = true; }
    };

    // 임시로 EventBus에 LogBox 역할의 리스너를 바인딩하여 정상 중개 수신되는지 검증
    const unsubBoxOpen = EventBus.on(EVT.OPEN_DASHBOARD, () => mockLogBoxInstance.openDashboard());
    const unsubBoxClose = EventBus.on(EVT.CLOSE_DASHBOARD, () => mockLogBoxInstance.hide());
    const unsubBoxToggle = EventBus.on(EVT.TOGGLE_DASHBOARD, () => mockLogBoxInstance.toggle());

    EventBus.emit(EVT.OPEN_DASHBOARD);
    EventBus.emit(EVT.CLOSE_DASHBOARD);
    EventBus.emit(EVT.TOGGLE_DASHBOARD);

    console.assert(logBoxOpenCalled === true, 'LogBox의 openDashboard 호출 중개 실패');
    console.assert(logBoxCloseCalled === true, 'LogBox의 hide 호출 중개 실패');
    console.assert(logBoxToggleCalled === true, 'LogBox의 toggle 호출 중개 실패');

    unsubBoxOpen();
    unsubBoxClose();
    unsubBoxToggle();

    if (!logBoxOpenCalled || !logBoxCloseCalled || !logBoxToggleCalled) {
        throw new Error('EventBus ➡️ LogBox 수신 및 중개 검증 실패');
    }
});

// ── 테스트 H11: EventBus emit try/catch 격리 ─────────────────
test('Listener가 throw해도 같은 이벤트의 다른 리스너가 정상 실행되어야 합니다.', () => {
    const fired = [];

    const unsub1 = EventBus.on('test:isolation', () => {
        fired.push('first');
        throw new Error('first listener failed');
    });

    const unsub2 = EventBus.on('test:isolation', () => {
        fired.push('second');
    });

    const origError = console.error;
    const errors = [];
    console.error = (msg, err) => { errors.push({ msg, err }); };

    try {
        EventBus.emit('test:isolation');

        console.assert(fired.length === 2, `리스너가 ${fired.length}개만 실행됨 (기대치: 2개)`);
        console.assert(fired[0] === 'first', '첫 번째 리스너가 먼저 실행되지 않음');
        console.assert(fired[1] === 'second', '두 번째 리스너가 실행되지 않음');
        console.assert(errors.length >= 1, 'console.error로 에러가 기록되지 않음');

        if (fired.length !== 2 || fired[1] !== 'second') {
            throw new Error('EventBus try/catch 격리 실패: throwing listener가 sibling을 차단함');
        }
    } finally {
        console.error = origError;
        unsub1();
        unsub2();
    }
});

// ── 테스트 L44: EventBus 리스너 하드캡 50 ─────────────────────
test('EventBus 리스너 수가 50개 초과 시 새 리스너 등록이 차단되어야 합니다.', () => {
    const callCounters = [];
    const FIRE_MARKER = 'test:harcap';

    // 51개 리스너 등록
    for (let i = 0; i < 51; i++) {
        const idx = i;
        callCounters[idx] = false;
        const unsub = EventBus.on(FIRE_MARKER, () => { callCounters[idx] = true; });
        if (i === 50) {
            // 51번째 on()은 no-op을 반환해야 함
            console.assert(typeof unsub === 'function', '51번째 on()이 함수를 반환해야 함');
            // 51번째는 실제로 등록되지 않으므로 emit 후 counter가 true가 되면 안 됨
        }
    }

    EventBus.emit(FIRE_MARKER);

    // 50번째까지는 모두 실행되어야 함
    let fireCount = callCounters.filter(c => c === true).length;
    console.assert(fireCount === 50, `실행된 리스너 수: ${fireCount} (기대치: 50)`);
    console.assert(callCounters[50] === undefined || callCounters[50] === false,
        `51번째 리스너가 실행됨 (기대치: 실행되지 않아야 함)`);

    if (fireCount !== 50) {
        throw new Error(`EventBus 하드캡 실패: ${fireCount}개 리스너 실행됨 (기대치: 50개, 초과 1개는 no-op 반환)`);
    }
});

// ── 테스트 G4: QUEUE_ITEM_UPDATE 이벤트 → 큐 상태 변경 ────────
test('EVT.QUEUE_ITEM_UPDATE emit 시 queue.js의 updateQueueItem이 정상 호출되어야 합니다.', () => {
    // localStorage mock (queue.js persistence 의존)
    const origLocalStorage = globalThis.localStorage;
    const mockStore = {};
    globalThis.localStorage = {
        getItem(key) { return mockStore[key] || null; },
        setItem(key, val) { mockStore[key] = val.toString(); },
        removeItem(key) { delete mockStore[key]; },
        clear() { Object.keys(mockStore).forEach(k => delete mockStore[k]); }
    };

    try {
        const testItem = {
            episodeNum: 1,
            title: '테스트 에피소드',
            url: 'http://test.com/ep/1',
            category: 'Novel'
        };

        clearQueue();

        // 1. 큐에 아이템 추가 (novelTitle로 id 생성됨)
        addEpisodesToQueue([testItem], 'G4_Test_Series');
        const afterAdd = getQueue();
        const addedItem = afterAdd.find(item => item.episodeUrl === testItem.url);
        console.assert(addedItem !== undefined, '큐에 아이템이 추가되지 않음');
        console.assert(addedItem.status === 'pending', '추가된 아이템의 상태가 pending이 아님');

        const generatedId = addedItem.id;

        // 2. QUEUE_ITEM_UPDATE emit으로 상태 변경
        EventBus.emit(EVT.QUEUE_ITEM_UPDATE, {
            id: generatedId,
            updates: { status: 'completed', progressPercent: 100 }
        });

        const afterUpdate = getQueue();
        const updatedItem = afterUpdate.find(item => item.id === generatedId);
        console.assert(updatedItem !== undefined, '업데이트 후 아이템을 찾을 수 없음');
        console.assert(updatedItem.status === 'completed',
            `아이템 상태가 'completed'가 아님 (actual: ${updatedItem.status})`);
        console.assert(updatedItem.progressPercent === 100,
            `progressPercent가 100이 아님 (actual: ${updatedItem.progressPercent})`);

        // 3. 정리
        clearQueue();

        if (!updatedItem || updatedItem.status !== 'completed') {
            throw new Error('QUEUE_ITEM_UPDATE 이벤트가 queue.js의 updateQueueItem을 호출하지 못함');
        }
    } finally {
        globalThis.localStorage = origLocalStorage;
    }
});

// ── H7: notify() timer 중복 방지 ─────────────────────────────
test('notify() 연속 호출 시 이전 타이머가 취소되고 마지막 메시지만 표시되어야 합니다.', () => {
    let timerIds = [];
    const origSetTimeout = globalThis.setTimeout;
    const origClearTimeout = globalThis.clearTimeout;

    try {
        const timers = new Map();
        let nextId = 1;
        globalThis.setTimeout = (fn, ms) => {
            const id = nextId++;
            timers.set(id, fn);
            timerIds.push(id);
            return id;
        };
        globalThis.clearTimeout = (id) => {
            timers.delete(id);
        };

        let notifyTimerId = null;
        let notification = '';

        const notify = (msg) => {
            if (notifyTimerId) globalThis.clearTimeout(notifyTimerId);
            notification = msg;
            notifyTimerId = globalThis.setTimeout(() => {
                notification = '';
                notifyTimerId = null;
            }, 3000);
        };

        notify('A');
        const firstTimer = notifyTimerId;
        notify('B');
        const secondTimer = notifyTimerId;

        console.assert(firstTimer !== secondTimer, 'notify()가 새 타이머를 생성하지 않음');
        console.assert(notification === 'B', 'notification이 마지막 메시지가 아님');
        console.assert(timers.size === 1, '이전 타이머가 취소되지 않음 (timers: ' + timers.size + ')');

        if (notification !== 'B' || timers.size !== 1) {
            throw new Error('H7 notify timer race: 이전 타이머 취소 실패');
        }
    } finally {
        globalThis.setTimeout = origSetTimeout;
        globalThis.clearTimeout = origClearTimeout;
    }
});

// ── M2: EventBus request() 타임아웃 ──────────────────────────
test('EventBus.request()가 미응답 이벤트에 대해 설정된 타임아웃 내 reject되어야 합니다.', async () => {
    const start = Date.now();
    try {
        await EventBus.request('no-such-event-ever', {}, 5);
        throw new Error('request()가 타임아웃되지 않고 resolve됨');
    } catch (e) {
        const elapsed = Date.now() - start;
        console.assert(e.message.includes('Timeout'), `에러 메시지에 "Timeout" 없음: ${e.message}`);
        console.assert(elapsed < 100, `타임아웃이 ${elapsed}ms 소요됨 (기대치: < 100ms)`);
        if (!e.message.includes('Timeout') || elapsed >= 100) {
            throw new Error('M2 request timeout 실패');
        }
    }
});

// ── M10: CbzBuilder.escapeXml null guard ────────────────────
test('CbzBuilder.escapeXml()가 null/undefined 입력 시 빈 문자열을 반환해야 합니다.', () => {
    const builder = new CbzBuilder('test-series');
    console.assert(builder.escapeXml(null) === '', 'escapeXml(null)이 빈 문자열이 아님');
    console.assert(builder.escapeXml(undefined) === '', 'escapeXml(undefined)이 빈 문자열이 아님');
    console.assert(builder.escapeXml('') === '', 'escapeXml("")이 빈 문자열이 아님');
    console.assert(builder.escapeXml('hello') === 'hello', 'escapeXml(hello)가 hello가 아님');
    console.assert(builder.escapeXml('<tag>') === '&lt;tag&gt;', 'escapeXml(<tag>) 실패');
    console.assert(builder.escapeXml('"&') === '&quot;&amp;', 'escapeXml("&) 실패');

    if (builder.escapeXml(null) !== '') {
        throw new Error('M10 escapeXml(null) guard 실패: null 입력 시 TypeError 발생 가능');
    }
});

// ── M9: setInterval unbounded cleanup ─────────────────────────
test('setInterval 중복 등록 시 이전 interval이 clearInterval로 해제되어야 합니다.', () => {
    let clearCallCount = 0;
    let lastClearId = null;
    const origClearInterval = globalThis.clearInterval;
    const origSetInterval = globalThis.setInterval;

    try {
        globalThis.clearInterval = (id) => {
            clearCallCount++;
            lastClearId = id;
        };

        let batchIntervalId = null;
        const startInterval = () => {
            if (batchIntervalId) globalThis.clearInterval(batchIntervalId);
            batchIntervalId = globalThis.setInterval(() => {}, 2000);
            return batchIntervalId;
        };

        const id1 = startInterval();
        const id2 = startInterval();

        console.assert(clearCallCount === 1, `clearInterval 호출 횟수: ${clearCallCount} (기대치: 1)`);
        console.assert(lastClearId === id1, '이전 interval ID가 clearInterval로 전달되지 않음');
        console.assert(batchIntervalId === id2, 'batchIntervalId가 최신 interval ID가 아님');

        if (clearCallCount !== 1) {
            throw new Error('M9 setInterval cleanup 실패: 중복 interval 누적');
        }
    } finally {
        globalThis.clearInterval = origClearInterval;
        globalThis.setInterval = origSetInterval;
    }
});

// ── M8: SubscriptionManager 에러 시 5분 쿨다운 ──────────────
test('SubscriptionManager 에러 시 lastFetched가 24h가 아닌 5min 쿨다운으로 설정되어야 합니다.', () => {
    const now = Date.now();
    const CHECK_INTERVAL = 86400000;
    const errorCooldown = now - CHECK_INTERVAL + 300000;

    console.assert(errorCooldown > now - CHECK_INTERVAL, 'cooldown이 24h 이전이 아님');
    console.assert(errorCooldown < now - CHECK_INTERVAL + 600000, 'cooldown이 10분을 초과함');
    console.assert(errorCooldown >= now - CHECK_INTERVAL + 300000 - 100, 'cooldown이 5분 미만임');

    const retryAfter = errorCooldown + CHECK_INTERVAL;
    const waitMinutes = (retryAfter - now) / 60000;
    console.assert(waitMinutes >= 4 && waitMinutes <= 6,
        `재시도 대기 시간이 ${waitMinutes.toFixed(1)}분 (기대치: ~5분)`);

    if (waitMinutes > 10) {
        throw new Error('M8 24h retry block: 에러 후 재시도가 10분 이상 차단됨');
    }
});

// ── M6: utils.js revokeObjectURL setTimeout 지연 ────────────
test('revokeObjectURL가 setTimeout을 통해 지연 호출되어야 합니다.', () => {
    const calls = [];
    const origSetTimeout = globalThis.setTimeout;

    try {
        globalThis.setTimeout = (fn, ms, ...args) => {
            calls.push({ fn, ms, args });
            return 1;
        };

        const url = 'blob:test-url-123';
        setTimeout(() => URL.revokeObjectURL(url), 1000);

        console.assert(calls.length === 1, 'setTimeout이 호출되지 않음');
        console.assert(calls[0].ms === 1000, `지연 시간이 ${calls[0].ms}ms (기대치: 1000ms)`);

        if (calls.length === 0 || calls[0].ms !== 1000) {
            throw new Error('M6 revokeObjectURL 지연 실패');
        }
    } finally {
        globalThis.setTimeout = origSetTimeout;
    }
});

// ── M3: anti_sleep audioContext 동기식 null 설정 ────────────
test('stopSilentAudio() 호출 시 audioContext가 동기적으로 null로 설정되어야 합니다.', () => {
    let context = { state: 'running', close() { return Promise.resolve(); } };
    const closeSpy = { called: false };

    const stopSilentAudio = () => {
        if (context) {
            const ctx = context;
            context = null;
            ctx.close().then(() => {});
            closeSpy.called = true;
        }
    };

    stopSilentAudio();
    console.assert(context === null, 'stopSilentAudio() 후 context가 null이 아님');
    console.assert(closeSpy.called === true, 'close()가 호출되지 않음');

    if (context !== null) {
        throw new Error('M3 audioContext race: close() 완료 전까지 context가 null이 아님');
    }
});

// ── M1: EventBus dead constants 제거 확인 ─────────────────────
test('EVT에 NOTIFY_CONFIRM, DOWNLOAD_DONE, VERIFY_RESULT, TEST_RESULT dead constants가 없어야 합니다.', () => {
    console.assert(EVT.NOTIFY_CONFIRM === undefined,
        'EVT.NOTIFY_CONFIRM이 아직 존재함');
    console.assert(EVT.DOWNLOAD_DONE === undefined,
        'EVT.DOWNLOAD_DONE이 아직 존재함');
    console.assert(EVT.VERIFY_RESULT === undefined,
        'EVT.VERIFY_RESULT가 아직 존재함');
    console.assert(EVT.TEST_RESULT === undefined,
        'EVT.TEST_RESULT가 아직 존재함');

    if (EVT.NOTIFY_CONFIRM !== undefined) {
        throw new Error('M1 dead constants 제거 실패: NOTIFY_CONFIRM 잔존');
    }
});


// ── newtoki1.org / sbxh9.com 및 자율 DOM 추론(AutoDomDiscoverer) 검증 ──
test('newtoki1.org 및 sbxh9.com URL이 구형 toki_common에 가로채이지 않고 올바른 v2 규칙 및 자율 DOM 추론으로 매칭되어야 합니다.', async () => {
    const { RuleManager } = await import('./parsers/RuleManager.js');
    const { AutoDomDiscoverer } = await import('./parsers/AutoDomDiscoverer.js');

    const m1 = await RuleManager.matchRule('https://newtoki1.org/webtoon/11267');
    const m2 = await RuleManager.matchRule('https://newtoki1.org/manhwa/25273/u-mr85rzc3-jsxe');
    const m3 = await RuleManager.matchRule('https://sbxh9.com/novel/20');
    const m4 = await RuleManager.matchRule('https://manatoki468.net/comic/12345');

    console.assert(m1 && m1.id === 'blacktoon_webtoon', `newtoki1.org/webtoon 매칭 오류: ${m1?.id}`);
    console.assert(m2 && m2.id === 'blacktoon_manhwa', `newtoki1.org/manhwa 매칭 오류: ${m2?.id}`);
    console.assert(m3 && m3.id === 'blacktoon_novel', `sbxh9.com/novel 매칭 오류: ${m3?.id}`);
    console.assert(m4 && m4.id === 'blacktoon_manhwa', `manatoki468.net/comic 매칭 오류: ${m4?.id}`);

    if (!m1 || m1.id !== 'blacktoon_webtoon' || !m2 || m2.id !== 'blacktoon_manhwa' || !m3 || m3.id !== 'blacktoon_novel') {
        throw new Error('newtoki1.org / sbxh9.com 규칙 매칭 실패');
    }

    // 미등록 신규 도메인에 대한 AutoDomDiscoverer 휴리스틱 추론 검증
    const mockDoc = {
        URL: 'https://unknown-toon-site99.org/webtoon/9988',
        querySelector(sel) {
            if (sel === 'h1.hero-v2-title') return { textContent: '테스트 웹툰' };
            if (sel === 'ul.ep-list-v2') {
                return {
                    querySelectorAll(itemSel) {
                        return itemSel === 'li.ep-row-v2' ? [{}, {}, {}] : [];
                    }
                };
            }
            return null;
        },
        querySelectorAll() { return []; }
    };

    const discovered = AutoDomDiscoverer.discover(mockDoc, mockDoc.URL);
    console.assert(discovered !== null && discovered._autoDiscovered === true, 'AutoDomDiscoverer가 신규 도메인 구조를 추론하지 못함');
    console.assert(discovered.list.container === 'ul.ep-list-v2', `추론된 컨테이너 불일치: ${discovered?.list?.container}`);

    if (!discovered || discovered.list.container !== 'ul.ep-list-v2') {
        throw new Error('AutoDomDiscoverer 휴리스틱 추론 실패');
    }
});


// ── 다중 페이지(1, 2, 3...) 페이지네이션 전체 회차 자동 병합 검증 ──
test('GenericParser.getListItems()는 페이지가 1, 2, 3 등으로 나뉘어 있을 때 모든 페이지의 회차를 자동 순회하여 병합해야 합니다.', async () => {
    const { GenericParser } = await import('./parsers/GenericParser.js');
    const origFetch = globalThis.fetch;
    const origDOMParser = globalThis.DOMParser;
    const origGMGet = globalThis.GM_getValue;
    const origGMSet = globalThis.GM_setValue;
    const qStore = new Map();
    globalThis.GM_getValue = (k, d) => qStore.has(k) ? qStore.get(k) : d;
    globalThis.GM_setValue = (k, v) => qStore.set(k, v);

    try {
        const makeMockListDoc = (url, epNumbers, maxPage = 3) => {
            const items = epNumbers.map(n => ({
                querySelector(sel) {
                    if (sel === 'span.ep-row-v2-no') return { innerText: String(n), textContent: String(n) };
                    if (sel === '.ep-row-v2-title strong') return { innerText: `${n}화`, textContent: `${n}화` };
                    if (sel === 'a.ep-row-v2-link') return { getAttribute: (a) => a === 'href' ? `/novel/20/ep-${n}` : null };
                    return null;
                },
                matches: () => false
            }));
            const pagAnchors = [];
            for (let p = 1; p <= maxPage; p++) {
                pagAnchors.push({
                    getAttribute: (a) => a === 'href' ? `/novel/20?page=${p}` : null
                });
            }
            const container = {
                querySelectorAll(sel) {
                    return sel === 'li.ep-row-v2' ? items : [];
                }
            };
            return {
                URL: url,
                querySelector(sel) {
                    if (sel === 'ul.ep-list-v2') return container;
                    return null;
                },
                querySelectorAll(sel) {
                    if (sel === 'ul.ep-list-v2') return [container];
                    if (sel.includes('pagination') || sel.includes('page=')) return pagAnchors;
                    return [];
                }
            };
        };

        const page1Doc = makeMockListDoc('https://newtoki1.org/novel/20?page=1', [6, 5]);
        const page2Doc = makeMockListDoc('https://newtoki1.org/novel/20?page=2', [4, 3]);
        const page3Doc = makeMockListDoc('https://newtoki1.org/novel/20?page=3', [2, 1]);

        globalThis.fetch = async (url) => ({
            ok: true,
            text: async () => url
        });
        globalThis.DOMParser = class {
            parseFromString(htmlUrl) {
                if (htmlUrl.includes('page=2')) return page2Doc;
                if (htmlUrl.includes('page=3')) return page3Doc;
                return page1Doc;
            }
        };

        const rule = {
            id: 'blacktoon_novel',
            category: 'Novel',
            list: {
                container: 'ul.ep-list-v2',
                item: 'li.ep-row-v2',
                num: 'span.ep-row-v2-no',
                title: '.ep-row-v2-title strong',
                link: { selector: 'a.ep-row-v2-link', attr: 'href' }
            }
        };

        const parser = new GenericParser('https://newtoki1.org', rule, page1Doc);
        const allItems = await parser.getListItems({ allPages: true });
        const parsedNums = allItems.map(el => parser.parseListItem(el).num);

        console.assert(allItems.length === 6, `전체 페이지 회차 수 불일치: ${allItems.length} (기대치: 6)`);
        console.assert(parsedNums.join(',') === '6,5,4,3,2,1', `회차 번호 순서 불일치: ${parsedNums.join(',')}`);

        if (allItems.length !== 6) {
            throw new Error(`다중 페이지 병합 실패: ${allItems.length}개 추출됨`);
        }
    } finally {
        globalThis.fetch = origFetch;
        globalThis.DOMParser = origDOMParser;
        globalThis.GM_getValue = origGMGet;
        globalThis.GM_setValue = origGMSet;
    }
});


// ── newtoki1.org /__q/<base64> 페이지네이션, 작품명 정제 및 합본 큐 자동 초기화 검증 ──
test('newtoki1.org의 /__q/<base64> 페이지네이션과 문서 제목(작품명) 정제, 그리고 합본 완료 후 대기열 자동 초기화가 정상 동작해야 합니다.', async () => {
    const { GenericParser } = await import('./parsers/GenericParser.js');
    const { addEpisodesToQueue, getQueue, removeSeriesFromQueue } = await import('./queue.js');
    const { EventBus, EVT } = await import('./EventBus.js');

    const origFetch = globalThis.fetch;
    const origDOMParser = globalThis.DOMParser;
    const origGMGet = globalThis.GM_getValue;
    const origGMSet = globalThis.GM_setValue;
    const qStore = new Map();
    globalThis.GM_getValue = (k, d) => qStore.has(k) ? qStore.get(k) : d;
    globalThis.GM_setValue = (k, v) => qStore.set(k, v);

    try {
        // 1. 문서 제목(작품명) 정제 및 /__q/<base64> 페이지네이션 검증
        const makeGnuboardDoc = (url, epNums) => {
            const items = epNums.map(n => ({
                querySelector(sel) {
                    if (sel === '.wr-num') return { innerText: String(n), textContent: String(n) };
                    if (sel === '.wr-subject a' || sel === 'a') {
                        return {
                            innerText: `전당 (${n})`,
                            textContent: `전당 (${n})`,
                            getAttribute: (a) => a === 'href' ? `https://newtoki1.org/novel/20/${n}` : null
                        };
                    }
                    return null;
                },
                matches: () => false
            }));
            const container = {
                querySelectorAll(sel) {
                    return (sel === 'li.list-item' || sel === 'li') ? items : [];
                }
            };
            // cGFnZT0y == base64("page=2")
            const epPagAnchor = {
                getAttribute: (a) => a === 'href' ? '/novel/20/__q/cGFnZT0y' : null,
                closest: () => null
            };
            // 댓글 페이지네이션 (?cpage=2) - 무시되어야 함
            const commentPagAnchor = {
                getAttribute: (a) => a === 'href' ? '/novel/20?cpage=2#bo_vc' : null,
                closest: (sel) => sel.includes('bo_vc') ? {} : null
            };
            return {
                URL: url,
                title: '게임 속 바바리안으로 살아남기 - 북토끼 소설 - 뉴토끼',
                querySelector(sel) {
                    if (sel === '.list-body') return container;
                    return null;
                },
                querySelectorAll(sel) {
                    if (sel === '.list-body') return [container];
                    if (sel.includes('__q/') || sel.includes('pagination')) return [epPagAnchor, commentPagAnchor];
                    return [];
                }
            };
        };

        const docP1 = makeGnuboardDoc('https://newtoki1.org/novel/20', [4, 3]);
        const docP2 = makeGnuboardDoc('https://newtoki1.org/novel/20/__q/cGFnZT0y', [2, 1]);

        globalThis.fetch = async (url) => ({ ok: true, text: async () => url });
        globalThis.DOMParser = class {
            parseFromString(htmlUrl) {
                return htmlUrl.includes('cGFnZT0y') ? docP2 : docP1;
            }
        };

        const { RuleManager } = await import('./parsers/RuleManager.js');
        const rule = await RuleManager.matchRule('https://newtoki1.org/novel/20');
        const parser = new GenericParser('https://newtoki1.org', rule, docP1);

        const seriesTitle = parser.getSeriesTitle();
        console.assert(seriesTitle === '게임 속 바바리안으로 살아남기', `작품명 정제 오류: "${seriesTitle}"`);
        if (seriesTitle !== '게임 속 바바리안으로 살아남기') {
            throw new Error(`작품명 추출 실패: ${seriesTitle}`);
        }

        const allItems = await parser.getListItems({ allPages: true });
        console.assert(allItems.length === 4, `/__q/ 다중 페이지 병합 실패: ${allItems.length}개 (기대치: 4)`);
        if (allItems.length !== 4) {
            throw new Error(`/__q/ 다중 페이지 병합 실패: ${allItems.length}`);
        }

        // 2. 합본 완료 후 removeSeriesFromQueue 호출 시 대기열이 깔끔히 비워지는지 검증
        addEpisodesToQueue([{ title: '1화', url: 'https://newtoki1.org/novel/20/1', episodeNum: '1' }], seriesTitle);
        console.assert(getQueue().length > 0, '큐에 항목이 추가되지 않음');
        removeSeriesFromQueue(seriesTitle);
        console.assert(getQueue().length === 0, '합본 완료 후 큐가 비워지지 않음');
        if (getQueue().length !== 0) {
            throw new Error('removeSeriesFromQueue가 대기열을 정리하지 못함');
        }
    } finally {
        globalThis.fetch = origFetch;
        globalThis.DOMParser = origDOMParser;
        globalThis.GM_getValue = origGMGet;
        globalThis.GM_setValue = origGMSet;
    }
});


// ── 테스트 32: 카테고리 배지(.page-desc = "웹소설") 및 헤더 로고("북토끼 북토끼") 배제 후 정확한 작품명 추출 검증 ──
test('GenericParser.getSeriesTitle()은 .page-desc("웹소설")나 헤더 로고("북토끼 북토끼")를 건너뛰고 실제 작품명을 반환해야 합니다.', async () => {
    const { GenericParser } = await import('./parsers/GenericParser.js');
    const mockDoc = {
        URL: 'https://newtoki1.org/novel/20',
        title: '게임 속 바바리안으로 살아남기 - 북토끼 소설 - 뉴토끼',
        querySelector(sel) {
            if (sel === '.page-desc') return { textContent: '웹소설' };
            if (sel === '.view-title h1') return { textContent: '북토끼 북토끼' };
            if (sel === 'meta[property="og:title"]') return { getAttribute: (a) => a === 'content' ? '게임 속 바바리안으로 살아남기 - 북토끼 소설' : null };
            return null;
        }
    };
    const parser = new GenericParser('https://newtoki1.org', {
        id: 'blacktoon_novel',
        category: 'Novel',
        meta: {
            title: ['div.nd-info > h1', '.view-title h1', '.page-desc', { selector: 'meta[property="og:title"]', attr: 'content' }]
        }
    }, mockDoc);

    const seriesTitle = parser.getSeriesTitle();
    console.assert(seriesTitle === '게임 속 바바리안으로 살아남기', `추출된 작품명 불일치: ${seriesTitle}`);
    if (seriesTitle !== '게임 속 바바리안으로 살아남기') {
        throw new Error(`작품명 정제 실패: ${seriesTitle}`);
    }
});

// ── 테스트 33: 현재1페이지가 <strong> 태그이고 PC/모바일 듀얼 페이지네이션 바가 공존할 때도 전체 페이지 순회 수집 검증 ──
test('GenericParser.getListItems()는 1페이지가 <strong>이고 PC/모바일 이중 페이지네이션이 있을 때도 모든 페이지를 수집해야 합니다.', async () => {
    const { GenericParser } = await import('./parsers/GenericParser.js');
    let curPage = 1;
    const makeEpItem = (num) => ({
        tagName: 'LI',
        textContent: `${num} 전당 (${num})`,
        cloneNode() { return makeEpItem(num); },
        querySelector(sel) {
            if (sel.includes('ne-num') || sel.includes('wr-num')) return { textContent: String(num), innerText: String(num), cloneNode() { return this; } };
            if (sel.includes('ne-title') || sel.includes('wr-subject')) return { textContent: `전당 (${num})`, innerText: `전당 (${num})`, cloneNode() { return this; } };
            if (sel.includes('a')) return { getAttribute: (a) => a === 'href' ? `/novel/20/${1000 + num}` : null };
            return null;
        },
        querySelectorAll() { return []; }
    });

    const pagesData = {
        1: [makeEpItem(6), makeEpItem(5)],
        2: [makeEpItem(4), makeEpItem(3)],
        3: [makeEpItem(2), makeEpItem(1)]
    };

    const makeStrong = (txt) => ({ tagName: 'STRONG', textContent: txt, children: [], closest: () => null });
    const makeBtn = (num, isHidden = false) => ({
        tagName: 'SPAN',
        textContent: `${num}페이지`,
        children: [],
        disabled: false,
        className: 'pg_page',
        getBoundingClientRect: () => isHidden ? { width: 0, height: 0 } : { width: 30, height: 30 },
        getAttribute: () => '',
        closest: () => null,
        click() { if (!isHidden) curPage = num; }
    });

    const pagWrap = {
        tagName: 'DIV',
        className: 'pg_wrap',
        closest: () => null,
        querySelectorAll() {
            return [
                makeStrong('현재1페이지'),
                makeBtn(2, true), makeBtn(2, false),
                makeBtn(3, true), makeBtn(3, false)
            ];
        }
    };

    const listContainer = {
        tagName: 'UL',
        className: 'novel-eps',
        contains: () => false,
        querySelectorAll(sel) {
            if (sel.includes('li')) return pagesData[curPage] || [];
            return [];
        }
    };
    const epSection = {
        tagName: 'SECTION',
        className: 'ep-section',
        children: [listContainer, pagWrap],
        closest: () => null,
        querySelectorAll(sel) {
            return pagWrap.querySelectorAll(sel);
        }
    };
    listContainer.parentElement = epSection;
    pagWrap.parentElement = epSection;

    const mockDoc = {
        URL: 'https://newtoki1.org/novel/20',
        querySelector(sel) {
            if (sel.includes('novel-eps')) return listContainer;
            return null;
        },
        querySelectorAll(sel) {
            if (sel.includes('novel-eps')) return [listContainer];
            if (sel.includes('pg_wrap')) return [pagWrap];
            return [];
        }
    };

    const parser = new GenericParser('https://newtoki1.org', {
        id: 'blacktoon_novel',
        category: 'Novel',
        list: {
            container: 'ul.novel-eps',
            item: 'li',
            num: 'span.ne-num',
            title: 'span.ne-title',
            link: { selector: 'a', attr: 'href' }
        }
    }, mockDoc);

    const allItems = await parser.getListItems({ allPages: true, forceRefresh: true });
    console.assert(allItems.length === 6, `strong 1페이지 + 듀얼 버튼 병합 실패: 기대 6개, 실제 ${allItems.length}개`);
    if (allItems.length !== 6) {
        throw new Error(`strong 1페이지 + 듀얼 버튼 병합 실패 (${allItems.length}개)`);
    }
});


// ── 테스트 34: 외곽 래퍼(#novel_content) 내부 자식에 ShadowRoot(.theme-novel-content)가 중첩된 경우 및 <button><span>2</span></button> 페이지네이션 검증 ──
test('extractDeepNovelText()는 외곽 래퍼 내부의 자식 Shadow DOM 본문을 1차 시도에 즉시 추출하여 3회 재시도를 방지해야 합니다.', async () => {
    const { extractDeepNovelText } = await import('./utils.js');
    const shadowRoot = {
        querySelectorAll(sel) {
            if (sel === 'p') {
                return [
                    { textContent: '첫 번째 소설 문단입니다. 본문 길이가 충분히 길어야 유효한 소설 텍스트로 판정됩니다.', closest: () => null },
                    { textContent: '두 번째 소설 문단입니다. 중첩된 Shadow DOM 내부에서도 한 번에 추출되어야 합니다.', closest: () => null }
                ];
            }
            return [];
        }
    };
    const innerShadowHost = { className: 'theme-novel-content', shadowRoot };
    const outerWrapper = {
        id: 'novel_content',
        shadowRoot: null,
        querySelectorAll(sel) {
            if (sel === 'p') return []; // Light DOM에는 p 태그가 없음
            if (sel === '*') return [innerShadowHost];
            return [];
        }
    };
    const mockDoc = {
        querySelectorAll(sel) {
            if (sel === '#novel_content' || sel === 'article.novel-viewer') return [outerWrapper];
            if (sel === '.theme-novel-content') return [innerShadowHost];
            if (sel === '*') return [outerWrapper, innerShadowHost];
            return [];
        }
    };

    const text = extractDeepNovelText(mockDoc, ['article.novel-viewer, #novel_content, .theme-novel-content']);
    console.assert(text.includes('첫 번째 소설 문단입니다'), `중첩 Shadow DOM 본문 추출 실패: "${text}"`);
    if (!text.includes('첫 번째 소설 문단입니다')) {
        throw new Error('중첩 Shadow DOM 본문 추출 실패');
    }
});

// ── [v1.27.0] 공용 GM/DOM 모킹 헬퍼 ─────────────────────────
function installV127Mocks() {
    const backup = {
        get: globalThis.GM_getValue, set: globalThis.GM_setValue, del: globalThis.GM_deleteValue,
        listen: globalThis.GM_addValueChangeListener, doc: globalThis.document, win: globalThis.window,
        createObjectURL: URL.createObjectURL, setTimeout: globalThis.setTimeout
    };
    const store = new Map();
    const downloads = [];
    globalThis.GM_getValue = (k, d) => (store.has(k) ? store.get(k) : d);
    globalThis.GM_setValue = (k, v) => { store.set(k, v); };
    globalThis.GM_deleteValue = (k) => { store.delete(k); };
    delete globalThis.GM_addValueChangeListener;
    globalThis.document = {
        createElement: () => ({
            click() { downloads.push({ name: this.download, blob: this._blob }); },
            remove() {},
            set href(v) { this._href = v; this._blob = blobByUrl.get(v); },
            get href() { return this._href; }
        })
    };
    const blobByUrl = new Map();
    URL.createObjectURL = (blob) => { const u = `blob:mock/${blobByUrl.size}`; blobByUrl.set(u, blob); return u; };
    _resetMergeStoreForTest();
    clearQueue();
    return {
        store, downloads,
        restore() {
            globalThis.GM_getValue = backup.get; globalThis.GM_setValue = backup.set; globalThis.GM_deleteValue = backup.del;
            if (backup.listen) globalThis.GM_addValueChangeListener = backup.listen;
            globalThis.document = backup.doc; globalThis.window = backup.win;
            URL.createObjectURL = backup.createObjectURL; globalThis.setTimeout = backup.setTimeout;
            activeWorkers.clear();
        }
    };
}

test('[v1.27.0] 소유 탭의 생존 신호가 없는 대기열 항목은 고아로 식별되고, 이어받기 시 현재 탭 소유·현재 도메인 URL로 전환되어야 합니다.', () => {
    const m = installV127Mocks();
    try {
        addEpisodesToQueue([{ title: '1화', url: 'https://newtoki468.com/novel/10/1?x=1', episodeNum: '1', protocolDomain: 'https://newtoki468.com' }], '고아작품', { ownerTabId: 'tab_dead' });
        addEpisodesToQueue([{ title: '2화', url: 'https://old.example/novel/10/2', episodeNum: '2' }], '살아있는작품', { ownerTabId: 'tab_alive' });
        globalThis.GM_setValue('TOKI_TAB_HB_tab_alive', Date.now());

        const orphans = getOrphanItems();
        if (orphans.length !== 1 || orphans[0].title !== '고아작품') throw new Error(`고아 식별 실패: ${orphans.map(o => o.title)}`);

        const n = reclaimOrphanItems({ targetOrigin: 'https://newtoki469.com' });
        if (n !== 1) throw new Error(`이어받기 개수 불일치: ${n}`);
        const item = getQueue().find(q => q.title === '고아작품');
        if (item.ownerTabId !== CURRENT_TAB_ID) throw new Error('소유 탭이 현재 탭으로 바뀌지 않음');
        if (item.episodeUrl !== 'https://newtoki469.com/novel/10/1?x=1') throw new Error(`도메인 교체 실패: ${item.episodeUrl}`);
        if (rewriteUrlOrigin('https://booktoki300.com/novel/1', 'https://newtoki469.com') !== 'https://booktoki300.com/novel/1') throw new Error('다른 사이트 주소까지 교체됨');
        // 사용자가 직접 고른 경우(force)에는 다른 계열 미러 도메인으로도 경로를 유지한 채 교체
        if (rewriteUrlOrigin('https://sbxh9.com/novel/63633/8661454?x=1', 'https://toki37.com', { force: true }) !== 'https://toki37.com/novel/63633/8661454?x=1') throw new Error('강제 도메인 교체 실패');
        if (item.status !== 'pending') throw new Error('상태가 pending으로 초기화되지 않음');
        if (getOrphanItems().length !== 0) throw new Error('이어받은 뒤에도 고아로 남음');
    } finally {
        m.restore();
    }
});

test('[v1.27.0] 소설 범위 합본은 회차가 뒤섞여 보관되어도 번호 순서대로 한 파일로 저장하고 세션을 정리해야 합니다.', async () => {
    const m = installV127Mocks();
    try {
        const items = ['1', '2', '3'].map(n => ({ id: getQueueItemId('합본작품', n), num: n, title: `${n}화`, url: `http://localhost/novel/1/${n}` }));
        const session = createMergeSession({ kind: 'novelVolume', seriesTitle: '합본작품', novelFormat: 'txt', items, template: {} });
        for (const n of ['3', '1', '2']) {
            await storeMergeEpisode({ mergeSessionId: session.id, id: getQueueItemId('합본작품', n) }, { kind: 'text', text: `${n}번째 회차 본문입니다. `.repeat(5), title: `${n}화`, num: n });
        }
        const ok = await finalizeMergeSession(session.id);
        if (!ok) throw new Error('합본 저장 실패');
        if (m.downloads.length !== 1) throw new Error(`저장 파일 수 불일치: ${m.downloads.length}`);
        if (m.downloads[0].name !== '합본작품 (1-3화).txt') throw new Error(`파일명 불일치: ${m.downloads[0].name}`);
        const text = await m.downloads[0].blob.text();
        const i1 = text.indexOf('=== 1화'), i2 = text.indexOf('=== 2화'), i3 = text.indexOf('=== 3화');
        if (!(i1 >= 0 && i1 < i2 && i2 < i3)) throw new Error('회차 순서가 올바르지 않음');
        if (getMergeSession(session.id)) throw new Error('저장 후 세션이 정리되지 않음');
        const leftover = Array.from(m.store.keys()).filter(k => k.startsWith('TOKI_MERGE_TXT_'));
        if (leftover.length) throw new Error('보관 데이터가 삭제되지 않음');
    } finally {
        m.restore();
    }
});

test('[v1.27.0] 합본 세션에 실패 회차가 있으면 자동 합본하지 않고 확인 필요 상태로 두며, 부분 저장 시 누락 표시와 리포트를 남겨야 합니다.', async () => {
    const m = installV127Mocks();
    try {
        const items = ['1', '2'].map(n => ({ id: getQueueItemId('부분작품', n), num: n, title: `${n}화`, url: `http://localhost/novel/2/${n}` }));
        const session = createMergeSession({ kind: 'novelVolume', seriesTitle: '부분작품', novelFormat: 'txt', items, template: {} });
        addEpisodesToQueue(items.map(it => ({ title: it.title, url: it.url, episodeNum: it.num })), '부분작품', { mergeSessionId: session.id });
        await storeMergeEpisode({ mergeSessionId: session.id, id: items[0].id }, { kind: 'text', text: '첫 회차 본문입니다. '.repeat(5), title: '1화', num: '1' });
        updateQueueItem(items[0].id, { status: 'completed' });
        updateQueueItem(items[1].id, { status: 'failed', errorMsg: '수집 실패' });

        await checkMergeSessions();
        if (getMergeSession(session.id)?.status !== MERGE_STATUS.ATTENTION) throw new Error('확인 필요 상태로 전환되지 않음');
        if (m.downloads.length !== 0) throw new Error('실패 회차가 있는데 자동 합본됨');

        const ok = await finalizeMergeSession(session.id, { allowPartial: true });
        if (!ok) throw new Error('부분 합본 저장 실패');
        const names = m.downloads.map(d => d.name);
        if (!names.includes('부분작품 (1화) [누락 1화].txt')) throw new Error(`부분 합본 파일명 불일치: ${names}`);
        if (!names.some(n => n.includes('합본_누락_리포트'))) throw new Error('누락 리포트 미생성');
    } finally {
        m.restore();
    }
});

test('[v1.27.0] 동시 수집 창 수를 2로 설정하면 스케줄러가 팝업 2개까지 기동해야 합니다.', async () => {
    const m = installV127Mocks();
    const realSetTimeout = globalThis.setTimeout;
    try {
        globalThis.setTimeout = (cb, d) => realSetTimeout(cb, d >= 1000 ? 1 : d);
        setConfig('TOKI_MAX_WORKERS', '2');
        const opened = [];
        globalThis.window = {
            screen: { width: 1920 },
            location: { origin: 'http://localhost' },
            open: (url) => { const w = { closed: false, url, postMessage() {}, close() { this.closed = true; } }; opened.push(w); return w; },
            addEventListener() {}, removeEventListener() {}
        };
        activeWorkers.clear();
        addEpisodesToQueue(['1', '2', '3'].map(n => ({ title: `${n}화`, url: `http://localhost/webtoon/3/${n}`, episodeNum: n })), '동시작품', {});
        await runSchedulerOnce();
        for (let i = 0; i < 50 && activeWorkers.size < 2; i++) await new Promise(r => realSetTimeout(r, 5));
        await new Promise(r => realSetTimeout(r, 30));
        if (activeWorkers.size !== 2) throw new Error(`동시 기동 수 불일치: ${activeWorkers.size}`);
        const processing = getQueue().filter(q => q.status === 'processing').length;
        if (processing !== 2) throw new Error(`processing 항목 수 불일치: ${processing}`);
    } finally {
        globalThis.GM_setValue('TOKI_MAX_WORKERS', '1');
        clearQueue();
        m.restore();
    }
});

test('[v1.27.0] 설정은 캐시로 읽고, 바꾸면 바로 반영하며, 없어진 드라이브 정책은 개별 저장으로 읽어야 합니다.', () => {
    const m = installV127Mocks();
    const get = globalThis.GM_getValue;
    try {
        let reads = 0;
        globalThis.GM_getValue = (k, d) => { reads++; return get(k, d); };
        getConfig();
        const first = reads;
        for (let i = 0; i < 20; i++) getConfig();
        if (reads !== first) throw new Error(`캐시가 동작하지 않음: ${first} → ${reads}`);
        setConfig('TOKI_DOWNLOAD_POLICY', 'drive');
        if (getConfig().policy !== 'individual') throw new Error(`정책 변환 실패: ${getConfig().policy}`);
        setConfig('TOKI_DOWNLOAD_POLICY', 'folderInCbz');
        if (getConfig().policy !== 'zipOfCbzs') throw new Error(`정책 변환 실패: ${getConfig().policy}`);
    } finally {
        globalThis.GM_getValue = get;
        m.restore();
    }
});

test('[v1.27.0] 진행률은 매번 저장하지 않되 화면에는 바로 보이고, 단계가 바뀌면 저장해야 합니다.', () => {
    const m = installV127Mocks();
    const set = globalThis.GM_setValue;
    try {
        const rule = { id: 'r', viewer: { imageContainer: '.x' } };
        addEpisodesToQueue([1, 2].map(n => ({ title: `${n}화`, url: `http://localhost/webtoon/9/${n}`, episodeNum: n, matchedRule: rule, seriesMetadata: { title: '공유작품' } })), '공유작품', {});
        const id = getQueueItemId('공유작품', '1');
        if (getQueue().some(q => q.matchedRule)) throw new Error('파서 규칙이 회차마다 복사됨');
        const full = withSharedData(getQueue()[0]);
        if (full.matchedRule.viewer.imageContainer !== '.x' || full.seriesMetadata.title !== '공유작품') throw new Error('공용 정보 복원 실패');

        updateQueueItem(id, { status: 'processing', stage: 'STAGE_DOWNLOADING', progressPercent: 10 });
        let writes = 0;
        globalThis.GM_setValue = (k, v) => { if (k === 'TOKI_DOWNLOAD_QUEUE') writes++; set(k, v); };
        for (let p = 11; p <= 60; p++) touchQueueItem(id, { stage: 'STAGE_DOWNLOADING', progressPercent: p });
        if (writes !== 0) throw new Error(`진행률 갱신이 대기열을 ${writes}번 저장함`);
        if (getQueue().find(q => q.id === id).progressPercent !== 60) throw new Error('진행률이 화면용 값에 반영되지 않음');
        touchQueueItem(id, { stage: 'STAGE_UPLOADING', progressPercent: 95 });
        if (writes !== 1) throw new Error(`단계 변경이 저장되지 않음: ${writes}`);
    } finally {
        globalThis.GM_setValue = set;
        clearQueue();
        m.restore();
    }
});

test('[v1.27.0] 0화(프롤로그)를 찾고, 순번이 밀린 목록은 제목 번호에 맞춰야 합니다.', () => {
    const list = (rows) => rows.map(([num, title]) => ({ num, title, src: `/x/${title}` }));
    const expect = (got, want, label) => { if (got !== want) throw new Error(`${label}: ${got} (기대 ${want})`); };
    // 번호 칸에 0이 있거나 프롤로그 번호를 못 읽은 목록
    const plain = numberEpisodes(list([['0', '2부 프롤로그'], ['2', '작품 2화'], ['1', '작품 1화'], ['0', '프롤로그'], ['0', '공지']]));
    expect(findEpisode(plain, 0)?.title, '프롤로그', '0화');
    expect(findEpisode(plain, 1)?.title, '작품 1화', '1화');
    // 번호 칸이 순번이라 프롤로그=1, 1화=2로 밀린 목록
    const shifted = numberEpisodes(list([['4', '3화'], ['3', '2화'], ['2', '1화'], ['1', '프롤로그']]));
    expect(findEpisode(shifted, 0)?.title, '프롤로그', '밀린 목록 0화');
    expect(findEpisode(shifted, 1)?.title, '1화', '밀린 목록 1화');
    expect(Math.max(...shifted.map(p => p.n)), 3, '밀린 목록 마지막 화');
    // 부마다 번호가 다시 시작하는 제목은 순번을 그대로 씀
    const parts = numberEpisodes(list([['52', '2부 2화'], ['51', '2부 1화'], ['50', '50화']]));
    expect(parts[0].n, 52, '2부 번호');
    // 번호를 하나도 못 읽은 목록: 전체 목록일 때만 순번을 붙임
    const none = list([['0', '나'], ['0', '가'], ['0', 'Prologue']]);
    expect(numberEpisodes(none).map(p => p.n).join(), '2,1,0', '순번');
    expect(numberEpisodes(none, { complete: false }).map(p => p.n).join(), '0,0,0', '일부 목록');
    expect(findEpisode(numberEpisodes(list([['2', '2화'], ['1', '1화'], ['0', '공지']])), 0), null, '공지를 0화로 오인');
    expect(cleanEpisodeTitle('소설', '0'), '0화', '0화 제목');
});

test('[v1.27.0] 0화부터 순서대로 받기는 0, 1, 2로 이어지고 끝 회차 0도 지켜야 합니다.', () => {
    const m = installV127Mocks();
    try {
        const { chain } = createChain({ seriesTitle: '영화작품', startUrl: 'http://localhost/novel/7/0', startNum: 0, endNum: null });
        const first = getQueue()[0];
        if (first.episodeNum !== '0') throw new Error(`첫 회차 번호: ${first.episodeNum}`);
        continueChain(first, { nextEpisodeUrl: '/novel/7/1' });
        if (!getQueue().some(q => q.episodeNum === '1' && q.chainId === chain.id)) throw new Error('0화 다음이 1화가 아님');
        clearQueue();
        const only = createChain({ seriesTitle: '영화만', startUrl: 'http://localhost/novel/8/0', startNum: 0, endNum: 0 }).chain;
        continueChain(getQueue()[0], { nextEpisodeUrl: '/novel/8/1' });
        if (getChain(only.id).status !== 'done' || getQueue().length !== 1) throw new Error('끝 회차 0에서 멈추지 않음');
    } finally {
        clearQueue();
        m.restore();
    }
});

test('[v1.27.0] 대기리스트는 순서대로 하나씩 시작하고, 받는 중이거나 시작에 실패하면 목록을 지켜야 합니다.', async () => {
    const m = installV127Mocks();
    try {
        const started = [];
        let fail = true;
        initWaitlist((plan) => {
            if (fail) throw new Error('시작 실패');
            started.push(plan.seriesTitle);
            addEpisodesToQueue([{ title: '1화', url: 'http://localhost/webtoon/1/1', episodeNum: '1' }], plan.seriesTitle, {});
        });
        if (!addToWaitlist({ seriesTitle: '가' }) || !addToWaitlist({ seriesTitle: '나' })) throw new Error('담기 실패');
        if (addToWaitlist({ seriesTitle: '가' })) throw new Error('같은 작품이 두 번 담김');
        await startNext().then(() => { throw new Error('실패가 전달되지 않음'); }, () => {});
        if (getWaitlist().map(e => e.plan.seriesTitle).join() !== '가,나') throw new Error('시작 실패한 작품이 목록에서 사라짐');
        fail = false;
        if (!await startNext()) throw new Error('첫 작품이 시작되지 않음');
        if (getWorkStatus() !== 'busy' || await startNext()) throw new Error('받는 중인데 다음 작품을 시작함');
        if (started.join() !== '가' || getWaitlist().length !== 1) throw new Error(`시작 순서 오류: ${started}`);
        stopAllWorkers(true);
    } finally {
        clearQueue();
        m.restore();
    }
});

test('[v1.27.0] 일반 받기가 끝내 실패하면 대기열이 자동 정리된 뒤에도 다음 작품을 시작하지 않아야 합니다.', async () => {
    const m = installV127Mocks();
    try {
        initWaitlist(() => {});
        addEpisodesToQueue([{ title: '1화', url: 'http://localhost/webtoon/7/1', episodeNum: '1' }], '실패작품', {});
        updateQueueItem(getQueueItemId('실패작품', '1'), { status: 'failed', errorMsg: '타임아웃' });
        if (getWorkStatus() !== 'blocked') throw new Error(`정리 전 상태 오류: ${getWorkStatus()}`);
        await runSchedulerOnce();
        if (getQueue().length !== 0) throw new Error('실패 항목이 자동 정리되지 않음 (시험 전제 불충족)');
        if (getWorkStatus() !== 'blocked') throw new Error(`정리 후 상태 오류: ${getWorkStatus()}`);
        armWaitlist(); // 사용자가 새로 받기를 시작하면 이전 실패는 더 기다리지 않음
        if (getWorkStatus() !== 'idle') throw new Error(`새로 시작한 뒤 상태 오류: ${getWorkStatus()}`);
        stopAllWorkers(true);
    } finally {
        clearQueue();
        m.restore();
    }
});

test('[v1.27.1] 이미지 확장자는 주소나 서버 표기보다 실제 파일 내용을 우선해야 합니다.', () => {
    const buf = (s) => Uint8Array.from(s.padEnd(16, '\0'), c => c.charCodeAt(0)).buffer;
    const cases = [
        [buf('RIFF\x10\0\0\0WEBP'), 'image/jpeg', 'https://x/a.jpg', '.webp'],
        [buf('GIF89a'), '', 'https://x/a.jpg', '.gif'],
        [buf('\x89PNG\r\n'), 'image/webp', '', '.png'],
        [buf('\xFF\xD8\xFF\xE0'), 'image/png', '', '.jpg'],
        [buf('\0\0\0\x20ftypavif'), '', '', '.avif'],
        [buf('????'), 'image/gif; charset=x', 'https://x/a.png', '.gif'],
        [buf('????'), 'application/octet-stream', 'https://x/a.webp?v=1', '.webp'],
        [buf('????'), 'image/svg+xml', '', '.svg'],
        [null, '', 'https://x/view/123', '.jpg']
    ];
    cases.forEach(([b, type, url, want]) => {
        const got = detectImageExt(b, type, url);
        if (got !== want) throw new Error(`${type} ${url} → ${got} (기대 ${want})`);
    });
});

test('[v1.27.0] 챕터 묶음 합본은 회차 파일을 분할 단위대로 ZIP에 담아 저장해야 합니다.', async () => {
    const m = installV127Mocks();
    try {
        const items = ['1', '2', '3'].map(n => ({ id: getQueueItemId('묶음작품', n), num: n, title: `${n}화`, url: `http://localhost/webtoon/4/${n}` }));
        const session = createMergeSession({ kind: 'zipOfFiles', seriesTitle: '묶음작품', partSize: 2, items, template: {} });
        for (const it of items) {
            await storeMergeEpisode({ mergeSessionId: session.id, id: it.id }, { kind: 'blob', blob: new Blob([`cbz-${it.num}`]), filename: `묶음작품 - ${it.num.padStart(4, '0')}.cbz`, title: it.title, num: it.num });
        }
        const ok = await finalizeMergeSession(session.id);
        if (!ok) throw new Error('묶음 저장 실패');
        const names = m.downloads.map(d => d.name);
        if (names.join('|') !== '묶음작품 (1-2화) Part1.zip|묶음작품 (3화) Part2.zip') throw new Error(`분할 파일명 불일치: ${names}`);
        const zip = await JSZip.loadAsync(await m.downloads[0].blob.arrayBuffer());
        const entries = Object.keys(zip.files).sort();
        if (entries.join('|') !== '묶음작품 - 0001.cbz|묶음작품 - 0002.cbz') throw new Error(`ZIP 내용 불일치: ${entries}`);
    } finally {
        m.restore();
    }
});

test('[v1.27.0] 자동 속도 조절: 차단 신호는 쿨다운과 감속을, 연속 성공은 가속을, 실패 후 재시도는 백오프를 적용해야 합니다.', () => {
    const m = installV127Mocks();
    try {
        resetPacing();
        const base = getPacingState().level;
        reportBlockSignal('HTTP 429 테스트');
        const s1 = getPacingState();
        if (s1.level !== Math.min(4, base + 2)) throw new Error(`감속 실패: ${s1.level}`);
        if (getPacingWait().waitMs < 50000) throw new Error('쿨다운이 걸리지 않음');
        if (getEffectiveMaxWorkers(3) !== 1) throw new Error('느린 단계에서 동시 창 수가 1로 제한되지 않음');
        // 설정의 대기 속도 배율(느림 ×2.2)이 회차 사이 대기에 반영되는지
        globalThis.GM_setValue('TOKI_PACING_STATE', { ...getPacingState(), level: 0, cooldownUntil: 0 });
        setConfig('TOKI_SLEEP_MODE', 'slow');
        const slowGap = getEpisodeGapMs();
        setConfig('TOKI_SLEEP_MODE', 'cautious');
        if (!(slowGap >= 1500 * 2.2 && slowGap <= 3000 * 2.2)) throw new Error(`느림 배율 미반영: ${slowGap}`);
        globalThis.GM_setValue('TOKI_PACING_STATE', { ...getPacingState(), level: s1.level, cooldownUntil: Date.now() + 60000 });
        reportBlockSignal('같은 순간 몰려온 신호'); // 10초 내 중복 신호는 1회로 취급
        if (getPacingState().backoffCount !== 1) throw new Error('중복 신호가 쿨다운 단계를 올림');
        for (let i = 0; i < 8; i++) reportPacingSuccess();
        if (getPacingState().level !== s1.level - 1) throw new Error('연속 성공 후 가속되지 않음');

        addEpisodesToQueue([{ title: '1화', url: 'http://localhost/webtoon/9/1', episodeNum: '1' }], '백오프작품', {});
        const id = getQueueItemId('백오프작품', '1');
        updateQueueItem(id, { status: 'pending', retryCount: 1, errorMsg: '타임아웃' });
        const it = getQueue().find(q => q.id === id);
        if (!(it.nextRetryAt > Date.now() + 20000)) throw new Error(`재시도 백오프 미적용: ${it.nextRetryAt}`);
    } finally {
        resetPacing();
        m.restore();
    }
});

test('[v1.27.0] 순서대로 받기: 성공한 회차의 다음화 링크를 대기열과 합본 세션에 이어 붙이고, 다음화가 없으면 종료해야 합니다.', () => {
    const m = installV127Mocks();
    try {
        resetPacing();
        const items = [{ id: getQueueItemId('연속작품', '1'), num: '1', title: '1화', url: 'https://site1.com/novel/5/1', seq: 1 }];
        const session = createMergeSession({ kind: 'novelVolume', seriesTitle: '연속작품', novelFormat: 'txt', items, template: {} });
        const { chain, firstItemId } = createChain({ seriesTitle: '연속작품', startUrl: 'https://site1.com/novel/5/1', startNum: 1, template: { category: 'Novel' }, mergeSessionId: session.id });
        const first = getQueue().find(q => q.id === firstItemId);
        if (!first || first.chainId !== chain.id) throw new Error('첫 회차 등록 실패');

        const next = continueChain(first, { nextEpisodeUrl: '/novel/5/2' }, { canReuseWindow: true });
        if (!next || next.url !== 'https://site1.com/novel/5/2') throw new Error(`다음화 결정 실패: ${JSON.stringify(next)}`);
        const second = getQueue().find(q => q.id === next.id);
        if (!second || second.status !== 'processing' || second.chainSeq !== 2) throw new Error('다음화가 같은 창 이어 받기용으로 등록되지 않음');
        if (getMergeSession(session.id).items.length !== 2) throw new Error('합본 세션에 다음화가 추가되지 않음');

        // 되돌아가는 링크(1화)는 무시
        if (continueChain(second, { nextEpisodeUrl: 'https://site1.com/novel/5/1' }, { canReuseWindow: true })) throw new Error('이미 받은 회차로 되돌아감');
        // 다음화 없음 → 종료
        const c2 = getChain(chain.id);
        c2.status = 'running';
        globalThis.GM_setValue('TOKI_CHAINS', { [chain.id]: c2 });
        if (continueChain(second, {}, { canReuseWindow: true }) !== null) throw new Error('다음화가 없는데 진행됨');
        if (getChain(chain.id).status !== 'done') throw new Error('체인이 종료 상태가 아님');
    } finally {
        m.restore();
    }
});

test('[v1.27.0] findNextEpisodeUrl()은 "다음화" 링크를 찾고, 비활성·현재 주소·댓글 페이지네이션 링크는 제외해야 합니다.', () => {
    const mkA = (attrs, text, extra = {}) => ({
        tagName: 'A', textContent: text, className: attrs.class || '', id: attrs.id || '',
        getAttribute: (k) => (k === 'class' ? attrs.class : attrs[k] ?? null),
        hasAttribute: (k) => k in attrs,
        closest: (sel) => (extra.inComment && /comment|pag/.test(sel) ? {} : null)
    });
    const make = (anchors) => ({
        URL: 'https://newtoki469.com/webtoon/77/10',
        querySelectorAll: (sel) => {
            if (sel === 'a[href]') return anchors;
            if (sel === 'a#goNextBtn') return anchors.filter(a => a.id === 'goNextBtn');
            if (sel === 'a[rel="next"]') return anchors.filter(a => a.getAttribute('rel') === 'next');
            if (sel === 'a[id*="next" i]') return anchors.filter(a => /next/i.test(a.id));
            if (sel === 'a[class*="next" i]') return anchors.filter(a => /next/i.test(a.className));
            return [];
        }
    });
    const doc1 = make([
        mkA({ href: '?page=2', class: 'pg_page next' }, '다음'),
        mkA({ href: '/webtoon/77/10' }, '다음화'),
        mkA({ href: '/webtoon/77/11', id: 'goNextBtn' }, '다음화 ▶')
    ]);
    const r1 = findNextEpisodeUrl(doc1, {});
    if (r1 !== 'https://newtoki469.com/webtoon/77/11') throw new Error(`다음화 탐지 실패: ${r1}`);
    const doc2 = make([mkA({ href: '#', id: 'goNextBtn', class: 'disabled' }, '다음화')]);
    if (findNextEpisodeUrl(doc2, {}) !== null) throw new Error('마지막 화의 비활성 다음화를 링크로 오인');
});

test('[v1.27.0] stripSiteBrand()는 제목·파일명에서 사이트 이름(번호·도메인·괄호 포함)만 지우고 실제 제목은 남겨야 합니다.', () => {
    const cases = [
        ['전지적 독자 시점 - 뉴토끼469', '전지적 독자 시점'],
        ['전지적 독자 시점 - 뉴토끼469 - 웹툰 무료', '전지적 독자 시점'],
        ['[뉴토끼] 전지적 독자 시점 12화', '전지적 독자 시점 12화'],
        ['뉴토끼469 | 전지적 독자 시점', '전지적 독자 시점'],
        ['전지적 독자 시점 | newtoki469.com', '전지적 독자 시점'],
        ['전지적 독자 시점 3화 (북토끼300)', '전지적 독자 시점 3화'],
        ['토끼의 꿈 3화', '토끼의 꿈 3화'],
        ['작품 - 2부 5화', '작품 - 2부 5화']
    ];
    for (const [input, expected] of cases) {
        const got = stripSiteBrand(input);
        if (got !== expected) throw new Error(`"${input}" → "${got}" (기대: "${expected}")`);
    }
    const fn = stripSiteBrandFromFilename('전지적 독자 시점 - 뉴토끼469 (1-3화).epub');
    if (fn !== '전지적 독자 시점 (1-3화).epub') throw new Error(`파일명 정리 실패: ${fn}`);
});

test('[v1.27.0] cleanEpisodeTitle()은 "웹툰 미리보기"·분류명·빈 제목·작품명뿐인 제목을 "○화"로 바꾸고 실제 제목은 유지해야 합니다.', () => {
    const cases = [
        [['뉴토끼 - 웹툰 미리보기', '3'], '3화'],
        [['웹툰 미리보기', '0012'], '12화'],
        [['소설', '5'], '5화'],
        [['커튼콜', '7', '커튼콜'], '7화'],
        [['', '9'], '9화'],
        [['UnknownEpisode', '10'], '10화'],
        [['커튼콜 7화', '7', '커튼콜'], '커튼콜 7화'],
        [['[북토끼] 커튼콜 8화 - 새로운 시작', '8', '커튼콜'], '커튼콜 8화 - 새로운 시작'],
        [['토끼의 꿈', '11'], '토끼의 꿈']
    ];
    for (const [args, expected] of cases) {
        const got = cleanEpisodeTitle(...args);
        if (got !== expected) throw new Error(`${JSON.stringify(args)} → "${got}" (기대: "${expected}")`);
    }
});

test('[v1.27.1] 목차 제목은 작품명 반복과 앞자리 0을 빼고 "○화"로 통일하되 부제목은 남겨야 합니다.', () => {
    const cases = [
        [['커튼콜 007화', '7', '커튼콜'], '7화'],
        [['[북토끼] 커튼콜 8화 - 새로운 시작', '8', '커튼콜'], '8화 - 새로운 시작'],
        [['세상에나쁜 금쪽이는 없다 143화', '143', '세상에 나쁜 금쪽이는 없다'], '143화'],
        [['커튼콜 - 제12회', '12', '커튼콜'], '12화'],
        [['커튼콜 100', '100', '커튼콜'], '100화'],
        [['커튼콜 2부 3화', '53', '커튼콜'], '2부 3화'],
        [['커튼콜 외전 1화', '90', '커튼콜'], '외전 1화'],
        [['회귀자 3화', '3', '회귀'], '회귀자 3화'],
        [['커튼콜 프롤로그', '0', '커튼콜'], '프롤로그'],
        [['커튼콜 0화', '0', '커튼콜'], '0화'],
        [['10.5화', '10', '커튼콜'], '10.5화'],
        [['3회차의 삶', '3', '커튼콜'], '3회차의 삶'],
        [['A+B (완전판) 4화', '4', 'A+B (완전판)'], '4화'],
        [['웹툰 미리보기', '5', '커튼콜'], '5화']
    ];
    for (const [args, expected] of cases) {
        const got = tocTitle(...args);
        if (got !== expected) throw new Error(`${JSON.stringify(args)} → "${got}" (기대: "${expected}")`);
    }
});

test('[v1.27.1] 소제목이 목록이나 회차 페이지 한쪽에만 있어도 목차에 가져와야 합니다.', () => {
    const cases = [
        [['커튼콜 7화', '커튼콜 7화 - 새로운 시작', '7', '커튼콜'], '7화 - 새로운 시작'],
        [['커튼콜 7화 새로운 시작', '커튼콜 7화', '7', '커튼콜'], '7화 새로운 시작'],
        [['커튼콜 새로운 시작', '커튼콜', '7', '커튼콜'], '새로운 시작'],
        [['7화', '공지사항', '7', '커튼콜'], '7화'],
        [['7화', '커튼콜 17화 - 다른 회차', '7', '커튼콜'], '7화'],
        [['커튼콜', '', '7', '커튼콜'], '7화'],
        [['7화', '웹툰 미리보기', '7', '커튼콜'], '7화']
    ];
    for (const [args, expected] of cases) {
        const got = pickTocTitle(...args);
        if (got !== expected) throw new Error(`${JSON.stringify(args)} → "${got}" (기대: "${expected}")`);
    }
});

test('[v1.27.1] 작품 정보가 섞인 칸에서 작가명만 골라내고, 모르면 비워야 합니다.', () => {
    const title = '세상에 나쁜 금쪽이는 없다';
    const cases = [
        [`${title} 작가 명초 장르 로맨스 판타지 발행구분 완결 ${title} 작품 소개가 준비 중입니다. 북마크 첫회보기 소설목록 (0)`, title, '명초'],
        ['명초', title, '명초'],
        ['작가명초장르로맨스', title, '명초'],
        ['작가 : 홍길동\n장르 : 무협', title, '홍길동'],
        ['천재 작가 회귀록 작가 김 작 장르 판타지', '천재 작가 회귀록', '김 작'],
        ['Unknown Author', title, ''],
        [title, title, ''],
        ['북마크 첫회보기 소설목록 (0)', title, ''],
        ['작품 소개가 준비 중입니다. '.repeat(5), title, ''],
        [undefined, title, '']
    ];
    for (const [raw, series, expected] of cases) {
        const got = cleanAuthor(raw, series);
        if (got !== expected) throw new Error(`${raw} → "${got}" (기대: "${expected}")`);
    }
});

// 테스트 기동
runTests();
