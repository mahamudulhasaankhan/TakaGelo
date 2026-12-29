import { ref, computed } from 'vue';
import { defineStore } from 'pinia';

import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import { newRecordId } from '@/lib/local/store.ts';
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
    roundMoney,
    type SavingsContributionRecord,
    type SavingsDirection,
    type SavingsGoalRecord
} from '@/lib/savingsGoals.ts';

export const useSavingsGoalsStore = defineStore('savingsGoals', () => {
    const goals = ref<SavingsGoalRecord[]>([]);
    const contributions = ref<SavingsContributionRecord[]>([]);
    const loaded = ref<boolean>(false);

    const totals = computed(() => computeSavingsTotals(goals.value, contributions.value));
    const totalSaved = computed<number>(() => totals.value.totalSaved);
    const totalTarget = computed<number>(() => totals.value.totalTarget);
    const overallPercent = computed<number>(() => totals.value.overallPercent);

    function loadGoalsData(): void {
        try {
            const store = getLocalStore();
            goals.value = store.getAll(COLLECTIONS.savingsGoals)
                .map(recordToGoal)
                .sort((a, b) => Number(a.archived) - Number(b.archived) || b.createdAt - a.createdAt);
            contributions.value = store.getAll(COLLECTIONS.savingsContributions)
                .map(recordToContribution)
                .sort((a, b) => b.time - a.time);
        } catch {
            goals.value = [];
            contributions.value = [];
        } finally {
            loaded.value = true;
        }
    }

    function savedOf(goalId: string): number {
        return getGoalSavedAmount(goalId, contributions.value);
    }

    function remainingOf(goal: SavingsGoalRecord): number {
        return getGoalRemainingAmount(goal, contributions.value);
    }

    function progressOf(goal: SavingsGoalRecord): number {
        return getGoalProgressPercent(goal, contributions.value);
    }

    function daysLeftOf(goal: SavingsGoalRecord): number | null {
        return getGoalDaysLeft(goal.deadline);
    }

    function dailyNeededOf(goal: SavingsGoalRecord): number | null {
        return getGoalDailyNeeded(goal, contributions.value);
    }

    async function addGoal(input: {
        name: string;
        targetAmount: number;
        deadline?: number;
        color?: string;
        note?: string;
    }): Promise<SavingsGoalRecord> {
        const cleanName = input.name.trim();
        const cleanTarget = roundMoney(input.targetAmount);
        if (!cleanName) {
            throw new Error('Please enter a goal name');
        }
        if (!(cleanTarget > 0)) {
            throw new Error('Please enter a valid target amount');
        }
        const now = Math.floor(Date.now() / 1000);
        const goal: SavingsGoalRecord = {
            id: newRecordId(),
            name: cleanName,
            targetAmount: cleanTarget,
            deadline: input.deadline,
            color: input.color || '34c759',
            note: (input.note ?? '').trim(),
            archived: false,
            createdAt: now
        };
        await getLocalStore().put(COLLECTIONS.savingsGoals, goalToRecord(goal));
        loadGoalsData();
        return goal;
    }

    async function addContribution(input: {
        goalId: string;
        amount: number;
        direction: SavingsDirection;
        note?: string;
        time?: number;
    }): Promise<SavingsContributionRecord> {
        const cleanAmount = roundMoney(input.amount);
        if (!(cleanAmount > 0)) {
            throw new Error('Please enter a valid amount');
        }
        const now = Math.floor(Date.now() / 1000);
        const entry: SavingsContributionRecord = {
            id: newRecordId(),
            goalId: input.goalId,
            amount: cleanAmount,
            direction: input.direction,
            time: input.time ?? now,
            note: (input.note ?? '').trim(),
            createdAt: now
        };
        await getLocalStore().put(COLLECTIONS.savingsContributions, contributionToRecord(entry));
        loadGoalsData();
        return entry;
    }

    async function toggleArchiveGoal(goalId: string): Promise<void> {
        const goal = goals.value.find(g => g.id === goalId);
        if (!goal) {
            return;
        }
        await getLocalStore().put(COLLECTIONS.savingsGoals, goalToRecord({ ...goal, archived: !goal.archived }));
        loadGoalsData();
    }

    async function deleteGoal(goalId: string): Promise<void> {
        const store = getLocalStore();
        const related = contributions.value.filter(c => c.goalId === goalId);
        for (const entry of related) {
            await store.remove(COLLECTIONS.savingsContributions, entry.id);
        }
        await store.remove(COLLECTIONS.savingsGoals, goalId);
        loadGoalsData();
    }

    return {
        goals,
        contributions,
        loaded,
        totalSaved,
        totalTarget,
        overallPercent,
        loadGoalsData,
        savedOf,
        remainingOf,
        progressOf,
        daysLeftOf,
        dailyNeededOf,
        addGoal,
        addContribution,
        toggleArchiveGoal,
        deleteGoal
    };
});
