import sha256 from 'crypto-js/sha256';
import aes from 'crypto-js/aes';
import utf8 from 'crypto-js/enc-utf8';

import type { ApplicationLockState, WebAuthnConfig } from '@/core/setting.ts';
import type { UserBasicInfo } from '@/models/user.ts';
import type { TransactionDraft } from '@/models/transaction.ts';

import { isString, isObject } from './common.ts';
import { getAppLockRelockAfterMinutes, isEnableApplicationLock } from './settings.ts';
import { clearAllUserCaches } from './cache.ts';
import { lockAtRestEncryption } from './local/storeLockBridge.ts';
import logger from './logger.ts';

const appLockSecretBaseStringPrefix: string = 'EBK_LOCK_SECRET_';

const tokenLocalStorageKey: string = 'ebk_user_token';
const webauthnConfigLocalStorageKey: string = 'ebk_user_webauthn_config';
const userInfoLocalStorageKey: string = 'ebk_user_info';
const transactionDraftLocalStorageKey: string = 'ebk_user_draft_transaction';

// Failed PIN attempt tracking (brute force protection)
const pinFailedAttemptsLocalStorageKey: string = 'ebk_pin_failed_attempts';
const pinLockoutUntilLocalStorageKey: string = 'ebk_pin_lockout_until';
export const MAX_PIN_FAILED_ATTEMPTS = 5;
const PIN_LOCKOUT_DURATION_MS = 30 * 1000; // 30 seconds

const tokenSessionStorageKey: string = 'ebk_user_session_token';
const encryptedTokenSessionStorageKey: string = 'ebk_user_session_encrypted_token';
const appLockStateSessionStorageKey: string = 'ebk_user_app_lock_state'; // { 'username': '', secret: '' }
const deviceLockConfigLocalStorageKey: string = 'ebk_user_device_lock_config'; // { ciphertext, iv }

function getAppLockSecret(pinCode: string): string {
    const hashedPinCode = sha256(appLockSecretBaseStringPrefix + pinCode).toString();
    return hashedPinCode.substring(0, 24); // put secret into user id of webauthn (user id total length must less 64 bytes)
}

function getEncryptedToken(token: string, appLockState: ApplicationLockState): string {
    const key = sha256(`${appLockSecretBaseStringPrefix}|${appLockState.username}|${appLockState.secret}`).toString();
    return aes.encrypt(token, key).toString();
}

function getDecryptedToken(encryptedToken: string, appLockState: ApplicationLockState): string {
    const key = sha256(`${appLockSecretBaseStringPrefix}|${appLockState.username}|${appLockState.secret}`).toString();
    const bytes = aes.decrypt(encryptedToken, key);
    return bytes.toString(utf8);
}

export function isUserLogined(): boolean {
    return !!localStorage.getItem(tokenLocalStorageKey);
}

export function isUserUnlocked(): boolean {
    if (!isUserLogined()) {
        return false;
    }

    if (!isEnableApplicationLock()) {
        return true;
    }

    return !!sessionStorage.getItem(appLockStateSessionStorageKey) && !!sessionStorage.getItem(tokenSessionStorageKey);
}

// Auto-relock: after the app has been in the background this long, the
// unlocked session is dropped and the user must unlock again (PIN/biometric).
export const APP_LOCK_RELOCK_AFTER_MS = 5 * 60 * 1000;

let appBackgroundedAtMs: number | null = null;

export function markAppBackgrounded(nowMs: number = Date.now()): void {
    appBackgroundedAtMs = nowMs;
}

/**
 * Call when the app returns to the foreground. Returns true (and clears the
 * unlocked session) when the background duration exceeded the relock
 * timeout, so the caller can route to the unlock screen.
 */
