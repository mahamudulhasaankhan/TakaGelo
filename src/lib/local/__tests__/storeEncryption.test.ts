// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';

import { EncryptedPersistenceAdapter, LocalStore, MemoryPersistenceAdapter, type LocalSnapshot } from '../store.ts';
import {
    LockedSnapshotError,
    WRAPPED_DEK_SECRET_KEY,
    clearActiveDek,
    decryptSnapshotWithDek,
    encryptSnapshotWithDek,
    generateDek,
    importDek,
    isEncryptedSnapshotEnvelope,
    rewrapDek,
    setActiveDek,
    unwrapDek,
    wrapDek
} from '../storeEncryption.ts';
import {
    bindStoreForAtRestEncryption,
    disableAtRestEncryption,
    enableAtRestEncryption,
    hasAtRestEncryption,
    lockAtRestEncryption,
    rewrapAtRestEncryption,
    unlockAtRestEncryption
} from '../storeLockBridge.ts';

afterEach(() => {
    clearActiveDek();
    bindStoreForAtRestEncryption(null);
    localStorage.removeItem(WRAPPED_DEK_SECRET_KEY);
});

describe('Envelope DEK primitives', () => {
    it('wraps and unwraps a DEK with the right secret and rejects a wrong secret', async () => {
        const rawDek = await generateDek();
        const wrapped = await wrapDek(rawDek, 'secret-one');

        const unwrapped = await unwrapDek(wrapped, 'secret-one');
        expect(unwrapped).toEqual(rawDek);

        await expect(unwrapDek(wrapped, 'wrong-secret')).rejects.toThrow();
    });

    it('rewraps a DEK from old secret to new secret without changing the DEK', async () => {
        const rawDek = await generateDek();
        const wrapped = await wrapDek(rawDek, 'pin-secret');
        const rewrapped = await rewrapDek(wrapped, 'pin-secret', 'device-lock-secret');

        await expect(unwrapDek(rewrapped, 'pin-secret')).rejects.toThrow();
        expect(await unwrapDek(rewrapped, 'device-lock-secret')).toEqual(rawDek);
    });

    it('encrypts and decrypts snapshot JSON with a DEK and rejects a different DEK', async () => {
        const dekA = await importDek(await generateDek());
        const dekB = await importDek(await generateDek());
        const payload = JSON.stringify({ hello: 'takagelo', balance: 500 });

        const envelope = await encryptSnapshotWithDek(payload, dekA);
        expect(isEncryptedSnapshotEnvelope(envelope)).toBe(true);
        expect(await decryptSnapshotWithDek(envelope, dekA)).toBe(payload);
        await expect(decryptSnapshotWithDek(envelope, dekB)).rejects.toThrow();
    });
});

describe('EncryptedPersistenceAdapter & storeLockBridge', () => {
    it('migrates plaintext snapshot to encrypted on enable, locks memory, and decrypts on unlock', async () => {
        const backing = new MemoryPersistenceAdapter();
        const store = new LocalStore(new EncryptedPersistenceAdapter(backing));
        bindStoreForAtRestEncryption(store);

        await store.ready();
        await store.put('transactions', { id: 'tx-1', amount: 1200 });

        // Before enabling at-rest encryption, backing holds plaintext snapshot
        const rawBefore = await backing.load();
        expect(isEncryptedSnapshotEnvelope(rawBefore)).toBe(false);
        expect(await hasAtRestEncryption()).toBe(false);

        // Enable encryption with app-lock secret
        await enableAtRestEncryption('my-secret-123');
        expect(await hasAtRestEncryption()).toBe(true);

        const rawEncrypted = await backing.load();
        expect(isEncryptedSnapshotEnvelope(rawEncrypted)).toBe(true);

        // Lock clears memory and blocks overwriting disk data
        lockAtRestEncryption();
        expect(store.isLoadFailed()).toBe(true);
        expect(store.get('transactions', 'tx-1')).toBeNull();
        await expect(store.put('transactions', { id: 'tx-2', amount: 50 })).rejects.toThrow();

        // Reload while locked throws LockedSnapshotError internally and keeps store protected
        await store.reload();
        expect(store.isLoadFailed()).toBe(true);
        expect(store.get('transactions', 'tx-1')).toBeNull();

        // Unlock with wrong secret fails
        await expect(unlockAtRestEncryption('wrong-secret')).rejects.toThrow();

        // Unlock with right secret restores full data
        await unlockAtRestEncryption('my-secret-123');
        expect(store.isLoadFailed()).toBe(false);
        expect(store.get('transactions', 'tx-1')?.['amount']).toBe(1200);

        // Rewrap (e.g. PIN change / switch to DeviceLock) keeps data readable without re-encrypting snapshot
        await rewrapAtRestEncryption('my-secret-123', 'new-device-secret');
        lockAtRestEncryption();
        await expect(unlockAtRestEncryption('my-secret-123')).rejects.toThrow();
        await unlockAtRestEncryption('new-device-secret');
        expect(store.get('transactions', 'tx-1')?.['amount']).toBe(1200);

        // Disable writes plaintext back and removes wrapped DEK
        await disableAtRestEncryption();
        expect(await hasAtRestEncryption()).toBe(false);
        const rawAfter = await backing.load();
        expect(isEncryptedSnapshotEnvelope(rawAfter)).toBe(false);
    });

    it('throws LockedSnapshotError when loading an encrypted envelope without an active DEK', async () => {
        const backing = new MemoryPersistenceAdapter();
        const dek = await importDek(await generateDek());
        const snapshot: LocalSnapshot = {
            schemaVersion: 1,
            collections: { transactions: [{ id: 't1', name: 'secret' }] },
            kv: {},
            meta: { dirty: false, updatedAt: 1 }
        };
        const encrypted = await encryptSnapshotWithDek(JSON.stringify(snapshot), dek);
        await backing.save(encrypted as unknown as LocalSnapshot);

        const adapter = new EncryptedPersistenceAdapter(backing);
        clearActiveDek();
        await expect(adapter.load()).rejects.toBeInstanceOf(LockedSnapshotError);

        setActiveDek(dek);
        const loaded = await adapter.load();
        expect(loaded?.collections['transactions']?.[0]?.['name']).toBe('secret');
    });
});
