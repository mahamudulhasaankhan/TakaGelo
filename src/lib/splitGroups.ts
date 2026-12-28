import type { JsonRecord } from './local/store.ts';
import { roundMoney, type SharedExpense } from './friends.ts';

export interface SplitGroup {
    id: string;
    name: string;
    memberIds: string[]; // friend IDs (user 'me' is implicitly always included)
    note: string;
}

export interface SimplifiedDebt {
    from: string; // participantId who pays
    to: string;   // participantId who receives
    amount: number;
}

const EPSILON = 0.005;

// Net position per participant from group expenses:
//   positive => owed money (creditor)
//   negative => owes money (debtor)
export function computeGroupMemberBalances(expenses: readonly SharedExpense[]): Record<string, number> {
    const balances: Record<string, number> = {};

    for (const expense of expenses) {
        for (const p of expense.participants) {
            const delta = p.paidAmount - p.shareAmount;
            balances[p.participantId] = roundMoney((balances[p.participantId] ?? 0) + delta);
        }
    }

    return balances;
}

// Greedy min-cash-flow simplification: settles all balances in minimal transfers.
export function simplifyGroupDebts(balances: Record<string, number>): SimplifiedDebt[] {
    const creditors: { id: string; amount: number }[] = [];
    const debtors: { id: string; amount: number }[] = [];

    for (const [id, raw] of Object.entries(balances)) {
        const val = roundMoney(raw);
        if (val > EPSILON) {
            creditors.push({ id, amount: val });
        } else if (val < -EPSILON) {
            debtors.push({ id, amount: -val });
        }
    }

    creditors.sort((a, b) => b.amount - a.amount);
    debtors.sort((a, b) => b.amount - a.amount);

    const transfers: SimplifiedDebt[] = [];
    let ci = 0;
    let di = 0;

    while (ci < creditors.length && di < debtors.length) {
        const creditor = creditors[ci]!;
        const debtor = debtors[di]!;
        const amount = roundMoney(Math.min(creditor.amount, debtor.amount));

        if (amount > EPSILON) {
            transfers.push({ from: debtor.id, to: creditor.id, amount });
        }

        creditor.amount = roundMoney(creditor.amount - amount);
        debtor.amount = roundMoney(debtor.amount - amount);

        if (creditor.amount <= EPSILON) {
            ci++;
        }
        if (debtor.amount <= EPSILON) {
            di++;
        }
    }

    return transfers;
}

function str(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

export function groupToRecord(group: SplitGroup): JsonRecord {
    return {
        ...group,
        memberIds: [...group.memberIds]
    };
}

export function recordToGroup(record: JsonRecord): SplitGroup {
    return {
        id: str(record['id']),
        name: str(record['name']),
        memberIds: Array.isArray(record['memberIds'])
            ? (record['memberIds'] as unknown[]).filter((v): v is string => typeof v === 'string')
            : [],
        note: str(record['note'])
    };
}