export function relockAppIfBackgroundTooLong(nowMs: number = Date.now()): boolean {
    const backgroundedAt = appBackgroundedAtMs;
    appBackgroundedAtMs = null;

    if (!backgroundedAt || !isEnableApplicationLock() || !isUserUnlocked()) {
        return false;
    }

    if (nowMs - backgroundedAt < getAppLockRelockAfterMinutes() * 60 * 1000) {
        return false;
    }

    sessionStorage.removeItem(appLockStateSessionStorageKey);
    sessionStorage.removeItem(tokenSessionStorageKey);
    sessionStorage.removeItem(encryptedTokenSessionStorageKey);
    lockAtRestEncryption();
    logger.info('application lock re-engaged after background timeout');
    return true;
}

export function hasUserAppLockState(): boolean {
    return !!getUserAppLockState();
}

export function getUserAppLockState(): ApplicationLockState | null {
    const data = sessionStorage.getItem(appLockStateSessionStorageKey);

    if (!data) {
        return null;
    }

    const appLockState = JSON.parse(data);

    if (!appLockState || !appLockState.username || !appLockState.secret) {
        return null;
    }

    return appLockState as ApplicationLockState;
}

export function unlockTokenByWebAuthn(credentialId: string, userName: string, userSecret: string): boolean {
    const webauthnConfigData = localStorage.getItem(webauthnConfigLocalStorageKey);

    if (!webauthnConfigData) {
        throw new Error('WebAuthn credential is not set');
    }

    const webauthnConfig = JSON.parse(webauthnConfigData) as WebAuthnConfig;

    if (webauthnConfig.credentialId !== credentialId) {
        throw new Error('WebAuthn credential is invalid');
    }

    const encryptedToken = localStorage.getItem(tokenLocalStorageKey);

    if (!encryptedToken) {
        throw new Error('No token in local storage');
    }

    const appLockState: ApplicationLockState = {
        username: userName,
        secret: userSecret
    };
    const token = getDecryptedToken(encryptedToken, appLockState);

    if (!token || token.length < 8) { // v2 prefix "ebk-tk-"
        throw new Error('Failed to decrypt token');
    }

    sessionStorage.setItem(appLockStateSessionStorageKey, JSON.stringify(appLockState));
    sessionStorage.setItem(encryptedTokenSessionStorageKey, encryptedToken);
    sessionStorage.setItem(tokenSessionStorageKey, token);
    return true;
}

export function generateAppLockSecret(): string {
    const alphabet: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
}

export function unlockTokenBySecret(userName: string, secret: string): boolean {
    const encryptedToken = localStorage.getItem(tokenLocalStorageKey);

    if (!encryptedToken) {
        throw new Error('No token in local storage');
    }

    const appLockState: ApplicationLockState = {
        username: userName,
        secret: secret
    };
    const token = getDecryptedToken(encryptedToken, appLockState);

    if (!token || token.length < 8) { // v2 prefix "ebk-tk-"
        throw new Error('Failed to decrypt token');
    }

    sessionStorage.setItem(appLockStateSessionStorageKey, JSON.stringify(appLockState));
    sessionStorage.setItem(encryptedTokenSessionStorageKey, encryptedToken);
    sessionStorage.setItem(tokenSessionStorageKey, token);
    return true;
}

export function saveDeviceLockConfig(ciphertext: string, iv: string): void {
    localStorage.setItem(deviceLockConfigLocalStorageKey, JSON.stringify({ ciphertext: ciphertext, iv: iv }));
}

export function getDeviceLockConfig(): { ciphertext: string; iv: string } | null {
    const data = localStorage.getItem(deviceLockConfigLocalStorageKey);

    if (!data) {
        return null;
    }

    try {
        const parsed = JSON.parse(data);

        if (!parsed || !isString(parsed.ciphertext) || !isString(parsed.iv)) {
            return null;
        }

        return parsed;
    } catch {
        return null;
    }
}

export function clearDeviceLockConfig(): void {
    localStorage.removeItem(deviceLockConfigLocalStorageKey);
}

