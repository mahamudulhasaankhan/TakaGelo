import { afterEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';

// @vitest-environment happy-dom

import type { InternalAxiosRequestConfig } from 'axios';

import { createLocalAdapter, COLLECTIONS } from '../adapter.ts';
import { decryptJson, encryptJson } from '../crypto.ts';
import { getDrivePassphrase, hasDrivePassphrase, syncWithDrive, type DriveSyncFileClient } from '../drive.ts';
import { LocalStore, MemoryPersistenceAdapter, type JsonRecord, type LocalSnapshot } from '../store.ts';
import { secureSecrets } from '../secureSecrets.ts';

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
        await local.put('transactions', { id: '1', name: 'old' });
        await local.put('transactions', { id: '2', name: 'keep' });

        const remote: LocalSnapshot = {
            schemaVersion: 1,
            collections: {
                transactions: [
                    { id: '1', name: 'newer', _updatedAt: Date.now() + 100_000 },
                    { id: '2', name: 'keep', _updatedAt: 1, _deletedAt: 999_999_999 }
                ]
            },
            kv: {},
            meta: { dirty: true, updatedAt: 0 }
        };

        const changed = await local.mergeSnapshot(remote);

        expect(changed).toBeGreaterThanOrEqual(1);
        expect(local.get('transactions', '1')?.['name']).toBe('newer');
        // tombstone with a newer timestamp than the local record wins at equal-or-newer checks:
        // here remote _updatedAt (1) is older, so the local record must survive.
        expect(local.get('transactions', '2')?.['name']).toBe('keep');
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

    it('locks split-linked transactions, system account, and referenced account/category deletes', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        const adapter = createLocalAdapter(store);
        await call(adapter, 'authorize.json', 'post', { username: 'personal', password: 'x' });

        const account = (await call(adapter, 'v1/accounts/add.json', 'post', {
            name: 'Cash', category: 1, type: 1, icon: '', iconType: 0, color: '', currency: 'BDT', balance: '10000', balanceTime: 0, comment: ''
        })).result as unknown as JsonRecord;
        const systemAccount = (await call(adapter, 'v1/accounts/add.json', 'post', {
            name: 'Split Expense', category: 6, type: 1, icon: '', iconType: 0, color: '', currency: 'BDT', balance: '0', balanceTime: 0, comment: 'takagelo-split-system'
        })).result as unknown as JsonRecord;
        const category = (await call(adapter, 'v1/transaction/categories/add.json', 'post', {
            name: 'Food', type: 3, parentId: '0', icon: '', iconType: 0, color: '', comment: '', clientSessionId: 'test'
        })).result as unknown as JsonRecord;

        const now = Math.floor(Date.now() / 1000);
        const tx = (await call(adapter, 'v1/transactions/add.json', 'post', {
            type: 3, categoryId: category['id'], time: now, utcOffset: 360,
            sourceAccountId: account['id'], destinationAccountId: '0',
            sourceAmount: 50000, destinationAmount: 0, hideAmount: false,
            tagIds: [], pictureIds: [], comment: 'Split: Dinner', linkedSplitId: 'expense-1', clientSessionId: 'test'
        })).result as unknown as JsonRecord;

        // Normal modify is rejected for split-linked transactions (edit via Split Expense).
        await expect(call(adapter, 'v1/transactions/modify.json', 'post', { id: tx['id'], type: 3, categoryId: category['id'], time: now, utcOffset: 360, sourceAccountId: account['id'], destinationAccountId: '0', sourceAmount: 1, destinationAmount: 0 })).rejects.toThrow();

        // The system account cannot be deleted. (Account/category deletes
        // cascade-delete splits instead of throwing; covered below.)
        await expect(call(adapter, 'v1/accounts/delete.json', 'post', { id: systemAccount['id'] })).rejects.toThrow();

        // Batch update rejects split-linked transactions instead of silently skipping them.
        await expect(call(adapter, 'v1/transactions/batch_update/category.json', 'post', { transactionIds: [tx['id']], categoryId: category['id'] })).rejects.toThrow();

        // Normal delete cascade-deletes the whole split: owner record + all linked transactions.
        const tx2 = (await call(adapter, 'v1/transactions/add.json', 'post', {
            type: 3, categoryId: category['id'], time: now, utcOffset: 360,
            sourceAccountId: account['id'], destinationAccountId: '0',
            sourceAmount: 25000, destinationAmount: 0, hideAmount: false,
            tagIds: [], pictureIds: [], comment: 'Split: Dessert', linkedSplitId: 'expense-1', clientSessionId: 'test'
        })).result as unknown as JsonRecord;
        await store.put(COLLECTIONS.sharedExpenses, { id: 'expense-1', linkedTransactionIds: [tx['id'], tx2['id']] });
        await call(adapter, 'v1/transactions/delete.json', 'post', { id: tx['id'] });
        expect(store.getAll(COLLECTIONS.transactions)).toHaveLength(0);
        expect(store.getAll(COLLECTIONS.sharedExpenses)).toHaveLength(0);

        // The friends store bypass still works (single-transaction delete).
        await call(adapter, 'v1/transactions/delete.json', 'post', { id: tx['id'], fromFriendSplit: true });

        // Now the account/category can be deleted normally.
        await call(adapter, 'v1/accounts/delete.json', 'post', { id: account['id'] });
        await call(adapter, 'v1/transaction/categories/delete.json', 'post', { id: category['id'] });
    });

    it('cascade-deletes splits on account/category delete and remaps them on move-all', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        const adapter = createLocalAdapter(store);
        await call(adapter, 'authorize.json', 'post', { username: 'personal', password: 'x' });

        const cash = (await call(adapter, 'v1/accounts/add.json', 'post', {
            name: 'Cash', category: 1, type: 1, icon: '', iconType: 0, color: '', currency: 'BDT', balance: '100000', balanceTime: 0, comment: ''
        })).result as unknown as JsonRecord;
        const bank = (await call(adapter, 'v1/accounts/add.json', 'post', {
            name: 'Bank', category: 1, type: 1, icon: '', iconType: 0, color: '', currency: 'BDT', balance: '0', balanceTime: 0, comment: ''
        })).result as unknown as JsonRecord;
        const category = (await call(adapter, 'v1/transaction/categories/add.json', 'post', {
            name: 'Food', type: 3, parentId: '0', icon: '', iconType: 0, color: '', comment: '', clientSessionId: 'test'
        })).result as unknown as JsonRecord;

        const now = Math.floor(Date.now() / 1000);
        const tx = (await call(adapter, 'v1/transactions/add.json', 'post', {
            type: 3, categoryId: category['id'], time: now, utcOffset: 360,
            sourceAccountId: cash['id'], destinationAccountId: '0',
            sourceAmount: 50000, destinationAmount: 0, hideAmount: false,
            tagIds: [], pictureIds: [], comment: 'Split: Dinner', linkedSplitId: 'expense-1', clientSessionId: 'test'
        })).result as unknown as JsonRecord;
        await store.put(COLLECTIONS.sharedExpenses, {
            id: 'expense-1', linkedTransactionIds: [tx['id']],
            myPayments: [{ accountId: cash['id'], amount: 500 }], paidByMeAccountId: cash['id']
        });

        // Move-all remaps the split leg and the ledger payment account.
        await call(adapter, 'v1/transactions/move/all.json', 'post', { fromAccountId: cash['id'], toAccountId: bank['id'] });
        expect(store.get(COLLECTIONS.transactions, String(tx['id']))?.['sourceAccountId']).toBe(bank['id']);
        const expense = store.get(COLLECTIONS.sharedExpenses, 'expense-1');
        expect((expense?.['myPayments'] as JsonRecord[])[0]?.['accountId']).toBe(bank['id']);
        expect(expense?.['paidByMeAccountId']).toBe(bank['id']);

        // Deleting the (new) account cascade-deletes the split.
        await call(adapter, 'v1/accounts/delete.json', 'post', { id: bank['id'] });
        expect(store.getAll(COLLECTIONS.transactions)).toHaveLength(0);
        expect(store.getAll(COLLECTIONS.sharedExpenses)).toHaveLength(0);
        expect(store.get(COLLECTIONS.accounts, String(bank['id']))).toBeNull();
    });

    it('aggregates sub-account balances and transactions into the parent (Loans)', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        const adapter = createLocalAdapter(store);
        await call(adapter, 'authorize.json', 'post', { username: 'personal', password: 'x' });

        await store.put(COLLECTIONS.accounts, { id: 'cash', name: 'Cash', parentId: '0', category: 1, type: 1, icon: '', iconType: 0, color: '', currency: 'BDT', balance: '0', balanceTime: 0, comment: '', displayOrder: 1, hidden: false });
        await store.put(COLLECTIONS.accounts, { id: 'loans', name: 'Loans', parentId: '0', category: 5, type: 2, icon: '', iconType: 0, color: '', currency: 'BDT', balance: '0', balanceTime: 0, comment: '', displayOrder: 2, hidden: false });
        // balanceTime far in the future simulates subs created before the
        // fix (balanceTime = creation moment, after the founding tx time):
        // the founding transaction must still count toward the balance.
        await store.put(COLLECTIONS.accounts, { id: 'rahim', name: 'Rahim', parentId: 'loans', category: 5, type: 1, icon: '', iconType: 0, color: '', currency: 'BDT', balance: '0', balanceTime: 9999999999, comment: 'takagelo-loan-sub', displayOrder: 1, hidden: false });

        const now = Math.floor(Date.now() / 1000);
        await call(adapter, 'v1/transactions/add.json', 'post', {
            type: 4, categoryId: '', time: now, utcOffset: 360,
            sourceAccountId: 'rahim', destinationAccountId: 'cash',
            sourceAmount: 500000, destinationAmount: 500000, hideAmount: false,
            tagIds: [], pictureIds: [], comment: 'Borrowed from Rahim', clientSessionId: 'test'
        });

        const accounts = (await call(adapter, 'v1/accounts/list.json?visible_only=false')).result as unknown as JsonRecord[];
        const loans = accounts.find(a => a['id'] === 'loans');
        const rahim = (loans?.['subAccounts'] as JsonRecord[] | undefined)?.find(a => a['id'] === 'rahim');
        expect(rahim?.['balance']).toBe('-500000');
        expect(loans?.['balance']).toBe('-500000');

        const byParent = (await call(adapter, 'v1/transactions/list/all.json?account_ids=loans')).result as unknown[];
        expect(byParent).toHaveLength(1);
    });

    it('clear endpoints cascade splits and cover sub-accounts; amounts exclude expands to subs', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        const adapter = createLocalAdapter(store);
        await call(adapter, 'authorize.json', 'post', { username: 'personal', password: 'x' });

        await store.put(COLLECTIONS.accounts, { id: 'cash', name: 'Cash', parentId: '0', category: 1, type: 1, icon: '', iconType: 0, color: '', currency: 'BDT', balance: '0', balanceTime: 0, comment: '', displayOrder: 1, hidden: false });
        await store.put(COLLECTIONS.accounts, { id: 'loans', name: 'Loans', parentId: '0', category: 5, type: 2, icon: '', iconType: 0, color: '', currency: 'BDT', balance: '0', balanceTime: 0, comment: '', displayOrder: 2, hidden: false });
        await store.put(COLLECTIONS.accounts, { id: 'rahim', name: 'Rahim', parentId: 'loans', category: 5, type: 1, icon: '', iconType: 0, color: '', currency: 'BDT', balance: '0', balanceTime: 0, comment: 'takagelo-loan-sub', displayOrder: 1, hidden: false });
        await store.put(COLLECTIONS.categories, { id: 'food', name: 'Food', parentId: '0', type: 3, icon: '', iconType: 0, color: '', comment: '', displayOrder: 1, hidden: false });

        const now = Math.floor(Date.now() / 1000);
        const addTx = async (extra: JsonRecord): Promise<JsonRecord> => (await call(adapter, 'v1/transactions/add.json', 'post', {
            time: now, utcOffset: 360, hideAmount: false, tagIds: [], pictureIds: [], comment: '', clientSessionId: 'test', ...extra
        })).result as unknown as JsonRecord;

        // A normal expense on the loan sub-account (for the amounts-exclusion check)
        // and a split-linked expense on Cash.
        await addTx({ type: 3, categoryId: 'food', sourceAccountId: 'rahim', destinationAccountId: '0', sourceAmount: 10000, destinationAmount: 0, comment: 'Loan sub expense' });
        const splitTx = await addTx({ type: 3, categoryId: 'food', sourceAccountId: 'cash', destinationAccountId: '0', sourceAmount: 50000, destinationAmount: 0, comment: 'Split: Dinner', linkedSplitId: 'expense-1' });
        await store.put(COLLECTIONS.sharedExpenses, { id: 'expense-1', linkedTransactionIds: [splitTx['id']] });
        await store.put(COLLECTIONS.settlements, { id: 'settlement-1', linkedTransactionId: '' });

        // Excluding the Loans parent also excludes its sub-account transactions.
        const amounts = (await call(adapter, `v1/transactions/amounts.json?exclude_account_ids=loans&query=k_${now - 60}_${now + 60}`)).result as unknown as Record<string, { amounts: JsonRecord[] }>;
        const currencies = amounts['k']?.amounts ?? [];
        const totalExpense = currencies.reduce((sum, a) => sum + Math.abs(Number(a['expenseAmount'] ?? 0)), 0);
        expect(totalExpense).toBe(50000);

        // Clear-by-account on Cash cascade-deletes the split, leaving others.
        await call(adapter, 'v1/data/clear/transactions/by_account.json', 'post', { accountId: 'cash' });
        expect(store.getAll(COLLECTIONS.sharedExpenses)).toHaveLength(0);
        expect(store.getAll(COLLECTIONS.transactions)).toHaveLength(1);

        // Clear all transactions also clears split records.
        await store.put(COLLECTIONS.sharedExpenses, { id: 'expense-2', linkedTransactionIds: [] });
        await call(adapter, 'v1/data/clear/transactions.json', 'post', {});
        expect(store.getAll(COLLECTIONS.transactions)).toHaveLength(0);
        expect(store.getAll(COLLECTIONS.sharedExpenses)).toHaveLength(0);
        expect(store.getAll(COLLECTIONS.settlements)).toHaveLength(0);
        // Friends/accounts/categories are kept.
        expect(store.getAll(COLLECTIONS.accounts).length).toBeGreaterThan(0);
    });

    it('returns proper 2FA status shape and custom exchange rates', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        const adapter = createLocalAdapter(store);

        const status = (await call(adapter, 'v1/users/2fa/status.json')).result as unknown as JsonRecord;
        expect(status['enable']).toBe(false);

        const updated = (await call(adapter, 'v1/exchange_rates/user_custom/update.json', 'post', { currency: 'EUR', rate: '0.0092' })).result as unknown as JsonRecord;
        expect(updated['currency']).toBe('EUR');
        expect(updated['rate']).toBe('0.0092');
        expect(typeof updated['updateTime']).toBe('number');

        const latest = (await call(adapter, 'v1/exchange_rates/latest.json')).result as unknown as { exchangeRates: JsonRecord[]; baseCurrency: string };
        expect(latest.exchangeRates).toHaveLength(1);
        expect(latest.exchangeRates[0]?.['currency']).toBe('EUR');

        await call(adapter, 'v1/exchange_rates/user_custom/delete.json', 'post', { currency: 'EUR' });
        const after = (await call(adapter, 'v1/exchange_rates/latest.json')).result as unknown as { exchangeRates: JsonRecord[] };
        expect(after.exchangeRates).toHaveLength(0);
    });

    it('parses textual year-month trends in the transaction timezone', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        const adapter = createLocalAdapter(store);

        const account = (await call(adapter, 'v1/accounts/add.json', 'post', {
            name: 'Cash', category: 1, type: 1, icon: '', iconType: 0, color: '',
            currency: 'USD', balance: '0', balanceTime: 0, comment: ''
        })).result as unknown as JsonRecord;

        // 2026-01-15T12:00:00Z and 2026-03-15T12:00:00Z (utcOffset 0)
        for (const time of [1768478400, 1773576000]) {
            await call(adapter, 'v1/transactions/add.json', 'post', {
                type: 3, categoryId: '', time, utcOffset: 0,
                sourceAccountId: account['id'], destinationAccountId: '0',
                sourceAmount: 10, destinationAmount: 0, hideAmount: false,
                tagIds: [], pictureIds: [], comment: '', clientSessionId: 'test'
            });
        }

        const trends = (await call(
            adapter,
            'v1/transactions/statistics/trends.json?use_transaction_timezone=false&start_year_month=2026-01&end_year_month=2026-12'
        )).result as unknown as { year: number; month: number }[];

        expect(trends.map(item => `${item.year}-${item.month}`)).toEqual(['2026-1', '2026-3']);
    });

    it('parses a CSV import file into transactions', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        const adapter = createLocalAdapter(store);

        const form = new FormData();
        form.append('file', new File(['2026-01-15,Food,expense,25,Lunch'], 'import.csv', { type: 'text/csv' }));
        form.append('fileType', 'csv');
        form.append('columnMapping', JSON.stringify({ 0: 1, 1: 4, 2: 3, 3: 8, 4: 14 }));
        form.append('hasHeaderLine', 'false');

        const response = await adapter({
            url: 'v1/transactions/parse_import.json',
            method: 'post',
            data: form,
            headers: {}
        } as unknown as InternalAxiosRequestConfig);
        const result = (response.data as { result: { items: JsonRecord[]; totalCount: number } }).result;

        expect(result.totalCount).toBe(1);
        expect(result.items[0]?.['sourceAmount']).toBe(25);
        expect(result.items[0]?.['originalCategoryName']).toBe('Food');
        expect(result.items[0]?.['comment']).toBe('Lunch');
        expect(result.items[0]?.['type']).toBe(3);
    });

    it('deleting an account removes its transactions; deleting a category detaches it', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        const adapter = createLocalAdapter(store);

        const account = (await call(adapter, 'v1/accounts/add.json', 'post', {
            name: 'Cash', category: 1, type: 1, icon: '', iconType: 0, color: '',
            currency: 'USD', balance: '100', balanceTime: 0, comment: ''
        })).result as unknown as JsonRecord;
        const category = (await call(adapter, 'v1/transaction/categories/add.json', 'post', {
            name: 'Food', type: 3, parentId: '0', icon: '', iconType: 0, color: '', comment: '', clientSessionId: 'test'
        })).result as unknown as JsonRecord;

        const tx = (await call(adapter, 'v1/transactions/add.json', 'post', {
            type: 3, categoryId: category['id'], time: 1768478400, utcOffset: 0,
            sourceAccountId: account['id'], destinationAccountId: '0',
            sourceAmount: 10, destinationAmount: 0, hideAmount: false,
            tagIds: [], pictureIds: [], comment: '', clientSessionId: 'test'
        })).result as unknown as JsonRecord;

        await call(adapter, 'v1/transaction/categories/delete.json', 'post', { id: category['id'] });
        expect(store.get(COLLECTIONS.transactions, String(tx['id']))?.['categoryId']).toBe('');

        await call(adapter, 'v1/accounts/delete.json', 'post', { id: account['id'] });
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
        await storeA.put('transactions', { id: 'a', name: 'from-a' });

        const first = await syncWithDrive(storeA, { accessToken: 'token', passphrase: 'pw', client });
        expect(first.uploaded).toBe(true);
        expect(storeA.isDirty()).toBe(false);

        const storeB = new LocalStore(new MemoryPersistenceAdapter());
        await storeB.ready();
        await storeB.put('transactions', { id: 'b', name: 'from-b' });

        // B has its own unsynced record; sync must merge A's record in and keep B's.
        await syncWithDrive(storeB, { accessToken: 'token', passphrase: 'pw', client });
        expect(storeB.get('transactions', 'a')?.['name']).toBe('from-a');
        expect(storeB.get('transactions', 'b')?.['name']).toBe('from-b');
    });

    it('blocks downgrade: throws when remote backup is encrypted but no passphrase is provided', async () => {
        const encryptedPayload = await encryptJson({ transactions: [] }, 'secret-pw');
        const remoteContent: string | null = encryptedPayload;
        const client: DriveSyncFileClient = {
            findSyncFile: async () => remoteContent === null ? null : { id: 'file-1' },
            downloadFile: async () => remoteContent!,
            uploadSyncFile: async () => { throw new Error('should not upload plaintext over encrypted backup'); }
        };

        const store = new LocalStore(new MemoryPersistenceAdapter());
        await store.ready();

        await expect(
            syncWithDrive(store, { accessToken: 'token', client })
        ).rejects.toThrow(/encrypted.*passphrase/i);
    });

    it('syncs successfully when remote is encrypted and correct passphrase is provided', async () => {
        const remoteSnapshot: LocalSnapshot = {
            schemaVersion: 1,
            collections: { transactions: [{ id: 'r', name: 'remote' }] },
            kv: {},
            meta: { dirty: false, updatedAt: 0 }
        };
        const encryptedPayload = await encryptJson(remoteSnapshot, 'secret-pw');
        let remoteContent: string | null = encryptedPayload;
        const client: DriveSyncFileClient = {
            findSyncFile: async () => remoteContent === null ? null : { id: 'file-1' },
            downloadFile: async () => remoteContent!,
            uploadSyncFile: async (_id, content) => { remoteContent = content; }
        };

        const store = new LocalStore(new MemoryPersistenceAdapter());
        await store.ready();

        await syncWithDrive(store, { accessToken: 'token', passphrase: 'secret-pw', client });
        expect(store.get('transactions', 'r')?.['name']).toBe('remote');
    });

    it('warns when uploading a new backup without a passphrase', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        let remoteContent: string | null = null;
        const client: DriveSyncFileClient = {
            findSyncFile: async () => remoteContent === null ? null : { id: 'file-1' },
            downloadFile: async () => remoteContent!,
            uploadSyncFile: async (_id, content) => { remoteContent = content; }
        };

        const store = new LocalStore(new MemoryPersistenceAdapter());
        await store.ready();
        await store.put('transactions', { id: 'a', name: 'from-a' });

        await syncWithDrive(store, { accessToken: 'token', client });

        expect(warnSpy).toHaveBeenCalledWith(
            expect.stringContaining('without encryption')
        );

        warnSpy.mockRestore();
    });
});

