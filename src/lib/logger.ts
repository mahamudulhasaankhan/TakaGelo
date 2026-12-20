import { isEnableDebug } from './settings.ts';

function logDebug(msg: string, obj?: unknown): void {
    if (isEnableDebug()) {
        if (obj) {
            console.debug('[TakaGelo Debug] ' + msg, obj);
        } else {
            console.debug('[TakaGelo Debug] ' + msg);
        }
    }
}

function logInfo(msg: string, obj?: unknown): void {
    if (obj) {
        console.info('[TakaGelo Info] ' + msg, obj);
    } else {
        console.info('[TakaGelo Info] ' + msg);
    }
}

function logWarn(msg: string, obj?: unknown): void {
    if (obj) {
        console.warn('[TakaGelo Warn] ' + msg, obj);
    } else {
        console.warn('[TakaGelo Warn] ' + msg);
    }
}

function logError(msg: string, obj?: unknown): void {
    if (obj) {
        console.error('[TakaGelo Error] ' + msg, obj);
    } else {
        console.error('[TakaGelo Error] ' + msg);
    }
}

export default {
    debug: logDebug,
    info: logInfo,
    warn: logWarn,
    error: logError
};
