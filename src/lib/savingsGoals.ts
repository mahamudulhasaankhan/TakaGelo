import type { JsonRecord } from './local/store.ts';
import { roundMoney, toMinorUnits } from './friends.ts';

export type SavingsDirection = 'add' | 'withdraw';

export interface SavingsGoalRecord {
    id: string;
    name: string;
    targetAmount: number;
    deadline?: number;
    color: string;
    note: string;
    archived: boolean;
    createdAt: number;
}

export interface SavingsContributionRecord {
    id: string;
    goalId: string;
    amount: number;
    direction: SavingsDirection;
    time: number;
    note: string;
    createdAt: number;
}

export { roundMoney, toMinorUnits };

export function getGoalSavedAmount(goalId: string, contributions: readonly SavingsContributionRecord[]): number {
    let total = 0;
    for (const entry of contributions) {
        if (entry.goalId !== goalId) {
            continue;
        }
        total += entry.direction === 'withdraw' ? -entry.amount : entry.amount;
    }
    return roundMoney(Math.max(0, total));
}

export function getGoalRemainingAmount(goal: SavingsGoalRecord, contributions: readonly SavingsContributionRecord[]): number {
    const saved = getGoalSavedAmount(goal.id, contributions);
    return roundMoney(Math.max(0, goal.targetAmount - saved));
}

export function getGoalProgressPercent(goal: SavingsGoalRecord, contributions: readonly SavingsContributionRecord[]): number {
    if (!(goal.targetAmount > 0)) {
        return 0;
    }
    const saved = getGoalSavedAmount(goal.id, contributions);
    return Math.min(100, Math.round((saved / goal.targetAmount) * 100));
}

export function getGoalDaysLeft(deadline?: number, nowUnixSeconds = Math.floor(Date.now() / 1000)): number | null {
    if (!deadline || deadline <= 0) {
        return null;
    }
    const diffSeconds = deadline - nowUnixSeconds;
    if (diffSeconds <= 0) {
        return 0;
    }
    return Math.ceil(diffSeconds / 86400);
}

export function getGoalDailyNeeded(
    goal: SavingsGoalRecord,
    contributions: readonly SavingsContributionRecord[],
    nowUnixSeconds = Math.floor(Date.now() / 1000)
): number | null {
    const remaining = getGoalRemainingAmount(goal, contributions);
    if (remaining <= 0) {
        return null;
    }
    const daysLeft = getGoalDaysLeft(goal.deadline, nowUnixSeconds);
    if (daysLeft === null || daysLeft <= 0) {
        return null;
    }
    return roundMoney(remaining / daysLeft);
}

export function computeSavingsTotals(
    goals: readonly SavingsGoalRecord[],
    contributions: readonly SavingsContributionRecord[]
): { totalSaved: number; totalTarget: number; overallPercent: number } {
    let totalSaved = 0;
    let totalTarget = 0;
    for (const goal of goals) {
        if (goal.archived) {
            continue;
        }
        totalSaved += getGoalSavedAmount(goal.id, contributions);
        totalTarget += goal.targetAmount;
    }
    totalSaved = roundMoney(totalSaved);
    totalTarget = roundMoney(totalTarget);
    const overallPercent = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;
    return { totalSaved, totalTarget, overallPercent };
}

export function goalToRecord(goal: SavingsGoalRecord): JsonRecord {
    return {
        id: goal.id,
        name: goal.name,
        targetAmount: goal.targetAmount,
        deadline: goal.deadline ?? null,
        color: goal.color,
        note: goal.note,
        archived: goal.archived,
        createdAt: goal.createdAt
    };
}

export function recordToGoal(record: JsonRecord): SavingsGoalRecord {
    return {
        id: String(record['id'] ?? ''),
        name: typeof record['name'] === 'string' ? record['name'] : '',
        targetAmount: Number(record['targetAmount'] ?? 0) || 0,
        deadline: typeof record['deadline'] === 'number' && record['deadline'] > 0 ? record['deadline'] : undefined,
        color: typeof record['color'] === 'string' && record['color'] ? record['color'] : '34c759',
        note: typeof record['note'] === 'string' ? record['note'] : '',
        archived: record['archived'] === true,
        createdAt: Number(record['createdAt'] ?? 0) || 0
    };
}

export function contributionToRecord(entry: SavingsContributionRecord): JsonRecord {
    return {
        id: entry.id,
        goalId: entry.goalId,
        amount: entry.amount,
        direction: entry.direction,
        time: entry.time,
        note: entry.note,
        createdAt: entry.createdAt
    };
}

export function recordToContribution(record: JsonRecord): SavingsContributionRecord {
    return {
        id: String(record['id'] ?? ''),
        goalId: typeof record['goalId'] === 'string' ? record['goalId'] : '',
        amount: Number(record['amount'] ?? 0) || 0,
        direction: record['direction'] === 'withdraw' ? 'withdraw' : 'add',
        time: Number(record['time'] ?? 0) || 0,
        note: typeof record['note'] === 'string' ? record['note'] : '',
        createdAt: Number(record['createdAt'] ?? 0) || 0
    };
}
