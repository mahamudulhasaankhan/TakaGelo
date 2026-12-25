<template>
    <f7-page ptr @ptr:refresh="reload" @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-title :title="tt('global.app.title')"></f7-nav-title>
        </f7-navbar>

        <overview-dashboard :layout="layout" :loading="loading" @navigate="onNavigate" />

        <f7-list strong inset dividers v-if="budgetProgress && budgetProgress.totalBudget > 0">
            <f7-list-item link="/settings/budget" :title="tt('Monthly Budget')"
                          :after="`${formatBudgetAmount(budgetProgress.totalSpent)} / ${formatBudgetAmount(budgetProgress.totalBudget)}`"></f7-list-item>
            <f7-list-item>
                <template #inner>
                    <div class="width-100">
                        <div class="budget-progress-track">
                            <div class="budget-progress-fill" :style="{ width: `${Math.min(100, budgetProgress.totalPercent)}%`, background: budgetProgress.totalPercent >= 100 ? 'var(--f7-color-red)' : budgetProgress.totalPercent >= 80 ? 'var(--f7-color-orange)' : 'var(--f7-color-green)' }"></div>
                        </div>
                        <div v-for="item in budgetProgress.categories.slice(0, 3)" :key="item.categoryId" class="display-flex justify-content-space-between margin-top-half">
                            <span>{{ budgetCategoryName(item.categoryId) }}</span>
                            <span>{{ formatBudgetAmount(item.spent) }} / {{ formatBudgetAmount(item.budget) }}</span>
                        </div>
                        <div class="margin-top-half">
                            <f7-button small fill outline @click="addBudgetWidgetToHomeScreen">{{ tt('Add Monthly Expense Widget') }}</f7-button>
                        </div>
                    </div>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-toolbar tabbar icons bottom class="main-tabbar">
            <f7-link class="link" href="/transaction/list" :aria-label="tt('Details')">
                <f7-icon f7="square_list" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Details') }}</span>
            </f7-link>
            <f7-link class="link" href="/account/list" :aria-label="tt('Accounts')">
                <f7-icon f7="creditcard" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Accounts') }}</span>
            </f7-link>
            <!-- "homepage-add-button" must have the "dragenabled" class, otherwise the popover disappears immediately after the second long press -->
            <f7-link id="homepage-add-button" class="link dragenabled"
                     href="#"
                     :aria-label="centerButtonAriaLabel"
                     @click="onCenterButtonClick"
                     @taphold="openTransactionTemplatePopover"
                     @contextmenu.prevent="openTransactionTemplatePopover">
                <f7-icon :f7="centerButtonIcon" class="ebk-tarbar-big-icon" aria-hidden="true"></f7-icon>
            </f7-link>
            <f7-link class="link" href="/statistic/transaction" :aria-label="tt('Statistics')">
                <f7-icon f7="chart_pie" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Statistics') }}</span>
            </f7-link>
            <f7-link class="link" href="/settings" :aria-label="tt('Settings')">
                <f7-icon f7="gear_alt" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Settings') }}</span>
            </f7-link>
        </f7-toolbar>

        <f7-popover class="template-popover-menu" target-el="#homepage-add-button"
                    v-model:opened="showTransactionTemplatePopover">
            <f7-list dividers v-if="hasTransactionAddMenuItems">
                <f7-list-item key="AIClipboardTextRecognition" link="#" no-chevron popover-close
                              :title="tt('AI Clipboard Text Recognition')"
                              @click="addByRecognizingClipboardText"
                              v-if="isTransactionFromAITextRecognitionEnabled()">
                    <template #media>
                        <f7-icon f7="wand_stars"></f7-icon>
                    </template>
                </f7-list-item>
                <f7-list-item key="AIImageRecognition" link="#" no-chevron popover-close
                              :title="tt('AI Image Recognition')"
                              @click="showAIReceiptImageRecognitionSheet = true"
                              v-if="isTransactionFromAIImageRecognitionEnabled()">
                    <template #media>
                        <f7-icon f7="wand_stars"></f7-icon>
                    </template>
                </f7-list-item>
                <f7-list-item key="AddTransaction" link="#" no-chevron popover-close
                              :title="tt('Add Transaction')"
                              @click="props.f7router.navigate('/transaction/add')"
                              v-if="centerButtonAction !== 'add'">
                    <template #media>
                        <f7-icon f7="plus_square"></f7-icon>
                    </template>
                </f7-list-item>
                <f7-list-item key="SpeechRecognition" link="#" no-chevron popover-close
                              :title="tt('Speech Recognition')"
                              @click="showSpeechRecognitionSheet = true"
                              v-if="centerButtonAction !== 'mic' && isTransactionFromSpeechRecognitionEnabled()">
                    <template #media>
                        <f7-icon f7="mic_fill"></f7-icon>
                    </template>
                </f7-list-item>
                <f7-list-item key="QuickTextEntry" link="#" no-chevron popover-close
                              :title="tt('Quick Text Entry')"
                              @click="showQuickTextEntrySheet = true"
                              v-if="centerButtonAction !== 'keyboard'">
                    <template #media>
                        <f7-icon f7="keyboard"></f7-icon>
                    </template>
                </f7-list-item>
                <f7-list-item popover-close :key="template.id" :title="template.name"
                              :link="'/transaction/add?templateId=' + template.id"
                              v-for="template in allNormalTransactionTemplates">
                    <template #media>
                        <f7-icon f7="doc_plaintext"></f7-icon>
                    </template>
                </f7-list-item>
            </f7-list>
        </f7-popover>

        <a-i-image-recognition-sheet ref="aiImageRecognitionSheet"
                                     v-model:show="showAIReceiptImageRecognitionSheet"
                                     @recognition:change="onReceiptRecognitionChanged"/>

        <speech-recognition-sheet ref="speechRecognitionSheet"
                                  v-model:show="showSpeechRecognitionSheet"
                                  @text:confirm="onSpeechRecognitionConfirm"/>

        <quick-text-entry-sheet v-model:show="showQuickTextEntrySheet"
                                @text:confirm="onSpeechRecognitionConfirm"/>
    </f7-page>
