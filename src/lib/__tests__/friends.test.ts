import { describe, expect, it } from 'vitest';

import {
    ME_PARTICIPANT_ID,
    computeFriendBalances,
    equalShares,
    toMinorUnits,
    validateSharedExpense,
    type Settlement,
    type SharedExpense
} from '../friends.ts';

function expense(overrides: Partial<SharedExpense>): SharedExpense {
    return {
        id: 'e1',
        title: 'Dinner',
        totalAmount: 1000,
        categoryId: 'food',
        paidByMeAccountId: 'acc1',
        time: 1700000000,
        comment: '',
        participants: [
            { participantId: ME_PARTICIPANT_ID, shareAmount: 500, paidAmount: 1000 },
            { participantId: 'rahim', shareAmount: 500, paidAmount: 0 }
        ],
        linkedTransactionIds: [],
        ...overrides
    };
}

describe('computeFriendBalances', () => {
    it('user pays full bill: friend owes their share', () => {
        expect(computeFriendBalances([expense({})], [])['rahim']).toBe(500);
    });

    it('friend pays next bill: balances net against each other', () => {
        const day2 = expense({
            id: 'e2',
            totalAmount: 600,
            paidByMeAccountId: '',
            participants: [
                { participantId: ME_PARTICIPANT_ID, shareAmount: 300, paidAmount: 0 },
                { participantId: 'rahim', shareAmount: 300, paidAmount: 600 }
            ]
        });
        expect(computeFriendBalances([expense({}), day2], [])['rahim']).toBe(200);
    });

    it('negative balance means the user owes the friend', () => {
        const day2 = expense({
            id: 'e2',
            totalAmount: 600,
            paidByMeAccountId: '',
            participants: [
                { participantId: ME_PARTICIPANT_ID, shareAmount: 300, paidAmount: 0 },
                { participantId: 'rahim', shareAmount: 300, paidAmount: 600 }
            ]
        });
        expect(computeFriendBalances([day2], [])['rahim']).toBe(-300);
    });

    it('settlements reduce the outstanding balance in both directions', () => {
        const settleIn: Settlement = {
            id: 's1', friendId: 'rahim', amount: 200, direction: 'friend_paid_me',
            accountId: 'acc1', time: 1700000100, comment: '', linkedTransactionId: ''
        };
        expect(computeFriendBalances([expense({})], [settleIn])['rahim']).toBe(300);

        const settleOut: Settlement = { ...settleIn, id: 's2', amount: 500, direction: 'i_paid_friend' };
        expect(computeFriendBalances([expense({})], [settleOut])['rahim']).toBe(1000);
    });

    it('multiple friends and multiple payers net per friend', () => {
        const bill = expense({
            totalAmount: 900,
            participants: [
                { participantId: ME_PARTICIPANT_ID, shareAmount: 300, paidAmount: 400 },
                { participantId: 'rahim', shareAmount: 300, paidAmount: 500 },
                { participantId: 'karim', shareAmount: 300, paidAmount: 0 }
            ]
        });
        const balances = computeFriendBalances([bill], []);
        expect(balances['rahim']).toBe(-200);
        expect(balances['karim']).toBe(300);
    });
});

describe('toMinorUnits', () => {
    it('converts major units to TakaGelo minor units (AMOUNT_FACTOR = 100)', () => {
        expect(toMinorUnits(500)).toBe(50000);
        expect(toMinorUnits(333.33)).toBe(33333);
        expect(toMinorUnits(0)).toBe(0);
    });
});

describe('equalShares', () => {
    it('splits evenly and absorbs rounding in the last share', () => {
        expect(equalShares(1000, 2)).toEqual([500, 500]);
        expect(equalShares(1000, 3)).toEqual([333.33, 333.33, 333.34]);
        expect(equalShares(100, 3).reduce((a, b) => a + b, 0)).toBeCloseTo(100);
    });
});

describe('validateSharedExpense', () => {
    it('accepts a balanced split', () => {
        expect(validateSharedExpense(expense({}))).toBeUndefined();
    });

    it('rejects shares that do not add up to the total', () => {
        const bad = expense({});
        bad.participants = [
            { participantId: ME_PARTICIPANT_ID, shareAmount: 400, paidAmount: 1000 },
            { participantId: 'rahim', shareAmount: 500, paidAmount: 0 }
        ];
        expect(validateSharedExpense(bad)).toBeTruthy();
    });

    it('rejects a split without the user or without a friend', () => {
        const noMe = expense({});
        noMe.participants = [
            { participantId: 'rahim', shareAmount: 500, paidAmount: 1000 },
            { participantId: 'karim', shareAmount: 500, paidAmount: 0 }
        ];
        expect(validateSharedExpense(noMe)).toBeTruthy();

        const meOnly = expense({});
        meOnly.participants = [{ participantId: ME_PARTICIPANT_ID, shareAmount: 1000, paidAmount: 1000 }];
        expect(validateSharedExpense(meOnly)).toBeTruthy();
    });
});
