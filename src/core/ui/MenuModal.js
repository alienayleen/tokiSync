/**
 * MenuModal Module for TokiSync
 * Handles the main dashboard HTML and user interaction events.
 */

import { EventBus, EVT } from '../EventBus.js';
import { FormRuleEditor } from './FormRuleEditor.js';
import { isSaveFolderSupported, pickSaveFolder, allowSaveFolder, clearSaveFolder, refreshSaveFolder, getSaveFolderState } from '../save-folder.js';
import { stopAllWorkers, getQueuePaused, setQueuePaused, runSchedulerOnce, removeQueueItem } from '../queue.js';

export class MenuModal {
    static instance = null;

    constructor(handlers = {}) {
        if (MenuModal.instance) return MenuModal.instance;
        this.handlers = handlers;
        this.init();
        MenuModal.instance = this;
    }

    init() {
        // [임시] 대시보드 팝업 분리형으로, 대상 DOM 내 FAB 자동생성은 차단합니다.
    }

    getHTML() {
        return `
        <div id="toki-dashboard-popup">
            <div id="toki-inline-progress" style="display: none;">
                <div class="toki-now-row">
                    <span id="toki-inline-text"></span>
                    <span id="toki-inline-percent"></span>
                    <button class="toki-btn is-small" id="toki-inline-pause">일시 정지</button>
                    <button class="toki-btn is-small is-danger" id="toki-inline-stop">중단</button>
                </div>
                <div class="toki-now-bar"><div id="toki-inline-bar"></div></div>
            </div>
            <div id="toki-notices" role="status"></div>

            <div class="toki-tabs">
                <button class="toki-tab-btn active" data-tab="download">받기</button>
                <button class="toki-tab-btn" data-tab="progress">진행</button>
                <button class="toki-tab-btn" data-tab="logs">로그</button>
                <button class="toki-tab-btn" data-tab="settings">설정</button>
                <button class="toki-tab-btn" data-tab="tools">도구</button>
            </div>

            <div class="toki-modal-body">
                <!-- 받기 -->
                <div class="toki-tab-content active" id="toki-tab-download">
                    <div id="toki-work-panel" class="toki-work-panel"></div>
                    <section class="toki-card">
                        <h2>순서대로 받기</h2>
                        <div class="toki-cols">
                            <div>
                                <label class="toki-label" for="toki-chain-start">시작 회차 (프롤로그는 0)</label>
                                <input type="number" id="toki-chain-start" class="toki-input" min="0" placeholder="처음 / 보고 있는 화">
                            </div>
                            <div>
                                <label class="toki-label" for="toki-chain-end">끝 회차</label>
                                <input type="number" id="toki-chain-end" class="toki-input" min="0" placeholder="마지막 화까지">
                            </div>
                        </div>
                        <div class="toki-row">
                            <button class="toki-btn is-main" id="toki-btn-chain-start">받기 시작</button>
                            <button class="toki-btn" id="toki-btn-waitlist-add">대기리스트에 담기</button>
                        </div>
                    </section>
                    <section class="toki-card">
                        <h2>회차 골라 받기</h2>
                        <div>
                            <input type="text" id="toki-range-input" class="toki-input" aria-label="회차 번호" placeholder="예: 1,2,4-10,15">
                            <div id="toki-range-preview" class="toki-range-preview"></div>
                            <div class="toki-quick-range">
                                <button class="toki-chip" data-quick-range="10" disabled>최신 10화</button>
                                <button class="toki-chip" data-quick-range="50" disabled>최신 50화</button>
                                <button class="toki-chip" data-quick-range="100" disabled>최신 100화</button>
                            </div>
                        </div>
                        <div class="toki-row">
                            <button class="toki-btn" id="toki-btn-down-range">고른 회차 받기</button>
                            <button class="toki-btn" id="toki-btn-scan-episodes">회차 목록 불러오기</button>
                        </div>
                        <div id="toki-scan-summary" class="toki-scan-summary toki-help-after"></div>
                    </section>
                </div>

                <!-- 진행 상황 -->
                <div class="toki-tab-content" id="toki-tab-progress">
                    <div id="toki-logbox-progress">
                        <div id="toki-progress-workers-list"></div>
                        <div id="toki-status-panel" class="toki-work-panel"></div>
                        <div class="toki-head" id="toki-queue-section-header">
                            <h2>대기열</h2>
                            <button class="toki-btn is-small is-danger" id="toki-btn-queue-reset">모두 비우기</button>
                        </div>
                        <div id="toki-progress-queue-section" style="display: none;">
                            <div id="toki-progress-queue-list"></div>
                        </div>
                    </div>
                </div>

                <!-- 로그 -->
                <div class="toki-tab-content" id="toki-tab-logs">
                    <div id="toki-dashboard-log-section">
                        <div class="toki-log-tabs">
                            <button class="toki-log-tab-btn active" data-logtab="service">작업 기록</button>
                            <button class="toki-log-tab-btn" data-logtab="debug">개발자용</button>
                            <div class="toki-log-tabs-right">
                                <button id="toki-btn-log-clear">비우기</button>
                            </div>
                        </div>
                        <ul id="toki-logbox-content" class="toki-log-panel active"></ul>
                        <div id="toki-debug-console" class="toki-log-panel">
                            <div id="toki-debug-console-header">
                                <button id="toki-btn-console-toggle" class="toki-console-toggle-btn on">■ 수집 중단</button>
                                <span class="toki-console-status">TokiSync 디버그 로그 수집 중</span>
                            </div>
                            <ul id="toki-debug-console-content"></ul>
                        </div>
                    </div>
                </div>

                <!-- 설정 -->
                <div class="toki-tab-content" id="toki-tab-settings">
                    <section class="toki-card">
                        <h2>저장</h2>
                        <div class="toki-field">
                            <label class="toki-label" for="toki-sel-policy">저장 방식</label>
                            <select id="toki-sel-policy" class="toki-select">
                                <option value="individual">회차마다 파일 하나</option>
                                <option value="zipOfCbzs">여러 회차를 ZIP으로 묶기</option>
                                <option value="native">작품별 폴더에 자동 분류 (Native)</option>
                            </select>
                            <div id="toki-native-helper" class="toki-hidden toki-helper-box-blue">
                                <div class="toki-mb-10">Tampermonkey 설정에서 다운로드 모드를 "브라우저 API"로 바꿔야 합니다.</div>
                                <button class="toki-btn is-small" id="toki-btn-test-native">동작 확인하기</button>
                            </div>
                        </div>
                        <div class="toki-field">
                            <span class="toki-label">저장 폴더</span>
                            <div id="toki-folder-status" class="toki-help-after"></div>
                            <div class="toki-row" style="margin-top: 8px;">
                                <button class="toki-btn" id="toki-btn-folder-pick">폴더 고르기</button>
                                <button class="toki-btn" id="toki-btn-folder-clear">다운로드 폴더로 되돌리기</button>
                            </div>
                        </div>
                        <div class="toki-field">
                            <label class="toki-label" for="toki-sel-nametemplate">파일 이름 형식</label>
                            <input type="text" id="toki-sel-nametemplate" class="toki-input" placeholder="{number:4} - {title}">
                            <p class="toki-help-after">{number:4} 네 자리 회차 번호, {rawNumber} 번호 그대로, {series} 작품명, {title} 회차 제목</p>
                        </div>
                    </section>

                    <section class="toki-card">
                        <h2>파일 형식</h2>
                        <div class="toki-cols toki-field">
                            <div>
                                <label class="toki-label" for="toki-sel-novel-format">소설 파일</label>
                                <select id="toki-sel-novel-format" class="toki-select">
                                    <option value="epub">EPUB</option>
                                    <option value="txt">TXT</option>
                                </select>
                            </div>
                            <div>
                                <label class="toki-label" for="toki-sel-novel-mode">소설 묶기</label>
                                <select id="toki-sel-novel-mode" class="toki-select">
                                    <option value="perChapter">회차마다 따로</option>
                                    <option value="singleVolume">한 권으로 합본</option>
                                </select>
                            </div>
                        </div>
                        <div class="toki-field">
                            <label class="toki-label" for="toki-sel-merge-part">만화 ZIP 나누기 (ZIP으로 묶을 때)</label>
                            <select id="toki-sel-merge-part" class="toki-select">
                                <option value="10">10화씩</option>
                                <option value="20">20화씩</option>
                                <option value="50">50화씩</option>
                                <option value="0">나누지 않음 (회차가 많으면 메모리를 많이 씀)</option>
                            </select>
                        </div>
                    </section>

                    <section class="toki-card">
                        <h2>속도</h2>
                        <div class="toki-cols toki-field">
                            <div>
                                <label class="toki-label" for="toki-sel-speed">회차 사이 대기</label>
                                <select id="toki-sel-speed" class="toki-select">
                                    <option value="cautious">기본</option>
                                    <option value="thorough">1.5배 천천히</option>
                                    <option value="slow">2.2배 천천히</option>
                                    <option value="very_slow">3배 천천히</option>
                                </select>
                            </div>
                            <div>
                                <label class="toki-label" for="toki-sel-max-workers">동시에 여는 창</label>
                                <select id="toki-sel-max-workers" class="toki-select">
                                    <option value="1">1개 (권장)</option>
                                    <option value="2">2개</option>
                                    <option value="3">3개 (차단 위험)</option>
                                </select>
                            </div>
                        </div>
                        <div class="toki-field">
                            <label class="toki-label" for="toki-sel-scanspeed">이미지 스캔 간격 (이미지가 빠지면 늘리기) <span id="toki-scan-speed-val">1000ms</span></label>
                            <input type="range" id="toki-sel-scanspeed" min="100" max="5000" step="100" value="1000" class="toki-range">
                        </div>
                    </section>

                    <section class="toki-card">
                        <label class="toki-label" for="toki-sel-loglevel">로그에 남길 내용</label>
                        <select id="toki-sel-loglevel" class="toki-select">
                            <option value="normal">전부 (문제 확인용)</option>
                            <option value="info">기본</option>
                            <option value="warn">경고와 오류</option>
                            <option value="error">오류만</option>
                        </select>
                    </section>
                    <div class="toki-save-bar">
                        <button class="toki-btn is-main" id="toki-btn-save-settings">설정 저장</button>
                    </div>
                </div>

                <!-- 도구 -->
                <div class="toki-tab-content" id="toki-tab-tools">
                    <section class="toki-card">
                        <h2>문제 확인</h2>
                        <div class="toki-stack">
                            <button class="toki-btn" id="toki-btn-test-extract">이 페이지에서 추출 시험</button>
                            <button class="toki-btn" id="toki-btn-form-editor">사이트 규칙 편집기</button>
                            <button class="toki-btn is-danger" id="toki-btn-hard-reset-queue">대기열 강제 초기화</button>
                        </div>
                    </section>
                    <section class="toki-card">
                        <h2>웹 뷰어</h2>
                        <div class="toki-stack"><button class="toki-btn" id="toki-btn-viewer-link">뷰어 열기</button></div>
                    </section>
                </div>
            </div>
        </div>
        `;
    }