</template>

<script setup lang="ts">
import AIImageRecognitionSheet, { type AIImageRecognitionResult } from '@/components/mobile/AIImageRecognitionSheet.vue';
import SpeechRecognitionSheet from '@/components/mobile/SpeechRecognitionSheet.vue';
import QuickTextEntrySheet from '@/components/mobile/QuickTextEntrySheet.vue';
import OverviewDashboard from './overview/OverviewDashboard.vue';

import { ref, computed, useTemplateRef } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, isiOS } from '@/lib/ui/mobile.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useBudgetStore } from '@/stores/budget.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useTransactionTemplatesStore } from '@/stores/transactionTemplate.ts';
import { useOverviewStore } from '@/stores/overview.ts';

import type { PartialRecord } from '@/core/base.ts';
import {
    type MobileOverviewLayout,
    OverviewWidgetDataRequirement,
    MobileOverviewWidgetNavigationType
} from '@/core/overview_layout.ts';
import { MOBILE_OVERVIEW_WIDGET_DEFINITIONS, DEFAULT_MOBILE_OVERVIEW_LAYOUT } from '@/consts/overview_layout.ts';

import { TransactionTemplate } from '@/models/transaction_template.ts';

import { isFunction } from '@/lib/common.ts';
import {
    getOverviewDataRequirements,
    getOverviewTransactionOverviewMonths,
    getOverviewUnreconciledTransactionAccountIds,
    getOverviewRecentTransactionsQueries,
    getOverviewAssetTrendMonths,
    getOverviewCalendarHeatmapMonths,
    getOverviewTransactionCategoryStatisticDateTypes,
    parseMobileOverviewLayout
} from '@/lib/overview_layout.ts';
import { isUserLogined, isUserUnlocked } from '@/lib/userstate.ts';
import { parseBanglaVoiceTransaction } from '@/lib/local/voiceParser.ts';
import { type BudgetProgress, calculateBudgetProgress } from '@/lib/budget.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import { pinHomeWidget } from '@/lib/widgetSync.ts';
import { centerButtonAction } from '@/lib/quick_action.ts';
import { getShareCacheImageBlob } from '@/lib/cache.ts';
import {
    isTransactionFromAITextRecognitionEnabled,
    isTransactionFromAIImageRecognitionEnabled,
    isTransactionFromSpeechRecognitionEnabled
} from '@/lib/server_settings.ts';
import logger from '@/lib/logger.ts';

type AIImageRecognitionSheetType = InstanceType<typeof AIImageRecognitionSheet>;


const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showToast } = useI18nUIComponents();

