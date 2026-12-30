// Local-first record store used by the Android (Capacitor) build.
//
// Data lives on the device (SQLite via Capacitor on native, localStorage on
// web) so the app works fully offline. Every record carries internal sync
// fields (`_updatedAt`, `_deletedAt`) which are stripped before records are
// handed to the existing UI-facing API layer. The whole snapshot can be
// exported, encrypted and synced (see ./drive.ts); merging is per-record
// last-write-wins with tombstones, which is safe for a single user.

import type { SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';
import {
    LockedSnapshotError,
    decryptSnapshotWithDek,
    encryptSnapshotWithDek,
    getActiveDek,
    isEncryptedSnapshotEnvelope
} from './storeEncryption.ts';

export type JsonRecord = Record<string, unknown>;

export interface KvEntry<T = unknown> {
    readonly value: T;
    readonly updatedAt: number;
}

export interface SyncMeta {
    dirty: boolean;
    updatedAt: number;
    lastSyncAt?: number;
}

export interface LocalSnapshot {
    schemaVersion: number;
    collections: Record<string, JsonRecord[]>;
    kv: Record<string, KvEntry>;
    meta: SyncMeta;
}

export interface PersistenceAdapter {
    load(): Promise<LocalSnapshot | null>;
    save(snapshot: LocalSnapshot): Promise<void>;
}

export const LOCAL_SNAPSHOT_SCHEMA_VERSION = 1;
export const LOCAL_STORAGE_SNAPSHOT_KEY = 'takagelo_local_snapshot_v1';

export function createEmptySnapshot(): LocalSnapshot {
    return {
        schemaVersion: LOCAL_SNAPSHOT_SCHEMA_VERSION,
        collections: {},
        kv: {},
        meta: {
            dirty: false,
            updatedAt: 0
        }
    };
}

export function cloneSnapshot(snapshot: LocalSnapshot): LocalSnapshot {
    return JSON.parse(JSON.stringify(snapshot)) as LocalSnapshot;
}

export function newRecordId(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
        return crypto.randomUUID();
    }

    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export class MemoryPersistenceAdapter implements PersistenceAdapter {
    private snapshot: LocalSnapshot | null;

    public constructor(initial: LocalSnapshot | null = null) {
        this.snapshot = initial === null ? null : cloneSnapshot(initial);
    }

    public async load(): Promise<LocalSnapshot | null> {
        return this.snapshot === null ? null : cloneSnapshot(this.snapshot);
    }

    public async save(snapshot: LocalSnapshot): Promise<void> {
        this.snapshot = cloneSnapshot(snapshot);
    }
}

export class LocalStoragePersistenceAdapter implements PersistenceAdapter {
    private readonly key: string;

    public constructor(key: string = LOCAL_STORAGE_SNAPSHOT_KEY) {
        this.key = key;
    }

    public async load(): Promise<LocalSnapshot | null> {
        const raw = localStorage.getItem(this.key);

        if (!raw) {
            return null;
        }

        return JSON.parse(raw) as LocalSnapshot;
    }

    public async save(snapshot: LocalSnapshot): Promise<void> {
        localStorage.setItem(this.key, JSON.stringify(snapshot));
    }
}

// Persists the snapshot as JSON inside a real SQLite database file on the
// device (via @capacitor-community/sqlite). The snapshot-in-one-row shape
// keeps export/merge logic identical across platforms; record-level merge
// still happens on the in-memory snapshot (see LocalStore.mergeSnapshot).
export class SqlitePersistenceAdapter implements PersistenceAdapter {
    private readonly databaseName: string;
    private connection: SQLiteConnection | null = null;
    private db: SQLiteDBConnection | null = null;

    // Serialises concurrent save() calls so two BEGIN TRANSACTION; statements
    // never overlap (which would throw "cannot start a transaction within a transaction").
    private saveQueue: Promise<void> = Promise.resolve();

    public constructor(databaseName: string = 'takagelo') {
        this.databaseName = databaseName;
    }

    private async openDatabase(): Promise<{ connection: SQLiteConnection; db: SQLiteDBConnection }> {
        // Reuse existing open connection so we never hit "Connection takagelo already exists".
        if (this.connection !== null && this.db !== null) {
            return { connection: this.connection, db: this.db };
        }

        const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite');
        const connection = new SQLiteConnection(CapacitorSQLite);

        let db: SQLiteDBConnection;
        try {
            db = await connection.createConnection(
                this.databaseName,
                false,
                'no-encryption',
                1,
                false
            );
        } catch {
            // Connection already registered globally (e.g. from a previous adapter instance) — retrieve it.
            db = await connection.retrieveConnection(this.databaseName, false);
        }

        // Only open if the underlying DB is not already open (avoids redundant open()
        // on connections retrieved via retrieveConnection()).
        const isOpenResult = await db.isDBOpen();
        if (!isOpenResult.result) {
            await db.open();
        }

        await db.execute('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);');

        this.connection = connection;
        this.db = db;

        return { connection, db };
    }

    public async load(): Promise<LocalSnapshot | null> {
        const { db } = await this.openDatabase();

        try {
            const result = await db.query('SELECT value FROM kv WHERE key = ?', ['snapshot']);

            if (!result.values || result.values.length < 1) {
                return null;
            }

            return JSON.parse(result.values[0].value as string) as LocalSnapshot;
        } finally {
            // Intentionally do NOT close the database here. Closing it would leave the
            // connection registered globally and the next openDatabase() call would fail
            // with "Connection takagelo already exists". The connection stays open for
            // the lifetime of the adapter (the app session).
        }
    }

    /** Single write against SQLite, executed inside the serialised save queue. */
    private async saveSerialized(snapshot: LocalSnapshot): Promise<void> {
        const { db } = await this.openDatabase();

        // @capacitor-community/sqlite wraps db.run() in its own transaction by default,
        // so calling manual BEGIN TRANSACTION; / COMMIT; causes nested transaction errors.
        await db.run(
            'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value;',
            ['snapshot', JSON.stringify(snapshot)],
            true
        );
    }

    public async save(snapshot: LocalSnapshot): Promise<void> {
        // Chain each save onto the previous queue so writes never overlap.
        const enqueued = this.saveQueue.then(async () => {
            await this.saveSerialized(snapshot);
        });

        // Keep the chain alive even if this save fails so subsequent saves still run.
        this.saveQueue = enqueued.catch(() => undefined);

        return enqueued;
    }
}

/**
 * Tries the primary persistence (SQLite on device) first and permanently
 * falls back to the secondary adapter (localStorage) on the first failure,
 * so a broken native database can never lose or block the user's data.
 */
export class FallbackPersistenceAdapter implements PersistenceAdapter {
    private readonly primary: PersistenceAdapter;
    private readonly fallback: PersistenceAdapter;
    private usingFallback: boolean = false;

    public constructor(primary: PersistenceAdapter, fallback: PersistenceAdapter) {
        this.primary = primary;
        this.fallback = fallback;
    }

    private activateFallback(error: unknown): void {
        if (!this.usingFallback) {
            console.error('local persistence failed, falling back to secondary storage:', errorMessage(error));
        }

        this.usingFallback = true;
    }

    public async load(): Promise<LocalSnapshot | null> {
        if (!this.usingFallback) {
            try {
                const primaryResult = await this.primary.load();
                if (primaryResult !== null) {
                    return primaryResult;
                }

                // Primary returned null (empty DB) — check the fallback so data
                // previously saved to localStorage is not lost.
                const fallbackResult = await this.fallback.load();
                if (fallbackResult !== null) {
                    // Migrate localStorage data into SQLite so subsequent loads
                    // read from the primary store.
                    try {
                        await this.primary.save(fallbackResult);
                    } catch {
                        // If migration fails, we still return the fallback data.
                    }
                    return fallbackResult;
                }
            } catch (error) {
                this.activateFallback(error);
            }
        }

        return this.fallback.load();
    }

    public async save(snapshot: LocalSnapshot): Promise<void> {
        let primaryFailed = false;

        if (!this.usingFallback) {
            try {
                await this.primary.save(snapshot);
            } catch (error) {
                primaryFailed = true;
                this.activateFallback(error);
            }
        }

        // Always mirror the snapshot to localStorage so data survives across restarts
        // even if the native SQLite driver throws or resets unexpectedly.
        try {
            await this.fallback.save(snapshot);
        } catch (fallbackError) {
            if (primaryFailed || this.usingFallback) {
                throw fallbackError;
            }
        }
    }
}

/**
 * Wraps any PersistenceAdapter with transparent AES-256-GCM snapshot
 * encryption using the in-memory Data Encryption Key (DEK).
 *
 * - On save(): when an active DEK is loaded (App Lock enabled + unlocked),
 *   encrypts the snapshot into an envelope before passing it downstream.
 *   When no DEK is set (App Lock disabled), writes plaintext JSON.
 * - On load(): when the stored value is an encrypted envelope and no DEK is
 *   loaded, throws LockedSnapshotError so callers never overwrite encrypted
 *   data with an empty snapshot. When the stored value is plaintext (legacy
 *   or App Lock off), returns it unchanged for zero-loss migration.
 */
export class EncryptedPersistenceAdapter implements PersistenceAdapter {
    private readonly inner: PersistenceAdapter;

    public constructor(inner: PersistenceAdapter) {
        this.inner = inner;
    }

    public async load(): Promise<LocalSnapshot | null> {
        const raw = await this.inner.load() as unknown;

        if (raw === null || raw === undefined) {
            return null;
        }

        if (isEncryptedSnapshotEnvelope(raw)) {
            const dek = getActiveDek();
            if (!dek) {
                throw new LockedSnapshotError();
            }

            const decrypted = await decryptSnapshotWithDek(raw, dek);
            return JSON.parse(decrypted) as LocalSnapshot;
        }

        return raw as LocalSnapshot;
    }

    public async save(snapshot: LocalSnapshot): Promise<void> {
        const dek = getActiveDek();

        if (!dek) {
            await this.inner.save(snapshot);
            return;
        }

        const envelope = await encryptSnapshotWithDek(JSON.stringify(snapshot), dek);
        await this.inner.save(envelope as unknown as LocalSnapshot);
    }
}

export class LocalStore {
    private readonly persistence: PersistenceAdapter;
    private snapshot: LocalSnapshot | null = null;
    private readyPromise: Promise<void> | null = null;
    private loadFailed: boolean = false;
    private readonly lockChains: Map<string, Promise<unknown>> = new Map();

    /** Run `fn` exclusively per key (serialises concurrent multi-put operations). */
    public async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
        const previous = this.lockChains.get(key) ?? Promise.resolve();
        const run = previous.catch(() => undefined).then(fn);
        this.lockChains.set(key, run);
        try {
            return await run;
        } finally {
            if (this.lockChains.get(key) === run) {
                this.lockChains.delete(key);
            }
        }
    }

    public constructor(persistence: PersistenceAdapter) {
        this.persistence = persistence;
    }

    public async ready(): Promise<void> {
        if (this.snapshot !== null) {
            return;
        }

        if (this.readyPromise === null) {
            this.readyPromise = (async () => {
                try {
                    this.loadFailed = false;
                    this.snapshot = await this.persistence.load() ?? createEmptySnapshot();
                } catch (error) {
                    // A broken/unavailable database must never brick the app:
                    // fall back to an empty in-memory snapshot for READING this
                    // session, but refuse to persist over the stored data
                    // (persist() checks loadFailed) so a transient read error
                    // cannot destroy the previously stored ledger.
                    console.error('failed to load local snapshot, starting empty:', errorMessage(error));
                    this.loadFailed = true;
                    this.snapshot = createEmptySnapshot();
                }
            })();
        }

        await this.readyPromise;
    }

    /**
     * Reloads the snapshot from persistence (e.g. after unlocking an encrypted
     * store so plaintext data becomes available in memory). Clears `loadFailed`
     * only if the reload succeeds.
     */
    public async reload(): Promise<void> {
        this.snapshot = null;
        this.readyPromise = null;
        await this.ready();
    }

    /**
     * Clears the in-memory snapshot on lock/timeout so sensitive ledger data
     * does not remain readable in RAM while locked. Subsequent saves are
     * blocked until reload() succeeds with the unwrapped DEK.
     */
    public lockMemory(): void {
        this.snapshot = createEmptySnapshot();
        this.loadFailed = true;
        this.readyPromise = null;
    }

    /** Immediately writes the current in-memory snapshot to persistence. */
    public async persistNow(): Promise<void> {
        await this.persist();
    }

    /** Whether the last load failed (e.g. encrypted while locked or I/O error). */
    public isLoadFailed(): boolean {
        return this.loadFailed;
    }

    private get data(): LocalSnapshot {
        if (this.snapshot === null) {
            throw new Error('LocalStore used before ready()');
        }

        return this.snapshot;
    }

    private async persist(): Promise<void> {
        if (this.loadFailed) {
            throw new Error('Local data failed to load; refusing to overwrite stored data. Restart the app.');
        }
        this.data.meta.updatedAt = Date.now();
        await this.persistence.save(cloneSnapshot(this.data));
    }

    /** Records of a collection, tombstones excluded unless requested. */
    public getAll(collection: string, includeDeleted: boolean = false): JsonRecord[] {
        const records = this.data.collections[collection] ?? [];

        if (includeDeleted) {
            return records.map(record => ({ ...record }));
        }

        return records
            .filter(record => typeof record['_deletedAt'] !== 'number')
            .map(record => ({ ...record }));
    }

    public get(collection: string, id: string): JsonRecord | null {
        const record = (this.data.collections[collection] ?? []).find(item => item['id'] === id);

        if (!record || typeof record['_deletedAt'] === 'number') {
            return null;
        }

        return { ...record };
    }

    /** Insert or replace a record, stamping it for sync. Returns the stored copy. */
    public async put(collection: string, record: JsonRecord): Promise<JsonRecord> {
        const now = Date.now();
        const stored: JsonRecord = {
            ...record,
            _updatedAt: now
        };
        delete stored['_deletedAt'];

        const records = this.data.collections[collection] ?? (this.data.collections[collection] = []);
        const index = records.findIndex(item => item['id'] === stored['id']);

        if (index >= 0) {
            records[index] = stored;
        } else {
            records.push(stored);
        }

        this.data.meta.dirty = true;
        await this.persist();

        return { ...stored };
    }

    /** Soft-delete: keep a tombstone so the deletion can sync to Drive. */
    public async remove(collection: string, id: string): Promise<void> {
        const records = this.data.collections[collection] ?? [];
        const index = records.findIndex(item => item['id'] === id);

        if (index < 0) {
            return;
        }

        records[index] = {
            ...records[index],
            _updatedAt: Date.now(),
            _deletedAt: Date.now()
        };

        this.data.meta.dirty = true;
        await this.persist();
    }

    /**
     * Delete every record of a collection (used by "clear data").
     * Records become tombstones (not a hard-empty) so the deletion
     * propagates on the next sync instead of resurrecting from Drive.
     */
    public async clear(collection: string): Promise<void> {
        const now = Date.now();
        this.data.collections[collection] = (this.data.collections[collection] ?? []).map(record => ({
            ...record,
            _updatedAt: now,
            _deletedAt: now
        }));
        this.data.meta.dirty = true;
        await this.persist();
    }

    public getKv<T>(key: string): T | undefined {
        return this.data.kv[key]?.value as T | undefined;
    }

    public async setKv(key: string, value: unknown): Promise<void> {
        this.data.kv[key] = {
            value,
            updatedAt: Date.now()
        };
        this.data.meta.dirty = true;
        await this.persist();
    }

    public isDirty(): boolean {
        return this.data.meta.dirty;
    }

    public getLastSyncAt(): number | undefined {
        return this.data.meta.lastSyncAt;
    }

    public async markSynced(): Promise<void> {
        this.data.meta.dirty = false;
        this.data.meta.lastSyncAt = Date.now();
        await this.persist();
    }

    public exportSnapshot(): LocalSnapshot {
        return cloneSnapshot(this.data);
    }

    /** Replace the whole local state (restore from a Drive snapshot). */
    public async importSnapshot(snapshot: LocalSnapshot): Promise<void> {
        this.loadFailed = false;
        this.snapshot = cloneSnapshot(snapshot);
        this.snapshot.schemaVersion = LOCAL_SNAPSHOT_SCHEMA_VERSION;
        await this.persist();
    }

    /**
     * Per-record last-write-wins merge of a remote snapshot into this one.
     * Newer `_updatedAt` wins; on a tie a tombstone wins. Returns the number
     * of local records changed by the merge.
     */
    public async mergeSnapshot(remote: LocalSnapshot): Promise<number> {
        let changed = 0;
        // A remote record claiming a far-future timestamp would win every
        // future merge forever (legit edits can never beat it). Allow one
        // day of clock skew, reject anything beyond that. Keep this list in
        // sync with COLLECTIONS in adapterHelpers.ts.
        const maxRemoteTime = Date.now() + 24 * 60 * 60 * 1000;
        const allowedCollections = new Set([
            'accounts', 'categories', 'tags', 'tagGroups', 'transactions',
            'templates', 'pictures', 'explorations', 'importPresets',
            'customIcons', 'friends', 'sharedExpenses', 'settlements', 'splitGroups'
        ]);

        for (const [collection, remoteRecords] of Object.entries(remote.collections)) {
            if (!allowedCollections.has(collection) || !Array.isArray(remoteRecords)) {
                continue;
            }
            const localRecords = this.data.collections[collection] ?? (this.data.collections[collection] = []);

            for (const remoteRecord of remoteRecords) {
                if (!remoteRecord || typeof remoteRecord !== 'object' || typeof remoteRecord['id'] !== 'string') {
                    continue;
                }
                const remoteUpdatedAt = typeof remoteRecord['_updatedAt'] === 'number' ? remoteRecord['_updatedAt'] : 0;
                if (remoteUpdatedAt > maxRemoteTime || (typeof remoteRecord['_deletedAt'] === 'number' && remoteRecord['_deletedAt'] > maxRemoteTime)) {
                    continue;
                }
                const index = localRecords.findIndex(item => item['id'] === remoteRecord['id']);

                if (index < 0) {
                    localRecords.push({ ...remoteRecord });
                    changed++;
                    continue;
                }

                const localRecord = localRecords[index] as JsonRecord;
                const localUpdatedAt = typeof localRecord['_updatedAt'] === 'number' ? localRecord['_updatedAt'] : 0;
                const remoteIsTombstone = typeof remoteRecord['_deletedAt'] === 'number';
                const localIsTombstone = typeof localRecord['_deletedAt'] === 'number';

                if (remoteUpdatedAt > localUpdatedAt || (remoteUpdatedAt === localUpdatedAt && remoteIsTombstone && !localIsTombstone)) {
                    localRecords[index] = { ...remoteRecord };
                    changed++;
                }
            }
        }

        for (const [key, remoteEntry] of Object.entries(remote.kv)) {
            if (!remoteEntry || typeof remoteEntry !== 'object' || typeof remoteEntry.updatedAt !== 'number' || remoteEntry.updatedAt > maxRemoteTime) {
                continue;
            }
            const localEntry = this.data.kv[key];

            if (!localEntry || remoteEntry.updatedAt > localEntry.updatedAt) {
                this.data.kv[key] = { ...remoteEntry };
                changed++;
            }
        }

        if (changed > 0) {
            this.data.meta.dirty = true;
            await this.persist();
        }

        return changed;
    }
}

/** Strip internal sync fields before a record is exposed through the API layer. */
export function toApiRecord(record: JsonRecord): JsonRecord {
    const result: JsonRecord = {};

    for (const [key, value] of Object.entries(record)) {
        if (!key.startsWith('_')) {
            result[key] = value;
        }
    }

    return result;
}
