import { describe, expect, it } from 'vitest';

import { ME_PARTICIPANT_ID, type SharedExpense } from '../friends.ts';
import { computeGroupMemberBalances, simplifyGroupDebts } from '../splitGroups.ts';

function makeExpense(overrides: Partial<SharedExpense>): SharedExpense {
    return {
        id: 'e1',
        title: 'Trip',
        totalAmount: 900,
        categoryId: 'food',
        paidByMeAccountId: 'acc1',
        myPayments: [],
        time: 1700000000,
        comment: '',
        tagIds: [],
        participants: [],
        linkedTransactionIds: [],
        ...overrides
    };
}

describe('splitGroups debt simplification', () => {
    it('simplifies a 3-person trip into minimal transfers', () => {
        const exp1 = makeExpense({
            id: 'e1',
            totalAmount: 900,
            participants: [
                { participantId: ME_PARTICIPANT_ID, shareAmount: 300, paidAmount: 900 },
                { participantId: 'rahim', shareAmount: 300, paidAmount: 0 },
                { participantId: 'karim', shareAmount: 300, paidAmount: 0 }
            ]
        });
        const exp2 = makeExpense({
            id: 'e2',
            totalAmount: 300,
            paidByMeAccountId: '',
            participants: [
                { participantId: ME_PARTICIPANT_ID, shareAmount: 100, paidAmount: 0 },
                { participantId: 'rahim', shareAmount: 100, paidAmount: 300 },
                { participantId: 'karim', shareAmount: 100, paidAmount: 0 }
            ]
        });

        const balances = computeGroupMemberBalances([exp1, exp2]);
        expect(balances[ME_PARTICIPANT_ID]).toBe(500);
        expect(balances['rahim']).toBe(-100);
        expect(balances['karim']).toBe(-400);

        const simplified = simplifyGroupDebts(balances);
        expect(simplified).toEqual([
            { from: 'karim', to: ME_PARTICIPANT_ID, amount: 400 },
            { from: 'rahim', to: ME_PARTICIPANT_ID, amount: 100 }
        ]);
    });

    it('returns empty list when everyone is settled', () => {
        expect(simplifyGroupDebts({ me: 0, rahim: 0 })).toEqual([]);
    });
});
