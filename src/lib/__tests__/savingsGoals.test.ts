import { describe, expect, it } from 'vitest';
import {
    computeSavingsTotals,
    contributionToRecord,
    getGoalDailyNeeded,
    getGoalDaysLeft,
    getGoalProgressPercent,
    getGoalRemainingAmount,
    getGoalSavedAmount,
    goalToRecord,
    recordToContribution,
    recordToGoal,
    type SavingsContributionRecord,
    type SavingsGoalRecord
} from '../savingsGoals.ts';

describe('savingsGoals math helpers', () => {
    const now = 1_700_000_000;
    const goals: SavingsGoalRecord[] = [
        { id: 'g1', name: 'New Phone', targetAmount: 30000, deadline: now + 10 * 86400, color: '007aff', note: '', archived: false, createdAt: now },
        { id: 'g2', name: 'Emergency Fund', targetAmount: 10000, color: '34c759', note: '', archived: false, createdAt: now },
        { id: 'g3', name: 'Old Trip', targetAmount: 5000, color: 'ff9500', note: '', archived: true, createdAt: now }
    ];

    const contributions: SavingsContributionRecord[] = [
        { id: 'c1', goalId: 'g1', amount: 20000, direction: 'add', time: now, note: '', createdAt: now },
        { id: 'c2', goalId: 'g1', amount: 5000, direction: 'withdraw', time: now, note: '', createdAt: now },
        { id: 'c3', goalId: 'g2', amount: 10000, direction: 'add', time: now, note: '', createdAt: now },
        { id: 'c4', goalId: 'g3', amount: 5000, direction: 'add', time: now, note: '', createdAt: now }
    ];

    it('computes saved, remaining, and progress percentage correctly', () => {
        expect(getGoalSavedAmount('g1', contributions)).toBe(15000);
        expect(getGoalRemainingAmount(goals[0]!, contributions)).toBe(15000);
        expect(getGoalProgressPercent(goals[0]!, contributions)).toBe(50);
        expect(getGoalProgressPercent(goals[1]!, contributions)).toBe(100);
    });

    it('computes days left and daily needed amount', () => {
        expect(getGoalDaysLeft(goals[0]!.deadline, now)).toBe(10);
        expect(getGoalDailyNeeded(goals[0]!, contributions, now)).toBe(1500);
        expect(getGoalDailyNeeded(goals[1]!, contributions, now)).toBeNull();
    });

    it('excludes archived goals from totals', () => {
        const totals = computeSavingsTotals(goals, contributions);
        expect(totals.totalSaved).toBe(25000);
        expect(totals.totalTarget).toBe(40000);
        expect(totals.overallPercent).toBe(63);
    });

    it('round-trips goal and contribution records cleanly', () => {
        const goalBack = recordToGoal(goalToRecord(goals[0]!));
        expect(goalBack.name).toBe('New Phone');
        expect(goalBack.targetAmount).toBe(30000);

        const cBack = recordToContribution(contributionToRecord(contributions[1]!));
        expect(cBack.direction).toBe('withdraw');
        expect(cBack.amount).toBe(5000);
    });
});
