<template>
    <f7-page @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Preset Accounts')"></f7-nav-title>
            <f7-nav-right>
                <f7-link icon-f7="checkmark_alt" :class="{ 'disabled': submitting || selectedIds.length < 1 }" :aria-label="tt('Save')" @click="save"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-block-title class="margin-top">{{ tt('Select accounts to add') }}</f7-block-title>
        <f7-list strong inset dividers class="margin-top-half">
            <f7-list-item
                checkbox
                :key="preset.id"
                :title="preset.name"
                :after="alreadyExists(preset.name) ? tt('Added') : tt(preset.category.name)"
                :checked="selectedIds.includes(preset.id)"
                :disabled="alreadyExists(preset.name) || submitting"
                @change="togglePreset(preset.id, ($event.target as HTMLInputElement).checked)"
                v-for="preset in PRESET_ACCOUNTS"
            >
                <template #media>
                    <ItemIcon :icon-type="'account'" :icon-id="preset.category.defaultAccountIconId" :color="preset.color"></ItemIcon>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block>
            <f7-button fill large round :disabled="submitting || selectedIds.length < 1" @click="save">
                {{ tt('Add Selected Accounts') }}
            </f7-button>
        </f7-block>
    </f7-page>
</template>

<script setup lang="ts">
import { ref } from 'vue';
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

async function save(): Promise<void> {
    if (submitting.value || selectedIds.value.length < 1) {
        return;
    }

    const toCreate = PRESET_ACCOUNTS.filter(preset =>
        selectedIds.value.includes(preset.id) && !alreadyExists(preset.name)
    );

    if (toCreate.length < 1) {
        showToast('Selected accounts already exist');
        return;
    }

    submitting.value = true;
    showLoading(() => submitting.value);

    const currency = userStore.currentUserDefaultCurrency || 'BDT';
    const balanceTime = getCurrentUnixTime();
    let createdCount = 0;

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
            createdCount++;
        }

        showToast(`${createdCount} accounts added`);
        props.f7router.back();
    } catch (error: unknown) {
        if (error && typeof error === 'object' && 'isUpToDate' in error && (error as { isUpToDate?: boolean }).isUpToDate) {
            showToast(`${createdCount} accounts added`);
            props.f7router.back();
            return;
        }
        const message = error instanceof Error
            ? error.message
            : (error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string')
                ? (error as { message: string }).message
                : String(error);
        showToast(message || 'Failed to add accounts');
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
            // ignore
        }
    }
    initSelection();
}

initSelection();
</script>
