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
export const SPLIT_SYSTEM_ACCOUNT_NAME = 'Split Expense';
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

export interface MyPayment {
    accountId: string;
    amount: number;
}

export interface SharedExpense {
    id: string;
    title: string;
    totalAmount: number;
    categoryId: string;
    // First wallet the user paid from (kept for backward compatibility;
    // prefer myPayments when the user paid from multiple accounts).
    paidByMeAccountId: string;
    // How the user's own paid amount was split across accounts.
    myPayments: MyPayment[];
    time: number; // unix seconds
    comment: string;
    tagIds: string[];
    groupId?: string;
    participants: SplitParticipant[];
    linkedTransactionIds: string[];
}

export type SettlementDirection = 'friend_paid_me' | 'i_paid_friend';

// One-time draft handed from the normal Add Expense page to SplitAddPage
// (amounts are minor units, as in transactions).
export interface SplitDraft {
    totalAmountMinor: number;
    categoryId: string;
    accountId: string;
    time: number;
    tagIds: string[];
    comment: string;
    friendIds?: string[];
    payerId?: string;
}

export interface SplitPreviewFriendDelta {
    participantId: string;
    // Positive: user will receive; negative: user will pay.
    delta: number;
}

export interface SplitPreview {
    myShare: number;
    myPaid: number;
    // Total money leaving each of the user's accounts.
    walletDeductions: MyPayment[];
    friendDeltas: SplitPreviewFriendDelta[];
}

export function buildSplitPreview(
    participants: SplitParticipant[],
    myPayments: MyPayment[]
): SplitPreview {
    const mine = participants.find(p => p.participantId === ME_PARTICIPANT_ID);
    return {
        myShare: mine?.shareAmount ?? 0,
        myPaid: mine?.paidAmount ?? 0,
        walletDeductions: myPayments.filter(p => p.accountId && p.amount > 0),
        friendDeltas: participants
            .filter(p => p.participantId !== ME_PARTICIPANT_ID)
            .map(p => ({ participantId: p.participantId, delta: roundMoney(p.shareAmount - p.paidAmount) }))
    };
}

// Reminder text shared/copied from a friend's detail page. The caller
// builds the first line (localized wording + currency formatting).
export function buildSplitReminderMessage(input: {
    firstLine: string,
    expenseTitles: string[],
    paymentInfo: string
}): string {
    const lines: string[] = [input.firstLine];
    const titles = input.expenseTitles.filter(t => t.trim()).slice(0, 5);
    if (titles.length > 0) {
        lines.push(titles.join(', '));
    }
    if (input.paymentInfo.trim()) {
        lines.push(input.paymentInfo.trim());
    }
    return lines.join('\n');
}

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
    if (!Number.isFinite(amount)) {
        return 0;
    }
    // Half-up to cents via decimal string, so binary float noise
    // (2.675 stored as 2.67499999…) does not mis-round to 2.67 and
    // negatives round symmetrically (-2.675 -> -2.68).
    const sign = amount < 0 ? -1 : 1;
    const parts = Math.abs(amount).toFixed(10).split('.');
    const intPart = parts[0] ?? '0';
    const fracPart = parts[1] ?? '';
    let cents = BigInt(intPart) * 100n + BigInt((fracPart + '00').slice(0, 2));
    if (Number(fracPart[2] ?? '0') >= 5) {
        cents += 1n;
    }
    return sign * (Number(cents) / 100);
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
    if (expense.myPayments && expense.myPayments.length > 0) {
        if (expense.myPayments.some(p => !p.accountId || !(p.amount > 0))) {
            return 'Each of your payments needs an account and an amount';
        }
        const myPaid = expense.participants.find(p => p.participantId === ME_PARTICIPANT_ID)?.paidAmount ?? 0;
        const paymentsSum = roundMoney(expense.myPayments.reduce((sum, p) => sum + p.amount, 0));
        if (Math.abs(paymentsSum - myPaid) > EPSILON) {
            return 'Your payment accounts must add up to what you paid';
        }
    }
    return undefined;
}

export function getMyPayments(expense: SharedExpense): MyPayment[] {
    if (expense.myPayments && expense.myPayments.length > 0) {
        return expense.myPayments.filter(p => p.accountId && p.amount > 0);
    }
    const myPaid = getMyPaid(expense);
    if (myPaid > 0 && expense.paidByMeAccountId) {
        return [{ accountId: expense.paidByMeAccountId, amount: myPaid }];
    }
    return [];
}

