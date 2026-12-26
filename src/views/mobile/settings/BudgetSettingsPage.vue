<template>
    <f7-page class="budget-page">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Monthly Budget')"></f7-nav-title>
        </f7-navbar>

        <f7-block-title>{{ tt('Total Monthly Budget') }}</f7-block-title>
        <f7-list strong inset dividers class="budget-list">
            <f7-list-item
                link="#"
                no-chevron
                @click="openEditor('total', tt('Total Monthly Budget'), savedBudgets.total)"
            >
                <template #title>
                    <div class="budget-row-header">
                        <span class="budget-row-name">{{ tt('Total Budget') }}</span>
                        <span v-if="progress.totalBudget > 0" class="budget-row-summary">
                            {{ formatAmount(progress.totalSpent) }} / {{ formatAmount(progress.totalBudget) }}
                        </span>
                        <span v-else class="budget-row-placeholder">{{ tt('Set budget') }}</span>
                    </div>
                </template>
                <template #inner v-if="progress.totalBudget > 0">
                    <div class="width-100 budget-row-progress">
                        <div class="budget-progress-track">
                            <div
                                class="budget-progress-fill"
                                :style="{ width: `${Math.min(100, progress.totalPercent)}%`, background: progressBarColor(progress.totalPercent) }"
                            ></div>
                        </div>
                        <div class="budget-row-meta">
                            <span :class="progress.totalRemaining < 0 ? 'text-expense' : ''">
                                {{ progress.totalRemaining >= 0 ? tt('Remaining') : tt('Over budget') }}: {{ formatAmount(Math.abs(progress.totalRemaining)) }}
                            </span>
                            <span>{{ formatPercent(progress.totalPercent) }}</span>
                        </div>
                    </div>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block-title>{{ tt('Category Budgets') }}</f7-block-title>
        <f7-list strong inset dividers class="budget-list" v-if="expenseCategories.length > 0">
            <f7-list-item
                v-for="category in expenseCategories"
                :key="category.id"
                link="#"
                no-chevron
                @click="openEditor(category.id, category.name, savedBudgets.categories[category.id] ?? 0)"
            >
                <template #title>
                    <div class="budget-row-header">
                        <span class="budget-row-name">{{ category.name }}</span>
                        <span v-if="getCategoryProgress(category.id)" class="budget-row-summary">
                            {{ formatAmount(getCategoryProgress(category.id)?.spent ?? 0) }} / {{ formatAmount(getCategoryProgress(category.id)?.budget ?? 0) }}
                        </span>
                        <span v-else class="budget-row-placeholder">{{ tt('Set budget') }}</span>
                    </div>
                </template>
                <template #inner v-if="getCategoryProgress(category.id)">
                    <div class="width-100 budget-row-progress">
                        <div class="budget-progress-track">
                            <div
                                class="budget-progress-fill"
                                :style="{ width: `${Math.min(100, getCategoryProgress(category.id)?.percent ?? 0)}%`, background: progressBarColor(getCategoryProgress(category.id)?.percent ?? 0) }"
                            ></div>
                        </div>
                        <div class="budget-row-meta">
                            <span :class="(getCategoryProgress(category.id)?.remaining ?? 0) < 0 ? 'text-expense' : ''">
                                {{ (getCategoryProgress(category.id)?.remaining ?? 0) >= 0 ? tt('Remaining') : tt('Over budget') }}: {{ formatAmount(Math.abs(getCategoryProgress(category.id)?.remaining ?? 0)) }}
                            </span>
                            <span>{{ formatPercent(getCategoryProgress(category.id)?.percent ?? 0) }}</span>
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

        <f7-sheet
            class="budget-edit-sheet"
            style="height: auto"
            swipe-to-close
            :opened="editorOpen"
            @sheet:closed="closeEditor"
        >
            <f7-toolbar>
                <div class="left">
                    <f7-link @click="cancelEditor">{{ tt('Cancel') }}</f7-link>
                </div>
                <div class="center budget-sheet-title">{{ editorTitle }}</div>
                <div class="right">
                    <f7-link strong @click="saveEditor">{{ tt('Save') }}</f7-link>
                </div>
            </f7-toolbar>
            <f7-page-content class="padding">
                <f7-list strong inset dividers class="no-margin-top margin-bottom-half">
                    <f7-list-input
                        type="number"
                        inputmode="decimal"
                        min="0"
                        clear-button
                        :label="tt('Budget Amount')"
                        :placeholder="tt('0')"
                        v-model:value="editorValue"
                        @keyup.enter="saveEditor"
                    >
                        <template #media>
                            <span class="budget-currency-symbol">৳</span>
                        </template>
                    </f7-list-input>
                </f7-list>
                <p class="text-color-gray no-margin-top margin-bottom-half" style="font-size: 13px">
                    {{ tt('Leave empty or enter 0 to remove this budget.') }}
                </p>
            </f7-page-content>
        </f7-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';

import { useBudgetStore } from '@/stores/budget.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';

import { CategoryType } from '@/core/category.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

