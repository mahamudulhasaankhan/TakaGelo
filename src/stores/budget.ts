import { ref } from 'vue';
import { defineStore } from 'pinia';

import { type MonthlyBudgets, EMPTY_MONTHLY_BUDGETS, sanitizeMonthlyBudgets } from '@/lib/budget.ts';
import { getLocalStore } from '@/lib/local/adapter.ts';
import { BUDGETS_KV_KEY } from '@/lib/widgetSync.ts';
import logger from '@/lib/logger.ts';

// Budgets live in the local store KV (part of the snapshot, so they are
// included in export/Drive backup). This personal build is local-first.

export const useBudgetStore = defineStore('budget', () => {
    const budgets = ref<MonthlyBudgets>({ ...EMPTY_MONTHLY_BUDGETS, categories: {} });
    const loaded = ref<boolean>(false);

    async function loadBudgets(): Promise<MonthlyBudgets> {
        try {
            budgets.value = sanitizeMonthlyBudgets(getLocalStore().getKv<unknown>(BUDGETS_KV_KEY));
        } catch (error) {
            logger.warn('failed to load budgets', error);
            budgets.value = { total: 0, categories: {} };
        }
        loaded.value = true;
        return budgets.value;
    }

    async function saveBudgets(value: MonthlyBudgets): Promise<void> {
        budgets.value = sanitizeMonthlyBudgets(value);
        await getLocalStore().setKv(BUDGETS_KV_KEY, budgets.value);
        loaded.value = true;
    }

    function hasAnyBudget(): boolean {
        // Total is derived from the category budgets, so categories alone decide.
        return Object.keys(budgets.value.categories).length > 0;
    }

    return {
        budgets,
        loaded,
        loadBudgets,
        saveBudgets,
        hasAnyBudget
    };
});
