/**
 * LogBox Module for TokiSync
 * Handles logging overlay, anti-sleep, and progress UI synchronization.
 */

import { startSilentAudio, stopSilentAudio, isAudioRunning } from '../anti_sleep.js';
import { getConfig, setConfig } from '../config.js';
import { EventBus, EVT } from '../EventBus.js';
import { getQueue, getQueuePaused, TAB_ID } from '../queue.js';
import { MenuModal } from './MenuModal.js';
import styles from './ui.css';
import dashboardStyles from './dashboard.css';

export class LogBox {
    static instance = null;

    constructor() {
        if (LogBox.instance) return LogBox.instance;
        this.logs = [];
        this.MAX_LOGS = 500;
        this.popupWindow = null;
        this.isEventRegistered = false;
        this.syncIntervalId = null;
        this._consoleInterceptor = null;
        this.init();
        LogBox.instance = this;
    }

    init() {
        // -- Register Tampermonkey User Menu Commands --
        if (typeof GM_registerMenuCommand !== 'undefined') {
            try {
                GM_registerMenuCommand("⚡ TokiSync 통합 대시보드 열기", () => {
                    this.openDashboard();
                });
            } catch (e) {
                console.warn('[UI] 템퍼몽키 메뉴 등록 실패:', e.message);
            }
        }

        // ── EventBus 구독 등록 ───────────────────────────────
        if (!this.isEventRegistered) {
            this.isEventRegistered = true;
            EventBus.on(EVT.NOTIFY_ERROR, ({ msg, urgent }) => this.notify(msg, urgent));

            // [v1.27.0] 새로고침·이동으로 이 페이지가 사라지면 대시보드도 닫음.
            //   (남겨 두면 아무 버튼도 듣지 않는 창이 쌓이고, 다시 열 때마다 새 창이 떴음)
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                window.addEventListener('pagehide', () => this.hide());
            }

            EventBus.on(EVT.LOG, ({ msg, tag, level }) => {
                if (level === 'error') {
                    this.error(msg, tag);
                } else if (level === 'warn') {
                    this.warn(msg, tag);
                } else if (level === 'success') {
                    this.success(msg, tag);
                } else if (level === 'info') {
                    this.info(msg, tag);
                } else {
                    this.log(msg, 'normal', tag);
                }
            });

            EventBus.on(EVT.UPDATE_PROGRESS, () => {
                // [v1.27.0] 신호가 몰려도 0.25초에 한 번만 그림
                if (this._progressTimer || !this.popupWindow || this.popupWindow.closed) return;
                this._progressTimer = setTimeout(() => {
                    this._progressTimer = null;
                    this.updateProgressUI();
                }, 250);
            });

            // ── 신규 대시보드 상태 제어 이벤트 구독 ───────────────────
            EventBus.on(EVT.OPEN_DASHBOARD, (payload) => {
                // keep: 이미 열려 있으면 앞으로 끌어오지 않음
                if (payload && payload.keep && this.isOpen()) return;
                this.openDashboard(payload ? payload.defaultTab : undefined);
            });

            EventBus.on(EVT.CLOSE_DASHBOARD, () => {
                this.hide();
            });

            EventBus.on(EVT.TOGGLE_DASHBOARD, () => {
                this.toggle();
            });
        }
        // ─────────────────────────────────────────────────────
    }

    isOpen() {
        return !!this.popupWindow && !this.popupWindow.closed;
    }

    /**
     * 사용자에게 알림. 대시보드가 열려 있으면 창을 띄우지 않고 대시보드 위쪽에 표시함
     * @param {boolean} urgent 캡차·팝업 차단처럼 사용자가 바로 움직여야 하는 경우: 알림창도 띄움
     */
    notify(msg, urgent = false) {
        const box = this.isOpen() ? this.popupWindow.document.getElementById('toki-notices') : null;
        if (box) {
            const doc = this.popupWindow.document;
            Array.from(box.children).filter(el => el.firstChild.textContent === msg).forEach(el => el.remove());
            const row = doc.createElement('div');
            row.className = 'toki-notice';
            const text = doc.createElement('span');
            text.textContent = msg;
            const close = doc.createElement('button');
            close.className = 'toki-btn is-small';
            close.textContent = '확인';
            close.onclick = () => row.remove();
            row.append(text, close);
            box.prepend(row);
            while (box.childElementCount > 3) box.lastElementChild.remove();
            if (urgent) this.popupWindow.alert(msg);
            return;
        }
        // 대시보드가 닫혀 있을 때 같은 알림이 연달아 뜨지 않게 함
        const now = Date.now();
        if (this._lastAlert && this._lastAlert.msg === msg && now - this._lastAlert.at < 60000) return;
        this._lastAlert = { msg, at: now };
        if (typeof alert === 'function') alert(msg);
    }

    /** 창 위치: 마지막으로 둔 자리. 없으면 오른쪽에 뜨는 수집 창(폭 400) 바로 왼쪽 */
    _windowRect() {
        const sc = window.screen || {};
        const availW = sc.availWidth || sc.width || 1920;
        const availH = sc.availHeight || sc.height || 1080;
        const availL = sc.availLeft || 0;
        const availT = sc.availTop || 0;
        let saved = null;
        try { saved = typeof GM_getValue !== 'undefined' ? GM_getValue('TOKI_DASHBOARD_RECT', null) : null; } catch (e) {}
        const width = Math.min(Math.max(saved?.width || 540, 360), availW);
        const height = Math.min(Math.max(saved?.height || 760, 420), availH - 60);
        const clamp = (v, min, max) => Math.round(Math.max(min, Math.min(v, Math.max(min, max))));
        return {
            width, height,
            left: clamp(saved?.left ?? availL + availW - 450 - 20 - width, availL, availL + availW - width),
            top: clamp(saved?.top ?? availT + 60, availT, availT + availH - height)
        };
    }

    _saveWindowRect() {
        try {
            const w = this.popupWindow;
            // 규칙 편집기 때문에 넓힌 크기는 기억하지 않음
            if (!w || w.outerWidth > 900 || typeof GM_setValue === 'undefined') return;
            const rect = { width: w.innerWidth, height: w.innerHeight, left: w.screenX, top: w.screenY };
            const key = JSON.stringify(rect);
            if (key === this._lastRect) return;
            this._lastRect = key;
            GM_setValue('TOKI_DASHBOARD_RECT', rect);
        } catch (e) {}
    }

    openDashboard(defaultTab = '') {
        // Node.js 테스트 환경 등 윈도우 객체가 완전하지 않은 환경에서의 안전 차단
        if (typeof window === 'undefined' || typeof window.open !== 'function') {
            return;
        }

        if (this.popupWindow && !this.popupWindow.closed) {
            if (typeof this.popupWindow.focus === 'function') {
                this.popupWindow.focus();
            }
            if (defaultTab) {
                this.switchTab(defaultTab);
            }
            this.startProgressSync();
            return;
        }

        console.log('[TokiSync UI] 🛡️ 가상 팝업 대시보드 기동 (DOM 오염 차단)');
        
        const { width, height, left, top } = this._windowRect();
        try {
            this.popupWindow = window.open(
                "", 
                `TokiSync_Dashboard_${TAB_ID}`, 
                `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
            );
        } catch (e) {
            console.warn('[TokiSync UI] Dashboard window.open 실패:', e.message);
            return;
        }

        if (!this.popupWindow || !this.popupWindow.document) {
            if (typeof alert === 'function') {
                alert("⚠️ 팝업창을 띄우지 못했습니다. 브라우저의 팝업 차단 설정을 해제해 주세요!");
            } else {
                console.warn("⚠️ 팝업창을 띄우지 못했습니다. (alert 미지원 환경)");
            }
            return;
        }

        const doc = this.popupWindow.document;
        doc.title = 'TokiSync';

        // Inject Stylesheet
        const style = doc.createElement('style');
        style.innerHTML = `${styles}\n${dashboardStyles}`;
        doc.head.appendChild(style);

        // Body reset — 대시보드 독립 페이지 레이아웃 고정
        const bodyReset = doc.createElement('style');
        bodyReset.innerHTML = `
            *, *::before, *::after { box-sizing: border-box; }
            html, body { margin: 0; padding: 0; height: 100%; background: #f2f4f6; overflow: hidden; }
        `;
        doc.head.appendChild(bodyReset);

        // Anti-Sleep — 팝업 window에서 AudioContext 자동 기동 (대상 사이트 DOM 오염 없음)
        const antiSleepScript = doc.createElement('script');
        antiSleepScript.textContent = `
            (function() {
                try {
                    const ctx = new (window.AudioContext || window.webkitAudioContext)();
                    const dest = ctx.createMediaStreamDestination();
                    const gain = ctx.createGain();
                    const osc = ctx.createOscillator();
                    osc.frequency.value = 1;
                    osc.type = 'sine';
                    gain.gain.value = 0.001;
                    osc.connect(gain);
                    gain.connect(dest);
                    osc.start();
                    const audio = document.createElement('audio');
                    audio.srcObject = dest.stream;
                    audio.play().catch(() => {});
                    console.log('[Anti-Sleep] 대시보드 팝업에서 절전 방지 기동');
                } catch(e) {
                    console.warn('[Anti-Sleep] 팝업 기동 실패:', e.message);
                }
            })();
        `;
        doc.body.appendChild(antiSleepScript);

        // Inject Body Structure
        const menuHTML = MenuModal.getInstance() ? MenuModal.getInstance().getHTML() : '';
        doc.body.innerHTML = menuHTML;

        // Bind UI Events
        if (MenuModal.getInstance()) {
            MenuModal.getInstance().bindEventsToPopup(this.popupWindow);
        }

        // Bind Dashboard Specific Events
        const clearLogsBtn = doc.getElementById('toki-btn-log-clear');
        if (clearLogsBtn) {
            clearLogsBtn.onclick = () => this.clear();
        }

        // Tab Switch Binding
        const logTabBtns = doc.querySelectorAll('.toki-log-tab-btn');
        logTabBtns.forEach(btn => {
            btn.onclick = () => {
                const target = btn.getAttribute('data-logtab');
                logTabBtns.forEach(b => b.classList.toggle('active', b === btn));
                doc.querySelectorAll('.toki-log-panel').forEach(p => {
                    const isTarget = (target === 'debug' && p.id === 'toki-debug-console')
                        || (target === 'service' && p.id === 'toki-logbox-content');
                    p.classList.toggle('active', isTarget);
                });
            };
        });

        // Toggle Button Binding
        const toggleBtn = doc.getElementById('toki-btn-console-toggle');
        if (toggleBtn) {
            toggleBtn.onclick = () => {
                const active = toggleBtn.classList.toggle('on');
                toggleBtn.textContent = active ? '■ 수집 중단' : '▶ 수집 재개';
                if (this._consoleInterceptor) {
                    this._consoleInterceptor.setActive(active);
                }
                const statusEl = doc.querySelector('.toki-console-status');
                if (statusEl) {
                    statusEl.textContent = active ? 'TokiSync 디버그 로그 수집 중' : '수집 중단됨';
                }
            };
        }

        // Flush Cached Logs
        const flushContainer = (id, logArray) => {
            const el = doc.getElementById(id);
            if (!el) return;
            el.innerHTML = '';
            logArray.forEach(l => {
                const li = doc.createElement('li');
                li.textContent = `[${l.time}] ${l.context ? `[${l.context}] ` : ''}${l.msg}`;
                const t = l.type;
                if (l.context === 'Console') {
                    li.className = (t === 'error' || t === 'critical') ? 'error'
                        : t === 'warn' ? 'warn' : t === 'success' ? 'success' : 'log';
                } else {
                    if (t === 'error' || t === 'critical') li.className = 'error';
                    else if (t === 'success') li.className = 'success';
                }
                el.appendChild(li);
            });
            el.scrollTop = el.scrollHeight;
        };
        flushContainer('toki-logbox-content', this.logs.filter(l => l.context !== 'Console'));
        flushContainer('toki-debug-console-content', this.logs.filter(l => l.context === 'Console'));

        this.updateProgressUI();
        if (defaultTab) {
            this.switchTab(defaultTab);
        }

        // 팝업 창이 닫힐 때 타이머 해제 바인딩
        try {
            this.popupWindow.addEventListener('beforeunload', () => {
                this.stopProgressSync();
            });
        } catch (e) {
            console.warn('[TokiSync UI] beforeunload 이벤트 리스너 등록 실패:', e.message);
        }

        this.startProgressSync();
    }

    /** 내용이 바뀐 때만 다시 그림 (같은 목록을 매초 새로 만들어 느려지고 버튼 클릭이 씹히던 문제 방지) */
    _setHtml(el, html) {
        if (el.__tokiHtml === html) return;
        el.innerHTML = html;
        el.__tokiHtml = html;
    }

    updateProgressUI() {
        if (!this.popupWindow || this.popupWindow.closed || !this.popupWindow.document) return;

        const doc = this.popupWindow.document;
        const progressContainer = doc.getElementById('toki-logbox-progress');
        if (!progressContainer) return;

        const queue = getQueue();
        const listEl = doc.getElementById('toki-progress-workers-list');
        const queueListEl = doc.getElementById('toki-progress-queue-list');
        const queueSection = doc.getElementById('toki-progress-queue-section');
        const sectionHeader = doc.getElementById('toki-queue-section-header');

        if (queue.length === 0) {
            doc.title = 'TokiSync';
            if (sectionHeader) sectionHeader.style.display = 'none';
            if (listEl) {
                this._setHtml(listEl, `
                    <div class="toki-empty-queue-msg">
                        <b>받고 있는 작품이 없습니다</b>
                        <p>"받기" 탭에서 시작하면 여기에 회차별 진행 상황이 나옵니다.</p>
                    </div>
                `);
            }
            if (queueSection) queueSection.style.display = 'none';
            const inlineProgress = doc.getElementById('toki-inline-progress');
            if (inlineProgress) inlineProgress.style.display = 'none';
            return;
        }

        progressContainer.style.display = 'block';
        if (queueSection) queueSection.style.display = 'block';
        if (sectionHeader) sectionHeader.style.display = 'flex';

        const esc = (t) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const stats = { total: queue.length, pending: 0, processing: 0, completed: 0, failed: 0 };
        queue.forEach(item => { if (stats[item.status] !== undefined) stats[item.status]++; });
        const overallPercent = stats.total > 0 ? Math.round(((stats.completed + stats.failed) / stats.total) * 100) : 0;

        const isPaused = getQueuePaused();

        // 개별 활성 팝업(Worker) 진행 상황 렌더링
        if (listEl) {
            const activeWorkers = queue.filter(item => item.status === 'processing');
            this._setHtml(listEl, activeWorkers.map(item => {
                let stageName = '다운로드 중';
                if (item.stage === 'STAGE_INIT') stageName = '초기화';
                else if (item.stage === 'STAGE_DOM_READY') stageName = '대기';
                else if (item.stage === 'STAGE_SCROLLING') stageName = '스크롤';
                else if (item.stage === 'STAGE_PARSING') stageName = '파싱';
                else if (item.stage === 'STAGE_DOWNLOADING') stageName = '다운로드';
                else if (item.stage === 'STAGE_UPLOADING') stageName = '저장 준비';

                return `
                    <div class="toki-worker-progress-item">
                        <div class="toki-worker-info">
                            <span class="toki-worker-title">${esc(item.episodeTitle)}</span>
                            <span class="toki-worker-stage">${stageName} (${item.progressPercent}%)</span>
                        </div>
                        <div class="toki-worker-bar-bg">
                            <div class="toki-worker-bar-fill" style="width: ${item.progressPercent}%"></div>
                        </div>
                    </div>
                `;
            }).join(''));
        }

        // 대기열 목록 렌더링
        if (queueListEl) {
            this._setHtml(queueListEl, queue.map(item => {
                let badgeClass = 'toki-badge-pending';
                let statusText = '대기';
                if (item.status === 'processing') {
                    badgeClass = 'toki-badge-processing';
                    statusText = '진행';
                } else if (item.status === 'completed') {
                    badgeClass = 'toki-badge-completed';
                    statusText = '완료';
                } else if (item.status === 'failed') {
                    badgeClass = 'toki-badge-failed';
                    statusText = '실패';
                }

                let stageText = '';
                if (item.status === 'processing') {
                    if (item.stage === 'STAGE_INIT') stageText = '초기화';
                    else if (item.stage === 'STAGE_DOM_READY') stageText = '로딩중';
                    else if (item.stage === 'STAGE_SCROLLING') stageText = '스크롤';
                    else if (item.stage === 'STAGE_PARSING') stageText = '파싱중';
                    else if (item.stage === 'STAGE_DOWNLOADING') stageText = '받는중';
                    else if (item.stage === 'STAGE_UPLOADING') stageText = '저장중';
                    stageText = ` [${stageText}]`;
                }

                const errorTitle = item.errorMsg ? ` title="${esc(item.errorMsg)}" style="cursor: help;"` : '';

                return `
                    <div class="toki-queue-list-item" data-id="${item.id}">
                        <div class="toki-queue-item-meta">
                            <span class="toki-badge ${badgeClass}"${errorTitle}>${statusText}${stageText}</span>
                            <span class="toki-queue-item-title" title="${esc(item.episodeTitle)}">${esc(item.episodeTitle)}</span>
                        </div>
                        <button class="toki-queue-item-delete" title="대기열에서 빼기" aria-label="대기열에서 빼기" data-id="${item.id}">×</button>
                    </div>
                `;
            }).join(''));
        }

        // 위쪽 진행 막대 (모든 탭 공통)
        const inlineProgress = doc.getElementById('toki-inline-progress');
        if (!inlineProgress) return;
        const hasActiveTasks = stats.processing + stats.pending > 0;
        inlineProgress.style.display = hasActiveTasks ? 'block' : 'none';
        const done = stats.completed + stats.failed;
        doc.title = hasActiveTasks ? `${isPaused ? '일시 정지' : '받는 중'} ${done}/${stats.total} - TokiSync` : 'TokiSync';
        if (!hasActiveTasks) return;
        const current = queue.find(item => item.status === 'processing');
        doc.getElementById('toki-inline-text').textContent = isPaused ? '일시 정지됨'
            : (current ? `받는 중: ${current.episodeTitle}` : '다음 회차를 기다리는 중');
        doc.getElementById('toki-inline-percent').textContent = `${done} / ${stats.total}화`;
        const bar = doc.getElementById('toki-inline-bar');
        bar.style.width = `${overallPercent}%`;
        bar.classList.toggle('toki-progress-bar-paused', isPaused);
        doc.getElementById('toki-inline-pause').textContent = isPaused ? '다시 시작' : '일시 정지';
    }

    static getInstance() {
        if (!LogBox.instance) {
            new LogBox();
        }
        return LogBox.instance;
    }

    log(msg, type = 'normal', context = '') {
        const time = new Date().toLocaleTimeString('ko-KR', { hour12: false });
        const config = getConfig();

        // 디버그성 컨텍스트(태그) 목록 정의
        const debugContexts = ['Worker:Batch', 'DOM:Scroll', 'DOM:Stall', 'DOM:Ready', 'FastPath', 'GAS:Cache', 'Queue'];
        const isDebugMode = config.logLevel === 'debug' || config.logLevel === 'normal';

        // 디버그성 컨텍스트이나 디버그 모드가 아닌 경우 접두사(prefix)에서 숨김 처리
        const shouldShowContext = isDebugMode || !debugContexts.includes(context);

        // 템플릿 문법을 사용한 로그 문자열 조립
        const logTemplate = config.logTemplate || '[{time}] {prefix}{msg}';
        const displayPrefix = (context && shouldShowContext) ? `[${context}] ` : '';

        const fullMsg = logTemplate
            .replace('{time}', time)
            .replace('{prefix}', displayPrefix)
            .replace('{msg}', msg);
        
        // 1. 내부 메모리 및 브라우저 콘솔에는 모든 상세 정보가 포함된 원본 로그 누적 출력
        const consolePrefix = context ? `[${context}] ` : '';
        this.logs.push({ time, type, context, msg: typeof msg === 'string' ? msg : JSON.stringify(msg) });
        if (this.logs.length > this.MAX_LOGS) this.logs.shift();

        if (type === 'error' || type === 'critical') {
            console.error(`[TokiSync] ${consolePrefix}${msg}`);
        } else if (type === 'warn') {
            console.warn(`[TokiSync] ${consolePrefix}${msg}`);
        } else {
            console.log(`[TokiSync] ${consolePrefix}${msg}`);
        }

        // 2. 설정된 로그 수준에 따라 로그 필터링 적용
        const LEVEL_PRIORITY = {
            'normal': 1,
            'debug': 1,
            'info': 2,
            'success': 2,
            'warn': 3,
            'error': 4,
            'critical': 4
        };
        const currentLogLevel = config.logLevel || 'info';
        const currentPriority = LEVEL_PRIORITY[currentLogLevel] || 2;
        const msgPriority = LEVEL_PRIORITY[type] || 1;

        if (msgPriority < currentPriority) {
            return;
        }

        // 팝업이 활성화되어 있으면 실시간 렌더링
        if (this.popupWindow && !this.popupWindow.closed && this.popupWindow.document) {
            const doc = this.popupWindow.document;
            const isConsole = (context === 'Console');
            const containerId = isConsole ? 'toki-debug-console-content' : 'toki-logbox-content';
            const logContentEl = doc.getElementById(containerId);
            if (logContentEl) {
                const li = doc.createElement('li');
                li.textContent = fullMsg;
                
                if (isConsole) {
                    const baseType = (type === 'info' || type === 'normal') ? 'log' : type;
                    li.className = baseType === 'error' || baseType === 'critical' ? 'error'
                        : baseType === 'warn' ? 'warn'
                        : baseType === 'success' ? 'success' : 'log';
                } else {
                    if (type === 'error' || type === 'critical') li.className = 'error';
                    else if (type === 'success') li.className = 'success';
                    else if (type === 'warn') li.className = 'warn';
                    else if (type === 'info') li.className = 'info';
                }
                
                logContentEl.appendChild(li);
                // 화면의 로그도 메모리와 같은 개수까지만 유지 (오래 켜 두면 계속 쌓여 느려지던 문제)
                while (logContentEl.childElementCount > this.MAX_LOGS) logContentEl.firstElementChild.remove();
                
                setTimeout(() => {
                    logContentEl.scrollTop = logContentEl.scrollHeight;
                }, 10);
            }
        }
    }

    info(msg, context = '') {
        this.log(msg, 'info', context);
    }

    critical(msg, context = '') {
        this.log(msg, 'critical', context);
        this.notify(msg);
    }

    // [v1.27.0] 오류가 날 때마다 대시보드를 새로 열거나 앞으로 끌어오지 않고, 로그 탭에 빨간 점으로 표시함
    error(msg, context = '') {
        this.log(msg, 'error', context);
        if (!this.isOpen()) return;
        const tab = this.popupWindow.document.querySelector('.toki-tab-btn[data-tab="logs"]');
        if (tab && !tab.classList.contains('active')) tab.classList.add('has-error');
    }

    warn(msg, context = '') {
        this.log(msg, 'warn', context);
    }

    success(msg, context = '') {
        this.log(msg, 'success', context);
    }

    clear() {
        if (this.popupWindow && !this.popupWindow.closed) {
            const doc = this.popupWindow.document;
            const activeTab = doc.querySelector('.toki-log-tab-btn.active');
            const tabName = activeTab ? activeTab.getAttribute('data-logtab') : 'service';
            if (tabName === 'service') {
                const el = doc.getElementById('toki-logbox-content');
                if (el) el.innerHTML = '';
                this.logs = this.logs.filter(l => l.context === 'Console');
            } else {
                const el = doc.getElementById('toki-debug-console-content');
                if (el) el.innerHTML = '';
                this.logs = this.logs.filter(l => l.context !== 'Console');
            }
        } else {
            this.logs = [];
        }
    }

    show() {
        this.openDashboard();
    }

    hide() {
        if (this.popupWindow && !this.popupWindow.closed) {
            this.popupWindow.close();
        }
        this.popupWindow = null;
        this.stopProgressSync();
    }

    toggle() {
        if (this.popupWindow && !this.popupWindow.closed) {
            this.hide();
        } else {
            this.show();
        }
    }

    switchTab(tabName) {
        if (!this.popupWindow || this.popupWindow.closed) return;
        const doc = this.popupWindow.document;
        const tabBtn = doc.querySelector(`.toki-tab-btn[data-tab="${tabName}"]`);
        if (tabBtn) {
            tabBtn.click();
        }
    }

    startProgressSync() {
        if (this.syncIntervalId) return;
        this.syncIntervalId = setInterval(() => {
            if (this.popupWindow && !this.popupWindow.closed) {
                this.updateProgressUI();
                this._saveWindowRect(); // 닫히는 순간에는 저장이 유실될 수 있어 열려 있는 동안 저장
            } else {
                this.stopProgressSync();
            }
        }, 1000);
    }

    stopProgressSync() {
        if (this.syncIntervalId) {
            clearInterval(this.syncIntervalId);
            this.syncIntervalId = null;
        }
    }
}