// Remap a source friend into the target friend across all expenses,
// combining share/paid when both were participants of the same expense.
export function mergeFriendIntoExpenses(expenses: SharedExpense[], sourceId: string, targetId: string): SharedExpense[] {
    return expenses.map(expense => {
        if (!expense.participants.some(p => p.participantId === sourceId)) {
            return expense;
        }
        const participants = expense.participants
            .map(p => p.participantId === sourceId ? { ...p, participantId: targetId } : { ...p })
            .reduce<SplitParticipant[]>((acc, p) => {
                const existing = acc.find(x => x.participantId === p.participantId);
                if (existing) {
                    existing.shareAmount = roundMoney(existing.shareAmount + p.shareAmount);
                    existing.paidAmount = roundMoney(existing.paidAmount + p.paidAmount);
                } else {
                    acc.push({ ...p });
                }
                return acc;
            }, []);
        return { ...expense, participants };
    });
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

// ---------- Integrity check ----------

export interface SplitIntegrityReport {
    // Linked transaction ids referenced by the ledger but missing on disk.
    missingLinkedTransactionIds: string[];
    // Transactions marked as split-owned but not referenced by any record.
    orphanLinkedTransactionIds: string[];
    // Referenced linked transactions missing the linkedSplitId marker
    // (created before the lock existed); repair stamps the marker on them.
    unmarkedLinkedTransactionIds: string[];
    // What the system account balance should be (major units), derived from
    // the ledger: sum(myPaid - myShare) over expenses, adjusted by
    // settlements that moved through a real account.
    expectedSystemBalance: number;
    // Actual system account balance in major units, when provided.
    actualSystemBalance: number | null;
    balanced: boolean;
}

export function computeExpectedSystemBalance(expenses: SharedExpense[], settlements: Settlement[]): number {
    let total = 0;
    for (const expense of expenses) {
        total += getMyPaid(expense) - getMyShare(expense);
    }
    for (const settlement of settlements) {
        if (!settlement.accountId) {
            continue; // cash settled off-book: no system-account transaction
        }
        total += settlement.direction === 'friend_paid_me' ? -settlement.amount : settlement.amount;
    }
    return roundMoney(total);
}

export function checkSplitIntegrity(input: {
    expenses: SharedExpense[],
    settlements: Settlement[],
    transactions: { id: string, linkedSplitId?: string }[],
    actualSystemBalanceMinor?: number
}): SplitIntegrityReport {
    const referenced = new Set<string>();
    for (const expense of input.expenses) {
        for (const id of expense.linkedTransactionIds) {
            if (id) {
                referenced.add(id);
            }
        }
    }
    for (const settlement of input.settlements) {
        if (settlement.linkedTransactionId) {
            referenced.add(settlement.linkedTransactionId);
        }
    }

    const transactionIds = new Set(input.transactions.map(tx => tx.id));
    const missingLinkedTransactionIds = [...referenced].filter(id => !transactionIds.has(id));
    const orphanLinkedTransactionIds = input.transactions
        .filter(tx => tx.linkedSplitId && !referenced.has(tx.id))
        .map(tx => tx.id);
    const unmarkedLinkedTransactionIds = input.transactions
        .filter(tx => referenced.has(tx.id) && !tx.linkedSplitId)
        .map(tx => tx.id);

    const expectedSystemBalance = computeExpectedSystemBalance(input.expenses, input.settlements);
    const actualSystemBalance = typeof input.actualSystemBalanceMinor === 'number'
        ? roundMoney(input.actualSystemBalanceMinor / AMOUNT_FACTOR)
        : null;
    const systemMatches = actualSystemBalance === null || Math.abs(actualSystemBalance - expectedSystemBalance) <= 0.005;

    return {
        missingLinkedTransactionIds,
        orphanLinkedTransactionIds,
        unmarkedLinkedTransactionIds,
        expectedSystemBalance,
        actualSystemBalance,
        balanced: missingLinkedTransactionIds.length === 0 && orphanLinkedTransactionIds.length === 0 && unmarkedLinkedTransactionIds.length === 0 && systemMatches
    };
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
    const rawPayments = Array.isArray(record['myPayments']) ? record['myPayments'] as JsonRecord[] : [];
    return {
        id: str(record['id']),
        title: str(record['title']),
        totalAmount: num(record['totalAmount']),
        categoryId: str(record['categoryId']),
        paidByMeAccountId: str(record['paidByMeAccountId']),
        myPayments: rawPayments.map(p => ({ accountId: str(p['accountId']), amount: num(p['amount']) })),
        time: num(record['time']),
        comment: str(record['comment']),
        tagIds: Array.isArray(record['tagIds']) ? (record['tagIds'] as unknown[]).filter((v): v is string => typeof v === 'string') : [],
        groupId: str(record['groupId']) || undefined,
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
