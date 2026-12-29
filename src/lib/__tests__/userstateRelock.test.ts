import { beforeEach, describe, expect, it, vi } from 'vitest';

const toggles = vi.hoisted(() => ({ applicationLockEnabled: true, relockMinutes: 5 }));

vi.hoisted(() => {
    const makeStorage = () => {
        const data = new Map<string, string>();
        return {
            getItem: (key: string) => data.has(key) ? data.get(key) as string : null,
            setItem: (key: string, value: string) => { data.set(key, String(value)); },
            removeItem: (key: string) => { data.delete(key); },
            clear: () => { data.clear(); },
            key: (index: number) => Array.from(data.keys())[index] ?? null,
            get length() { return data.size; }
        };
    };
    const local = makeStorage();
    const session = makeStorage();
    Object.assign(globalThis, { localStorage: local, sessionStorage: session });
});

vi.mock('@/lib/settings.ts', () => ({
    isEnableApplicationLock: () => toggles.applicationLockEnabled,
    getAppLockRelockAfterMinutes: () => toggles.relockMinutes
}));
vi.mock('@/lib/cache.ts', () => ({ clearAllUserCaches: vi.fn() }));

import {
    APP_LOCK_RELOCK_AFTER_MS,
    isUserUnlocked,
    markAppBackgrounded,
    relockAppIfBackgroundTooLong
} from '@/lib/userstate.ts';

function seedUnlockedSession() {
    localStorage.setItem('ebk_user_token', 'encrypted-token');
    sessionStorage.setItem('ebk_user_app_lock_state', JSON.stringify({ username: 'u', secret: 's' }));
    sessionStorage.setItem('ebk_user_session_token', 'plain-token');
    sessionStorage.setItem('ebk_user_session_encrypted_token', 'encrypted-token');
}

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    toggles.applicationLockEnabled = true;
    toggles.relockMinutes = 5;
    seedUnlockedSession();
});

describe('application lock auto-relock after background timeout', () => {
    it('keeps the session when backgrounded for less than the timeout', () => {
        expect(isUserUnlocked()).toBe(true);
        markAppBackgrounded(1_000_000);
        expect(relockAppIfBackgroundTooLong(1_000_000 + APP_LOCK_RELOCK_AFTER_MS - 1)).toBe(false);
        expect(isUserUnlocked()).toBe(true);
    });

    it('clears the unlocked session after the timeout', () => {
        markAppBackgrounded(1_000_000);
        expect(relockAppIfBackgroundTooLong(1_000_000 + APP_LOCK_RELOCK_AFTER_MS)).toBe(true);
        expect(isUserUnlocked()).toBe(false);
        expect(sessionStorage.getItem('ebk_user_session_token')).toBeNull();
        // Encrypted token in local storage is kept so the user can unlock again.
        expect(localStorage.getItem('ebk_user_token')).toBe('encrypted-token');
    });

    it('never relocks when application lock is disabled or never backgrounded', () => {
        expect(relockAppIfBackgroundTooLong(Date.now() + APP_LOCK_RELOCK_AFTER_MS * 2)).toBe(false);

        toggles.applicationLockEnabled = false;
        markAppBackgrounded(1_000_000);
        expect(relockAppIfBackgroundTooLong(1_000_000 + APP_LOCK_RELOCK_AFTER_MS * 2)).toBe(false);
    });
});

describe('configurable relock timeout', () => {
    it('uses the configured minutes instead of the default', () => {
        toggles.relockMinutes = 15;
        markAppBackgrounded(1_000_000);
        expect(relockAppIfBackgroundTooLong(1_000_000 + 10 * 60 * 1000)).toBe(false);
        markAppBackgrounded(1_000_000);
        expect(relockAppIfBackgroundTooLong(1_000_000 + 16 * 60 * 1000)).toBe(true);
    });
});
