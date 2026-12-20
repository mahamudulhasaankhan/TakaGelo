import { describe, expect, it } from 'vitest';
import type { InternalAxiosRequestConfig } from 'axios';

import { createLocalAdapter, COLLECTIONS } from '../adapter.ts';
import { decryptJson, encryptJson } from '../crypto.ts';
import { syncWithDrive, type DriveSyncFileClient } from '../drive.ts';
import { LocalStore, MemoryPersistenceAdapter, type JsonRecord, type LocalSnapshot } from '../store.ts';

function config(url: string, method: string = 'get', data?: JsonRecord): InternalAxiosRequestConfig {
    return {
        url,
        method,
        data: data === undefined ? undefined : JSON.stringify(data),
        headers: {}
    } as InternalAxiosRequestConfig;
}

async function call(adapter: ReturnType<typeof createLocalAdapter>, url: string, method: string = 'get', data?: JsonRecord): Promise<{ success: boolean; result: never }> {
    const response = await adapter(config(url, method, data));
    return response.data as { success: boolean; result: never };
}

describe('LocalStore merge', () => {
    it('merges per-record last-write-wins and propagates tombstones', async () => {
        const local = new LocalStore(new MemoryPersistenceAdapter());
        await local.ready();
        await local.put('items', { id: '1', name: 'old' });
        await local.put('items', { id: '2', name: 'keep' });

        const remote: LocalSnapshot = {
            schemaVersion: 1,
            collections: {
                items: [
                    { id: '1', name: 'newer', _updatedAt: Date.now() + 100_000 },
                    { id: '2', name: 'keep', _updatedAt: 1, _deletedAt: 999_999_999 }
                ]
            },
            kv: {},
            meta: { dirty: true, updatedAt: 0 }
        };

        const changed = await local.mergeSnapshot(remote);

        expect(changed).toBeGreaterThanOrEqual(1);
        expect(local.get('items', '1')?.['name']).toBe('newer');
        // tombstone with a newer timestamp than the local record wins at equal-or-newer checks:
        // here remote _updatedAt (1) is older, so the local record must survive.
        expect(local.get('items', '2')?.['name']).toBe('keep');
    });

    it('round-trips encrypted JSON and rejects a wrong passphrase', async () => {
        const encrypted = await encryptJson({ hello: 'world' }, 'correct horse');

        await expect(decryptJson(encrypted, 'correct horse')).resolves.toEqual({ hello: 'world' });
        await expect(decryptJson(encrypted, 'wrong')).rejects.toThrow();
    });
});

describe('local adapter', () => {
    it('creates account/category/transaction offline and computes balance + amounts', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        const adapter = createLocalAdapter(store);

        const auth = await call(adapter, 'authorize.json', 'post', { username: 'personal', password: 'x' });
        expect(auth.success).toBe(true);

        const account = (await call(adapter, 'v1/accounts/add.json', 'post', {
            name: 'Cash',
            category: 1,
            type: 1,
            icon: '',
            iconType: 0,
            color: '',
            currency: 'BDT',
            balance: '1000',
            balanceTime: 0,
            comment: ''
        })).result as unknown as JsonRecord;

        const category = (await call(adapter, 'v1/transaction/categories/add.json', 'post', {
            name: 'Food',
            type: 3,
            parentId: '0',
            icon: '',
            iconType: 0,
            color: '',
            comment: '',
            clientSessionId: 'test'
        })).result as unknown as JsonRecord;

        const now = Math.floor(Date.now() / 1000);
        const tx = (await call(adapter, 'v1/transactions/add.json', 'post', {
            type: 3,
            categoryId: category['id'],
            time: now,
            utcOffset: 360,
            sourceAccountId: account['id'],
            destinationAccountId: '0',
            sourceAmount: 250,
            destinationAmount: 0,
            hideAmount: false,
            tagIds: [],
            pictureIds: [],
            comment: 'Lunch',
            clientSessionId: 'test'
        })).result as unknown as JsonRecord;

        expect(tx['comment']).toBe('Lunch');
        expect((tx['category'] as JsonRecord)['name']).toBe('Food');

        const accounts = (await call(adapter, 'v1/accounts/list.json?visible_only=false')).result as unknown as JsonRecord[];
        expect(accounts[0]?.['balance']).toBe('750');

        const amounts = (await call(
            adapter,
            `v1/transactions/amounts.json?use_transaction_timezone=true&query=thisMonth_${now - 86400}_${now + 86400}`
        )).result as unknown as Record<string, { amounts: { currency: string; expenseAmount: string }[] }>;
        expect(amounts['thisMonth']?.amounts[0]?.currency).toBe('BDT');
        expect(amounts['thisMonth']?.amounts[0]?.expenseAmount).toBe('250');

        const list = (await call(
            adapter,
            `v1/transactions/list.json?max_time=${now + 10}&min_time=${now - 10}&type=0&category_ids=&account_ids=&count=10&page=1`
        )).result as unknown as { items: JsonRecord[]; totalCount?: number };
        expect(list.items).toHaveLength(1);

        await call(adapter, 'v1/transactions/delete.json', 'post', { id: tx['id'] });
        const afterDelete = (await call(adapter, 'v1/accounts/list.json?visible_only=false')).result as unknown as JsonRecord[];
        expect(afterDelete[0]?.['balance']).toBe('1000');
        expect(store.getAll(COLLECTIONS.transactions)).toHaveLength(0);
    });
});

describe('Drive sync (fake client)', () => {
    it('uploads when dirty, then merges remote changes without losing local ones', async () => {
        let remoteContent: string | null = null;
        const client: DriveSyncFileClient = {
            findSyncFile: async () => remoteContent === null ? null : { id: 'file-1' },
            downloadFile: async () => {
                if (remoteContent === null) {
                    throw new Error('no file');
                }
                return remoteContent;
            },
            uploadSyncFile: async (_id, content) => {
                remoteContent = content;
            }
        };

        const storeA = new LocalStore(new MemoryPersistenceAdapter());
        await storeA.ready();
        await storeA.put('items', { id: 'a', name: 'from-a' });

        const first = await syncWithDrive(storeA, { accessToken: 'token', passphrase: 'pw', client });
        expect(first.uploaded).toBe(true);
        expect(storeA.isDirty()).toBe(false);

        const storeB = new LocalStore(new MemoryPersistenceAdapter());
        await storeB.ready();
        await storeB.put('items', { id: 'b', name: 'from-b' });

        // B has its own unsynced record; sync must merge A's record in and keep B's.
        await syncWithDrive(storeB, { accessToken: 'token', passphrase: 'pw', client });
        expect(storeB.get('items', 'a')?.['name']).toBe('from-a');
        expect(storeB.get('items', 'b')?.['name']).toBe('from-b');
    });
});