    bindEventsToPopup(popupWindow) {
        const doc = popupWindow.document;

        // 1. Tab Switching Logic
        const tabBtns = doc.querySelectorAll('.toki-tab-btn');
        const tabContents = doc.querySelectorAll('.toki-tab-content');

        tabBtns.forEach(btn => {
            btn.onclick = () => {
                const target = btn.getAttribute('data-tab');
                tabBtns.forEach(b => b.classList.toggle('active', b === btn));
                btn.classList.remove('has-error');
                tabContents.forEach(c => {
                    c.classList.toggle('active', c.id === `toki-tab-${target}`);
                });
            };
        });

        // 2. Control Buttons
        const viewerLink = doc.getElementById('toki-btn-viewer-link');
        if (viewerLink) {
            viewerLink.onclick = () => {
                if (this.handlers.openViewer) this.handlers.openViewer();
            };
        }

        // 3. Download Tab Events
        const downRangeBtn = doc.getElementById('toki-btn-down-range');
        if (downRangeBtn) {
            downRangeBtn.onclick = () => {
                const spec = doc.getElementById('toki-range-input').value.trim();
                if (!/\d/.test(spec)) {
                    popupWindow.alert('받을 회차 번호를 입력해 주세요. (예: 1-10)\n처음부터 끝까지 받으려면 "다음화로 끝까지 받기"를 눌러 주세요.');
                    return;
                }
                if (this.handlers.downloadRange) this.handlers.downloadRange(spec);
            };
        }

        // [v1.27.0] 전체 회차 불러오기 / 범위 미리보기 / 빠른 선택
        this.bindEpisodeScan(doc);
        // [v1.27.0] 순서대로 끝까지 받기
        const bindChainButton = (btn, question, run) => {
            if (!btn || !this.handlers.resolveChainStart) return;
            btn.onclick = async () => {
                btn.disabled = true;
                try {
                    // 새로고침 뒤 풀린 저장 폴더 권한은 클릭 직후에만 다시 물어볼 수 있음 (거절하면 일반 다운로드로 저장)
                    if (getSaveFolderState().permission === 'prompt') await allowSaveFolder(popupWindow).catch(() => {});
                    const readNum = (id) => {
                        const n = parseInt((doc.getElementById(id) || {}).value, 10);
                        return isNaN(n) ? null : n;
                    };
                    const start = await this.handlers.resolveChainStart(readNum('toki-chain-start'));
                    const endNum = readNum('toki-chain-end');
                    if (endNum !== null && endNum < start.num) {
                        popupWindow.alert(`끝 회차(${endNum}화)가 시작 회차(${start.num}화)보다 앞입니다.`);
                        return;
                    }
                    const sourceText = {
                        current: '지금 보고 있는 회차',
                        list: '목록',
                        allPages: '전체 회차 목록',
                        firstButton: '페이지의 "첫화" 버튼',
                        dropdown: '회차 선택 목록',
                        listMin: '목록에서 가장 앞 회차 (1화를 찾지 못함)'
                    }[start.source] || '';
                    const warn = start.warn ? '\n\n⚠️ 1화를 찾지 못했습니다. 1화부터 받으려면 1화 페이지를 열고 거기서 다시 눌러 주세요.' : '';
                    const msg = `${start.num}화부터 시작합니다. (${sourceText})\n${start.title || ''}\n\n같은 창에서 다음화를 따라가며 ${endNum !== null ? `${endNum}화까지` : '마지막 화까지'} 받습니다.${warn}\n\n${question}`;
                    if (popupWindow.confirm(msg)) await run(start, endNum);
                } catch (e) {
                    popupWindow.alert(e.message);
                } finally {
                    btn.disabled = false;
                }
            };
        };
        bindChainButton(doc.getElementById('toki-btn-chain-start'), '진행할까요?', (start, endNum) => this.handlers.startChain(start, endNum));
        // [v1.27.0] 대기리스트
        bindChainButton(doc.getElementById('toki-btn-waitlist-add'), '대기리스트에 담을까요?', async (start, endNum) => {
            const res = await this.handlers.addToWaitlist(start, endNum);
            if (res.idle && popupWindow.confirm(`"${res.title}"을(를) 담았습니다. (대기 ${res.count}개)\n지금 받고 있는 작품이 없습니다. 대기리스트를 바로 시작할까요?`)) {
                await this.handlers.startWaitlist();
            }
        });
        this.bindSaveFolder(popupWindow);
        // [v1.27.0] 중단된 작업·합본 세션 패널
        this.bindWorkPanel(popupWindow);

        const inlinePause = doc.getElementById('toki-inline-pause');
        if (inlinePause) {
            inlinePause.onclick = () => {
                const p = getQueuePaused();
                setQueuePaused(!p);
                EventBus.emit(EVT.UPDATE_PROGRESS);
                if (p) runSchedulerOnce();
            };
        }

        const inlineStop = doc.getElementById('toki-inline-stop');
        if (inlineStop) {
            inlineStop.onclick = () => {
                if (popupWindow.confirm('받고 있는 작업을 모두 중단할까요?\n중단한 뒤에도 "이어받기"로 다시 받을 수 있습니다.')) {
                    stopAllWorkers(false);
                    EventBus.emit(EVT.UPDATE_PROGRESS);
                }
            };
        }

        const testExtractBtn = doc.getElementById('toki-btn-test-extract');
        if (testExtractBtn) {
            testExtractBtn.onclick = () => {
                if (this.handlers.testExtraction) this.handlers.testExtraction();
            };
        }

        // 4. Settings Tab Events
        const selPolicy = doc.getElementById('toki-sel-policy');
        const selNameTemplate = doc.getElementById('toki-sel-nametemplate');

        const selSpeed = doc.getElementById('toki-sel-speed');
        const selScanSpeed = doc.getElementById('toki-sel-scanspeed');
        const selNovelFormat = doc.getElementById('toki-sel-novel-format');
        const selNovelTerm = doc.getElementById('toki-sel-novel-mode');
        const selLogLevel = doc.getElementById('toki-sel-loglevel');

        if (this.handlers.getConfig) {
            const cfg = this.handlers.getConfig();
            if (selPolicy) {
                selPolicy.value = cfg.policy || 'individual';
                this.updateNativeHelper(doc, selPolicy.value);
            }
            if (selNameTemplate) selNameTemplate.value = cfg.localNameTemplate || '';
            if (selSpeed) selSpeed.value = cfg.sleepMode || 'cautious';
            if (selScanSpeed) {
                selScanSpeed.value = cfg.scanSpeed !== undefined ? String(cfg.scanSpeed) : '1000';
                const valSpan = doc.getElementById('toki-scan-speed-val');
                if (valSpan) valSpan.innerText = `${selScanSpeed.value}ms`;
                
                selScanSpeed.oninput = (e) => {
                    if (valSpan) valSpan.innerText = `${e.target.value}ms`;
                };
            }
            if (selNovelFormat) selNovelFormat.value = cfg.novelFormat || 'epub';
            if (selNovelTerm) selNovelTerm.value = cfg.novelMode || 'perChapter';
            if (selLogLevel) selLogLevel.value = cfg.logLevel || 'info';
            const selMaxWorkersInit = doc.getElementById('toki-sel-max-workers');
            const selMergePartInit = doc.getElementById('toki-sel-merge-part');
            if (selMaxWorkersInit) selMaxWorkersInit.value = String(cfg.maxWorkers || 1);
            if (selMergePartInit) selMergePartInit.value = String(cfg.mergePartSize ?? 10);
        }

        if (selPolicy) {
            selPolicy.onchange = () => {
                if (this.handlers.setConfig) this.handlers.setConfig('TOKI_DOWNLOAD_POLICY', selPolicy.value);
                this.updateNativeHelper(doc, selPolicy.value);
            };
            this.updateNativeHelper(doc, selPolicy.value);
        }

        const testNativeBtn = doc.getElementById('toki-btn-test-native');
        if (testNativeBtn) {
            testNativeBtn.onclick = async () => {
                if (this.handlers.testNativeDownload) {
                    testNativeBtn.disabled = true;
                    testNativeBtn.textContent = '확인 중...';
                    const success = await this.handlers.testNativeDownload();
                    if (success) {
                        testNativeBtn.textContent = '정상 동작 (다운로드 폴더 확인)';
                    } else {
                        testNativeBtn.textContent = '실패 (설정 확인 필요)';
                    }
                    setTimeout(() => {
                        testNativeBtn.disabled = false;
                        testNativeBtn.textContent = '동작 확인하기';
                    }, 3000);
                }
            };
        }

        // 9. Queue List Item & Modal Controls Event Delegation (우주 무결 안전 장치)
        const progressModalOverlay = doc.getElementById('toki-tab-progress');
        if (progressModalOverlay) {
            progressModalOverlay.addEventListener('click', (e) => {
                // 9-1. 개별 삭제 ❌
                const deleteBtn = e.target.closest('.toki-queue-item-delete');
                if (deleteBtn) {
                    const itemId = deleteBtn.getAttribute('data-id');
                    if (popupWindow.confirm('선택한 에피소드를 대기열에서 제거하시겠습니까?')) {
                        removeQueueItem(itemId);
                        runSchedulerOnce();
                        EventBus.emit(EVT.UPDATE_PROGRESS);
                    }
                    return;
                }

                // 9-2. 대기열 전체 비우기 (초기화) 🗑️
                const resetBtn = e.target.closest('#toki-btn-queue-reset');
                if (resetBtn) {
                    if (popupWindow.confirm('대기열의 모든 에피소드를 즉시 완전히 삭제하시겠습니까?\n(진행 중인 작업도 모두 강제 중단됩니다)')) {
                        stopAllWorkers(true);
                        EventBus.emit(EVT.UPDATE_PROGRESS);
                    }
                    return;
                }

            });
        }

        // 6. Tools Tab Events
        const formEditorBtn = doc.getElementById('toki-btn-form-editor');
        if (formEditorBtn) {
            formEditorBtn.onclick = () => {
                // 규칙 편집기는 두 칸 화면이라 창을 넓힘
                try { popupWindow.resizeTo(Math.min(1200, popupWindow.screen.availWidth), Math.min(850, popupWindow.screen.availHeight)); } catch (e) {}
                const editor = new FormRuleEditor();
                editor.show(doc);
            };
        }

        // 8. Settings Save Handler (통합 대시보드 전용 저장 연동)
        const saveSettingsBtn = doc.getElementById('toki-btn-save-settings');
        if (saveSettingsBtn) {
            saveSettingsBtn.onclick = () => {
                const newPolicy = selPolicy ? selPolicy.value : 'individual';
                const newNameTemplate = selNameTemplate ? selNameTemplate.value.trim() || "{number:4} - {title}" : "{number:4} - {title}";
                const newSleepMode = selSpeed ? selSpeed.value : 'cautious';
                const newScanSpeed = selScanSpeed ? selScanSpeed.value : '1000';
                const newNovelFormat = selNovelFormat ? selNovelFormat.value : 'epub';
                const newNovelMode = selNovelTerm ? selNovelTerm.value : 'perChapter';
                const newLogLevel = selLogLevel ? selLogLevel.value : 'info';
                if (this.handlers.setConfig) {
                    this.handlers.setConfig('TOKI_DOWNLOAD_POLICY', newPolicy);
                    this.handlers.setConfig('TOKI_LOCAL_NAME_TEMPLATE', newNameTemplate);
                    this.handlers.setConfig('TOKI_SLEEP_MODE', newSleepMode);
                    this.handlers.setConfig('TOKI_SCAN_SPEED', newScanSpeed);
                    this.handlers.setConfig('TOKI_NOVEL_FORMAT', newNovelFormat);
                    this.handlers.setConfig('TOKI_NOVEL_MODE', newNovelMode);
                    this.handlers.setConfig('TOKI_LOG_LEVEL', newLogLevel);
                    const selMaxWorkersSave = doc.getElementById('toki-sel-max-workers');
                    const selMergePartSave = doc.getElementById('toki-sel-merge-part');
                    if (selMaxWorkersSave) this.handlers.setConfig('TOKI_MAX_WORKERS', selMaxWorkersSave.value);
                    if (selMergePartSave) this.handlers.setConfig('TOKI_MERGE_PART_SIZE', selMergePartSave.value);
                }

                saveSettingsBtn.textContent = '저장했습니다';
                setTimeout(() => { saveSettingsBtn.textContent = '설정 저장'; }, 2000);
            };
        }

        const hardResetBtn = doc.getElementById('toki-btn-hard-reset-queue');
        if (hardResetBtn) {
            hardResetBtn.onclick = () => {
                if (popupWindow.confirm('🚨 긴급 복원 경고 🚨\n\n대기열을 완전히 강제 초기화하고 돌고 있는 모든 팝업 워커 창을 강제 종료하시겠습니까? (이 작업은 되돌릴 수 없습니다)')) {
                    try {
                        stopAllWorkers(true);
                        popupWindow.alert('대기열이 성공적으로 강제 초기화되었습니다.');
                        EventBus.emit(EVT.UPDATE_PROGRESS);
                    } catch (e) {
                        popupWindow.alert('초기화 실패: ' + e.message);
                    }
                }
            };
        }

    }

