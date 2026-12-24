<template>
    <f7-page>
        <f7-navbar>
            <f7-nav-title>{{ tt('Setup Account') }}</f7-nav-title>
            <f7-nav-right>{{ tt('Skip') }}</f7-nav-right>
        </f7-navbar>

        <f7-block-title>{{ tt('Choose your default accounts') }}</f7-block-title>
        <f7-block>
            {{ tt('Select the accounts you want to start with. You can add more later.') }}
        </f7-block>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-item
                v-for="account in defaultAccounts"
                :key="account.id"
                title="account.name"
                :after="account.currency"
            >
                <template #media>
                    <f7-checkbox :checked="selectedAccounts.includes(account.id)" @change="toggleAccount(account.id)"></f7-checkbox>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-list-item>
            <f7-button fill color="primary" :disabled="selectedAccounts.length === 0" @click="next()">{{ tt('Next') }}</f7-button>
        </f7-list-item>
    </f7-page>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';

import { useRootStore } from '@/stores/index.ts';

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt } = useI18n();

const rootStore = useRootStore();

const defaultAccounts = ref([
    { id: 'cash', name: 'Cash', currency: 'BDT' },
    { id: 'bank_savings', name: 'Bank Savings', currency: 'BDT' },
    { id: 'bank_current', name: 'Bank Current', currency: 'BDT' },
]);

const selectedAccounts = ref<string[]>(['cash']);

function toggleAccount(id: string): void {
    const index = selectedAccounts.value.indexOf(id);
    if (index >= 0) {
        selectedAccounts.value.splice(index, 1);
    } else {
        selectedAccounts.value.push(id);
    }
}

async function next(): Promise<void> {
    const now = Math.floor(Date.now() / 1000);
    const created: string[] = [];

    for (const account of defaultAccounts.value) {
        if (!selectedAccounts.value.includes(account.id)) {
            continue;
        }

        try {
            await rootStore.updateUserProfile({}); // ensure profile exists
            // Create account via local adapter
            const response = await fetch('v1/accounts/add.json', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: account.name,
                    category: 1,
                    type: 1,
                    icon: '',
                    iconType: 0,
                    color: '',
                    currency: account.currency,
                    balance: '0',
                    balanceTime: now,
                    comment: '',
                }),
            });

            const data = await response.json();
            if (data.success && data.result) {
                created.push(data.result.id);
            }
        } catch (error) {
            console.error('Failed to create account', account.name, error);
        }
    }

    localStorage.setItem('takagelo_onboarding_step', '2');
    props.f7router.navigate('/setup/category', {
        clearPreviousHistory: true,
        browserHistory: false,
    });
}
</script>