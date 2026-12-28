import { ref, computed } from 'vue';
import { defineStore } from 'pinia';

import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import { newRecordId, type JsonRecord } from '@/lib/local/store.ts';
import services from '@/lib/services.ts';
import { getTimezoneOffsetMinutes } from '@/lib/datetime.ts';
import { TransactionType } from '@/core/transaction.ts';
import { AccountCategory } from '@/core/account.ts';

import {
    ME_PARTICIPANT_ID,
    SPLIT_SYSTEM_ACCOUNT_COMMENT,
    SPLIT_SYSTEM_ACCOUNT_NAME,
    computeFriendBalances,
    friendToRecord,
    getMyPaid,
    getMyShare,
    recordToFriend,
    recordToSettlement,
    recordToSharedExpense,
    settlementToRecord,
    sharedExpenseToRecord,
    toMinorUnits,
    validateSharedExpense,
    type FriendRecord,
    type Settlement,
    type SettlementDirection,
    type SharedExpense
} from '@/lib/friends.ts';
import logger from '@/lib/logger.ts';

const FRIEND_AVATAR_COLORS = ['8bc34a', 'f44336', '2196f3', 'ff9800', '9c27b0', '009688', 'e91e63', '3f51b5'];

// Friends + shared expenses + settlements live in the local store collections
// (part of the snapshot, so offline + Drive sync + export include them).
// This personal build is local-first; server mode is not supported for splits.
export const useFriendsStore = defineStore('friend', () => {
    const friends = ref<FriendRecord[]>([]);
    const sharedExpenses = ref<SharedExpense[]>([]);
    const settlements = ref<Settlement[]>([]);
    const loaded = ref<boolean>(false);

    const friendBalances = computed<Record<string, number>>(() => computeFriendBalances(sharedExpenses.value, settlements.value));
    const totalReceivable = computed<number>(() => Object.values(friendBalances.value).filter(v => v > 0).reduce((s, v) => s + v, 0));
    const totalPayable = computed<number>(() => Math.abs(Object.values(friendBalances.value).filter(v => v < 0).reduce((s, v) => s + v, 0)));

    function loadFriendsData(): void {
        const store = getLocalStore();
        friends.value = store.getAll(COLLECTIONS.friends).map(recordToFriend).filter(f => f.id);
        sharedExpenses.value = store.getAll(COLLECTIONS.sharedExpenses).map(recordToSharedExpense).filter(e => e.id)
            .sort((a, b) => b.time - a.time);
        settlements.value = store.getAll(COLLECTIONS.settlements).map(recordToSettlement).filter(s => s.id)
            .sort((a, b) => b.time - a.time);
        loaded.value = true;
    }

    async function addFriend(input: { name: string, phone?: string, note?: string }): Promise<FriendRecord> {
        const name = input.name.trim();
        if (!name) {
            throw new Error('Friend name is required');
        }
        const friend: FriendRecord = {
            id: newRecordId(),
            name,
            phone: (input.phone ?? '').trim(),
            note: (input.note ?? '').trim(),
            color: FRIEND_AVATAR_COLORS[friends.value.length % FRIEND_AVATAR_COLORS.length] ?? '8bc34a',
            archived: false
        };
        await getLocalStore().put(COLLECTIONS.friends, friendToRecord(friend));
        loadFriendsData();
        return friend;
    }

    async function updateFriend(friend: FriendRecord): Promise<void> {
        await getLocalStore().put(COLLECTIONS.friends, friendToRecord({ ...friend, name: friend.name.trim() }));
        loadFriendsData();
    }

    // Friends with history are archived (hidden), never hard-deleted, so old
    // split records keep referencing a valid participant.
    async function archiveOrDeleteFriend(friendId: string): Promise<void> {
        const hasHistory = sharedExpenses.value.some(e => e.participants.some(p => p.participantId === friendId))
            || settlements.value.some(s => s.friendId === friendId);
        const store = getLocalStore();
        if (hasHistory) {
            const existing = store.get(COLLECTIONS.friends, friendId);
            if (existing) {
                await store.put(COLLECTIONS.friends, { ...existing, archived: true });
            }
        } else {
            await store.remove(COLLECTIONS.friends, friendId);
        }
        loadFriendsData();
    }

    async function ensureSplitSystemAccount(currency: string): Promise<string> {
        const store = getLocalStore();
        const existing = store.getAll(COLLECTIONS.accounts).find(a => a['comment'] === SPLIT_SYSTEM_ACCOUNT_COMMENT);
        if (existing && typeof existing['id'] === 'string') {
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
            hidden: false
        };
        const stored = await store.put(COLLECTIONS.accounts, record);
        return String(stored['id']);
    }

    async function createTransaction(input: {
        type: number,
        categoryId: string,
        sourceAccountId: string,
        destinationAccountId: string,
        amount: number,
        time: number,
        comment: string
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
            tagIds: [],
            pictureIds: [],
            comment: input.comment,
            clientSessionId: `friend-split-${newRecordId()}`
        });
        const result = response.data?.result as { id?: string } | undefined;
        return result?.id ?? '';
    }

    async function deleteTransactionQuietly(id: string): Promise<void> {
        if (!id) {
            return;
        }
        try {
            await services.deleteTransaction({ id });
        } catch (error) {
            logger.warn(`failed to delete linked transaction ${id}: ${String(error)}`);
        }
    }

    // Booking rules (single system account mirrors the net split position):
    // - wallet pays my share portion      -> Expense from wallet (stats = my share)
    // - wallet pays more than my share    -> Transfer wallet -> system account
    // - a friend effectively paid my share-> Expense from system account
    //   (its balance drops, possibly negative = I owe friends overall)
    async function createLinkedTransactions(expense: SharedExpense, currency: string): Promise<string[]> {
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
            if (!expense.paidByMeAccountId) {
                throw new Error('Paid-from account is required when you paid');
            }
            if (walletExpenseAmount > 0) {
                linkedIds.push(await createTransaction({
                    type: TransactionType.Expense, categoryId: expense.categoryId,
                    sourceAccountId: expense.paidByMeAccountId, destinationAccountId: '0',
                    amount: walletExpenseAmount, time: expense.time, comment
                }));
            }
            const excess = myPaid - walletExpenseAmount;
            if (excess > 0) {
                linkedIds.push(await createTransaction({
                    type: TransactionType.Transfer, categoryId: '',
                    sourceAccountId: expense.paidByMeAccountId, destinationAccountId: systemAccountId,
                    amount: excess, time: expense.time, comment
                }));
            }
        }

        const systemExpenseAmount = myShare - walletExpenseAmount;
        if (systemExpenseAmount > 0) {
            linkedIds.push(await createTransaction({
                type: TransactionType.Expense, categoryId: expense.categoryId,
                sourceAccountId: systemAccountId, destinationAccountId: '0',
                amount: systemExpenseAmount, time: expense.time, comment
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

    async function addSharedExpense(input: Omit<SharedExpense, 'id' | 'linkedTransactionIds'>, currency: string): Promise<SharedExpense> {
        const error = validateSharedExpense(input);
        if (error) {
            throw new Error(error);
        }
        const expense: SharedExpense = { ...input, id: newRecordId(), linkedTransactionIds: [] };
        expense.linkedTransactionIds = await createLinkedTransactions(expense, currency);
        try {
            await getLocalStore().put(COLLECTIONS.sharedExpenses, sharedExpenseToRecord(expense));
        } catch (putError) {
            for (const txId of expense.linkedTransactionIds) {
                await deleteTransactionQuietly(txId);
            }
            throw putError;
        }
        loadFriendsData();
        return expense;
    }

    async function deleteSharedExpense(expenseId: string): Promise<void> {
        const expense = sharedExpenses.value.find(e => e.id === expenseId);
        if (expense) {
            for (const txId of expense.linkedTransactionIds) {
                await deleteTransactionQuietly(txId);
            }
        }
        await getLocalStore().remove(COLLECTIONS.sharedExpenses, expenseId);
        loadFriendsData();
    }

    async function addSettlement(input: {
        friendId: string,
        amount: number,
        direction: SettlementDirection,
        accountId: string,
        time: number,
        comment: string
    }, currency: string): Promise<Settlement> {
        if (!(input.amount > 0)) {
            throw new Error('Amount must be greater than 0');
        }
        let linkedTransactionId = '';
        if (input.accountId) {
            const systemAccountId = await ensureSplitSystemAccount(currency);
            const friendName = friends.value.find(f => f.id === input.friendId)?.name ?? 'Friend';
            linkedTransactionId = await createTransaction({
                type: TransactionType.Transfer,
                categoryId: '',
                sourceAccountId: input.direction === 'friend_paid_me' ? systemAccountId : input.accountId,
                destinationAccountId: input.direction === 'friend_paid_me' ? input.accountId : systemAccountId,
                amount: input.amount,
                time: input.time,
                comment: input.comment || `Settle with ${friendName}`
            });
        }
        const settlement: Settlement = { ...input, id: newRecordId(), linkedTransactionId };
        try {
            await getLocalStore().put(COLLECTIONS.settlements, settlementToRecord(settlement));
        } catch (putError) {
            await deleteTransactionQuietly(linkedTransactionId);
            throw putError;
        }
        loadFriendsData();
        return settlement;
    }

    async function deleteSettlement(settlementId: string): Promise<void> {
        const settlement = settlements.value.find(s => s.id === settlementId);
        if (settlement) {
            await deleteTransactionQuietly(settlement.linkedTransactionId);
        }
        await getLocalStore().remove(COLLECTIONS.settlements, settlementId);
        loadFriendsData();
    }

    function getFriendName(participantId: string): string {
        if (participantId === ME_PARTICIPANT_ID) {
            return 'You';
        }
        return friends.value.find(f => f.id === participantId)?.name ?? 'Friend';
    }

    return {
        friends,
        sharedExpenses,
        settlements,
        loaded,
        friendBalances,
        totalReceivable,
        totalPayable,
        loadFriendsData,
        addFriend,
        updateFriend,
        archiveOrDeleteFriend,
        addSharedExpense,
        deleteSharedExpense,
        addSettlement,
        deleteSettlement,
        getFriendName
    };
});
