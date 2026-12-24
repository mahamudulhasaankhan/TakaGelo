<template>
    <f7-page>
        <f7-navbar>
            <f7-nav-title>{{ tt('Setup Account') }}</f7-nav-title>
            <f7-nav-right @click="skip()">{{ tt('Skip') }}</f7-nav-right>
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

import { getLocalStore, COLLECTIONS } from '@/lib/local/adapter.ts';

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt } = useI18n();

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

function skip(): void {
    localStorage.setItem('takagelo_onboarding_step', '2');
    props.f7router.navigate('/setup/category', {
        clearPreviousHistory: true,
        browserHistory: false,
    });
}

async function next(): Promise<void> {
    const now = Math.floor(Date.now() / 1000);
    const store = getLocalStore();

    await store.ready();

    for (const account of defaultAccounts.value) {
        if (!selectedAccounts.value.includes(account.id)) {
            continue;
        }

        await store.put(COLLECTIONS.accounts, {
            id: account.id,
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
            displayOrder: 1,
            hidden: false,
        });
    }

    localStorage.setItem('takagelo_onboarding_step', '2');
    props.f7router.navigate('/setup/category', {
        clearPreviousHistory: true,
        browserHistory: false,
    });
}
</script>