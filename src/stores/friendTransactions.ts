import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import { newRecordId, type JsonRecord } from '@/lib/local/store.ts';
import services from '@/lib/services.ts';
import { getTimezoneOffsetMinutes } from '@/lib/datetime.ts';
import { TransactionType } from '@/core/transaction.ts';
import { AccountCategory } from '@/core/account.ts';
import { SPLIT_SYSTEM_ACCOUNT_COMMENT, SPLIT_SYSTEM_ACCOUNT_NAME, getMyPaid, getMyPayments, getMyShare, roundMoney, toMinorUnits, type SharedExpense } from '@/lib/friends.ts';
import logger from '@/lib/logger.ts';

export async function ensureSplitSystemAccount(currency: string): Promise<string> {
    const store = getLocalStore();
    const existing = store.getAll(COLLECTIONS.accounts).find(a => a['comment'] === SPLIT_SYSTEM_ACCOUNT_COMMENT);
    if (existing && typeof existing['id'] === 'string') {
        const patch: JsonRecord = {};
        if (existing['hidden'] !== true) {
            patch['hidden'] = true;
        }
        if (existing['name'] !== SPLIT_SYSTEM_ACCOUNT_NAME) {
            patch['name'] = SPLIT_SYSTEM_ACCOUNT_NAME;
        }
        if (Object.keys(patch).length > 0) {
            await store.put(COLLECTIONS.accounts, { ...existing, ...patch });
        }
        return existing['id'];
    }
    const record: JsonRecord = {
        id: newRecordId(),
        name: SPLIT_SYSTEM_ACCOUNT_NAME,
        parentId: '0',
        category: AccountCategory.Receivables.type,
        type: 1,
        icon: '',
        iconType: 0,
        color: '',
        currency: currency || 'BDT',
        balance: '0',
        balanceTime: Math.floor(Date.now() / 1000),
        comment: SPLIT_SYSTEM_ACCOUNT_COMMENT,
        displayOrder: 9999,
        hidden: true
    };
    const stored = await store.put(COLLECTIONS.accounts, record);
    return String(stored['id']);
}

export async function createTransaction(input: {
    type: number,
    categoryId: string,
    sourceAccountId: string,
    destinationAccountId: string,
    amount: number,
    time: number,
    comment: string,
    linkedSplitId: string,
    tagIds?: string[]
}): Promise<string> {
    const response = await services.addTransaction({
        type: input.type,
        categoryId: input.categoryId,
        time: input.time,
        utcOffset: getTimezoneOffsetMinutes(input.time),
        sourceAccountId: input.sourceAccountId,
        destinationAccountId: input.destinationAccountId,
        sourceAmount: toMinorUnits(input.amount),
        destinationAmount: input.type === TransactionType.Transfer ? toMinorUnits(input.amount) : 0,
        hideAmount: false,
        tagIds: input.tagIds ?? [],
        pictureIds: [],
        comment: input.comment,
        // Extra field persisted by the local adapter record: marks the
        // transaction as owned by the split ledger (edit/delete locked
        // in the normal transaction UI).
        linkedSplitId: input.linkedSplitId,
        clientSessionId: `friend-split-${newRecordId()}`
    } as Parameters<typeof services.addTransaction>[0]);
    const result = response.data?.result as { id?: string } | undefined;
    return result?.id ?? '';
}

export async function deleteTransactionQuietly(id: string): Promise<void> {
    if (!id) {
        return;
    }
    try {
        await services.deleteTransaction({ id, fromFriendSplit: true } as Parameters<typeof services.deleteTransaction>[0]);
    } catch (error) {
        logger.warn(`failed to delete linked transaction ${id}: ${String(error)}`);
    }
}

// Booking rules (single system account mirrors the net split position):
// - wallet pays my share portion      -> Expense from wallet (stats = my share)
// - wallet pays more than my share    -> Transfer wallet -> system account
// - a friend effectively paid my share-> Expense from system account
//   (its balance drops, possibly negative = I owe friends overall)
export async function createLinkedTransactions(expense: SharedExpense, currency: string): Promise<string[]> {
    const linkedIds: string[] = [];
    const myShare = getMyShare(expense);
    const myPaid = getMyPaid(expense);
    const comment = expense.title ? `Split: ${expense.title}` : 'Split expense';

    if (myShare <= 0 && myPaid <= 0) {
        return linkedIds;
    }

    try {
        const systemAccountId = await ensureSplitSystemAccount(currency);
        const walletExpenseAmount = Math.min(myPaid, myShare);

        if (myPaid > 0) {
            const myPayments = getMyPayments(expense);
            if (myPayments.length < 1) {
                throw new Error('Paid-from account is required when you paid');
            }
            let walletExpenseRemaining = walletExpenseAmount;
            for (const payment of myPayments) {
                const expenseAmount = Math.min(payment.amount, walletExpenseRemaining);
                walletExpenseRemaining = roundMoney(walletExpenseRemaining - expenseAmount);
                if (expenseAmount > 0) {
                    linkedIds.push(await createTransaction({
                        type: TransactionType.Expense, categoryId: expense.categoryId,
                        sourceAccountId: payment.accountId, destinationAccountId: '0',
                        amount: expenseAmount, time: expense.time, comment, linkedSplitId: expense.id, tagIds: expense.tagIds
                    }));
                }
                const excess = roundMoney(payment.amount - expenseAmount);
                if (excess > 0) {
                    linkedIds.push(await createTransaction({
                        type: TransactionType.Transfer, categoryId: '',
                        sourceAccountId: payment.accountId, destinationAccountId: systemAccountId,
                        amount: excess, time: expense.time, comment, linkedSplitId: expense.id
                    }));
                }
            }
        }

        const systemExpenseAmount = myShare - walletExpenseAmount;
        if (systemExpenseAmount > 0) {
            linkedIds.push(await createTransaction({
                type: TransactionType.Expense, categoryId: expense.categoryId,
                sourceAccountId: systemAccountId, destinationAccountId: '0',
                amount: systemExpenseAmount, time: expense.time, comment, linkedSplitId: expense.id, tagIds: expense.tagIds
            }));
        }

        return linkedIds.filter(id => !!id);
    } catch (error) {
        // Partial failure: roll back any linked transactions already created.
        for (const txId of linkedIds) {
            await deleteTransactionQuietly(txId);
        }
        throw error;
    }
}

