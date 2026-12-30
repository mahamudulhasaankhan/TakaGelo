import type { InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it } from 'vitest';

import { parseBudgetInputAmount } from '../budget.ts';
import { getAllMonthsStartAndEndUnixTimes } from '../datetime.ts';
import { balanceAt } from '../local/adapterOutputs.ts';
import { createLocalAdapter, COLLECTIONS } from '../local/adapter.ts';
import { TX_TRANSFER } from '../local/adapterHelpers.ts';
import { LocalStore, MemoryPersistenceAdapter, type JsonRecord } from '../local/store.ts';

function config(url: string, method: string = 'get', data?: JsonRecord): InternalAxiosRequestConfig {
    return {
        url,
        method,
        data: data === undefined ? undefined : JSON.stringify(data),
        headers: {}
    } as InternalAxiosRequestConfig;
}

async function call(adapter: ReturnType<typeof createLocalAdapter>, url: string, method: string = 'get', data?: JsonRecord) {
    const response = await adapter(config(url, method, data));
    return response.data as { success: boolean; result: never };
}

describe('batch fixes: datetime range', () => {
    it('returns empty instead of looping forever for a reversed range', () => {
        expect(getAllMonthsStartAndEndUnixTimes('2026-12', '2026-01')).toEqual([]);
        expect(getAllMonthsStartAndEndUnixTimes('2026-12', '2026-12')).toHaveLength(1);
        expect(getAllMonthsStartAndEndUnixTimes('2026-11', '2027-02')).toHaveLength(4);
    });
});

describe('batch fixes: budget amount parser', () => {
    it('treats comma thousand groupings as grouping', () => {
        expect(parseBudgetInputAmount('1,000')).toBe(100000);
        expect(parseBudgetInputAmount('1,000,000')).toBe(100000000);
    });

    it('still treats a decimal comma as decimal', () => {
        expect(parseBudgetInputAmount('1000,5')).toBe(100050);
        expect(parseBudgetInputAmount('12,5')).toBe(1250);
    });

    it('rejects trailing junk instead of silently truncating', () => {
        expect(parseBudgetInputAmount('12abc')).toBe(0);
    });
});

describe('batch fixes: transfer destinationAmount default', () => {
    it('credits destination with sourceAmount when destinationAmount is omitted', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        const adapter = createLocalAdapter(store);

        await call(adapter, 'authorize.json', 'post', { username: 'personal', password: 'x' });

        const sourceAccount = (await call(adapter, 'v1/accounts/add.json', 'post', {
            name: 'Source',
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

        const destAccount = (await call(adapter, 'v1/accounts/add.json', 'post', {
            name: 'Destination',
            category: 1,
            type: 1,
            icon: '',
            iconType: 0,
            color: '',
            currency: 'BDT',
            balance: '0',
            balanceTime: 0,
            comment: ''
        })).result as unknown as JsonRecord;

        const now = Math.floor(Date.now() / 1000);
        await call(adapter, 'v1/transactions/add.json', 'post', {
            type: TX_TRANSFER,
            categoryId: '',
            time: now,
            utcOffset: 360,
            sourceAccountId: sourceAccount['id'],
            destinationAccountId: destAccount['id'],
            sourceAmount: 500,
            // destinationAmount intentionally omitted — should default to sourceAmount (500), not 0
            hideAmount: false,
            tagIds: [],
            pictureIds: [],
            comment: 'Transfer',
            clientSessionId: 'test'
        });

        const accounts = (await call(adapter, 'v1/accounts/list.json?visible_only=false')).result as unknown as JsonRecord[];
        const source = accounts.find(a => a['id'] === sourceAccount['id']);
        const dest = accounts.find(a => a['id'] === destAccount['id']);

        expect(dest?.['balance']).toBe('500'); // destination credited with sourceAmount (500), not 0
        expect(source?.['balance']).toBe('500'); // source debited 500 from 1000
    });
});

describe('batch fixes: savings/loan net includes opening balance', () => {
    it('balanceAt includes opening balance in the net', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        await store.ready();

        // Sub-account with an opening balance of 2000
        await store.put(COLLECTIONS.accounts, {
            id: 'acc-savings-1',
            name: 'Savings Sub',
            parentId: 'acc-parent',
            category: 1,
            type: 1,
            icon: '',
            iconType: 0,
            color: '',
            currency: 'BDT',
            balance: '2000',
            balanceTime: 0,
            comment: 'takagelo-savings-sub',
            displayOrder: 1,
            hidden: false
        });

        const net = balanceAt(store, 'acc-savings-1', Number.MAX_SAFE_INTEGER);
        expect(net).toBe(2000); // opening balance must be included in net
    });

    it('balanceAt includes opening balance plus subsequent transactions', async () => {
        const store = new LocalStore(new MemoryPersistenceAdapter());
        await store.ready();

        await store.put(COLLECTIONS.accounts, {
            id: 'acc-savings-2',
            name: 'Savings Sub 2',
            parentId: 'acc-parent',
            category: 1,
            type: 1,
            icon: '',
            iconType: 0,
            color: '',
            currency: 'BDT',
            balance: '2000',
            balanceTime: 0,
            comment: 'takagelo-savings-sub',
            displayOrder: 1,
            hidden: false
        });

        const now = Math.floor(Date.now() / 1000);
        // A deposit (income) of 500 into the savings sub-account
        await store.put(COLLECTIONS.transactions, {
            id: 'tx-1',
            type: 2, // TX_INCOME
            categoryId: 'cat-1',
            time: now,
            utcOffset: 360,
            sourceAccountId: 'acc-savings-2',
            destinationAccountId: '0',
            sourceAmount: 500,
            destinationAmount: 0,
            hideAmount: false,
            tagIds: [],
            pictureIds: [],
            comment: 'Deposit',
            editable: true
        });

        const net = balanceAt(store, 'acc-savings-2', Number.MAX_SAFE_INTEGER);
        expect(net).toBe(2500); // opening balance 2000 + deposit 500
    });
});
