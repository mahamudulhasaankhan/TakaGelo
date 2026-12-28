import type { JsonRecord } from './local/store.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

// Friend / split-bill ledger (local-mode only).
//
// The ledger in `sharedExpenses` + `settlements` is the source of truth for
// per-friend balances. Balances are always computed from the records (never
// stored), so an edit/delete can never leave a stale balance behind.

export const ME_PARTICIPANT_ID = 'me';

// Marker comment on the auto-created system account that mirrors the net
// split position in wallet balances (single account, may go negative when
// the user owes friends overall).
export const SPLIT_SYSTEM_ACCOUNT_NAME = 'Friend Split';
export const SPLIT_SYSTEM_ACCOUNT_COMMENT = 'takagelo-split-system';

export interface FriendRecord {
    id: string;
    name: string;
    phone: string;
    note: string;
    color: string;
    archived: boolean;
}

export interface SplitParticipant {
    participantId: string; // ME_PARTICIPANT_ID or a friend id
    shareAmount: number;
    paidAmount: number;
}

export interface SharedExpense {
    id: string;
    title: string;
    totalAmount: number;
    categoryId: string;
    // Wallet the user paid from (only set when the user paid).
    paidByMeAccountId: string;
    time: number; // unix seconds
    comment: string;
    participants: SplitParticipant[];
    linkedTransactionIds: string[];
}

export type SettlementDirection = 'friend_paid_me' | 'i_paid_friend';

export interface Settlement {
    id: string;
    friendId: string;
    amount: number;
    direction: SettlementDirection;
    // Wallet money moved through (optional: cash settled without an account).
    accountId: string;
    time: number; // unix seconds
    comment: string;
    linkedTransactionId: string;
}

const EPSILON = 0.005;

export function roundMoney(amount: number): number {
    return Math.round((amount + Number.EPSILON) * 100) / 100;
}

// Split ledger amounts are major units (e.g. 500, 333.33), but the rest of
// TakaGelo (transactions API, account balances, amount formatting) works in
// minor units (amount * AMOUNT_FACTOR). Convert only at those boundaries.
export function toMinorUnits(amount: number): number {
    return Math.round(amount * AMOUNT_FACTOR);
}

// Equal shares rounded to cents; the last participant absorbs the remainder
// so the shares always sum exactly to the total.
export function equalShares(totalAmount: number, count: number): number[] {
    if (count < 1) {
        return [];
    }
    const total = roundMoney(totalAmount);
    const base = roundMoney(total / count);
    const shares = Array.from({ length: count }, () => base);
    shares[count - 1] = roundMoney(total - base * (count - 1));
    return shares;
}

export function validateSharedExpense(expense: Omit<SharedExpense, 'id' | 'linkedTransactionIds'>): string | undefined {
    if (!(expense.totalAmount > 0)) {
        return 'Total amount must be greater than 0';
    }
    if (expense.participants.length < 2) {
        return 'Select at least one friend';
    }
    if (!expense.participants.some(p => p.participantId === ME_PARTICIPANT_ID)) {
        return 'You must be included in the split';
    }
    const shareSum = roundMoney(expense.participants.reduce((sum, p) => sum + p.shareAmount, 0));
    if (Math.abs(shareSum - expense.totalAmount) > EPSILON) {
        return 'Shares must add up to the total amount';
    }
    const paidSum = roundMoney(expense.participants.reduce((sum, p) => sum + p.paidAmount, 0));
    if (Math.abs(paidSum - expense.totalAmount) > EPSILON) {
        return 'Paid amounts must add up to the total amount';
    }
    if (expense.participants.some(p => p.shareAmount < 0 || p.paidAmount < 0)) {
        return 'Amounts cannot be negative';
    }
    return undefined;
}

// Net balance per friend from the user's point of view:
//   positive => the friend owes the user ("pabo")
//   negative => the user owes the friend ("dibo")
export function computeFriendBalances(
    expenses: SharedExpense[],
    settlements: Settlement[]
): Record<string, number> {
    const balances: Record<string, number> = {};

    const add = (friendId: string, delta: number): void => {
        if (friendId === ME_PARTICIPANT_ID) {
            return;
        }
        balances[friendId] = roundMoney((balances[friendId] ?? 0) + delta);
    };

    for (const expense of expenses) {
        for (const participant of expense.participants) {
            add(participant.participantId, participant.shareAmount - participant.paidAmount);
        }
    }

    for (const settlement of settlements) {
        // friend_paid_me reduces what they owe; i_paid_friend reduces what I owe.
        add(settlement.friendId, settlement.direction === 'friend_paid_me' ? -settlement.amount : settlement.amount);
    }

    return balances;
}

export function getMyShare(expense: SharedExpense): number {
    return expense.participants.find(p => p.participantId === ME_PARTICIPANT_ID)?.shareAmount ?? 0;
}

export function getMyPaid(expense: SharedExpense): number {
    return expense.participants.find(p => p.participantId === ME_PARTICIPANT_ID)?.paidAmount ?? 0;
}

// ---------- JsonRecord converters (LocalStore collections) ----------

function str(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

function num(value: unknown, fallback = 0): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function friendToRecord(friend: FriendRecord): JsonRecord {
    return { ...friend };
}

export function recordToFriend(record: JsonRecord): FriendRecord {
    return {
        id: str(record['id']),
        name: str(record['name']),
        phone: str(record['phone']),
        note: str(record['note']),
        color: str(record['color']),
        archived: record['archived'] === true
    };
}

export function sharedExpenseToRecord(expense: SharedExpense): JsonRecord {
    return {
        ...expense,
        participants: expense.participants.map(p => ({ ...p }))
    };
}

export function recordToSharedExpense(record: JsonRecord): SharedExpense {
    const rawParticipants = Array.isArray(record['participants']) ? record['participants'] as JsonRecord[] : [];
    return {
        id: str(record['id']),
        title: str(record['title']),
        totalAmount: num(record['totalAmount']),
        categoryId: str(record['categoryId']),
        paidByMeAccountId: str(record['paidByMeAccountId']),
        time: num(record['time']),
        comment: str(record['comment']),
        participants: rawParticipants.map(p => ({
            participantId: str(p['participantId']),
            shareAmount: num(p['shareAmount']),
            paidAmount: num(p['paidAmount'])
        })),
        linkedTransactionIds: Array.isArray(record['linkedTransactionIds'])
            ? (record['linkedTransactionIds'] as unknown[]).filter((v): v is string => typeof v === 'string')
            : []
    };
}

export function settlementToRecord(settlement: Settlement): JsonRecord {
    return { ...settlement };
}

export function recordToSettlement(record: JsonRecord): Settlement {
    return {
        id: str(record['id']),
        friendId: str(record['friendId']),
        amount: num(record['amount']),
        direction: record['direction'] === 'i_paid_friend' ? 'i_paid_friend' : 'friend_paid_me',
        accountId: str(record['accountId']),
        time: num(record['time']),
        comment: str(record['comment']),
        linkedTransactionId: str(record['linkedTransactionId'])
    };
}