export function hasDeviceLockConfig(): boolean {
    return !!getDeviceLockConfig();
}

/**
 * Last-resort escape hatch for device-only lock when the wrapped secret can
 * no longer be recovered (e.g. the biometric key was invalidated after a new
 * fingerprint was enrolled): drop the undecryptable token so the user can
 * log in again. Local data is left untouched.
 */
export function clearLockedTokenForRelogin(): void {
    clearDeviceLockConfig();
    clearWebAuthnConfig();
    localStorage.removeItem(tokenLocalStorageKey);
    sessionStorage.removeItem(tokenSessionStorageKey);
    sessionStorage.removeItem(encryptedTokenSessionStorageKey);
    sessionStorage.removeItem(appLockStateSessionStorageKey);
}

export function unlockTokenByPinCode(userName: string, pinCode: string): boolean {
    const encryptedToken = localStorage.getItem(tokenLocalStorageKey);

    if (!encryptedToken) {
        throw new Error('No token in local storage');
    }

    const appLockState: ApplicationLockState = {
        username: userName,
        secret: getAppLockSecret(pinCode)
    };
    const token = getDecryptedToken(encryptedToken, appLockState);

    if (!token || token.length < 8) { // v2 prefix "ebk-tk-"
        throw new Error('Failed to decrypt token');
    }

    sessionStorage.setItem(appLockStateSessionStorageKey, JSON.stringify(appLockState));
    sessionStorage.setItem(encryptedTokenSessionStorageKey, encryptedToken);
    sessionStorage.setItem(tokenSessionStorageKey, token);
    return true;
}

export function encryptTokenWithSecret(userName: string, secret: string): void {
    const token = localStorage.getItem(tokenLocalStorageKey);

    if (!token) {
        throw new Error('No token in local storage');
    }

    const appLockState: ApplicationLockState = {
        username: userName,
        secret: secret
    };
    const encryptedToken = getEncryptedToken(token, appLockState);

    sessionStorage.setItem(appLockStateSessionStorageKey, JSON.stringify(appLockState));
    sessionStorage.setItem(encryptedTokenSessionStorageKey, encryptedToken);
    sessionStorage.setItem(tokenSessionStorageKey, token);
    localStorage.setItem(tokenLocalStorageKey, encryptedToken);
}

export function encryptToken(userName: string, pinCode: string): void {
    return encryptTokenWithSecret(userName, getAppLockSecret(pinCode));
}

/**
 * Re-encrypts the currently unlocked session token under a new PIN without
 * touching DeviceLock or double-encrypting the stored ciphertext.
 */
export function rewrapTokenWithPin(userName: string, newPinCode: string): void {
    const token = sessionStorage.getItem(tokenSessionStorageKey);

    if (!token) {
        throw new Error('No unlocked token in session storage');
    }

    const appLockState: ApplicationLockState = {
        username: userName,
        secret: getAppLockSecret(newPinCode)
    };
    const encryptedToken = getEncryptedToken(token, appLockState);

    sessionStorage.setItem(appLockStateSessionStorageKey, JSON.stringify(appLockState));
    sessionStorage.setItem(encryptedTokenSessionStorageKey, encryptedToken);
    sessionStorage.setItem(tokenSessionStorageKey, token);
    localStorage.setItem(tokenLocalStorageKey, encryptedToken);
}

export function decryptToken(): void {
    const token = sessionStorage.getItem(tokenSessionStorageKey);

    if (!token) {
        throw new Error('No token in session storage');
    }

    localStorage.setItem(tokenLocalStorageKey, token);
    sessionStorage.removeItem(tokenSessionStorageKey);
    sessionStorage.removeItem(encryptedTokenSessionStorageKey);
    sessionStorage.removeItem(appLockStateSessionStorageKey);
    clearDeviceLockConfig();
}

