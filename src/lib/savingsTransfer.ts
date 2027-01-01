import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import { newRecordId, type JsonRecord } from '@/lib/local/store.ts';
import { AccountType } from '@/core/account.ts';
import { balanceAt } from '@/lib/local/adapterOutputs.ts';
import { SAVINGS_SUB_ACCOUNT_COMMENT } from '@/lib/local/adapterHelpers.ts';

export { SAVINGS_SUB_ACCOUNT_COMMENT };

export const SAVINGS_GROUP_NAME = 'Savings';
export const SAVINGS_WITHDRAW_CATEGORY_NAME = 'Withdraw Savings';
export const SAVINGS_MAIN_SUB_ACCOUNT_NAME = 'Main';

export function isSavingsGroupName(name?: string | null): boolean {
    return (name ?? '').trim().toLowerCase() === SAVINGS_GROUP_NAME.toLowerCase();
}

export function isSavingsWithdrawName(name?: string | null): boolean {
    return (name ?? '').trim().toLowerCase() === SAVINGS_WITHDRAW_CATEGORY_NAME.toLowerCase();
}

export function isSavingsDepositCategoryNames(parentName?: string | null, subName?: string | null): boolean {
    if (!isSavingsGroupName(parentName)) {
        return false;
    }
    const cleanSub = (subName ?? '').trim();
    if (!cleanSub || isSavingsWithdrawName(cleanSub)) {
        return false;
    }
    return true;
}

export function isSavingsWithdrawCategoryNames(parentName?: string | null, subName?: string | null): boolean {
    return isSavingsGroupName(parentName) && isSavingsWithdrawName(subName);
}

/**
 * Ensures a savings sub-account with `subAccountName` exists under the target
 * bank/wallet account (`destAccountId`).
 *
 * - If `destAccountId` is already a sub-account of a parent, resolves to that parent.
 * - If the target parent is currently a SingleAccount, safely upgrades it to
 *   MultiSubAccounts by moving its existing balance & transaction references into
 *   a `Main` sub-account (zero balance/history loss).
 * - If a matching savings sub-account already exists (even if hidden), un-hides
 *   and returns its ID.
 * - Otherwise creates a new sub-account named `subAccountName` and returns its ID.
 */
export async function ensureSavingsSubAccount(
    destAccountId: string,
    subAccountName: string
): Promise<{ accountId: string; parentName: string; created: boolean }> {
    const store = getLocalStore();
    const target = store.get(COLLECTIONS.accounts, destAccountId);
    const parentId = target
        ? (typeof target['parentId'] === 'string' && target['parentId'] !== '0' ? target['parentId'] : String(target['id']))
        : destAccountId;
    // Serialise per parent so two concurrent calls cannot both upgrade a
    // SingleAccount (duplicate Main sub-account / duplicated balance).
    return store.withLock(`subupgrade:${parentId}`, () => ensureSavingsSubAccountUnlocked(destAccountId, subAccountName));
}

