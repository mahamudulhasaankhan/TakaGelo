import { describe, expect, it } from 'vitest';

import { ME_PARTICIPANT_ID, type SharedExpense } from '../friends.ts';
import { computeSpendingInsights } from '../spendingInsights.ts';

function tx(categoryId: string, amount: number, isoDate: string) {
    return {
        type: 3,
        categoryId,
        sourceAmount: amount,
        time: Math.floor(new Date(isoDate).getTime() / 1000)
    };
}

function split(friendId: string): SharedExpense {
    return {
        id: Math.random().toString(),
        title: 'Lunch',
        totalAmount: 500,
        categoryId: 'food',
        paidByMeAccountId: 'acc1',
        myPayments: [],
        time: 1700000000,
        comment: '',
        tagIds: [],
        participants: [
            { participantId: ME_PARTICIPANT_ID, shareAmount: 250, paidAmount: 500 },
            { participantId: friendId, shareAmount: 250, paidAmount: 0 }
        ],
        linkedTransactionIds: []
    };
}

describe('computeSpendingInsights', () => {
    it('generates category trend, budget pacing, and top friend insights', () => {
        const insights = computeSpendingInsights({
            transactions: [
                tx('food', 12200, '2026-12-10T10:00:00Z'),
                tx('food', 10000, '2026-11-10T10:00:00Z')
            ],
            categoryNames: { food: 'Food' },
            sharedExpenses: [split('rahim'), split('rahim'), split('karim')],
            friendNames: { rahim: 'Rahim', karim: 'Karim' },
            hasBudget: true,
            budgetPercent: 85,
            now: new Date('2026-12-25T12:00:00Z')
        });

        expect(insights.map(i => i.kind)).toEqual(['category_trend', 'budget_pace', 'top_friend']);
        expect(insights[0]?.text).toContain('Food: 22% higher than last month');
        expect(insights[1]?.text).toContain('85% of budget used');
        expect(insights[2]?.text).toContain('Rahim (2 bills)');
    });

    it('returns an empty hint when there is not enough data yet', () => {
        const insights = computeSpendingInsights({
            transactions: [],
            categoryNames: {},
            sharedExpenses: [],
            friendNames: {},
            now: new Date('2026-12-25T12:00:00Z')
        });
        expect(insights).toHaveLength(1);
        expect(insights[0]?.kind).toBe('empty');
    });
});