    // ── [v1.27.0] 전체 회차 불러오기 ─────────────────────────────
    bindEpisodeScan(doc) {
        const scanBtn = doc.getElementById('toki-btn-scan-episodes');
        const summary = doc.getElementById('toki-scan-summary');
        const rangeInput = doc.getElementById('toki-range-input');
        const preview = doc.getElementById('toki-range-preview');
        const chips = Array.from(doc.querySelectorAll('[data-quick-range]'));
        const esc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

        const updatePreview = () => {
            if (!preview || !rangeInput || !this.handlers.previewRange) return;
            const res = this.handlers.previewRange(rangeInput.value.trim());
            if (!res) { preview.textContent = ''; return; }
            if (res.matched === 0) preview.textContent = `→ 일치하는 회차가 없습니다. (불러온 ${res.total}화 기준)`;
            else if (res.matched < res.requested) preview.textContent = `→ 요청 ${res.requested}개 중 ${res.matched}화만 목록에 있습니다.`;
            else preview.textContent = `→ ${res.matched}화를 받습니다.`;
        };
        if (rangeInput) rangeInput.addEventListener('input', updatePreview);

        chips.forEach(chip => {
            chip.onclick = () => {
                const v = chip.getAttribute('data-quick-range');
                if (!rangeInput) return;
                rangeInput.value = this.handlers.getLatestRangeSpec ? this.handlers.getLatestRangeSpec(parseInt(v, 10)) : '';
                updatePreview();
            };
        });

        if (!scanBtn || !this.handlers.scanEpisodes) return;
        scanBtn.onclick = async () => {
            scanBtn.disabled = true;
            scanBtn.textContent = '불러오는 중...';
            if (summary) summary.textContent = '목록 페이지를 순서대로 불러오는 중입니다...';
            try {
                const res = await this.handlers.scanEpisodes((info) => {
                    if (!summary || !info) return;
                    if (info.phase === 'pages') {
                        summary.textContent = `목록 페이지 불러오는 중... ${info.fetched}/${info.total} 페이지${info.items ? ` (${info.items}화 확인)` : ''}`;
                    } else if (info.phase === 'buttons') {
                        summary.textContent = '페이지 버튼을 눌러 가며 목록을 모으는 중입니다...';
                    }
                });
                if (summary) {
                    const lines = [];
                    lines.push(`총 <b>${res.count}화</b> 감지${res.min !== null ? ` (<b>${res.min}~${res.max}화</b>)` : ''}`);
                    if (res.firstPageCount && res.count > res.firstPageCount) {
                        lines.push(`현재 페이지 ${res.firstPageCount}화 + 다른 페이지 ${res.count - res.firstPageCount}화를 합쳤습니다.`);
                    } else if (res.firstPageCount && res.count === res.firstPageCount && res.min > 1) {
                        lines.push(`<span class="toki-scan-warn">⚠️ 다른 페이지를 찾지 못했습니다. 1화부터 있는 작품이라면 목록이 일부만 수집되었을 수 있습니다.</span>`);
                    }
                    if (res.gaps.length > 0) {
                        const shown = res.gaps.slice(0, 8).map(esc).join(', ');
                        lines.push(`<span class="toki-scan-warn">⚠️ 번호가 비는 구간: ${shown}${res.gaps.length > 8 ? ` 외 ${res.gaps.length - 8}곳` : ''} (휴재·삭제 회차이거나 페이지 수집 실패일 수 있습니다)</span>`);
                    }
                    if (res.zeroCount > 0) lines.push(`0화·프롤로그이거나 번호가 없는 항목 ${res.zeroCount}개(공지·외전 등)는 범위에 0을 넣으면 받습니다.`);
                    lines.push('10분 안에 다운로드하면 이 목록을 다시 불러오지 않고 그대로 사용합니다.');
                    summary.innerHTML = lines.join('<br>');
                }
                chips.forEach(c => { c.disabled = false; });
                updatePreview();
            } catch (e) {
                if (summary) summary.textContent = `❌ 불러오기 실패: ${e.message}`;
            } finally {
                scanBtn.disabled = false;
                scanBtn.textContent = '목록 다시 불러오기';
            }
        };
    }

