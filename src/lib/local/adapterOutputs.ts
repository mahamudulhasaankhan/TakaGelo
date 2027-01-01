// Record -> API output shaping for the local-mode adapter.
// Extracted from adapter.ts (no behavior change): LocalApi keeps thin
// delegate methods so existing call sites are untouched.

import { toApiRecord, type LocalStore, type JsonRecord } from './store.ts';
import {
    COLLECTIONS,
    LOAN_SUB_ACCOUNT_COMMENT,
    SAVINGS_SUB_ACCOUNT_COMMENT,
    TX_EXPENSE,
    TX_MODIFY_BALANCE,
    TX_TRANSFER,
    formatAmount,
    num,
    str
} from './adapterHelpers.ts';

export function balanceAt(store: LocalStore, accountId: string, upToTime: number): number {
    const account = store.get(COLLECTIONS.accounts, accountId);

    if (!account) {
        return 0;
    }

    let balance = num(account['balance']);
    // Auto-managed loan/savings sub-accounts are created at save time with
    // balanceTime = creation moment, but the founding transaction's time
    // is earlier (page-open time) — counting from balanceTime would drop
    // that transaction and show a 0 balance. Their opening balance is 0
    // and any balance adjustment is a ModifyBalance transaction, so all
    // transactions count from the beginning.
    const isAutoManagedSub = account['comment'] === LOAN_SUB_ACCOUNT_COMMENT || account['comment'] === SAVINGS_SUB_ACCOUNT_COMMENT;
    const balanceTime = isAutoManagedSub ? 0 : num(account['balanceTime']);

    const transactions = store.getAll(COLLECTIONS.transactions)
        .sort((a, b) => num(a['time']) - num(b['time']));

    for (const tx of transactions) {
        const time = num(tx['time']);

        if (time > upToTime || time < balanceTime) {
            continue;
        }

        if (tx['sourceAccountId'] === accountId) {
            if (num(tx['type']) === TX_MODIFY_BALANCE) {
                balance = num(tx['sourceAmount']);
                continue;
            }

            balance += num(tx['type']) === TX_EXPENSE || num(tx['type']) === TX_TRANSFER
                ? -num(tx['sourceAmount'])
                : num(tx['sourceAmount']);
        }

        if (num(tx['type']) === TX_TRANSFER && tx['destinationAccountId'] === accountId) {
            balance += num(tx['destinationAmount']);
        }
    }

    // A parent account's balance includes its sub-accounts (e.g. Loans ›
    // person sub-accounts where borrow/lend transactions are booked).
    // Transactions are only ever booked against one account id, so summing
    // the parent's own balance with each sub-account's cannot double-count.
    for (const sub of store.getAll(COLLECTIONS.accounts)) {
        const subId = str(sub['id']);
        if (subId && subId !== accountId && str(sub['parentId']) === accountId) {
            balance += balanceAt(store, subId, upToTime);
        }
    }

    return balance;
}

export function accountOutput(store: LocalStore, record: JsonRecord, includeSubAccounts: boolean = true): JsonRecord {
    const output = toApiRecord(record);
    output['balance'] = formatAmount(balanceAt(store, str(record['id']), Number.MAX_SAFE_INTEGER));

    if (includeSubAccounts) {
        const subs = store.getAll(COLLECTIONS.accounts)
            .filter(item => item['parentId'] === record['id'])
            .sort((a, b) => num(a['displayOrder']) - num(b['displayOrder']))
            .map(item => accountOutput(store, item, true));

        if (subs.length > 0) {
            output['subAccounts'] = subs;
        }
    }

    return output;
}

export function categoryOutput(store: LocalStore, record: JsonRecord, includeSub: boolean = true): JsonRecord {
    const output = toApiRecord(record);

    if (includeSub) {
        const subs = store.getAll(COLLECTIONS.categories)
            .filter(item => item['parentId'] === record['id'])
            .sort((a, b) => num(a['displayOrder']) - num(b['displayOrder']))
            .map(item => categoryOutput(store, item, true));

        if (subs.length > 0) {
            output['subCategories'] = subs;
        }
    }

    return output;
}

export function transactionOutput(store: LocalStore, record: JsonRecord): JsonRecord {
    const output = toApiRecord(record);
    const categoryId = str(output['categoryId']);
    const category = categoryId ? store.get(COLLECTIONS.categories, categoryId) : null;

    if (category) {
        output['category'] = categoryOutput(store, category, false);
    }

    const source = store.get(COLLECTIONS.accounts, str(output['sourceAccountId']));

    if (source) {
        output['sourceAccount'] = accountOutput(store, source, false);
    }

    const destinationId = str(output['destinationAccountId']);

    if (destinationId && destinationId !== '0') {
        const destination = store.get(COLLECTIONS.accounts, destinationId);

        if (destination) {
            output['destinationAccount'] = accountOutput(store, destination, false);
        }
    }

    const tagIds = Array.isArray(output['tagIds']) ? output['tagIds'] as string[] : [];
    output['tags'] = tagIds
        .map(id => store.get(COLLECTIONS.tags, id))
        .filter((tag): tag is JsonRecord => tag !== null)
        .map(tag => toApiRecord(tag));

    const pictureIds = Array.isArray(record['pictureIds']) ? record['pictureIds'] as string[] : [];
    output['pictures'] = pictureIds.map(id => {
        const picture = store.get(COLLECTIONS.pictures, id);
        return {
            pictureId: id,
            originalUrl: picture ? str(picture['dataUrl'], `/pictures/${id}`) : `/pictures/${id}`
        };
    });

    return output;
}

export function nextDisplayOrder(store: LocalStore, collection: string, parentId?: string): number {
    const records = store.getAll(collection)
        .filter(item => parentId === undefined || item['parentId'] === parentId);
    return records.length === 0 ? 1 : Math.max(...records.map(item => num(item['displayOrder']))) + 1;
}
