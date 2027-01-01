import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import { newRecordId, type JsonRecord } from '@/lib/local/store.ts';
import { AccountCategory, AccountType } from '@/core/account.ts';
import { balanceAt } from '@/lib/local/adapterOutputs.ts';
import { LOAN_SUB_ACCOUNT_COMMENT } from '@/lib/local/adapterHelpers.ts';

export { LOAN_SUB_ACCOUNT_COMMENT };

export const LOAN_GROUP_NAME = 'Loan & Debt';
export const LOAN_LENDING_CATEGORY_NAME = 'Lending Money';
export const LOAN_BORROWING_CATEGORY_NAME = 'Borrowing Money';
export const LOAN_REPAYMENT_CATEGORY_NAME = 'Repayment';
export const LOAN_COLLECTION_CATEGORY_NAME = 'Debt Collection';

export const LOAN_PARENT_ACCOUNT_NAME = 'Loans';
export const LOAN_MAIN_SUB_ACCOUNT_NAME = 'Main';

export type LoanTransferKind = 'lending' | 'borrowing' | 'repayment' | 'collection';

export function isLoanGroupName(name?: string | null): boolean {
    return (name ?? '').trim().toLowerCase() === LOAN_GROUP_NAME.toLowerCase();
}

export function getLoanTransferKind(parentName?: string | null, subName?: string | null): LoanTransferKind | null {
    if (!isLoanGroupName(parentName)) {
        return null;
    }
    const cleanSub = (subName ?? '').trim().toLowerCase();
    if (cleanSub === LOAN_LENDING_CATEGORY_NAME.toLowerCase()) {
        return 'lending';
    }
    if (cleanSub === LOAN_BORROWING_CATEGORY_NAME.toLowerCase()) {
        return 'borrowing';
    }
    if (cleanSub === LOAN_REPAYMENT_CATEGORY_NAME.toLowerCase()) {
        return 'repayment';
    }
    if (cleanSub === LOAN_COLLECTION_CATEGORY_NAME.toLowerCase()) {
        return 'collection';
    }
    return null;
}

export function isLoanOriginKind(kind: LoanTransferKind | null): boolean {
    return kind === 'lending' || kind === 'borrowing';
}

export function isLoanSettleKind(kind: LoanTransferKind | null): boolean {
    return kind === 'repayment' || kind === 'collection';
}

/**
 * Returns deduplicated person name suggestions from existing loan sub-accounts
 * (including hidden ones) and friends so users can pick with 1 tap.
 */
export function getExistingLoanPersonNames(): string[] {
    const seen = new Set<string>();
    const names: string[] = [];
    const add = (raw: unknown): void => {
        if (typeof raw !== 'string') {
            return;
        }
        const trimmed = raw.trim();
        if (!trimmed) {
            return;
        }
        const key = trimmed.toLowerCase();
        if (key === LOAN_MAIN_SUB_ACCOUNT_NAME.toLowerCase() || seen.has(key)) {
            return;
        }
        seen.add(key);
        names.push(trimmed);
    };

    try {
        const store = getLocalStore();
        for (const acc of store.getAll(COLLECTIONS.accounts)) {
            if (acc['comment'] === LOAN_SUB_ACCOUNT_COMMENT) {
                add(acc['name']);
            }
        }
        for (const friend of store.getAll(COLLECTIONS.friends)) {
            if (friend['archived'] !== true) {
                add(friend['name']);
            }
        }
    } catch {
        // ignore store read errors
    }

    return names;
}

export function findLoansParentAccountId(): string | null {
    try {
        const store = getLocalStore();
        const existing = store.getAll(COLLECTIONS.accounts).find(acc =>
            (acc['parentId'] === '0' || !acc['parentId'])
            && Number(acc['category']) === AccountCategory.DebtAccount.type
            && typeof acc['name'] === 'string'
            && acc['name'].trim().toLowerCase() === LOAN_PARENT_ACCOUNT_NAME.toLowerCase()
        );
        return existing && typeof existing['id'] === 'string' ? existing['id'] : null;
    } catch {
        return null;
    }
}