export function isCorrectPinCode(pinCode: string): boolean {
    const secret = getAppLockSecret(pinCode);
    const appLockState = getUserAppLockState();

    if (!appLockState) {
        return false;
    }

    return appLockState && secret === appLockState.secret;
}

export function getCurrentToken(): string | null {
    if (isEnableApplicationLock()) {
        const usedEncryptedToken = sessionStorage.getItem(encryptedTokenSessionStorageKey);
        const currentEncryptedToken = localStorage.getItem(tokenLocalStorageKey);

        if (!usedEncryptedToken || !currentEncryptedToken) {
            return null;
        }

        if (usedEncryptedToken === currentEncryptedToken) {
            return sessionStorage.getItem(tokenSessionStorageKey);
        }

        // re-decrypt token
        logger.warn(`encrypted token in local storage does not equal to the one in session storage, need to re-decrypt`);

        const appLockState = getUserAppLockState();

        if (!appLockState) {
            return null;
        }

        const token = getDecryptedToken(currentEncryptedToken, appLockState);

        sessionStorage.setItem(encryptedTokenSessionStorageKey, currentEncryptedToken);
        sessionStorage.setItem(tokenSessionStorageKey, token);

        return token;
    } else {
        return localStorage.getItem(tokenLocalStorageKey);
    }
}

export function updateCurrentToken(token: string): void {
    if (isString(token)) {
        if (isEnableApplicationLock() && hasUserAppLockState()) {
            const appLockState = getUserAppLockState();
            const encryptedToken = getEncryptedToken(token, appLockState as ApplicationLockState);

            sessionStorage.setItem(encryptedTokenSessionStorageKey, encryptedToken);
            sessionStorage.setItem(tokenSessionStorageKey, token);
            localStorage.setItem(tokenLocalStorageKey, encryptedToken);
        } else {
            localStorage.setItem(tokenLocalStorageKey, token);
        }
    }
}

export function hasWebAuthnConfig(): boolean {
    return !!getWebAuthnCredentialId();
}

export function getWebAuthnCredentialId(): string | undefined {
    const webauthnConfigData = localStorage.getItem(webauthnConfigLocalStorageKey);

    if (!webauthnConfigData) {
        return undefined;
    }

    const webauthnConfig = JSON.parse(webauthnConfigData) as WebAuthnConfig;

    return webauthnConfig.credentialId;
}

export function saveWebAuthnConfig(credentialId: string): void {
    const webAuthnConfig: WebAuthnConfig = {
        credentialId: credentialId
    };

    localStorage.setItem(webauthnConfigLocalStorageKey, JSON.stringify(webAuthnConfig));
}

export function clearWebAuthnConfig(): void {
    localStorage.removeItem(webauthnConfigLocalStorageKey);
}

export function getCurrentUserInfo(): UserBasicInfo | null {
    const data = localStorage.getItem(userInfoLocalStorageKey);

    if (!data) {
        return null;
    }

    return JSON.parse(data) as UserBasicInfo;
}

export function updateCurrentUserInfo(user: UserBasicInfo): void {
    if (isObject(user)) {
        // trim token in the user avatar url
        const storedUser = { ...user };

        if (storedUser.avatar && isString(storedUser.avatar)) {
            const avatarUrl = new URL(storedUser.avatar);

            if (avatarUrl.searchParams.has('token')) {
                avatarUrl.searchParams.delete('token');
                storedUser.avatar = avatarUrl.toString();
            }
        }

        localStorage.setItem(userInfoLocalStorageKey, JSON.stringify(storedUser));
    }
}

export function clearCurrentUserInfo(): void {
    localStorage.removeItem(userInfoLocalStorageKey);
}

export function getUserTransactionDraft(): TransactionDraft | null {
    let data = localStorage.getItem(transactionDraftLocalStorageKey);

    if (!data) {
        return null;
    }

    if (isEnableApplicationLock()) {
        const appLockState = getUserAppLockState();

        if (!appLockState) {
            return null;
        }

        data = getDecryptedToken(data, appLockState);
    }

    return JSON.parse(data) as TransactionDraft;
}