const settingsStore = useSettingsStore();
const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const transactionTemplatesStore = useTransactionTemplatesStore();
const overviewStore = useOverviewStore();
const budgetStore = useBudgetStore();
const budgetProgress = ref<BudgetProgress | null>(null);

const aiImageRecognitionSheet = useTemplateRef<AIImageRecognitionSheetType>('aiImageRecognitionSheet');

const loading = ref<boolean>(true);
const showTransactionTemplatePopover = ref<boolean>(false);
const showAIReceiptImageRecognitionSheet = ref<boolean>(false);
const showSpeechRecognitionSheet = ref<boolean>(false);
const showQuickTextEntrySheet = ref<boolean>(false);

const allNormalTransactionTemplates = computed<TransactionTemplate[]>(() => transactionTemplatesStore.allVisibleNormalTemplates);

const layout = computed<MobileOverviewLayout>(() => {
    try {
        return parseMobileOverviewLayout(settingsStore.appSettings.mobileOverviewPageLayout);
    } catch (error) {
        logger.warn('failed to parse mobile overview page layout, fallback to default layout', error);
        return DEFAULT_MOBILE_OVERVIEW_LAYOUT;
    }
});

const hasTransactionAddMenuItems = computed<boolean>(() => true);

const centerButtonIcon = computed<string>(() => {
    if (centerButtonAction.value === 'mic') {
        return 'mic_fill';
    } else if (centerButtonAction.value === 'keyboard') {
        return 'keyboard';
    }
    return 'plus_square';
});

const centerButtonAriaLabel = computed<string>(() => {
    if (centerButtonAction.value === 'mic') {
        return tt('Speech Recognition');
    } else if (centerButtonAction.value === 'keyboard') {
        return tt('Quick Text Entry');
    }
    return tt('Add Transaction');
});

function onCenterButtonClick(): void {
    if (centerButtonAction.value === 'mic') {
        showSpeechRecognitionSheet.value = true;
    } else if (centerButtonAction.value === 'keyboard') {
        showQuickTextEntrySheet.value = true;
    } else {
        props.f7router.navigate('/transaction/add');
    }
}

function openTransactionTemplatePopover(): void {
    if (hasTransactionAddMenuItems.value) {
        showTransactionTemplatePopover.value = true;
    }
}

function formatBudgetAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(amount));
}

function budgetCategoryName(categoryId: string): string {
    return transactionCategoriesStore.allTransactionCategoriesMap[categoryId]?.name ?? categoryId;
}

async function refreshBudgetSummary(): Promise<void> {
    await budgetStore.loadBudgets();

    // Home card is only for the total monthly budget; category-only
    // budgets still show their progress on the Budget settings page.
    if (budgetStore.budgets.total <= 0) {
        budgetProgress.value = null;
        return;
    }

    const parentMap: Record<string, string> = {};
    for (const [id, category] of Object.entries(transactionCategoriesStore.allTransactionCategoriesMap)) {
        parentMap[id] = category.parentId;
    }

    budgetProgress.value = calculateBudgetProgress(
        budgetStore.budgets,
        getLocalStore().getAll(COLLECTIONS.transactions),
        parentMap
    );
}

async function addBudgetWidgetToHomeScreen(): Promise<void> {
    try {
        const result = await pinHomeWidget();

        if (result.requested) {
            showToast(tt('Confirm on your home screen to add the widget'));
        } else if (result.supported) {
            showToast(tt('Widget pin request was not accepted'));
        } else {
            showToast(tt('Long press your home screen, open Widgets and add Monthly Expense'));
        }
    } catch {
        showToast(tt('Long press your home screen, open Widgets and add Monthly Expense'));
    }
}

function init(): void {
    // First-time onboarding (Name → Account → Expense → Income → Transfer → Welcome)
    // is handled centrally by MobileApp.vue.

    if (isUserLogined() && isUserUnlocked()) {
        loading.value = true;

        const promises: Promise<unknown>[] = [
            getShareCacheImageBlob(),
            accountsStore.loadAllAccounts({ force: false }),
            transactionCategoriesStore.loadAllCategories({ force: false }),
            transactionTemplatesStore.loadAllNormalTemplates({ force: false }),
            ...reloadOverviewData(false)
        ];

        Promise.all(promises).then(responses => {
            if (responses[0] && responses[0] instanceof Blob) {
                aiImageRecognitionSheet.value?.loadImage(responses[0]);
                showAIReceiptImageRecognitionSheet.value = true;
            }

            void refreshBudgetSummary();
            loading.value = false;
        }).catch(error => {
            loading.value = false;

            if (!error.processed) {
                showToast(error.message || error);
            }
        });
    }
}

