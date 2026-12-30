// Local encrypted `.takagelo` backup export/import (no Google Drive required).
// Reuses the exact same AES-256-GCM + PBKDF2 600k crypto format as Drive sync.

import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

import { decryptJson, encryptJson } from './crypto.ts';
import type { LocalSnapshot, LocalStore } from './store.ts';

export const LOCAL_BACKUP_EXTENSION = '.takagelo';
export const LOCAL_BACKUP_DIR = 'TakaGelo';

export interface LocalBackupPreview {
    readonly transactionsCount: number;
    readonly accountsCount: number;
    readonly categoriesCount: number;
    readonly lastUpdatedAt: number;
    readonly snapshot: LocalSnapshot;
}

export function buildLocalBackupFileName(now: Date = new Date()): string {
    const pad = (n: number): string => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
    return `takagelo-backup-${stamp}${LOCAL_BACKUP_EXTENSION}`;
}

export async function exportEncryptedBackupPayload(store: LocalStore, passphrase: string): Promise<string> {
    if (!passphrase || passphrase.trim().length < 4) {
        throw new Error('A passphrase of at least 4 characters is required for encrypted backup.');
    }

    await store.ready();
    const snapshot = store.exportSnapshot();
    return encryptJson(snapshot, passphrase);
}

export async function previewEncryptedBackupPayload(encryptedContent: string, passphrase: string): Promise<LocalBackupPreview> {
    if (!passphrase) {
        throw new Error('Passphrase is required to decrypt this backup file.');
    }

    const snapshot = await decryptJson<LocalSnapshot>(encryptedContent, passphrase);
    const countActive = (col: string): number =>
        (snapshot.collections[col] ?? []).filter(r => !r['_deletedAt']).length;

    return {
        transactionsCount: countActive('transactions'),
        accountsCount: countActive('accounts'),
        categoriesCount: countActive('categories'),
        lastUpdatedAt: typeof snapshot.meta?.updatedAt === 'number' ? snapshot.meta.updatedAt : 0,
        snapshot
    };
}

export async function saveLocalEncryptedBackupFile(
    store: LocalStore,
    passphrase: string,
    fileName: string = buildLocalBackupFileName()
): Promise<{ path: string; sizeBytes: number }> {
    const encrypted = await exportEncryptedBackupPayload(store, passphrase);
    const sizeBytes = new TextEncoder().encode(encrypted).byteLength;

    if (Capacitor.isNativePlatform()) {
        const relativePath = `${LOCAL_BACKUP_DIR}/${fileName}`;
        await Filesystem.writeFile({
            path: relativePath,
            data: encrypted,
            directory: Directory.Documents,
            encoding: Encoding.UTF8,
            recursive: true
        });
        return { path: `Documents/${relativePath}`, sizeBytes };
    }

    // Web fallback: trigger a browser file download
    const blob = new Blob([encrypted], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    return { path: fileName, sizeBytes };
}