export function findLoanSubAccountByPerson(personName: string): { id: string; name: string } | null {
    const clean = personName.trim().toLowerCase();
    if (!clean) {
        return null;
    }
    try {
        const store = getLocalStore();
        const match = store.getAll(COLLECTIONS.accounts).find(acc =>
            acc['comment'] === LOAN_SUB_ACCOUNT_COMMENT
            && typeof acc['name'] === 'string'
            && acc['name'].trim().toLowerCase() === clean
        );
        if (match && typeof match['id'] === 'string' && typeof match['name'] === 'string') {
            return { id: match['id'], name: match['name'] };
        }
    } catch {
        // ignore store read errors
    }
    return null;
}

/**
 * Finds or creates the parent `Loans` DebtAccount container when no explicit
 * parent account is provided.
 */
export async function ensureLoansParentAccount(currency: string): Promise<string> {
    const store = getLocalStore();
    const allAccounts = store.getAll(COLLECTIONS.accounts);
    const existing = allAccounts.find(acc =>
        (acc['parentId'] === '0' || !acc['parentId'])
        && Number(acc['category']) === AccountCategory.DebtAccount.type
        && typeof acc['name'] === 'string'
        && acc['name'].trim().toLowerCase() === LOAN_PARENT_ACCOUNT_NAME.toLowerCase()
    );

    if (existing && typeof existing['id'] === 'string') {
        if (existing['hidden'] === true) {
            await store.put(COLLECTIONS.accounts, { ...existing, hidden: false });
        }
        return existing['id'];
    }

    const id = newRecordId();
    await store.put(COLLECTIONS.accounts, {
        id,
        name: LOAN_PARENT_ACCOUNT_NAME,
        parentId: '0',
        category: AccountCategory.DebtAccount.type,
        type: AccountType.MultiSubAccounts.type,
        icon: '950',
        iconType: 0,
        color: 'ff9500',
        currency: currency || 'BDT',
        balance: '0',
        balanceTime: Math.floor(Date.now() / 1000),
        comment: '',
        displayOrder: 9997,
        hidden: false
    });
    return id;
}

/**
 * Ensures a person sub-account (`Loans › <personName>`) exists.
 * Safely converts a SingleAccount parent to MultiSubAccounts if needed,
 * and un-hides existing hidden person sub-accounts cleanly.
 */
export async function ensureLoanSubAccount(
    personName: string,
    currency: string,
    preferredParentAccountId?: string
): Promise<{ accountId: string; parentName: string; personName: string }> {
    const store = getLocalStore();
    const candidate = preferredParentAccountId ? store.get(COLLECTIONS.accounts, preferredParentAccountId) : null;
    const parentId = candidate
        ? (typeof candidate['parentId'] === 'string' && candidate['parentId'] !== '0' ? candidate['parentId'] : String(candidate['id']))
        : 'takagelo-loans-parent';
    return store.withLock(`subupgrade:${parentId}`, () => ensureLoanSubAccountUnlocked(personName, currency, preferredParentAccountId));
}

