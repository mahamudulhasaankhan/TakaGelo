// Coordinates the Envelope DEK at-rest encryption lifecycle with LocalStore
// and secureSecrets. Keeps userstate.ts and store.ts free of circular imports.

import { secureSecrets } from './secureSecrets.ts';
import {
    WRAPPED_DEK_SECRET_KEY,
    clearActiveDek,
    generateDek,
    importDek,
    rewrapDek,
    setActiveDek,
    unwrapDek,
    wrapDek,
    type WrappedDekEnvelope
} from './storeEncryption.ts';

export interface AtRestStoreHandle {
    ready(): Promise<void>;
    reload(): Promise<void>;
    lockMemory(): void;
    persistNow(): Promise<void>;
    isLoadFailed(): boolean;
}

let boundStore: AtRestStoreHandle | null = null;

export function bindStoreForAtRestEncryption(store: AtRestStoreHandle | null): void {
    boundStore = store;
}

async function readWrappedDek(): Promise<WrappedDekEnvelope | null> {
    const raw = await secureSecrets.get(WRAPPED_DEK_SECRET_KEY);
    if (!raw) {
        return null;
    }

    try {
        return JSON.parse(raw) as WrappedDekEnvelope;
    } catch {
        return null;
    }
}

async function writeWrappedDek(envelope: WrappedDekEnvelope): Promise<void> {
    await secureSecrets.set(WRAPPED_DEK_SECRET_KEY, JSON.stringify(envelope));
}

export async function hasAtRestEncryption(): Promise<boolean> {
    return (await readWrappedDek()) !== null;
}

/**
 * Enables at-rest encryption using the given app-lock secret (PIN-derived,
 * DeviceLock random secret, or WebAuthn secret). Generates a new 256-bit DEK,
 * wraps it with the secret, stores the wrapped envelope in secureSecrets,
 * activates it in memory, and immediately persists the snapshot encrypted.
 */
export async function enableAtRestEncryption(secret: string): Promise<void> {
    const rawDek = await generateDek();
    const wrapped = await wrapDek(rawDek, secret);
    const cryptoKey = await importDek(rawDek);

    await writeWrappedDek(wrapped);
    setActiveDek(cryptoKey);

    if (boundStore && !boundStore.isLoadFailed()) {
        await boundStore.persistNow();
    }
}

/**
 * Unlocks at-rest encryption using the verified app-lock secret.
 * If no wrapped DEK exists yet (legacy plaintext database created before
 * Batch 4.5), silently migrates the database by enabling encryption with
 * this secret so the user gets full protection with zero data loss.
 */
export async function unlockAtRestEncryption(secret: string): Promise<void> {
    const wrapped = await readWrappedDek();

    if (!wrapped) {
        await enableAtRestEncryption(secret);
        return;
    }

    const rawDek = await unwrapDek(wrapped, secret);
    const cryptoKey = await importDek(rawDek);
    setActiveDek(cryptoKey);

    if (boundStore) {
        await boundStore.reload();
    }
}

/**
 * Re-wraps only the 32-byte DEK when changing PIN or switching between
 * PIN and DeviceLock — never re-encrypts the whole database.
 */
export async function rewrapAtRestEncryption(oldSecret: string, newSecret: string): Promise<void> {
    const wrapped = await readWrappedDek();
    if (!wrapped) {
        await enableAtRestEncryption(newSecret);
        return;
    }

    const updated = await rewrapDek(wrapped, oldSecret, newSecret);
    await writeWrappedDek(updated);
}

/**
 * Disables at-rest encryption: clears the active DEK so the next persist
 * writes plaintext JSON, removes the wrapped DEK from secureSecrets, and
 * persists the current in-memory snapshot unencrypted.
 */
export async function disableAtRestEncryption(): Promise<void> {
    setActiveDek(null);
    await secureSecrets.remove(WRAPPED_DEK_SECRET_KEY);

    if (boundStore && !boundStore.isLoadFailed()) {
        await boundStore.persistNow();
    }
}

/**
 * Locks at-rest encryption in memory (called on auto-relock timeout or manual
 * session clear). Immediately drops the DEK and clears the in-memory snapshot.
 */
export function lockAtRestEncryption(): void {
    clearActiveDek();
    if (boundStore) {
        boundStore.lockMemory();
    }
}