    // ── [v1.27.0] 저장 폴더 지정 ─────────────────────────────────
    bindSaveFolder(popupWindow) {
        const doc = popupWindow.document;
        const status = doc.getElementById('toki-folder-status');
        const pickBtn = doc.getElementById('toki-btn-folder-pick');
        const clearBtn = doc.getElementById('toki-btn-folder-clear');
        if (!status || !pickBtn || !clearBtn) return;
        const supported = isSaveFolderSupported(popupWindow);
        const render = () => {
            const { name, permission } = getSaveFolderState();
            if (!supported) status.textContent = '이 브라우저는 폴더 지정을 지원하지 않아 브라우저의 다운로드 폴더에 저장합니다. (Chrome·Edge에서 지원)';
            else if (permission === 'none') status.textContent = '지금은 브라우저의 다운로드 폴더에 저장합니다. 폴더를 고르면 그 폴더에 바로 저장합니다.';
            else if (permission === 'granted') status.textContent = `"${name}" 폴더에 저장합니다. 이 사이트 주소에서만 적용되며, 자동 분류(Native)에는 적용되지 않습니다.`;
            else status.textContent = `⚠️ "${name}" 폴더를 쓰려면 다시 허용해야 합니다. 허용하기 전에는 브라우저의 다운로드 폴더에 저장합니다.`;
            pickBtn.textContent = permission === 'prompt' ? `"${name}" 폴더 다시 허용` : (name ? '다른 폴더 고르기' : '폴더 고르기');
            pickBtn.style.display = supported ? '' : 'none';
            clearBtn.style.display = name ? '' : 'none';
        };
        const bind = (btn, action) => {
            btn.onclick = async () => {
                try {
                    await action();
                } catch (e) {
                    popupWindow.alert('폴더를 지정하지 못했습니다: ' + e.message);
                }
                render();
                EventBus.emit(EVT.UPDATE_PROGRESS);
            };
        };
        bind(pickBtn, () => (getSaveFolderState().permission === 'prompt' ? allowSaveFolder(popupWindow) : pickSaveFolder(popupWindow)));
        bind(clearBtn, () => clearSaveFolder());
        render();
        refreshSaveFolder().then(render);
    }