async function ensureLoanSubAccountUnlocked(
    personName: string,
    currency: string,
    preferredParentAccountId?: string
): Promise<{ accountId: string; parentName: string; personName: string }> {
    const store = getLocalStore();
    const cleanName = personName.trim();
    if (!cleanName) {
        throw new Error('Please enter a person name');
    }

    let parentId = '';
    if (preferredParentAccountId) {
        const candidate = store.get(COLLECTIONS.accounts, preferredParentAccountId);
        if (candidate && Number(candidate['category']) === AccountCategory.DebtAccount.type) {
            parentId = typeof candidate['parentId'] === 'string' && candidate['parentId'] !== '0'
                ? candidate['parentId']
                : String(candidate['id']);
        }
    }

    if (!parentId) {
        parentId = await ensureLoansParentAccount(currency);
    }

    const parentRecord = store.get(COLLECTIONS.accounts, parentId);
    if (!parentRecord) {
        throw new Error('Failed to access Loans account');
    }
    const parentName = typeof parentRecord['name'] === 'string' ? parentRecord['name'] : LOAN_PARENT_ACCOUNT_NAME;

    // 1. Reuse existing sub-account (even if hidden)
    const existingSub = store.getAll(COLLECTIONS.accounts).find(acc =>
        acc['parentId'] === parentId
        && typeof acc['name'] === 'string'
        && acc['name'].trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (existingSub && typeof existingSub['id'] === 'string') {
        if (existingSub['hidden'] === true) {
            await store.put(COLLECTIONS.accounts, {
                ...existingSub,
                hidden: false,
                comment: existingSub['comment'] || LOAN_SUB_ACCOUNT_COMMENT
            });
        }
        return { accountId: existingSub['id'], parentName, personName: String(existingSub['name']) };
    }

    // 2. Safely upgrade SingleAccount parent to MultiSubAccounts
    if (Number(parentRecord['type']) === AccountType.SingleAccount.type) {
        const mainSubId = newRecordId();
        await store.put(COLLECTIONS.accounts, {
            id: mainSubId,
            name: LOAN_MAIN_SUB_ACCOUNT_NAME,
            parentId,
            category: parentRecord['category'],
            type: AccountType.SingleAccount.type,
            icon: parentRecord['icon'] ?? '',
            iconType: parentRecord['iconType'] ?? 0,
            color: parentRecord['color'] ?? 'ff9500',
            currency: parentRecord['currency'] ?? currency ?? 'BDT',
            balance: String(parentRecord['balance'] ?? '0'),
            balanceTime: Number(parentRecord['balanceTime'] ?? Math.floor(Date.now() / 1000)),
            comment: typeof parentRecord['comment'] === 'string' ? parentRecord['comment'] : '',
            displayOrder: 1,
            hidden: false
        });

        for (const tx of store.getAll(COLLECTIONS.transactions)) {
            const patch: JsonRecord = {};
            if (tx['sourceAccountId'] === parentId) {
                patch['sourceAccountId'] = mainSubId;
            }
            if (tx['destinationAccountId'] === parentId) {
                patch['destinationAccountId'] = mainSubId;
            }
            if (Object.keys(patch).length > 0) {
                await store.put(COLLECTIONS.transactions, { ...tx, ...patch });
            }
        }

        await store.put(COLLECTIONS.accounts, {
            ...parentRecord,
            type: AccountType.MultiSubAccounts.type,
            balance: '0'
        });
    }

    // 3. Create new person sub-account
    const siblingCount = store.getAll(COLLECTIONS.accounts).filter(acc => acc['parentId'] === parentId).length;
    const newSubId = newRecordId();
    await store.put(COLLECTIONS.accounts, {
        id: newSubId,
        name: cleanName,
        parentId,
        category: parentRecord['category'],
        type: AccountType.SingleAccount.type,
        icon: parentRecord['icon'] ?? '',
        iconType: parentRecord['iconType'] ?? 0,
        color: 'ff9500',
        currency: parentRecord['currency'] ?? currency ?? 'BDT',
        balance: '0',
        // 0, not creation time: the founding transaction (saved right
        // after this) carries an earlier timestamp and must be counted.
        balanceTime: 0,
        comment: LOAN_SUB_ACCOUNT_COMMENT,
        displayOrder: siblingCount + 1,
        hidden: false
    });

    return { accountId: newSubId, parentName, personName: cleanName };
}

/**
 * Hides a loan person sub-account automatically when its net balance reaches 0
 * so the Accounts list stays clean while preserving all transaction history.
 */
export async function hideLoanSubAccountIfSettled(accountId: string): Promise<boolean> {
    const store = getLocalStore();
    const record = store.get(COLLECTIONS.accounts, accountId);
    if (!record || record['comment'] !== LOAN_SUB_ACCOUNT_COMMENT) {
        return false;
    }

    // Canonical balance (opening balance included, ModifyBalance = set,
    // both legs of a self-transfer) — same definition as the UI balance.
    const netMinor = balanceAt(store, accountId, Number.MAX_SAFE_INTEGER);

    if (netMinor === 0) {
        await store.put(COLLECTIONS.accounts, { ...record, hidden: true });
        return true;
    }

    return false;
}
