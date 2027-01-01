import { ref, computed } from 'vue';
import { defineStore } from 'pinia';

import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import { newRecordId, type JsonRecord } from '@/lib/local/store.ts';
import { TransactionType } from '@/core/transaction.ts';

import {
    ME_PARTICIPANT_ID,
    type SplitDraft,
    SPLIT_SYSTEM_ACCOUNT_COMMENT,
    computeFriendBalances,
    friendToRecord,
    mergeFriendIntoExpenses,
    recordToFriend,
    recordToSettlement,
    recordToSharedExpense,
    settlementToRecord,
    sharedExpenseToRecord,
    checkSplitIntegrity,
    validateSharedExpense,
    type FriendRecord,
    type Settlement,
    type SplitIntegrityReport,
    type SettlementDirection,
    type SharedExpense
} from '@/lib/friends.ts';
import { groupToRecord, recordToGroup, type SplitGroup } from '@/lib/splitGroups.ts';
import { ensureSplitSystemAccount, createTransaction, deleteTransactionQuietly, createLinkedTransactions } from './friendTransactions.ts';

const FRIEND_AVATAR_COLORS = ['8bc34a', 'f44336', '2196f3', 'ff9800', '9c27b0', '009688', 'e91e63', '3f51b5'];

// Friends + shared expenses + settlements live in the local store collections
// (part of the snapshot, so offline + Drive sync + export include them).
// This personal build is local-first; server mode is not supported for splits.
export const useFriendsStore = defineStore('friend', () => {
    const friends = ref<FriendRecord[]>([]);
    const groups = ref<SplitGroup[]>([]);
    const sharedExpenses = ref<SharedExpense[]>([]);
    const settlements = ref<Settlement[]>([]);
    const loaded = ref<boolean>(false);
    const pendingSplitDraft = ref<SplitDraft | null>(null);

    function setPendingSplitDraft(draft: SplitDraft | null): void {
        pendingSplitDraft.value = draft;
    }

    function loadMyPaymentInfo(): string {
        try {
            const value = getLocalStore().getKv<unknown>('myPaymentInfo');
            return typeof value === 'string' ? value : '';
        } catch {
            return '';
        }
    }

    async function saveMyPaymentInfo(value: string): Promise<void> {
        await getLocalStore().setKv('myPaymentInfo', value.trim());
    }

    const friendBalances = computed<Record<string, number>>(() => computeFriendBalances(sharedExpenses.value, settlements.value));
    const totalReceivable = computed<number>(() => Object.values(friendBalances.value).filter(v => v > 0).reduce((s, v) => s + v, 0));
    const totalPayable = computed<number>(() => Math.abs(Object.values(friendBalances.value).filter(v => v < 0).reduce((s, v) => s + v, 0)));

    function loadFriendsData(): void {
        const store = getLocalStore();
        friends.value = store.getAll(COLLECTIONS.friends).map(recordToFriend).filter(f => f.id);
        groups.value = store.getAll(COLLECTIONS.splitGroups).map(recordToGroup).filter(g => g.id);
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

    // Edit = delete old linked transactions, book new ones, save. Any
    // failure restores the old expense with freshly recreated transactions.
    async function updateSharedExpense(updated: SharedExpense, currency: string): Promise<SharedExpense> {
        const error = validateSharedExpense(updated);
        if (error) {
            throw new Error(error);
        }
        const old = sharedExpenses.value.find(e => e.id === updated.id);
        if (!old) {
            throw new Error('Split bill not found');
        }

        const restoreOld = async (): Promise<void> => {
            const restoredIds = await createLinkedTransactions(old, currency).catch(() => []);
            await getLocalStore().put(COLLECTIONS.sharedExpenses, sharedExpenseToRecord({ ...old, linkedTransactionIds: restoredIds }));
            loadFriendsData();
        };

        for (const txId of old.linkedTransactionIds) {
            await deleteTransactionQuietly(txId);
        }

        let newLinkedIds: string[] = [];
        try {
            newLinkedIds = await createLinkedTransactions(updated, currency);
            await getLocalStore().put(COLLECTIONS.sharedExpenses, sharedExpenseToRecord({ ...updated, linkedTransactionIds: newLinkedIds }));
        } catch (saveError) {
            for (const txId of newLinkedIds) {
                await deleteTransactionQuietly(txId);
            }
            await restoreOld();
            throw saveError;
        }

        loadFriendsData();
        return { ...updated, linkedTransactionIds: newLinkedIds };
    }

    function getSplitSystemAccountRecord(): JsonRecord | null {
        return getLocalStore().getAll(COLLECTIONS.accounts).find(a => a['comment'] === SPLIT_SYSTEM_ACCOUNT_COMMENT) ?? null;
    }

    function computeSystemAccountBalanceMinor(): number | null {
        const store = getLocalStore();
        const systemAccount = getSplitSystemAccountRecord();
        if (!systemAccount || typeof systemAccount['id'] !== 'string') {
            return null;
        }
        const systemAccountId = systemAccount['id'];
        let balanceMinor = Number(systemAccount['balance'] ?? 0) || 0;
        for (const tx of store.getAll(COLLECTIONS.transactions)) {
            if (tx['destinationAccountId'] === systemAccountId) {
                balanceMinor += Number(tx['destinationAmount'] ?? 0) || 0;
            }
            if (tx['sourceAccountId'] === systemAccountId) {
                balanceMinor -= Number(tx['sourceAmount'] ?? 0) || 0;
            }
        }
        return balanceMinor;
    }

    function runIntegrityCheck(): SplitIntegrityReport {
        const transactions = getLocalStore().getAll(COLLECTIONS.transactions).map(tx => ({
            id: String(tx['id'] ?? ''),
            linkedSplitId: typeof tx['linkedSplitId'] === 'string' ? tx['linkedSplitId'] : undefined
        }));
        const balanceMinor = computeSystemAccountBalanceMinor();
        return checkSplitIntegrity({
            expenses: sharedExpenses.value,
            settlements: settlements.value,
            transactions,
            actualSystemBalanceMinor: balanceMinor ?? undefined
        });
    }

    // Repair: recreate missing linked transactions for broken expenses /
    // settlements, delete orphan split-owned transactions.
    async function repairIntegrity(currency: string): Promise<SplitIntegrityReport> {
        const store = getLocalStore();

        // Migration: stamp linkedSplitId on older linked transactions that
        // predate the marker, so they become locked like new ones.
        const ownerByTxId = new Map<string, string>();
        for (const expense of sharedExpenses.value) {
            for (const txId of expense.linkedTransactionIds) {
                ownerByTxId.set(txId, expense.id);
            }
        }
        for (const settlement of settlements.value) {
            if (settlement.linkedTransactionId) {
                ownerByTxId.set(settlement.linkedTransactionId, settlement.id);
            }
        }
        for (const tx of store.getAll(COLLECTIONS.transactions)) {
            const txId = String(tx['id'] ?? '');
            const ownerId = ownerByTxId.get(txId);
            if (ownerId && typeof tx['linkedSplitId'] !== 'string') {
                await store.put(COLLECTIONS.transactions, { ...tx, linkedSplitId: ownerId });
            }
        }

        const existingTxIds = new Set(store.getAll(COLLECTIONS.transactions).map(tx => String(tx['id'] ?? '')));

        for (const expense of sharedExpenses.value) {
            const hasMissing = expense.linkedTransactionIds.some(id => id && !existingTxIds.has(id));
            if (!hasMissing) {
                continue;
            }
            for (const txId of expense.linkedTransactionIds) {
                await deleteTransactionQuietly(txId);
            }
            const recreatedIds = await createLinkedTransactions(expense, currency).catch(() => [] as string[]);
            await store.put(COLLECTIONS.sharedExpenses, sharedExpenseToRecord({ ...expense, linkedTransactionIds: recreatedIds }));
        }

        for (const settlement of settlements.value) {
            if (!settlement.linkedTransactionId || existingTxIds.has(settlement.linkedTransactionId) || !settlement.accountId) {
                continue;
            }
            const systemAccountId = await ensureSplitSystemAccount(currency);
            const friendName = friends.value.find(f => f.id === settlement.friendId)?.name ?? 'Friend';
            const recreatedId = await createTransaction({
                type: TransactionType.Transfer,
                categoryId: '',
                sourceAccountId: settlement.direction === 'friend_paid_me' ? systemAccountId : settlement.accountId,
                destinationAccountId: settlement.direction === 'friend_paid_me' ? settlement.accountId : systemAccountId,
                amount: settlement.amount,
                time: settlement.time,
                comment: settlement.comment || `Settle with ${friendName}`,
                linkedSplitId: settlement.id
            }).catch(() => '');
            await store.put(COLLECTIONS.settlements, settlementToRecord({ ...settlement, linkedTransactionId: recreatedId }));
        }

        loadFriendsData();
        const refreshed = runIntegrityCheck();
        for (const orphanId of refreshed.orphanLinkedTransactionIds) {
            await deleteTransactionQuietly(orphanId);
        }
        loadFriendsData();
        return runIntegrityCheck();
    }

    // Merge duplicate friend (source) into target: expenses/settlements are
    // remapped, duplicate archived. No transactions need rewriting because
    // expense-level booking does not depend on which friend it was.
    async function mergeFriends(targetId: string, sourceId: string): Promise<void> {
        if (targetId === sourceId) {
            return;
        }
        const store = getLocalStore();
        const mergedExpenses = mergeFriendIntoExpenses(sharedExpenses.value, sourceId, targetId);
        for (let i = 0; i < mergedExpenses.length; i++) {
            const merged = mergedExpenses[i];
            const original = sharedExpenses.value[i];
            if (merged && original && merged !== original) {
                await store.put(COLLECTIONS.sharedExpenses, sharedExpenseToRecord(merged));
            }
        }
        for (const settlement of settlements.value) {
            if (settlement.friendId === sourceId) {
                await store.put(COLLECTIONS.settlements, settlementToRecord({ ...settlement, friendId: targetId }));
            }
        }
        const source = store.get(COLLECTIONS.friends, sourceId);
        if (source) {
            await store.put(COLLECTIONS.friends, { ...source, archived: true });
        }
        loadFriendsData();
    }

    async function deleteSharedExpense(expenseId: string): Promise<void> {
        const expense = sharedExpenses.value.find(e => e.id === expenseId);
        const store = getLocalStore();
        const txIds = new Set<string>(expense?.linkedTransactionIds ?? []);
        // Also clean up transactions carrying this split's marker but not
        // listed on the expense (would otherwise stay orphaned + locked).
        for (const tx of store.getAll(COLLECTIONS.transactions)) {
            if (tx['linkedSplitId'] === expenseId && typeof tx['id'] === 'string') {
                txIds.add(tx['id']);
            }
        }
        for (const txId of txIds) {
            await deleteTransactionQuietly(txId);
        }
        await store.remove(COLLECTIONS.sharedExpenses, expenseId);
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
        const settlementId = newRecordId();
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
                comment: input.comment || `Settle with ${friendName}`,
                linkedSplitId: settlementId
            });
        }
        const settlement: Settlement = { ...input, id: settlementId, linkedTransactionId };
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
        const store = getLocalStore();
        const txIds = new Set<string>();
        if (settlement?.linkedTransactionId) {
            txIds.add(settlement.linkedTransactionId);
        }
        for (const tx of store.getAll(COLLECTIONS.transactions)) {
            if (tx['linkedSplitId'] === settlementId && typeof tx['id'] === 'string') {
                txIds.add(tx['id']);
            }
        }
        for (const txId of txIds) {
            await deleteTransactionQuietly(txId);
        }
        await store.remove(COLLECTIONS.settlements, settlementId);
        loadFriendsData();
    }

    function getFriendName(participantId: string): string {
        if (participantId === ME_PARTICIPANT_ID) {
            return 'You';
        }
        return friends.value.find(f => f.id === participantId)?.name ?? 'Friend';
    }

    async function addGroup(input: { name: string, memberIds: string[], note?: string }): Promise<SplitGroup> {
        const name = input.name.trim();
        if (!name) {
            throw new Error('Group name is required');
        }
        const group: SplitGroup = {
            id: newRecordId(),
            name,
            memberIds: [...new Set(input.memberIds)],
            note: (input.note ?? '').trim()
        };
        await getLocalStore().put(COLLECTIONS.splitGroups, groupToRecord(group));
        loadFriendsData();
        return group;
    }

    async function deleteGroup(groupId: string): Promise<void> {
        await getLocalStore().remove(COLLECTIONS.splitGroups, groupId);
        loadFriendsData();
    }

    return {
        friends,
        groups,
        sharedExpenses,
        settlements,
        loaded,
        pendingSplitDraft,
        setPendingSplitDraft,
        loadMyPaymentInfo,
        saveMyPaymentInfo,
        friendBalances,
        totalReceivable,
        totalPayable,
        loadFriendsData,
        addFriend,
        updateFriend,
        archiveOrDeleteFriend,
        addGroup,
        deleteGroup,
        addSharedExpense,
        updateSharedExpense,
        mergeFriends,
        runIntegrityCheck,
        repairIntegrity,
        deleteSharedExpense,
        addSettlement,
        deleteSettlement,
        getFriendName
    };
});
