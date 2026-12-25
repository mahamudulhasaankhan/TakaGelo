<template>
    <f7-page>
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Monthly Budget')"></f7-nav-title>
            <f7-nav-right>
                <f7-link icon-f7="checkmark_alt" :aria-label="tt('Save')" @click="saveBudgets"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-block-title>{{ tt('Total Monthly Budget') }}</f7-block-title>
        <f7-list strong inset dividers>
            <f7-list-item>
                <template #title>
                    <div class="display-flex align-items-center">
                        <span class="flex-1">{{ tt('Total Budget') }} :</span>
                        <span class="margin-inline-end-half">৳</span>
                        <f7-input type="number" inputmode="decimal" min="0" placeholder="0"
                                  style="width: 130px; text-align: right"
                                  v-model:value="totalBudgetText" />
                    </div>
                </template>
                <template #inner>
                    <div v-if="progress.totalBudget > 0" class="width-100">
                        <div class="margin-bottom-half">
                            {{ tt('Spent this month') }}: {{ formatAmount(progress.totalSpent) }} / {{ formatAmount(progress.totalBudget) }} ({{ formatPercent(progress.totalPercent) }})
                        </div>
                        <div class="budget-progress-track">
                            <div class="budget-progress-fill" :style="{ width: `${Math.min(100, progress.totalPercent)}%`, background: progressBarColor(progress.totalPercent) }"></div>
                        </div>
                        <div class="margin-top-half" :class="progress.totalRemaining < 0 ? 'text-expense' : ''">
                            {{ progress.totalRemaining >= 0 ? tt('Remaining') : tt('Over budget') }}: {{ formatAmount(Math.abs(progress.totalRemaining)) }}
                        </div>
                    </div>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block-title>{{ tt('Category Budgets') }}</f7-block-title>
        <f7-list strong inset dividers v-if="expenseCategories.length > 0">
            <f7-list-item v-for="category in expenseCategories" :key="category.id">
                <template #title>
                    <div class="display-flex align-items-center">
                        <span class="flex-1">{{ category.name }} :</span>
                        <span class="margin-inline-end-half">৳</span>
                        <f7-input type="number" inputmode="decimal" min="0" placeholder="0"
                                  style="width: 130px; text-align: right"
                                  v-model:value="categoryBudgetTexts[category.id]" />
                    </div>
                </template>
                <template #inner>
                    <div v-if="getCategoryProgress(category.id)" class="width-100">
                        <div class="budget-progress-track">
                            <div class="budget-progress-fill" :style="{ width: `${Math.min(100, getCategoryProgress(category.id)?.percent ?? 0)}%`, background: progressBarColor(getCategoryProgress(category.id)?.percent ?? 0) }"></div>
                        </div>
                        <div class="margin-top-half">
                            {{ tt('Spent this month') }}: {{ formatAmount(getCategoryProgress(category.id)?.spent ?? 0) }} / {{ formatAmount(getCategoryProgress(category.id)?.budget ?? 0) }}
                        </div>
                    </div>
                </template>
            </f7-list-item>
        </f7-list>
        <f7-block v-else>
            <p>{{ tt('No expense categories yet') }}</p>
        </f7-block>

        <f7-block>
            <p class="text-color-gray">{{ tt('Budgets are stored on this device and included in backup export') }}</p>
        </f7-block>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';

import { useBudgetStore } from '@/stores/budget.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';

import { CategoryType } from '@/core/category.ts';

import { type MonthlyBudgets, calculateBudgetProgress } from '@/lib/budget.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import type { JsonRecord } from '@/lib/local/store.ts';
import { syncHomeWidgetSummary } from '@/lib/widgetSync.ts';

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();

const budgetStore = useBudgetStore();
const transactionCategoriesStore = useTransactionCategoriesStore();

const totalBudgetText = ref<string>('');
const categoryBudgetTexts = ref<Record<string, string>>({});
const savedBudgets = ref<MonthlyBudgets>({ total: 0, categories: {} });
const transactions = ref<JsonRecord[]>([]);

const expenseCategories = computed(() => transactionCategoriesStore.allTransactionCategories[CategoryType.Expense] ?? []);

const categoryParentMap = computed<Record<string, string>>(() => {
    const parentMap: Record<string, string> = {};
    for (const [id, category] of Object.entries(transactionCategoriesStore.allTransactionCategoriesMap)) {
        parentMap[id] = category.parentId;
    }
    return parentMap;
});

const progress = computed(() => calculateBudgetProgress(savedBudgets.value, transactions.value, categoryParentMap.value));

const categoryProgressById = computed<Record<string, { budget: number; spent: number; percent: number }>>(() => {
    const result: Record<string, { budget: number; spent: number; percent: number }> = {};
    for (const item of progress.value.categories) {
        result[item.categoryId] = item;
    }
    return result;
});

function getCategoryProgress(categoryId: string): { budget: number; spent: number; percent: number } | undefined {
    return categoryProgressById.value[categoryId];
}

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(amount));
}

function formatPercent(percent: number): string {
    return `${Math.round(percent)}%`;
}

function progressBarColor(percent: number): string {
    if (percent >= 100) {
        return 'var(--f7-color-red)';
    } else if (percent >= 80) {
        return 'var(--f7-color-orange)';
    }
    return 'var(--f7-color-green)';
}

function parseAmount(text: string | undefined): number {
    const parsed = Number.parseFloat(text ?? '');
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

async function saveBudgets(): Promise<void> {
    const categories: Record<string, number> = {};

    for (const category of expenseCategories.value) {
        const amount = parseAmount(categoryBudgetTexts.value[category.id]);
        if (amount > 0) {
            categories[category.id] = amount;
        }
    }

    savedBudgets.value = {
        total: parseAmount(totalBudgetText.value),
        categories
    };
    await budgetStore.saveBudgets(savedBudgets.value);
    void syncHomeWidgetSummary();
    props.f7router.back();
}

onMounted(async () => {
    await Promise.all([
        transactionCategoriesStore.loadAllCategories({ force: false }),
        budgetStore.loadBudgets()
    ]);

    savedBudgets.value = budgetStore.budgets;
    totalBudgetText.value = savedBudgets.value.total > 0 ? String(savedBudgets.value.total) : '';

    const texts: Record<string, string> = {};
    for (const [categoryId, amount] of Object.entries(savedBudgets.value.categories)) {
        texts[categoryId] = String(amount);
    }
    categoryBudgetTexts.value = texts;

    transactions.value = getLocalStore().getAll(COLLECTIONS.transactions);
});
</script>

<style>
.budget-progress-track {
    width: 100%;
    height: 8px;
    border-radius: 4px;
    background: rgba(128, 128, 128, 0.25);
    overflow: hidden;
}

.budget-progress-fill {
    height: 100%;
    border-radius: 4px;
    transition: width 0.3s ease;
}
</style>
