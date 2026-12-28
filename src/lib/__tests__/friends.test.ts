import { describe, expect, it } from 'vitest';

import {
    ME_PARTICIPANT_ID,
    buildSplitPreview,
    buildSplitReminderMessage,
    checkSplitIntegrity,
    computeExpectedSystemBalance,
    computeFriendBalances,
    getMyPayments,
    mergeFriendIntoExpenses,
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
        myPayments: [],
        time: 1700000000,
        comment: '',
        tagIds: [],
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

describe('checkSplitIntegrity', () => {
    it('reports balanced when linked transactions exist and system balance matches', () => {
        const linked = expense({ linkedTransactionIds: ['tx1', 'tx2'] });
        const report = checkSplitIntegrity({
            expenses: [linked],
            settlements: [],
            transactions: [{ id: 'tx1', linkedSplitId: 'e1' }, { id: 'tx2', linkedSplitId: 'e1' }],
            actualSystemBalanceMinor: 50000
        });
        expect(report.balanced).toBe(true);
        expect(report.missingLinkedTransactionIds).toEqual([]);
        expect(report.orphanLinkedTransactionIds).toEqual([]);
    });

    it('detects missing and orphan linked transactions', () => {
        const linked = expense({ linkedTransactionIds: ['tx1', 'txMissing'] });
        const report = checkSplitIntegrity({
            expenses: [linked],
            settlements: [],
            transactions: [{ id: 'tx1', linkedSplitId: 'e1' }, { id: 'txOrphan', linkedSplitId: 'gone' }]
        });
        expect(report.missingLinkedTransactionIds).toEqual(['txMissing']);
        expect(report.orphanLinkedTransactionIds).toEqual(['txOrphan']);
        expect(report.balanced).toBe(false);
    });

    it('expected system balance nets paid vs share and account settlements', () => {
        expect(computeExpectedSystemBalance([expense({})], [])).toBe(500);

        const settleIn: Settlement = {
            id: 's1', friendId: 'rahim', amount: 200, direction: 'friend_paid_me',
            accountId: 'acc1', time: 1700000100, comment: '', linkedTransactionId: 'txS'
        };
        expect(computeExpectedSystemBalance([expense({})], [settleIn])).toBe(300);

        const cashOnly: Settlement = { ...settleIn, accountId: '' };
        expect(computeExpectedSystemBalance([expense({})], [cashOnly])).toBe(500);
    });
});

describe('myPayments + merge', () => {
    it('getMyPayments falls back to legacy paidByMeAccountId and prefers explicit payments', () => {
        expect(getMyPayments(expense({}))).toEqual([{ accountId: 'acc1', amount: 1000 }]);
        const multi = expense({ myPayments: [{ accountId: 'acc1', amount: 400 }, { accountId: 'acc2', amount: 600 }] });
        expect(getMyPayments(multi)).toHaveLength(2);
        expect(validateSharedExpense(multi)).toBeUndefined();
    });

    it('validate rejects payment accounts that do not sum to my paid amount', () => {
        const bad = expense({ myPayments: [{ accountId: 'acc1', amount: 300 }] });
        expect(validateSharedExpense(bad)).toBeTruthy();
    });

    it('merge combines a duplicate friend into the target participant', () => {
        const rahim2 = expense({
            id: 'e2',
            totalAmount: 400,
            participants: [
                { participantId: ME_PARTICIPANT_ID, shareAmount: 200, paidAmount: 0 },
                { participantId: 'rahim2', shareAmount: 200, paidAmount: 400 }
            ]
        });
        const merged = mergeFriendIntoExpenses([expense({}), rahim2], 'rahim2', 'rahim');
        expect(merged[0]).toEqual(expense({}));
        expect(merged[1]?.participants).toEqual([
            { participantId: ME_PARTICIPANT_ID, shareAmount: 200, paidAmount: 0 },
            { participantId: 'rahim', shareAmount: 200, paidAmount: 400 }
        ]);
        expect(computeFriendBalances(merged, [])['rahim']).toBe(300);
    });

    it('integrity flags unmarked linked transactions', () => {
        const linked = expense({ linkedTransactionIds: ['txOld'] });
        const report = checkSplitIntegrity({
            expenses: [linked],
            settlements: [],
            transactions: [{ id: 'txOld' }]
        });
        expect(report.unmarkedLinkedTransactionIds).toEqual(['txOld']);
        expect(report.balanced).toBe(false);
    });
});

describe('buildSplitPreview + reminder', () => {
    it('summarizes my share, wallet deductions, and per-friend deltas', () => {
        const preview = buildSplitPreview(
            [
                { participantId: ME_PARTICIPANT_ID, shareAmount: 500, paidAmount: 1000 },
                { participantId: 'rahim', shareAmount: 500, paidAmount: 0 }
            ],
            [{ accountId: 'bkash', amount: 1000 }]
        );
        expect(preview.myShare).toBe(500);
        expect(preview.walletDeductions).toEqual([{ accountId: 'bkash', amount: 1000 }]);
        expect(preview.friendDeltas).toEqual([{ participantId: 'rahim', delta: 500 }]);
    });

    it('builds reminder message with titles and payment info', () => {
        const message = buildSplitReminderMessage({
            firstLine: 'Rahim, Will receive 200',
            expenseTitles: ['Kacchi dinner', 'Tea', '', 'Extra1', 'Extra2', 'Extra3', 'Extra4', 'Extra5'],
            paymentInfo: 'bKash: 01XXX'
        });
        expect(message).toBe('Rahim, Will receive 200\nKacchi dinner, Tea, Extra1, Extra2, Extra3\nbKash: 01XXX');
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
