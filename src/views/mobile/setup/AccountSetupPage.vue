<template>
    <f7-page @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-title>{{ tt('Setup Account') }}</f7-nav-title>
            <f7-nav-right>
                <f7-link :class="{ 'disabled': submitting }" @click="skip()">{{ tt('Skip') }}</f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-block class="setup-step-header margin-top margin-bottom-half">
            <div class="setup-step-badge">{{ tt('Step') }} 2 / 5</div>
            <div class="setup-step-progress">
                <span class="setup-step-progress-bar" style="width: 40%"></span>
            </div>
            <div class="setup-step-description">
                {{ tt('Select the accounts you want to start with. You can add more later.') }}
            </div>
        </f7-block>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-item
                v-for="preset in PRESET_ACCOUNTS"
                :key="preset.id"
                checkbox
                :checked="selectedIds.includes(preset.id)"
                :title="preset.name"
                :after="alreadyExists(preset.name) ? tt('Added') : defaultCurrency"
                :class="{ 'disabled': submitting || alreadyExists(preset.name) }"
                @change="togglePreset(preset.id, ($event.target as HTMLInputElement).checked)"
            >
                <template #media>
                    <ItemIcon
                        icon-type="account"
                        :icon-id="preset.category.defaultAccountIconId"
                        :color="preset.color"
                    ></ItemIcon>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block class="setup-actions margin-vertical">
            <f7-button
                fill
                large
                color="primary"
                :disabled="submitting"
                @click="next()"
            >
                {{ tt('Next') }}
            </f7-button>
        </f7-block>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';

import { useAccountsStore } from '@/stores/account.ts';
import { useUserStore } from '@/stores/user.ts';

import { AccountCategory } from '@/core/account.ts';
import { Account } from '@/models/account.ts';
import { getCurrentUnixTime } from '@/lib/datetime.ts';
import { generateRandomUUID } from '@/lib/misc.ts';

interface PresetAccountItem {
    readonly id: string;
    readonly name: string;
    readonly category: AccountCategory;
    readonly color: string;
    readonly defaultSelected: boolean;
}

const PRESET_ACCOUNTS: readonly PresetAccountItem[] = [
    { id: 'cash', name: 'Cash', category: AccountCategory.Cash, color: '4caf50', defaultSelected: true },
    { id: 'bkash', name: 'bKash', category: AccountCategory.VirtualAccount, color: 'e2136e', defaultSelected: true },
    { id: 'nagad', name: 'Nagad', category: AccountCategory.VirtualAccount, color: 'f15a22', defaultSelected: true },
    { id: 'rocket', name: 'Rocket', category: AccountCategory.VirtualAccount, color: '8c3494', defaultSelected: false },
    { id: 'upay', name: 'Upay', category: AccountCategory.VirtualAccount, color: '0072bc', defaultSelected: false },
    { id: 'bank', name: 'Bank', category: AccountCategory.CheckingAccount, color: '2196f3', defaultSelected: true },
    { id: 'savings', name: 'Savings Account', category: AccountCategory.SavingsAccount, color: '009688', defaultSelected: false },
    { id: 'credit_card', name: 'Credit Card', category: AccountCategory.CreditCard, color: '607d8b', defaultSelected: false },
    { id: 'receivables', name: 'Receivables (Pawna)', category: AccountCategory.Receivables, color: '8bc34a', defaultSelected: false },
    { id: 'debt', name: 'Debt (Dhar)', category: AccountCategory.DebtAccount, color: 'f44336', defaultSelected: false }
];

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt } = useI18n();
const { showToast } = useI18nUIComponents();

const accountsStore = useAccountsStore();
const userStore = useUserStore();

const submitting = ref<boolean>(false);
const selectedIds = ref<string[]>([]);

const defaultCurrency = computed<string>(() => userStore.currentUserDefaultCurrency || 'BDT');

function alreadyExists(name: string): boolean {
    const lower = name.toLowerCase();
    return accountsStore.allAccounts.some(acc => acc.name.toLowerCase() === lower);
}

