<template>
    <f7-list strong inset dividers class="overview-transaction-list no-margin-top margin-bottom">
        <f7-list-item group-title v-if="showTitle">
            <small>{{ title || tt('Monthly Budget') }}</small>
        </f7-list-item>
        <f7-list-item class="item-title-full-line" :link="editing || loading ? undefined : '#'" @click="openBudgetPage">
            <template #title>
                <div class="overview-widget-primary-amount skeleton-text" v-if="loading">0.00 USD</div>
                <div class="overview-widget-primary-amount" v-else-if="!loading">
                    {{ progress.totalBudget > 0 ? `${formatAmount(progress.budgetedSpent)} / ${formatAmount(progress.totalBudget)}` : tt('No budget set') }}
                </div>
                <div class="display-flex justify-content-space-between" v-if="!loading && progress.totalBudget > 0">
                    <small>{{ tt('Spent this month') }}</small>
                    <small class="margin-inline-start-half text-truncate">{{ formatPercent(progress.totalPercent) }}</small>
                </div>
                <f7-progressbar class="margin-top-half" :progress="Math.min(100, progress.totalPercent)"
                                :style="{ '--f7-progressbar-progress-color': getBudgetProgressColor(progress.totalPercent) }"
                                :aria-label="`${tt('Spent this month')}: ${formatPercent(progress.totalPercent)}`"
                                v-if="!loading && progress.totalBudget > 0" />
            </template>
        </f7-list-item>
        <f7-list-item class="item-title-full-line" v-if="!loading && progress.categories.length > 0">
            <template #footer>
                <div class="overview-transaction-footer default-text-color display-flex justify-content-space-between"
                     v-for="item in progress.categories.slice(0, 3)" :key="item.categoryId">
                    <span>{{ categoryName(item.categoryId) }}</span>
                    <span class="margin-inline-start-half text-truncate">{{ formatAmount(item.spent) }} / {{ formatAmount(item.budget) }}</span>
                </div>
                <div class="overview-transaction-footer default-text-color display-flex justify-content-space-between margin-top-half text-color-gray" v-if="hiddenCategoryCount > 0">
                    <span>{{ tt('format.misc.moreItems', { count: formatNumberToLocalizedNumeralsWithoutDigitGrouping(hiddenCategoryCount) }) }}</span>
                </div>
            </template>
        </f7-list-item>
        <f7-list-item class="item-title-full-line" v-if="!loading && progress.totalBudget > 0">
            <template #footer>
                <div class="overview-transaction-footer default-text-color display-flex justify-content-space-between">
                    <span>{{ progress.totalRemaining >= 0 ? tt('Remaining') : tt('Over budget') }}</span>
                    <span class="margin-inline-start-half text-truncate">{{ formatAmount(Math.abs(progress.totalRemaining)) }}</span>
                </div>
            </template>
        </f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useBudgetStore } from '@/stores/budget.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useUserStore } from '@/stores/user.ts';
import { useExchangeRatesStore } from '@/stores/exchangeRates.ts';

import { type BudgetProgress, calculateBudgetProgress, createBudgetAmountConverter, getBudgetProgressColor } from '@/lib/budget.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import type { JsonRecord } from '@/lib/local/store.ts';
import { MobileOverviewWidgetNavigationType } from '@/core/overview_layout.ts';

const props = defineProps<{
    loading: boolean;
    title?: string;
    showTitle: boolean;
    editing?: boolean;
}>();

const emit = defineEmits<{
    (e: 'navigate', type: MobileOverviewWidgetNavigationType, path?: string): void;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency, formatNumberToLocalizedNumeralsWithoutDigitGrouping } = useI18n();

const budgetStore = useBudgetStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const accountsStore = useAccountsStore();
const userStore = useUserStore();
const exchangeRatesStore = useExchangeRatesStore();

const progress = ref<BudgetProgress>({
    totalBudget: 0,
    budgetedSpent: 0,
    totalSpent: 0,
    totalPercent: 0,
    totalRemaining: 0,
    categories: []
});
const hiddenCategoryCount = computed<number>(() => Math.max(0, progress.value.categories.length - 3));

function openBudgetPage(): void {
    if (props.loading || props.editing) {
        return;
    }
    emit('navigate', MobileOverviewWidgetNavigationType.Url, '/settings/budget');
}

const categoryParentMap = computed<Record<string, string>>(() => {
    const parentMap: Record<string, string> = {};
    for (const [id, category] of Object.entries(transactionCategoriesStore.allTransactionCategoriesMap)) {
        parentMap[id] = category.parentId;
    }
    return parentMap;
});

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(amount));
}

function formatPercent(percent: number): string {
    return `${Math.round(percent)}%`;
}

function categoryName(categoryId: string): string {
    return transactionCategoriesStore.allTransactionCategoriesMap[categoryId]?.name ?? categoryId;
}

async function refresh(): Promise<void> {
    await Promise.all([
        budgetStore.loadBudgets(),
        transactionCategoriesStore.loadAllCategories({ force: false })
    ]);

    const transactions: JsonRecord[] = getLocalStore().getAll(COLLECTIONS.transactions);

    const budgetAmountConverter = createBudgetAmountConverter({
        defaultCurrency: userStore.currentUserDefaultCurrency,
        getAccountCurrency: (accountId) => accountsStore.allAccountsMap[accountId]?.currency,
        convert: (amount, fromCurrency, toCurrency) =>
            exchangeRatesStore.getExchangedAmount(parseBigDecimal(amount), fromCurrency, toCurrency)?.truncate().toSafeIntegerNumber() ?? null
    });

    progress.value = calculateBudgetProgress(budgetStore.budgets, transactions, categoryParentMap.value, new Date(), budgetAmountConverter);
}

onMounted(() => {
    void refresh();
});

// Refresh after the dashboard finishes (re)loading its data.
watch(() => props.loading, (newValue, oldValue) => {
    if (oldValue && !newValue) {
        void refresh();
    }
});
</script>
