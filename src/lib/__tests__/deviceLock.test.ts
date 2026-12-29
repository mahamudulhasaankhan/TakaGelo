import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
    isNative: false,
    plugin: null as Record<string, unknown> | null
}));

vi.mock('@capacitor/core', () => ({
    Capacitor: {
        isNativePlatform: () => state.isNative,
        get Plugins() {
            return state.plugin ? { DeviceLock: state.plugin } : {};
        }
    }
}));

vi.mock('@/lib/logger.ts', () => ({
    default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

import {
    authenticateWithDeviceLock,
    decryptSecretWithDeviceLock,
    deleteDeviceLockKey,
    encryptSecretWithDeviceLock,
    isDeviceLockAvailable
} from '@/lib/deviceLock.ts';

function mockPlugin(overrides: Record<string, unknown> = {}) {
    state.isNative = true;
    const plugin = {
        available: vi.fn().mockResolvedValue({ available: true, code: 0 }),
        authenticate: vi.fn().mockResolvedValue({ authenticated: true }),
        encryptSecret: vi.fn().mockResolvedValue({ ciphertext: 'ct', iv: 'iv' }),
        decryptSecret: vi.fn().mockResolvedValue({ secret: 's3cret' }),
        deleteKey: vi.fn().mockResolvedValue(undefined),
        ...overrides
    };
    state.plugin = plugin;
    return plugin;
}

beforeEach(() => {
    state.isNative = false;
    state.plugin = null;
});

describe('device lock on non-native platform', () => {
    it('reports unavailable and no-ops', async () => {
        await expect(isDeviceLockAvailable()).resolves.toBe(false);
        await expect(authenticateWithDeviceLock()).resolves.toBe(false);
        await expect(deleteDeviceLockKey()).resolves.toBeUndefined();
    });

    it('throws for encrypt/decrypt without the plugin', async () => {
        await expect(encryptSecretWithDeviceLock('x')).rejects.toThrow('not available');
        await expect(decryptSecretWithDeviceLock({ ciphertext: 'c', iv: 'i' })).rejects.toThrow('not available');
    });
});

describe('device lock with native plugin', () => {
    it('availability reflects plugin result and survives plugin errors', async () => {
        mockPlugin();
        await expect(isDeviceLockAvailable()).resolves.toBe(true);

        mockPlugin({ available: vi.fn().mockResolvedValue({ available: false, code: 2 }) });
        await expect(isDeviceLockAvailable()).resolves.toBe(false);

        mockPlugin({ available: vi.fn().mockRejectedValue(new Error('boom')) });
        await expect(isDeviceLockAvailable()).resolves.toBe(false);
    });

    it('encrypt/decrypt round-trip validates plugin output', async () => {
        const plugin = mockPlugin();

        await expect(encryptSecretWithDeviceLock('pin-secret')).resolves.toEqual({ ciphertext: 'ct', iv: 'iv' });
        expect(plugin.encryptSecret).toHaveBeenCalledWith({ secret: 'pin-secret' });

        await expect(decryptSecretWithDeviceLock({ ciphertext: 'ct', iv: 'iv' })).resolves.toBe('s3cret');
        expect(plugin.decryptSecret).toHaveBeenCalledWith({ ciphertext: 'ct', iv: 'iv' });

        mockPlugin({ encryptSecret: vi.fn().mockResolvedValue({ ciphertext: '', iv: 'iv' }) });
        await expect(encryptSecretWithDeviceLock('x')).rejects.toThrow('encryption failed');

        mockPlugin({ decryptSecret: vi.fn().mockResolvedValue({ secret: '' }) });
        await expect(decryptSecretWithDeviceLock({ ciphertext: 'c', iv: 'i' })).rejects.toThrow('decryption failed');
    });

    it('authenticate uses default prompt text and reflects the result', async () => {
        const plugin = mockPlugin();

        await expect(authenticateWithDeviceLock()).resolves.toBe(true);
        expect(plugin.authenticate).toHaveBeenCalledWith({
            title: 'Confirm identity',
            subtitle: 'Use fingerprint or screen lock'
        });

        await expect(authenticateWithDeviceLock('Delete?', 'Fingerprint')).resolves.toBe(true);
        expect(plugin.authenticate).toHaveBeenLastCalledWith({ title: 'Delete?', subtitle: 'Fingerprint' });

        mockPlugin({ authenticate: vi.fn().mockResolvedValue({ authenticated: false }) });
        await expect(authenticateWithDeviceLock()).resolves.toBe(false);
    });

    it('deleteKey swallows plugin errors', async () => {
        mockPlugin({ deleteKey: vi.fn().mockRejectedValue(new Error('boom')) });
        await expect(deleteDeviceLockKey()).resolves.toBeUndefined();
    });
});
