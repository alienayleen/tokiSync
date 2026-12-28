export const SLEEP_MULTIPLIERS = {
    cautious: 1.0,   // 신중 (1.0배율)
    thorough: 1.5,   // 철저 (1.5배율)
    slow: 2.2,       // 느림 (2.2배율)
    very_slow: 3.0   // 매우 느림 (3.0배율)
};

export const CFG_POLICY_KEY = "TOKI_DOWNLOAD_POLICY";
export const CFG_SLEEP_MODE = "TOKI_SLEEP_MODE";
export const CFG_NOVEL_MODE = "TOKI_NOVEL_MODE";
export const CFG_NOVEL_FORMAT = "TOKI_NOVEL_FORMAT";
export const CFG_PARSER_RULES = "TOKI_PARSER_RULES";
export const CFG_SCAN_SPEED = "TOKI_SCAN_SPEED";
export const CFG_LOCAL_NAME_TEMPLATE = "TOKI_LOCAL_NAME_TEMPLATE";
export const CFG_LOG_LEVEL = "TOKI_LOG_LEVEL";
export const CFG_RULE_SUBSCRIPTIONS = "TOKI_RULE_SUBSCRIPTIONS";
export const CFG_MAX_WORKERS = "TOKI_MAX_WORKERS";           // 동시 수집 팝업 창 수 (1~3)
export const CFG_MERGE_PART_SIZE = "TOKI_MERGE_PART_SIZE";   // 만화 합본 분할 단위 (회차 수, 0 = 분할 없음)

const BACKUP_KEY = "tokisync_config_backup";

// 백업·복원 대상 (백업 필드 이름 → GM 저장 키)
const CONFIG_KEYS = {
    policy: CFG_POLICY_KEY,
    sleepMode: CFG_SLEEP_MODE,
    novelMode: CFG_NOVEL_MODE,
    novelFormat: CFG_NOVEL_FORMAT,
    scanSpeed: CFG_SCAN_SPEED,
    localNameTemplate: CFG_LOCAL_NAME_TEMPLATE,
    logLevel: CFG_LOG_LEVEL,
    maxWorkers: CFG_MAX_WORKERS,
    mergePartSize: CFG_MERGE_PART_SIZE
};

// [v1.27.0] 로그 한 줄마다 설정 9개를 읽고 localStorage에 백업을 쓰던 병목 제거:
//   짧게(1초) 캐시하고, 백업은 내용이 바뀐 때만 씁니다. 다른 탭에서 바꾼 설정은 최대 1초 뒤 반영됩니다.
const CACHE_TTL_MS = 1000;
let cachedConfig = null;
let cachedAt = 0;
let lastBackup = null;

export function invalidateConfigCache() {
    cachedConfig = null;
}

function backupToLocalStorage(configObj) {
    try {
        if (typeof localStorage === 'undefined') return;
        const json = JSON.stringify(configObj);
        if (json === lastBackup) return;
        localStorage.setItem(BACKUP_KEY, json);
        lastBackup = json;
    } catch (e) {
        console.warn("[Config] LocalStorage 백업 저장 실패:", e);
    }
}

/** GM 저장소에 설정이 하나도 없을 때(스크립트 재설치 등) 이 사이트의 백업에서 되살림 */
function restoreFromLocalStorage() {
    try {
        if (typeof localStorage === 'undefined' || typeof GM_setValue === 'undefined') return;
        const backup = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null');
        if (!backup) return;
        console.log("[Config] 🛡️ LocalStorage 백업에서 설정을 복원합니다.");
        for (const [field, key] of Object.entries(CONFIG_KEYS)) {
            if (backup[field] !== undefined && backup[field] !== null && backup[field] !== '') GM_setValue(key, String(backup[field]));
        }
    } catch (e) {
        console.warn("[Config] LocalStorage 백업 복원 실패:", e);
    }
}