export function updateUserTransactionDraft(transaction?: TransactionDraft | null): void {
    if (!isObject(transaction)) {
        return;
    }

    let data = JSON.stringify(transaction);

    if (isEnableApplicationLock()) {
        const appLockState = getUserAppLockState();

        if (!appLockState) {
            return;
        }

        data = getEncryptedToken(data, appLockState);
    }

    localStorage.setItem(transactionDraftLocalStorageKey, data);
}

export function clearUserTransactionDraft(): void {
    localStorage.removeItem(transactionDraftLocalStorageKey);
}

export function clearCurrentSessionToken(): void {
    sessionStorage.removeItem(tokenSessionStorageKey);
    sessionStorage.removeItem(encryptedTokenSessionStorageKey);
    sessionStorage.removeItem(appLockStateSessionStorageKey);
    lockAtRestEncryption();
}

export function clearCurrentTokenAndUserInfo(clearAppLockState: boolean): void {
    clearAllUserCaches().catch(error => {
        logger.warn('failed to clear user caches', error);
    });

    if (clearAppLockState) {
        sessionStorage.removeItem(appLockStateSessionStorageKey);
    }

    sessionStorage.removeItem(tokenSessionStorageKey);
    sessionStorage.removeItem(encryptedTokenSessionStorageKey);
    localStorage.removeItem(tokenLocalStorageKey);
    clearUserTransactionDraft();
    clearCurrentUserInfo();
}

/**
 * Returns true if the user is currently locked out due to too many failed PIN attempts.
 */
export function isPinLockedOut(): boolean {
    const lockoutUntil = localStorage.getItem(pinLockoutUntilLocalStorageKey);
    if (!lockoutUntil) {
        return false;
    }
    const expiry = parseInt(lockoutUntil, 10);
    if (isNaN(expiry) || Date.now() > expiry) {
        // Lockout expired; clean up
        localStorage.removeItem(pinLockoutUntilLocalStorageKey);
        localStorage.removeItem(pinFailedAttemptsLocalStorageKey);
        return false;
    }
    return true;
}

/**
 * Returns the remaining lockout time in seconds (0 if not locked out).
 */
export function getPinLockoutRemainingSeconds(): number {
    const lockoutUntil = localStorage.getItem(pinLockoutUntilLocalStorageKey);
    if (!lockoutUntil) {
        return 0;
    }
    const expiry = parseInt(lockoutUntil, 10);
    if (isNaN(expiry) || Date.now() > expiry) {
        return 0;
    }
    return Math.ceil((expiry - Date.now()) / 1000);
}

/**
 * Returns the number of failed PIN attempts so far.
 */
export function getPinFailedAttempts(): number {
    const attempts = localStorage.getItem(pinFailedAttemptsLocalStorageKey);
    if (!attempts) {
        return 0;
    }
    return parseInt(attempts, 10) || 0;
}

/**
 * Records a failed PIN attempt. Returns true if the user should now be locked out.
 */
export function recordPinFailedAttempt(): boolean {
    const current = getPinFailedAttempts();
    const next = current + 1;
    localStorage.setItem(pinFailedAttemptsLocalStorageKey, String(next));

    if (next >= MAX_PIN_FAILED_ATTEMPTS) {
        const lockoutUntil = Date.now() + PIN_LOCKOUT_DURATION_MS;
        localStorage.setItem(pinLockoutUntilLocalStorageKey, String(lockoutUntil));
        return true;
    }
    return false;
}

/**
 * Resets the failed PIN attempt counter (called on successful unlock).
 */
export function resetPinFailedAttempts(): void {
    localStorage.removeItem(pinFailedAttemptsLocalStorageKey);
    localStorage.removeItem(pinLockoutUntilLocalStorageKey);
}
