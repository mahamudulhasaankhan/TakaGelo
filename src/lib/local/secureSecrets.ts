import { Capacitor } from '@capacitor/core';
import type { SecureStoragePlugin } from '@aparajita/capacitor-secure-storage';

const SECURE_PLUGIN = '@aparajita/capacitor-secure-storage';

async function loadSecurePlugin(): Promise<SecureStoragePlugin | null> {
    if (Capacitor.isNativePlatform()) {
        try {
            const plugin = await import(SECURE_PLUGIN);
            const { SecureStorage } = plugin;
            return SecureStorage;
        } catch (error) {
            console.error('Secure storage plugin unavailable, falling back to localStorage: error loading @aparajita/capacitor-secure-storage', String(error));
            return null;
        }
    }
    return null;
}

export interface SecureSecrets {
    /** Initialize the secure storage backend (sets the key prefix on native). */
    init: () => Promise<void>;
    /** Read a secret value from secure storage. Returns `null` if the key does not exist. */
    get: (key: string) => Promise<string | null>;
    /** Write a secret value to secure storage. */
    set: (key: string, value: string) => Promise<void>;
    /** Remove a secret entry from secure storage. */
    remove: (key: string) => Promise<void>;
}

export const secureSecrets = {
    init: async (): Promise<void> => {
        const plugin = await loadSecurePlugin();
        if (plugin) {
            await plugin.setKeyPrefix('takagelo_');
        }
    },
    get: async (key: string): Promise<string | null> => {
        const plugin = await loadSecurePlugin();
        if (plugin) {
            const value = await plugin.get(key) as string | null;
            if (value !== null) {
                return value;
            }
            const legacy = localStorage.getItem(key);
            if (legacy !== null && legacy !== '') {
                await plugin.set(key, legacy);
                localStorage.removeItem(key);
            }
            return legacy ?? null;
        }
        return localStorage.getItem(key) as string | null;
    },
    set: async (key: string, value: string): Promise<void> => {
        const plugin = await loadSecurePlugin();
        if (plugin) {
            await plugin.set(key, value);
            return;
        }
        localStorage.setItem(key, value);
    },
    remove: async (key: string): Promise<void> => {
        const plugin = await loadSecurePlugin();
        if (plugin) {
            await plugin.remove(key);
            return;
        }
        localStorage.removeItem(key);
    },
};

export const isNativePlatform = Capacitor.isNativePlatform;