/** 없어진 정책(구글 드라이브 등)이 저장되어 있으면 지금 쓰는 정책으로 바꿔 읽음 */
export function normalizePolicy(policy) {
    if (policy === 'individual' || policy === 'zipOfCbzs' || policy === 'native') return policy;
    if (policy === 'folderInCbz') return 'zipOfCbzs';
    return 'individual'; // drive, drive_kavita, gasUpload
}

/**
 * Get current configuration
 * @returns {{policy: string, sleepMode: string, novelMode: string, novelFormat: string, scanSpeed: number, localNameTemplate: string, logLevel: string, maxWorkers: number, mergePartSize: number}}
 */
export function getConfig() {
    const now = Date.now();
    if (cachedConfig && now - cachedAt >= 0 && now - cachedAt < CACHE_TTL_MS) return { ...cachedConfig };

    const _gmGet = (key, def) => typeof GM_getValue !== 'undefined' ? GM_getValue(key, def) : def;
    if (Object.values(CONFIG_KEYS).every(key => _gmGet(key, undefined) === undefined)) restoreFromLocalStorage();

    const configObj = {
        policy: normalizePolicy(_gmGet(CFG_POLICY_KEY, "zipOfCbzs")),
        sleepMode: _gmGet(CFG_SLEEP_MODE, "cautious"), // default: cautious
        novelMode: _gmGet(CFG_NOVEL_MODE, "perChapter"), // default: chapter-by-chapter
        novelFormat: _gmGet(CFG_NOVEL_FORMAT, "epub"), // default: EPUB
        scanSpeed: (() => {
            let val = parseFloat(_gmGet(CFG_SCAN_SPEED, "1000"));
            if (isNaN(val)) val = 1000;
            // 하위 호환성: 기존의 배속 배율 값(예: 0.5 ~ 5.0)이 저장되어 있는 경우 밀리세컨드 단위로 자동 변환
            if (val <= 10) {
                val = val * 1000; // 1.0배속 -> 1000ms, 3.0배속 -> 3000ms 등
            }
            return Math.round(val);
        })(),
        localNameTemplate: _gmGet(CFG_LOCAL_NAME_TEMPLATE, "{number:4} - {title}"),
        logLevel: _gmGet(CFG_LOG_LEVEL, "info"),
        maxWorkers: (() => {
            const n = parseInt(_gmGet(CFG_MAX_WORKERS, "1"), 10);
            return isNaN(n) ? 1 : Math.min(3, Math.max(1, n));
        })(),
        mergePartSize: (() => {
            const n = parseInt(_gmGet(CFG_MERGE_PART_SIZE, "10"), 10);
            return isNaN(n) || n < 0 ? 10 : n;
        })()
    };
    backupToLocalStorage(configObj);
    cachedConfig = configObj;
    cachedAt = now;
    return { ...configObj };
}

/**
 * Set configuration value
 * @param {string} key 
 * @param {string} value 
 */
export function setConfig(key, value) {
    if (typeof GM_setValue !== 'undefined') GM_setValue(key, value);
    invalidateConfigCache();
    getConfig(); // 백업 갱신
}

/**
 * 웹 뷰어로 넘기는 설정. 구글 드라이브 저장은 없어졌지만, 이전에 올려 둔 작품을 뷰어로 볼 수 있게 저장된 연결 정보만 읽습니다.
 */
export function getViewerConfig() {
    const _gmGet = (key) => (typeof GM_getValue !== 'undefined' && GM_getValue(key, "")) || "";
    const legacyUrl = _gmGet("TOKI_GAS_URL");
    const gasId = _gmGet("TOKI_GAS_ID") || (legacyUrl.match(/\/s\/([^/]+)\/exec/) || [])[1] || "";
    return {
        ...getConfig(),
        gasId,
        gasUrl: gasId ? `https://script.google.com/macros/s/${gasId}/exec` : legacyUrl,
        folderId: _gmGet("TOKI_FOLDER_ID"),
        apiKey: _gmGet("TOKI_API_KEY")
    };
}
