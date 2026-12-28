import { Capacitor } from '@capacitor/core';

import logger from '@/lib/logger.ts';

export interface DeviceLockAvailability {
    available: boolean;
    code: number;
}

export interface DeviceLockEncryptedSecret {
    ciphertext: string;
    iv: string;
}

interface DeviceLockCapacitorPlugin {
    available(options: Record<string, never>): Promise<{ available: boolean; code: number }>;
    authenticate(options: { title?: string; subtitle?: string }): Promise<{ authenticated: boolean }>;
    encryptSecret(options: { secret: string }): Promise<{ ciphertext: string; iv: string }>;
    decryptSecret(options: { ciphertext: string; iv: string }): Promise<{ secret: string }>;
    deleteKey(options: Record<string, never>): Promise<void>;
}

function getDeviceLockPlugin(): DeviceLockCapacitorPlugin | null {
    if (!Capacitor.isNativePlatform()) {
        return null;
    }

    const plugins = (Capacitor as unknown as { Plugins?: { DeviceLock?: DeviceLockCapacitorPlugin } }).Plugins;
    return plugins?.DeviceLock ?? null;
}

export async function isDeviceLockAvailable(): Promise<boolean> {
    const plugin = getDeviceLockPlugin();

    if (!plugin?.available) {
        return false;
    }

    try {
        const result = await plugin.available({});
        return result?.available === true;
    } catch (error) {
        logger.warn('failed to check device lock availability', error);
        return false;
    }
}

/**
 * Prompt for biometric / device-credential authentication and encrypt the
 * app-lock secret with the AndroidKeyStore key bound to that authentication.
 */
export async function encryptSecretWithDeviceLock(secret: string): Promise<DeviceLockEncryptedSecret> {
    const plugin = getDeviceLockPlugin();

    if (!plugin?.encryptSecret) {
        throw new Error('Device lock plugin not available');
    }

    const result = await plugin.encryptSecret({ secret: secret });

    if (!result?.ciphertext || !result?.iv) {
        throw new Error('Device lock encryption failed');
    }

    return { ciphertext: result.ciphertext, iv: result.iv };
}

/**
 * Prompt for biometric / device-credential authentication and decrypt a
 * secret previously wrapped with encryptSecretWithDeviceLock.
 */
export async function decryptSecretWithDeviceLock(encryptedSecret: DeviceLockEncryptedSecret): Promise<string> {
    const plugin = getDeviceLockPlugin();

    if (!plugin?.decryptSecret) {
        throw new Error('Device lock plugin not available');
    }

    const result = await plugin.decryptSecret({
        ciphertext: encryptedSecret.ciphertext,
        iv: encryptedSecret.iv
    });

    if (!result?.secret) {
        throw new Error('Device lock decryption failed');
    }

    return result.secret;
}

/**
 * Standalone biometric / device-credential prompt without needing a wrapped
 * KeyStore secret (works even if the user only configured an App PIN).
 */
export async function authenticateWithDeviceLock(title?: string, subtitle?: string): Promise<boolean> {
    const plugin = getDeviceLockPlugin();

    if (!plugin?.authenticate) {
        return false;
    }

    const result = await plugin.authenticate({
        title: title ?? 'Confirm identity',
        subtitle: subtitle ?? 'Use fingerprint or screen lock'
    });

    return result?.authenticated === true;
}

export async function deleteDeviceLockKey(): Promise<void> {
    const plugin = getDeviceLockPlugin();

    if (!plugin?.deleteKey) {
        return;
    }

    try {
        await plugin.deleteKey({});
    } catch (error) {
        logger.warn('failed to delete device lock key', error);
    }
}