describe('hasDrivePassphrase', () => {
    afterEach(() => {
        localStorage.removeItem('takagelo_drive_passphrase');
    });

    it('returns false when no passphrase is set', async () => {
        expect(await hasDrivePassphrase()).toBe(false);
    });

    it('returns true when a passphrase is set', async () => {
        localStorage.setItem('takagelo_drive_passphrase', 'test-passphrase');
        expect(await hasDrivePassphrase()).toBe(true);
    });
});

describe('secureSecrets migration', () => {
    it('migrates legacy plaintext passphrase into secure storage and clears localStorage', async () => {
        // Plaintext legacy value remains in localStorage
        localStorage.setItem('takagelo_drive_passphrase', 'legacy-passphrase');

        // Secure storage backend has no value yet
        const getSpy = vi.spyOn(secureSecrets, 'get').mockResolvedValue(null);
        const setSpy = vi.spyOn(secureSecrets, 'set').mockResolvedValue(undefined);

        const value = await getDrivePassphrase();

        expect(value).toBe('legacy-passphrase');
        expect(getSpy).toHaveBeenCalledWith('takagelo_drive_passphrase');
        expect(setSpy).toHaveBeenCalledWith('takagelo_drive_passphrase', 'legacy-passphrase');
        expect(localStorage.getItem('takagelo_drive_passphrase')).toBeNull();

        getSpy.mockRestore();
        setSpy.mockRestore();
    });
});