function reload(done?: () => void): void {
    const force = !!done;
    const promises: Promise<unknown>[] = reloadOverviewData(force);

    if (promises.length < 1) {
        done?.();
        return;
    }

    Promise.all(promises).then(() => {
        done?.();
        void refreshBudgetSummary();

        if (force) {
            showToast('Data has been updated');
        }
    }).catch(error => {
        done?.();

        if (!error.processed) {
            showToast(error.message || error);
        }
    });
}

function reloadOverviewData(force: boolean): Promise<unknown>[] {
    const requirements: PartialRecord<OverviewWidgetDataRequirement, boolean> = getOverviewDataRequirements(layout.value, MOBILE_OVERVIEW_WIDGET_DEFINITIONS);
    const promises: Promise<unknown>[] = [];

    if (requirements[OverviewWidgetDataRequirement.TransactionOverview]) {
        promises.push(overviewStore.loadTransactionOverview({
            force: force,
            months: getOverviewTransactionOverviewMonths(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.AccountUnreconciledTransactionCounts]) {
        promises.push(overviewStore.loadTransactionUnreconciledCounts({
            force: force,
            accountIds: getOverviewUnreconciledTransactionAccountIds(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.TransactionCategoryStatistics]) {
        for (const dateType of getOverviewTransactionCategoryStatisticDateTypes(layout.value)) {
            promises.push(overviewStore.loadTransactionCategoryStatistics({
                force: force,
                dateType: dateType
            }));
        }
    }

    if (requirements[OverviewWidgetDataRequirement.AssetTrends]) {
        promises.push(overviewStore.loadTransactionAssetTrends({
            force: force,
            months: getOverviewAssetTrendMonths(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.RecentTransactions]) {
        promises.push(overviewStore.loadRecentTransactions({
            force: force,
            queries: getOverviewRecentTransactionsQueries(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.CurrentMonthTransactions]) {
        promises.push(overviewStore.loadCurrentMonthTransactions({
            force: force
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.DailyTransactionAmounts]) {
        promises.push(overviewStore.loadTransactionDailyAmounts({
            force: force,
            months: getOverviewCalendarHeatmapMonths(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.CurrentMonthScheduledTransactions]) {
        promises.push(overviewStore.loadCurrentMonthScheduledTransactions());
    }

    return promises;
}

function addByRecognizingClipboardText(): void {
    if (navigator.clipboard && isFunction(navigator.clipboard.readText) && !isiOS()) {
        navigator.clipboard.readText().then(text => {
            const clipboardText = text && text.trim() ? text.trim() : '';
            props.f7router.navigate('/transaction/add', {
                props: {
                    autoRecognizeClipboardText: clipboardText,
                }
            });
        }).catch(error => {
            logger.error('failed to read clipboard', error);
            props.f7router.navigate('/transaction/add', {
                props: {
                    autoRecognizeClipboardText: '',
                }
            });
        });
    } else {
        props.f7router.navigate('/transaction/add', {
            props: {
                autoRecognizeClipboardText: '',
            }
        });
    }
}

function onReceiptRecognitionChanged(result: AIImageRecognitionResult): void {
    const recognizedResponse = result.response;
    const autoUploadRecognizedImage = settingsStore.appSettings.autoUploadTransactionPictureForAIRecognition;
    const params: string[] = [];

    if (recognizedResponse.type) {
        params.push(`type=${recognizedResponse.type}`);
    }

    if (recognizedResponse.time) {
        params.push(`time=${recognizedResponse.time}`);
    }

    if (recognizedResponse.categoryId) {
        params.push(`categoryId=${recognizedResponse.categoryId}`);
    }

    if (recognizedResponse.sourceAccountId) {
        params.push(`accountId=${recognizedResponse.sourceAccountId}`);
    }

    if (recognizedResponse.destinationAccountId) {
        params.push(`destinationAccountId=${recognizedResponse.destinationAccountId}`);
    }

    if (recognizedResponse.sourceAmount) {
        params.push(`amount=${recognizedResponse.sourceAmount}`);
    }

    if (recognizedResponse.destinationAmount) {
        params.push(`destinationAmount=${recognizedResponse.destinationAmount}`);
    }

    if (recognizedResponse.tagIds) {
        params.push(`tagIds=${recognizedResponse.tagIds.join(',')}`);
    }

    if (recognizedResponse.comment) {
        params.push(`comment=${encodeURIComponent(recognizedResponse.comment)}`);
    }

    params.push(`noTransactionDraft=true`);

    props.f7router.navigate(`/transaction/add?${params.join('&')}`, {
        props: {
            autoUploadPicture: autoUploadRecognizedImage ? result.imageFile : undefined,
        }
    });
}

function onSpeechRecognitionConfirm(text: string): void {
    const parsed = parseBanglaVoiceTransaction(text);
    const params: string[] = [`type=${parsed.type}`];

    if (parsed.amountMinor !== null && parsed.amountMinor > 0) {
        params.push(`amount=${parsed.amountMinor}`);
    }

    if (parsed.accountHint) {
        const hint = parsed.accountHint.toLowerCase();
        const matchedAccount = accountsStore.allAccounts.find(acc => acc.name.toLowerCase().includes(hint));
        if (matchedAccount) {
            params.push(`accountId=${matchedAccount.id}`);
        }
    }

    if (parsed.categoryHint) {
        const hint = parsed.categoryHint.toLowerCase();
        const matchedCategory = Object.values(transactionCategoriesStore.allTransactionCategoriesMap).find(cat =>
            cat.name.toLowerCase().includes(hint)
        );
        if (matchedCategory) {
            params.push(`categoryId=${matchedCategory.id}`);
        }
    }

    if (parsed.comment) {
        params.push(`comment=${encodeURIComponent(parsed.comment)}`);
    }

    params.push('noTransactionDraft=true');
    props.f7router.navigate(`/transaction/add?${params.join('&')}`);
}

function onNavigate(type: MobileOverviewWidgetNavigationType, path?: string): void {
    if (type === MobileOverviewWidgetNavigationType.Url && path) {
        props.f7router.navigate(path);
    } else if (type === MobileOverviewWidgetNavigationType.AIClipboardTextRecognition) {
        addByRecognizingClipboardText();
    } else if (type === MobileOverviewWidgetNavigationType.AIImageRecognition) {
        showAIReceiptImageRecognitionSheet.value = true;
    } else if (type === MobileOverviewWidgetNavigationType.SpeechRecognition) {
        showSpeechRecognitionSheet.value = true;
    }
}

function onPageAfterIn(): void {
    if (!loading.value) {
        reload();
    }
}

init();
</script>

<style>
.home-summary-card {
    background-color: var(--f7-color-yellow);
}

.home-summary-card .home-summary-month {
    font-size: 1.3em;
}

.home-summary-card .month-expense {
    font-size: 1.5em;
}

.home-summary-card .home-summary-misc {
    opacity: 0.6;
}

.home-summary-misc > span {
    margin-inline-end: 4px;
}

.home-summary-misc > span:last-child {
    margin-inline-end: 0;
}

.dark .home-summary-card {
    background-color: var(--f7-theme-color);
}

.dark .home-summary-card a {
    color: var(--f7-text-color);
    opacity: 0.6;
}

.overview-transaction-list .item-title > div {
    overflow: hidden;
    text-overflow: ellipsis;
}

.overview-transaction-list .item-after {
    max-width: 100%;
}

.overview-transaction-list .overview-transaction-footer {
    padding-top: 6px;
    font-size: var(--ebk-large-footer-font-size);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.overview-transaction-list .overview-transaction-footer > span {
    margin-inline-end: 4px;
}

.overview-transaction-list .overview-transaction-amount {
    max-width: 100%;
}

.overview-transaction-list .overview-transaction-amount > div {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
}

.tabbar.main-tabbar .link i + span.tabbar-label {
    margin-top: var(--ebk-icon-text-margin);
}

.tabbar.main-tabbar .link i.ebk-tarbar-big-icon {
    font-size: var(--ebk-big-icon-button-size);
    width: var(--ebk-big-icon-button-size);
    height: var(--ebk-big-icon-button-size);
    line-height: var(--ebk-big-icon-button-size);
}

.template-popover-menu .popover-inner {
    max-height: 400px;
    overflow-y: auto;
}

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