import { type CategoryBudgetProgress, type MonthlyBudgets, calculateBudgetProgress } from '@/lib/budget.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import type { JsonRecord } from '@/lib/local/store.ts';
import { syncHomeWidgetSummary } from '@/lib/widgetSync.ts';

defineProps<{
    f7router: Router.Router;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();

const budgetStore = useBudgetStore();
const transactionCategoriesStore = useTransactionCategoriesStore();

const savedBudgets = ref<MonthlyBudgets>({ total: 0, categories: {} });
const transactions = ref<JsonRecord[]>([]);

const editorOpen = ref<boolean>(false);
const editorKey = ref<string>('total');
const editorTitle = ref<string>('');
const editorValue = ref<string>('');

const expenseCategories = computed(() => transactionCategoriesStore.allTransactionCategories[CategoryType.Expense] ?? []);

const categoryParentMap = computed<Record<string, string>>(() => {
    const parentMap: Record<string, string> = {};
    for (const [id, category] of Object.entries(transactionCategoriesStore.allTransactionCategoriesMap)) {
        parentMap[id] = category.parentId;
    }
    return parentMap;
});

const progress = computed(() => calculateBudgetProgress(savedBudgets.value, transactions.value, categoryParentMap.value));

const categoryProgressById = computed<Record<string, CategoryBudgetProgress>>(() => {
    const result: Record<string, CategoryBudgetProgress> = {};
    for (const item of progress.value.categories) {
        result[item.categoryId] = item;
    }
    return result;
});

function getCategoryProgress(categoryId: string): CategoryBudgetProgress | undefined {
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
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * AMOUNT_FACTOR) : 0;
}

function formatInputAmount(storedAmount: number): string {
    if (storedAmount <= 0) {
        return '';
    }
    return String(storedAmount / AMOUNT_FACTOR);
}

function openEditor(key: string, title: string, currentStoredAmount: number): void {
    editorKey.value = key;
    editorTitle.value = title;
    editorValue.value = formatInputAmount(currentStoredAmount);
    editorOpen.value = true;
}

function closeEditor(): void {
    editorOpen.value = false;
}

function cancelEditor(): void {
    editorOpen.value = false;
}

async function saveEditor(): Promise<void> {
    const amount = parseAmount(editorValue.value);
    const nextCategories: Record<string, number> = { ...savedBudgets.value.categories };
    let nextTotal = savedBudgets.value.total;

    if (editorKey.value === 'total') {
        nextTotal = amount;
    } else if (amount > 0) {
        nextCategories[editorKey.value] = amount;
    } else {
        delete nextCategories[editorKey.value];
    }

    savedBudgets.value = {
        total: nextTotal,
        categories: nextCategories
    };
    editorOpen.value = false;

    await budgetStore.saveBudgets(savedBudgets.value);
    void syncHomeWidgetSummary();
}

onMounted(async () => {
    await Promise.all([
        transactionCategoriesStore.loadAllCategories({ force: false }),
        budgetStore.loadBudgets()
    ]);

    savedBudgets.value = {
        total: budgetStore.budgets.total,
        categories: { ...budgetStore.budgets.categories }
    };
    transactions.value = getLocalStore().getAll(COLLECTIONS.transactions);
});
</script>

<style>
/* Modern slim budget page: tighter rows, thin pill progress, soft track. */
.budget-page .block-title {
    margin-top: 18px;
    margin-bottom: 6px;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--f7-list-item-subtitle-text-color);
}
.budget-page .budget-list {
    --f7-list-item-padding-vertical: 8px;
    --f7-list-item-padding-horizontal: 14px;
    margin-top: 0;
    margin-bottom: 4px;
    border-radius: 14px;
    overflow: hidden;
}
.budget-page .budget-list .item-content {
    min-height: 0;
}
.budget-page .budget-list .item-inner {
    padding-top: 6px;
    padding-bottom: 6px;
}
.budget-row-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
}
.budget-row-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 15px;
    font-weight: 500;
}
.budget-row-summary {
    flex-shrink: 0;
    font-size: 13px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--f7-list-item-after-text-color);
}
.budget-row-placeholder {
    flex-shrink: 0;
    font-size: 13px;
    font-weight: 500;
    color: var(--f7-color-primary);
    opacity: 0.85;
}
.budget-row-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 5px;
    font-size: 11.5px;
    color: var(--f7-list-item-subtitle-text-color);
    font-variant-numeric: tabular-nums;
}
.budget-row-progress {
    margin-top: 8px;
}
.budget-progress-track {
    width: 100%;
    height: 6px;
    border-radius: 999px;
    background: rgba(128, 128, 128, 0.18);
    overflow: hidden;
}
.budget-progress-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 0.3s ease;
}
.budget-edit-sheet {
    border-radius: 18px 18px 0 0;
    overflow: hidden;
}
.budget-sheet-title {
    font-weight: 600;
    font-size: 15px;
    max-width: 52%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.budget-currency-symbol {
    font-size: 16px;
    font-weight: 600;
    opacity: 0.75;
}
</style>