    // ── [v1.27.0] 중단된 작업 / 합본 세션 패널 ─────────────────────
    bindWorkPanel(popupWindow) {
        const doc = popupWindow.document;
        const panel = doc.getElementById('toki-work-panel');
        // 속도·백그라운드 상태는 진행 탭에, 사용자가 처리할 일은 받기 탭에 표시
        const statusPanel = doc.getElementById('toki-status-panel');
        if (!panel || !statusPanel) return;

        let lastHtml = null;
        const render = (force = false) => {
            if (popupWindow.closed || !this.handlers.getWorkState) return;
            let state;
            try { state = this.handlers.getWorkState(); } catch (e) { return; }
            const esc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
            const cards = [];
            const statusCards = [];

            if (state.hasMyActive || state.antiSleep !== 'off') {
                if (state.antiSleep === 'running') {
                    /* 정상 작동 중이면 따로 알리지 않음 */;
                } else if (state.antiSleep === 'blocked') {
                    cards.push(`<div class="toki-work-card is-warn">백그라운드 유지 모드가 꺼져 있습니다. 브라우저가 자동재생을 막았습니다. <b>작품 페이지(원래 탭)를 한 번 클릭</b>하면 다시 시도합니다. 꺼진 상태에서 탭을 오래 숨기면 수집이 느려질 수 있습니다.</div>`);
                }
            }

            if (state.pacing && state.pacing.waitMs > 0) {
                const sec = Math.ceil(state.pacing.waitMs / 1000);
                const mmss = `${Math.floor(sec / 60)}분 ${sec % 60}초`;
                const label = state.pacing.waitKind === 'rest' ? '잠시 휴식 중' : '사이트 제한 신호로 잠시 쉬는 중';
                cards.push(`<div class="toki-work-card is-warn">
                    <div class="toki-work-title">${label} (${mmss} 남음)</div>
                    <div class="toki-work-meta">${esc(state.pacing.waitReason)} · 현재 속도: ${esc(state.pacing.levelName)}</div>
                    <div class="toki-work-actions"><button class="toki-chip" data-work-action="resume-now">지금 재개</button></div>
                </div>`);
                if (!this._pacingTick) {
                    this._pacingTick = setTimeout(() => { this._pacingTick = null; render(); }, 1000);
                }
            }
            // [v1.27.0] 현재 속도와 바뀐 이유(최근 기록) 표시 + 속도 초기화
            if (state.pacing && (state.hasMyActive || state.pacing.level >= 2 || state.pacing.waitMs > 0)) {
                const fmtTime = (t) => { try { return new Date(t).toLocaleTimeString('ko-KR', { hour12: false }); } catch (e) { return ''; } };
                const hist = (state.pacing.history || []).map(h => {
                    const arrow = h.from && h.to && h.from !== h.to ? ` (${esc(h.from)} → ${esc(h.to)})` : '';
                    const cd = h.cooldownSec ? `, ${h.cooldownSec}초 쉼` : '';
                    return `<div class="toki-work-meta">· ${fmtTime(h.at)} ${esc(h.reason)}${arrow}${cd}</div>`;
                }).join('');
                const slow = state.pacing.level >= 2;
                statusCards.push(`<div class="toki-work-card ${slow ? 'is-warn' : ''}">
                    <div class="toki-work-title">수집 속도: ${esc(state.pacing.levelName)}</div>
                    ${hist ? `<div class="toki-work-meta">최근 속도가 바뀐 이유:</div>${hist}` : ''}
                    <div class="toki-work-actions"><button class="toki-chip" data-work-action="reset-speed">보통으로 되돌리기</button></div>
                </div>`);
            }

            if (state.orphanCount > 0) {
                cards.push(`<div class="toki-work-card is-warn">
                    <div class="toki-work-title">중단된 개별 작업 ${state.orphanCount}화</div>
                    <div class="toki-work-meta">${esc(state.orphanTitles.join(', '))}: 작업하던 탭이 닫히거나 새로고침되어 멈춰 있습니다.</div>
                    <div class="toki-work-actions">
                        <button class="toki-chip" data-work-action="resume-orphans">이 탭에서 이어받기</button>
                        ${state.orphanForeignHosts && state.orphanForeignHosts.length ? `<button class="toki-chip" data-work-action="resume-orphans-here">현재 도메인(${esc(state.currentHost)})으로 바꿔 이어받기</button>` : ''}
                        <button class="toki-chip" data-work-action="discard-orphans">비우기</button>
                    </div>
                </div>`);
            }

            (state.stalledChains || []).forEach(ch => {
                cards.push(`<div class="toki-work-card is-warn">
                    <div class="toki-work-title">순서대로 받기 멈춤: ${esc(ch.title)}</div>
                    <div class="toki-work-meta">${esc(ch.reason)}</div>
                    <div class="toki-work-actions">
                        <button class="toki-chip" data-work-action="resume-chain" data-id="${ch.id}">이어서 받기</button>
                        <button class="toki-chip" data-work-action="finish-chain" data-id="${ch.id}">여기까지로 끝내기</button>
                    </div>
                </div>`);
            });

            state.sessions.forEach(sess => {
                let statusText = '';
                let cls = '';
                const actions = [];
                if (sess.status === 'saving') {
                    statusText = '합본 파일 만드는 중...';
                } else if (sess.isOrphan) {
                    statusText = '중단됨 (작업하던 탭이 닫힘)';
                    cls = 'is-warn';
                    actions.push(`<button class="toki-chip" data-work-action="resume-session" data-id="${sess.id}">${sess.foreignDomain ? `원래 도메인(${esc(sess.originHost)})으로 ` : ''}이어받기</button>`);
                    if (sess.foreignDomain) actions.push(`<button class="toki-chip" data-work-action="resume-session-here" data-id="${sess.id}" data-host="${esc(sess.originHost)}">현재 도메인(${esc(state.currentHost)})으로 바꿔 이어받기</button>`);
                } else if (sess.isOtherTab) {
                    statusText = '다른 탭에서 수집 중';
                    // 원래 탭이 캡차 등으로 멈춘 채 열려 있을 때: 이 탭으로 가져와 이어받기 (확인창으로 중복 위험 안내)
                    actions.push(`<button class="toki-chip" data-work-action="resume-session" data-takeover="1" data-id="${sess.id}">이 탭으로 가져와 이어받기</button>`);
                    if (sess.foreignDomain) actions.push(`<button class="toki-chip" data-work-action="resume-session-here" data-takeover="1" data-id="${sess.id}" data-host="${esc(sess.originHost)}">현재 도메인(${esc(state.currentHost)})으로 바꿔 이어받기</button>`);
                } else if (sess.status === 'attention') {
                    statusText = sess.stoppedByUser ? '사용자가 중단함' : `${sess.failed}화 실패`;
                    cls = 'is-warn';
                    actions.push(`<button class="toki-chip" data-work-action="resume-session" data-id="${sess.id}">${sess.stoppedByUser ? '이어서 받기' : '실패 회차 재시도'}</button>`);
                    if (sess.foreignDomain) actions.push(`<button class="toki-chip" data-work-action="resume-session-here" data-id="${sess.id}" data-host="${esc(sess.originHost)}">현재 도메인(${esc(state.currentHost)})으로 바꿔 이어받기</button>`);
                } else {
                    statusText = `수집 중 (대기·진행 ${sess.active}화)`;
                }
                if (sess.stored > 0 && sess.status !== 'saving' && !sess.isOtherTab) {
                    actions.push(`<button class="toki-chip" data-work-action="save-session" data-id="${sess.id}">지금 합본 저장${sess.stored < sess.total ? ` (${sess.stored}화만)` : ''}</button>`);
                }
                if (sess.status !== 'saving' && !sess.isOtherTab) {
                    actions.push(`<button class="toki-chip" data-work-action="discard-session" data-id="${sess.id}">폐기</button>`);
                }
                const originNote = (!sess.sameOrigin && sess.kind === 'zipOfFiles')
                    ? '<div class="toki-work-meta">ℹ️ 다른 도메인에서 시작한 작업입니다. 만화 회차 데이터는 도메인별로 보관되어, 이어받으면 이 도메인에서 일부 회차를 다시 받을 수 있습니다.</div>'
                    : '';
                const chainNote = sess.chainStatus
                    ? `<div class="toki-work-meta">순서대로 받기: ${sess.chainStatus === 'running' ? '다음화를 따라가는 중' : esc(sess.chainReason || '종료')}</div>`
                    : '';
                cards.push(`<div class="toki-work-card ${cls}">
                    <div class="toki-work-title">합본: ${esc(sess.title)} <span class="toki-work-meta">(${sess.format})</span></div>
                    <div class="toki-work-meta">${statusText} · 보관 ${sess.stored}/${sess.total}화</div>
                    ${chainNote}
                    <div class="toki-work-bar"><div style="width:${sess.percent}%"></div></div>
                    ${originNote}
                    ${actions.length ? `<div class="toki-work-actions">${actions.join('')}</div>` : ''}
                </div>`);
            });

            if (state.saveFolder && state.saveFolder.name && state.saveFolder.permission !== 'granted') {
                cards.push(`<div class="toki-work-card is-warn">
                    <div class="toki-work-title">저장 폴더 "${esc(state.saveFolder.name)}" 권한이 풀렸습니다</div>
                    <div class="toki-work-meta">다시 허용하기 전에는 브라우저의 다운로드 폴더에 저장합니다.</div>
                    ${state.saveFolder.permission === 'prompt' ? '<div class="toki-work-actions"><button class="toki-chip" data-work-action="allow-folder">다시 허용</button></div>' : ''}
                </div>`);
            }

            if (state.waitlist && state.waitlist.length > 0) {
                const rows = state.waitlist.map((w, i) => `<div class="toki-work-meta toki-waitlist-row">
                        <span>${i + 1}. ${esc(w.title)} (${w.startNum}화~${w.endNum !== null ? `${w.endNum}화` : '끝'})</span>
                        ${i > 0 ? `<button class="toki-chip" data-work-action="waitlist-up" data-id="${w.id}" title="위로">↑</button>` : ''}
                        <button class="toki-chip" data-work-action="waitlist-remove" data-id="${w.id}">빼기</button>
                    </div>`).join('');
                const busy = state.waitlistStatus === 'busy';
                const note = busy ? '지금 받는 작품이 끝나면 순서대로 시작합니다.'
                    : (state.waitlistStatus === 'blocked' ? '앞 작품이 끝까지 받아지지 않아 기다리고 있습니다.'
                        : (state.waitlistArmed ? '곧 다음 작품을 시작합니다.' : '아직 시작하지 않았습니다.'));
                cards.push(`<div class="toki-work-card">
                    <div class="toki-work-title">대기리스트 ${state.waitlist.length}개</div>
                    <div class="toki-work-meta">${note}</div>
                    ${rows}
                    ${busy ? '' : '<div class="toki-work-actions"><button class="toki-chip" data-work-action="waitlist-start">다음 작품 시작</button></div>'}
                </div>`);
            }

            // [v1.27.0] 내용이 그대로면 다시 그리지 않음 (버튼을 누르는 순간 새로 그려져 클릭이 씹히는 것도 방지)
            const html = cards.join('');
            const statusHtml = statusCards.join('');
            if (!force && html + statusHtml === lastHtml) return;
            lastHtml = html + statusHtml;
            panel.innerHTML = html;
            panel.style.display = cards.length ? 'flex' : 'none';
            statusPanel.innerHTML = statusHtml;
            statusPanel.style.display = statusCards.length ? 'flex' : 'none';
        };

        panel.onclick = statusPanel.onclick = async (e) => {
            const btn = e.target.closest('[data-work-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-work-action');
            const id = btn.getAttribute('data-id');
            if (btn.getAttribute('data-takeover') === '1') {
                const takeOk = popupWindow.confirm('이 작업은 다른 탭이 맡고 있습니다.\n원래 탭에서 아직 받고 있다면 같은 회차를 두 번 받을 수 있으니, 원래 탭의 수집 창을 닫거나 원래 탭을 닫은 뒤 진행하는 것을 권합니다.\n\n이 탭으로 가져올까요?');
                if (!takeOk) return;
            }
            btn.disabled = true;
            try {
                if (action === 'waitlist-start') {
                    await this.handlers.startWaitlist();
                } else if (action === 'waitlist-remove') {
                    this.handlers.removeFromWaitlist(id);
                } else if (action === 'waitlist-up') {
                    this.handlers.moveUpInWaitlist(id);
                } else if (action === 'allow-folder') {
                    await allowSaveFolder(popupWindow);
                } else if (action === 'resume-now' && this.handlers.resumeNow) {
                    this.handlers.resumeNow();
                } else if (action === 'reset-speed' && this.handlers.resetSpeed) {
                    if (popupWindow.confirm('자동 속도를 "보통"으로 되돌리고 쉬는 시간도 해제할까요?\n(사이트가 계속 제한하면 다시 자동으로 느려집니다)')) this.handlers.resetSpeed();
                } else if (action === 'resume-orphans' && this.handlers.resumeWork) {
                    await this.handlers.resumeWork();
                } else if (action === 'discard-orphans' && this.handlers.discardOrphans) {
                    if (popupWindow.confirm('중단된 개별 작업을 대기열에서 지우시겠습니까?')) this.handlers.discardOrphans();
                } else if (action === 'resume-session' && this.handlers.resumeWork) {
                    await this.handlers.resumeWork(id);
                } else if (action === 'resume-chain' && this.handlers.resumeWork) {
                    await this.handlers.resumeWork(null, { chainId: id });
                } else if (action === 'finish-chain' && this.handlers.finishChain) {
                    if (popupWindow.confirm('순서대로 받기를 여기까지로 끝낼까요?')) this.handlers.finishChain(id);
                } else if ((action === 'resume-session-here' || action === 'resume-orphans-here') && this.handlers.resumeWork) {
                    const fromHost = btn.getAttribute('data-host') || '원래 도메인';
                    const here = popupWindow.opener && popupWindow.opener.location ? popupWindow.opener.location.hostname : '현재 도메인';
                    const ok = popupWindow.confirm(`남은 회차 주소의 도메인을 바꿔서 이어받습니다.\n\n${fromHost} → ${here}\n\n주소 뒷부분(작품·회차 번호)은 그대로 두고 도메인만 바꿉니다. 두 사이트의 회차 주소 구조가 같아야 정상적으로 받아집니다.\n(만화 합본은 이전 도메인에 보관된 회차를 이 도메인에서 읽을 수 없어 다시 받을 수 있습니다.)\n\n진행할까요?`);
                    if (ok) await this.handlers.resumeWork(action === 'resume-session-here' ? id : null, { forceOrigin: true });
                } else if (action === 'save-session' && this.handlers.saveMergeNow) {
                    if (popupWindow.confirm('지금까지 보관된 회차만으로 합본 파일을 저장하시겠습니까?\n(빠진 회차는 별도 리포트로 저장되며, 저장 후 이 합본 작업은 정리됩니다)')) {
                        await this.handlers.saveMergeNow(id);
                    }
                } else if (action === 'discard-session' && this.handlers.discardMerge) {
                    if (popupWindow.confirm('이 합본 작업과 보관된 회차 데이터를 모두 삭제하시겠습니까?')) await this.handlers.discardMerge(id);
                }
            } catch (err) {
                popupWindow.alert('작업 실패: ' + err.message);
            } finally {
                render(true); // 누른 버튼이 비활성화되어 있으므로 반드시 새로 그림
            }
        };

        if (this._workPanelUnsub) this._workPanelUnsub();
        let pending = null;
        this._workPanelUnsub = EventBus.on(EVT.UPDATE_PROGRESS, () => {
            if (pending) return;
            pending = setTimeout(() => { pending = null; render(); }, 300);
        });
        render();
    }

    show() {
        EventBus.emit(EVT.OPEN_DASHBOARD);
    }

    close() {
        EventBus.emit(EVT.CLOSE_DASHBOARD);
    }

    toggle() {
        EventBus.emit(EVT.TOGGLE_DASHBOARD);
    }

    updateNativeHelper(doc, policy) {
        const helper = doc.getElementById('toki-native-helper');
        if (helper) {
            if (policy === 'native') {
                helper.classList.remove('toki-hidden');
            } else {
                helper.classList.add('toki-hidden');
            }
        }
    }

    static getInstance() {
        if (!MenuModal.instance) {
            new MenuModal();
        }
        return MenuModal.instance;
    }
}
