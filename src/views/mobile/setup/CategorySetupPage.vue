<template>
    <f7-page>
        <f7-navbar>
            <f7-nav-title>{{ tt('Setup Categories') }}</f7-nav-title>
            <f7-nav-right @click="skip()">{{ tt('Skip') }}</f7-nav-right>
        </f7-navbar>

        <f7-block-title>{{ tt('Choose default categories') }}</f7-block-title>
        <f7-block>
            {{ tt('Select categories for expense, income and transfer. You can add more later.') }}
        </f7-block>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-item
                title="{{ tt('Expense Categories') }}"
                link="#"
                @click="toggleGroup('expense')"
            >
                <template #after>
                    <f7-icon :icon="expenseGroupOpen ? 'chevron_down' : 'chevron_up'"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item
                v-if="expenseGroupOpen"
                v-for="cat in defaultExpenseCategories"
                :key="cat"
                title="cat"
            >
                <template #media>
                    <f7-checkbox :checked="selectedCategories.includes(cat)" @change="toggleCategory('expense', cat)"></f7-checkbox>
                </template>
            </f7-list-item>

            <f7-list-item
                title="{{ tt('Income Categories') }}"
                link="#"
                @click="toggleGroup('income')"
            >
                <template #after>
                    <f7-icon :icon="incomeGroupOpen ? 'chevron_down' : 'chevron_up'"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item
                v-if="incomeGroupOpen"
                v-for="cat in defaultIncomeCategories"
                :key="cat"
                title="cat"
            >
                <template #media>
                    <f7-checkbox :checked="selectedCategories.includes(cat)" @change="toggleCategory('income', cat)"></f7-checkbox>
                </template>
            </f7-list-item>

            <f7-list-item
                title="{{ tt('Transfer Categories') }}"
                link="#"
                @click="toggleGroup('transfer')"
            >
                <template #after>
                    <f7-icon :icon="transferGroupOpen ? 'chevron_down' : 'chevron_up'"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item
                v-if="transferGroupOpen"
                v-for="cat in defaultTransferCategories"
                :key="cat"
                title="cat"
            >
                <template #media>
                    <f7-checkbox :checked="selectedCategories.includes(cat)" @change="toggleCategory('transfer', cat)"></f7-checkbox>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-list-item>
            <f7-button fill color="primary" :disabled="selectedCategories.length === 0" @click="next()">{{ tt('Next') }}</f7-button>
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

const defaultExpenseCategories = ref([
    'Food', 'Transport', 'Bills', 'Entertainment', 'Health', 'Shopping', 'Other',
]);
const defaultIncomeCategories = ref([
    'Salary', 'Freelance', 'Business', 'Gift', 'Other',
]);
const defaultTransferCategories = ref([
    'Transfer',
]);

const expenseGroupOpen = ref(true);
const incomeGroupOpen = ref(true);
const transferGroupOpen = ref(true);
const selectedCategories = ref<string[]>(['Food', 'Salary']);

function toggleGroup(group: string): void {
    if (group === 'expense') expenseGroupOpen.value = !expenseGroupOpen.value;
    if (group === 'income') incomeGroupOpen.value = !incomeGroupOpen.value;
    if (group === 'transfer') transferGroupOpen.value = !transferGroupOpen.value;
}

function toggleCategory(group: string, name: string): void {
    const index = selectedCategories.value.indexOf(name);
    if (index >= 0) {
        selectedCategories.value.splice(index, 1);
    } else {
        selectedCategories.value.push(name);
    }
}

function skip(): void {
    localStorage.setItem('takagelo_onboarding_step', '3');
    props.f7router.navigate('/setup/welcome', {
        clearPreviousHistory: true,
        browserHistory: false,
    });
}

async function next(): Promise<void> {
    const store = getLocalStore();
    await store.ready();

    const typeMap: Record<string, number> = {
        expense: 3,
        income: 2,
        transfer: 4,
    };

    const allCategories = [
        ...defaultExpenseCategories.value.map(c => ({ name: c, type: 'expense' })),
        ...defaultIncomeCategories.value.map(c => ({ name: c, type: 'income' })),
        ...defaultTransferCategories.value.map(c => ({ name: c, type: 'transfer' })),
    ];

    let order = 1;
    for (const cat of allCategories) {
        if (!selectedCategories.value.includes(cat.name)) {
            continue;
        }

        await store.put(COLLECTIONS.categories, {
            id: cat.name.toLowerCase().replace(/\s+/g, '_'),
            name: cat.name,
            type: typeMap[cat.type],
            parentId: '0',
            icon: '',
            iconType: 0,
            color: '',
            comment: '',
            displayOrder: order++,
            hidden: false,
        });
    }

    localStorage.setItem('takagelo_onboarding_step', '3');
    props.f7router.navigate('/setup/welcome', {
        clearPreviousHistory: true,
        browserHistory: false,
    });
}
</script>