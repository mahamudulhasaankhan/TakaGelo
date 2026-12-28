<template>
    <f7-list strong inset dividers class="overview-transaction-list no-margin-top margin-bottom">
        <f7-list-item group-title v-if="showTitle">
            <small>{{ title || tt('Spending Insights') }}</small>
        </f7-list-item>
        <f7-list-item v-if="loading">
            <template #title>
                <div class="skeleton-text">Loading spending insights...</div>
            </template>
        </f7-list-item>
        <f7-list-item v-else v-for="insight in insights" :key="insight.id">
            <template #media>
                <f7-icon :f7="insight.icon" :class="toneClass(insight.tone)"></f7-icon>
            </template>
            <template #title>
                <span class="insight-text">{{ insight.text }}</span>
            </template>
        </f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useBudgetStore } from '@/stores/budget.ts';
import { useFriendsStore } from '@/stores/friend.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useUserStore } from '@/stores/user.ts';
import { useExchangeRatesStore } from '@/stores/exchangeRates.ts';

import { calculateBudgetProgress, createBudgetAmountConverter } from '@/lib/budget.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import { computeSpendingInsights, type SpendingInsight } from '@/lib/spendingInsights.ts';

const props = defineProps<{
    loading: boolean;
    title?: string;
    showTitle: boolean;
    editing?: boolean;
}>();

const { tt } = useI18n();
const budgetStore = useBudgetStore();
const friendsStore = useFriendsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const accountsStore = useAccountsStore();
const userStore = useUserStore();
const exchangeRatesStore = useExchangeRatesStore();

const insights = ref<SpendingInsight[]>([]);

function toneClass(tone: SpendingInsight['tone']): string {
    if (tone === 'positive') {
        return 'text-income';
    }
    if (tone === 'warning') {
        return 'text-expense';
    }
    return 'text-color-gray';
}

async function refresh(): Promise<void> {
    friendsStore.loadFriendsData();
    await Promise.all([
        budgetStore.loadBudgets(),
        transactionCategoriesStore.loadAllCategories({ force: false })
    ]);

    const transactions = getLocalStore().getAll(COLLECTIONS.transactions);
    const categoryNames: Record<string, string> = {};
    const categoryParents: Record<string, string> = {};
    for (const [id, category] of Object.entries(transactionCategoriesStore.allTransactionCategoriesMap)) {
        categoryNames[id] = category.name;
        categoryParents[id] = category.parentId;
    }

    const friendNames: Record<string, string> = {};
    for (const friend of friendsStore.friends) {
        friendNames[friend.id] = friend.name;
    }

    const converter = createBudgetAmountConverter({
        defaultCurrency: userStore.currentUserDefaultCurrency,
        getAccountCurrency: (accountId) => accountsStore.allAccountsMap[accountId]?.currency,
        convert: (amount, fromCurrency, toCurrency) =>
            exchangeRatesStore.getExchangedAmount(parseBigDecimal(amount), fromCurrency, toCurrency)?.truncate().toSafeIntegerNumber() ?? null
    });

    const progress = calculateBudgetProgress(budgetStore.budgets, transactions, categoryParents, new Date(), converter);

    insights.value = computeSpendingInsights({
        transactions,
        categoryNames,
        categoryParents,
        sharedExpenses: friendsStore.sharedExpenses,
        friendNames,
        hasBudget: progress.totalBudget > 0,
        budgetPercent: progress.totalPercent,
        budgetRemaining: progress.totalRemaining
    });
}

onMounted(() => {
    void refresh();
});

watch(() => props.loading, (newValue, oldValue) => {
    if (oldValue && !newValue) {
        void refresh();
    }
});
</script>

<style scoped>
.insight-text {
    white-space: normal;
    line-height: 1.35;
    font-size: 14px;
}
</style>