async function ensureSavingsSubAccountUnlocked(
    destAccountId: string,
    subAccountName: string
): Promise<{ accountId: string; parentName: string; created: boolean }> {
    const store = getLocalStore();
    const cleanName = subAccountName.trim();
    const targetRecord = store.get(COLLECTIONS.accounts, destAccountId);

    if (!targetRecord || !cleanName) {
        return { accountId: destAccountId, parentName: '', created: false };
    }

    // Resolve to parent account if user picked an existing sub-account
    const targetParentId = typeof targetRecord['parentId'] === 'string' && targetRecord['parentId'] !== '0'
        ? targetRecord['parentId']
        : String(targetRecord['id']);
    const parentRecord = store.get(COLLECTIONS.accounts, targetParentId);
    if (!parentRecord) {
        return { accountId: destAccountId, parentName: '', created: false };
    }

    const parentId = String(parentRecord['id']);
    const parentName = typeof parentRecord['name'] === 'string' ? parentRecord['name'] : '';

    // 1. Check if matching sub-account already exists under this parent
    const allAccounts = store.getAll(COLLECTIONS.accounts);
    const existingSub = allAccounts.find(acc =>
        acc['parentId'] === parentId
        && typeof acc['name'] === 'string'
        && acc['name'].trim().toLowerCase() === cleanName.toLowerCase()
    );

    if (existingSub && typeof existingSub['id'] === 'string') {
        if (existingSub['hidden'] === true) {
            await store.put(COLLECTIONS.accounts, {
                ...existingSub,
                hidden: false,
                comment: existingSub['comment'] || SAVINGS_SUB_ACCOUNT_COMMENT
            });
        }
        return { accountId: existingSub['id'], parentName, created: false };
    }

    // 2. If parent is still a SingleAccount, safely convert to MultiSubAccounts
    const isSingle = Number(parentRecord['type']) === AccountType.SingleAccount.type;
    if (isSingle) {
        const now = Math.floor(Date.now() / 1000);
        const mainSubId = newRecordId();
        const mainSubRecord: JsonRecord = {
            id: mainSubId,
            name: SAVINGS_MAIN_SUB_ACCOUNT_NAME,
            parentId,
            category: parentRecord['category'],
            type: AccountType.SingleAccount.type,
            icon: parentRecord['icon'] ?? '',
            iconType: parentRecord['iconType'] ?? 0,
            color: parentRecord['color'] ?? '',
            currency: parentRecord['currency'] ?? 'BDT',
            balance: String(parentRecord['balance'] ?? '0'),
            balanceTime: Number(parentRecord['balanceTime'] ?? now),
            comment: typeof parentRecord['comment'] === 'string' ? parentRecord['comment'] : '',
            displayOrder: 1,
            hidden: false
        };

        await store.put(COLLECTIONS.accounts, mainSubRecord);

        // Re-point existing transactions from parent -> Main sub-account
        const allTxs = store.getAll(COLLECTIONS.transactions);
        for (const tx of allTxs) {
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

        // Convert parent to MultiSubAccounts container
        await store.put(COLLECTIONS.accounts, {
            ...parentRecord,
            type: AccountType.MultiSubAccounts.type,
            balance: '0'
        });
    }

    // 3. Create the new savings sub-account
    const siblingCount = store.getAll(COLLECTIONS.accounts).filter(acc => acc['parentId'] === parentId).length;
    const newSubId = newRecordId();
    const newSubRecord: JsonRecord = {
        id: newSubId,
        name: cleanName,
        parentId,
        category: parentRecord['category'],
        type: AccountType.SingleAccount.type,
        icon: parentRecord['icon'] ?? '',
        iconType: parentRecord['iconType'] ?? 0,
        color: '34c759',
        currency: parentRecord['currency'] ?? 'BDT',
        balance: '0',
        // 0, not creation time: the founding transaction (saved right
        // after this) carries an earlier timestamp and must be counted.
        balanceTime: 0,
        comment: SAVINGS_SUB_ACCOUNT_COMMENT,
        displayOrder: siblingCount + 1,
        hidden: false
    };

    await store.put(COLLECTIONS.accounts, newSubRecord);
    return { accountId: newSubId, parentName, created: true };
}

export function getSubAccountNetMinor(accountId: string): number {
    // Use the canonical balance computation (stored opening balance +
    // transactions, ModifyBalance sets rather than adds, both legs of a
    // self-transfer) so this never diverges from the displayed balance.
    return balanceAt(getLocalStore(), accountId, Number.MAX_SAFE_INTEGER);
}

/**
 * After a Savings Withdrawal transfer completes, hides the savings sub-account
 * automatically if its balance has reached 0 so the Accounts list stays clean
 * while keeping all past transaction history intact.
 */
export async function hideSavingsSubAccountIfEmpty(accountId: string): Promise<boolean> {
    const store = getLocalStore();
    const record = store.get(COLLECTIONS.accounts, accountId);
    if (!record || record['comment'] !== SAVINGS_SUB_ACCOUNT_COMMENT) {
        return false;
    }

    const netMinor = getSubAccountNetMinor(accountId);
    if (netMinor <= 0) {
        await store.put(COLLECTIONS.accounts, {
            ...record,
            hidden: true
        });
        return true;
    }

    return false;
}

/**
 * Re-syncs hidden state for any auto-managed savings or loan sub-accounts
 * (e.g. after deleting a full withdrawal/repayment transaction).
 */
export async function syncManagedSubAccountVisibility(accountIds: readonly (string | undefined)[]): Promise<boolean> {
    const store = getLocalStore();
    let changed = false;
    const seen = new Set<string>();

    for (const id of accountIds) {
        if (!id || seen.has(id)) {
            continue;
        }
        seen.add(id);
        const record = store.get(COLLECTIONS.accounts, id);
        if (!record) {
            continue;
        }
        const comment = record['comment'];
        const isSavingsSub = comment === SAVINGS_SUB_ACCOUNT_COMMENT;
        const isLoanSub = comment === 'takagelo-loan-sub';
        if (!isSavingsSub && !isLoanSub) {
            continue;
        }
        const netMinor = getSubAccountNetMinor(id);
        const shouldHide = isSavingsSub ? netMinor <= 0 : netMinor === 0;
        if (record['hidden'] !== shouldHide) {
            await store.put(COLLECTIONS.accounts, { ...record, hidden: shouldHide });
            changed = true;
        }
    }
    return changed;
}