function initSelection(): void {
    selectedIds.value = PRESET_ACCOUNTS
        .filter(preset => preset.defaultSelected && !alreadyExists(preset.name))
        .map(preset => preset.id);
}

function togglePreset(id: string, checked: boolean): void {
    if (checked) {
        if (!selectedIds.value.includes(id)) {
            selectedIds.value = [...selectedIds.value, id];
        }
    } else {
        selectedIds.value = selectedIds.value.filter(item => item !== id);
    }
}

function goNextStep(): void {
    localStorage.setItem('takagelo_onboarding_step', 'expense');
    props.f7router.navigate('/setup/category/expense', {
        clearPreviousHistory: true,
        browserHistory: false,
    });
}

function skip(): void {
    if (submitting.value) {
        return;
    }

    goNextStep();
}

async function next(): Promise<void> {
    if (submitting.value) {
        return;
    }

    const toCreate = PRESET_ACCOUNTS.filter(preset =>
        selectedIds.value.includes(preset.id) && !alreadyExists(preset.name)
    );

    if (toCreate.length < 1) {
        goNextStep();
        return;
    }

    submitting.value = true;
    showLoading(() => submitting.value);

    const currency = defaultCurrency.value;
    const balanceTime = getCurrentUnixTime();

    try {
        for (const preset of toCreate) {
            const account = Account.createNewAccount(preset.category, currency, balanceTime);
            account.name = preset.name;
            account.color = preset.color;
            await accountsStore.saveAccount({
                account,
                subAccounts: [],
                isEdit: false,
                clientSessionId: generateRandomUUID()
            });
        }

        goNextStep();
    } catch (error: unknown) {
        if (error && typeof error === 'object' && 'isUpToDate' in error && (error as { isUpToDate?: boolean }).isUpToDate) {
            goNextStep();
            return;
        }
        const message = error instanceof Error
            ? error.message
            : (error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string')
                ? (error as { message: string }).message
                : String(error);
        showToast(message || 'Failed to save accounts');
    } finally {
        submitting.value = false;
        hideLoading();
    }
}

async function onPageAfterIn(): Promise<void> {
    if (!accountsStore.allAccounts.length) {
        try {
            await accountsStore.loadAllAccounts({ force: false });
        } catch {
            // Keep default selection even if loading fails
        }
    }

    initSelection();
}

initSelection();
</script>

<style scoped>
.setup-step-header {
    text-align: left;
}

.setup-step-badge {
    font-size: 13px;
    font-weight: 600;
    color: var(--f7-theme-color);
    margin-bottom: 8px;
}

.setup-step-progress {
    width: 100%;
    height: 6px;
    border-radius: 999px;
    background-color: rgba(128, 128, 128, 0.2);
    overflow: hidden;
    margin-bottom: 12px;
}

.setup-step-progress-bar {
    display: block;
    height: 100%;
    border-radius: 999px;
    background-color: var(--f7-theme-color);
    transition: width 0.25s ease;
}

.setup-step-description {
    font-size: 14px;
    color: var(--f7-list-item-subtitle-text-color);
    line-height: 1.4;
}

.setup-actions {
    padding-bottom: 24px;
}
</style>


<style scoped>
.setup-step-header {
    text-align: left;
}

.setup-step-badge {
    font-size: 13px;
    font-weight: 600;
    color: var(--f7-theme-color);
    margin-bottom: 8px;
}

.setup-step-progress {
    width: 100%;
    height: 6px;
    border-radius: 999px;
    background-color: rgba(128, 128, 128, 0.2);
    overflow: hidden;
    margin-bottom: 12px;
}

.setup-step-progress-bar {
    display: block;
    height: 100%;
    border-radius: 999px;
    background-color: var(--f7-theme-color);
    transition: width 0.25s ease;
}

.setup-step-description {
    font-size: 14px;
    color: var(--f7-list-item-subtitle-text-color);
    line-height: 1.4;
}

.setup-actions {
    padding-bottom: 24px;
}
</style>