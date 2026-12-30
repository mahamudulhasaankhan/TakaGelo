// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import {
    buildLocalBackupFileName,
    exportEncryptedBackupPayload,
    previewEncryptedBackupPayload
} from '../localBackup.ts';
import { previewDriveBackup, type DriveSyncFileClient } from '../drive.ts';
import { encryptJson } from '../crypto.ts';
import { LocalStore, MemoryPersistenceAdapter, type LocalSnapshot } from '../store.ts';

describe('localBackup encrypted .takagelo export/preview', () => {
    it('builds a timestamped .takagelo filename', () => {
        const name = buildLocalBackupFileName(new Date(2026, 11, 30, 14, 5));
        expect(name).toBe('takagelo-backup-2026-12-30_14-05.takagelo');
    });

    it('rejects too-short passphrases when exporting', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        await store.ready();
        await expect(exportEncryptedBackupPayload(store, 'ab')).rejects.toThrow(/4 characters/);
    });

    it('round-trips encrypted backup export and preview counts (ignoring tombstones)', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        await store.ready();
        await store.put('transactions', { id: 't1', amount: 100 });
        await store.put('transactions', { id: 't2', amount: 200 });
        await store.put('accounts', { id: 'a1', name: 'Cash' });
        await store.put('categories', { id: 'c1', name: 'Food' });
        await store.remove('transactions', 't2');

        const payload = await exportEncryptedBackupPayload(store, 'strong-pw');
        const preview = await previewEncryptedBackupPayload(payload, 'strong-pw');

        expect(preview.transactionsCount).toBe(1);
        expect(preview.accountsCount).toBe(1);
        expect(preview.categoriesCount).toBe(1);
        expect(preview.lastUpdatedAt).toBeGreaterThan(0);

        await expect(previewEncryptedBackupPayload(payload, 'wrong-pw')).rejects.toThrow();
    });
});

describe('previewDriveBackup', () => {
    it('returns exists=false when no remote file exists', async () => {
        const client: DriveSyncFileClient = {
            findSyncFile: async () => null,
            downloadFile: async () => '',
            uploadSyncFile: async () => undefined
        };

        const preview = await previewDriveBackup({ accessToken: 'tok', client });
        expect(preview.exists).toBe(false);
        expect(preview.transactionsCount).toBe(0);
    });

    it('returns counts and encryption flag without modifying local store', async () => {
        const snapshot: LocalSnapshot = {
            schemaVersion: 1,
            collections: {
                transactions: [
                    { id: 'r1', amount: 50 },
                    { id: 'r2', amount: 75, _deletedAt: 123 }
                ],
                accounts: [{ id: 'a1', name: 'bKash' }],
                categories: []
            },
            kv: {},
            meta: { dirty: false, updatedAt: 1700000000000 }
        };
        const encrypted = await encryptJson(snapshot, 'drive-pw');
        const client: DriveSyncFileClient = {
            findSyncFile: async () => ({ id: 'f1', modifiedTime: '2026-12-30T10:00:00Z', size: 512 }),
            downloadFile: async () => encrypted,
            uploadSyncFile: async () => undefined
        };

        const preview = await previewDriveBackup({ accessToken: 'tok', passphrase: 'drive-pw', client });
        expect(preview.exists).toBe(true);
        expect(preview.isEncrypted).toBe(true);
        expect(preview.transactionsCount).toBe(1);
        expect(preview.accountsCount).toBe(1);
        expect(preview.categoriesCount).toBe(0);
        expect(preview.lastUpdatedAt).toBe(1700000000000);
    });
});
