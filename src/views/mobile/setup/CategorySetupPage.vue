<template>
    <f7-page @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-left>
                <f7-link icon-f7="chevron_left" :class="{ 'disabled': submitting }" @click="goBack()">{{ tt('Back') }}</f7-link>
            </f7-nav-left>
            <f7-nav-title>{{ stepConfig.title }}</f7-nav-title>
            <f7-nav-right>
                <f7-link :class="{ 'disabled': submitting }" @click="skip()">{{ tt('Skip') }}</f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-block class="setup-step-header margin-top margin-bottom-half">
            <div class="setup-step-meta">
                <span class="setup-step-badge">{{ tt('Step') }} {{ stepConfig.stepNumber }} / 5</span>
                <f7-link class="setup-select-toggle" @click="toggleSelectAll()">
                    {{ isAllSelected ? tt('Deselect All') : tt('Select All') }}
                </f7-link>
            </div>
            <div class="setup-step-progress">
                <span class="setup-step-progress-bar" :style="{ width: `${stepConfig.progress}%` }"></span>
            </div>
            <div class="setup-step-description">
                {{ stepConfig.description }}
            </div>
        </f7-block>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-item
                v-for="item in presetCategories"
                :key="item.key"
                checkbox
                :checked="selectedKeys.includes(item.key)"
                :title="item.category.name"
                :footer="item.subNames"
                :after="alreadyExists(item.category.name) ? tt('Added') : ''"
                :class="{ 'disabled': submitting || alreadyExists(item.category.name) }"
                @change="toggleCategory(item.key, ($event.target as HTMLInputElement).checked)"
            >
                <template #media>
                    <ItemIcon
                        :icon-type="getCategoryIconType(item.category.iconType)"
                        :icon-id="item.category.icon"
                        :color="item.category.color"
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

import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';

import { type LocalizedPresetCategory, CategoryType } from '@/core/category.ts';
import { getCategoryIconType } from '@/lib/icon.ts';
import { localizedPresetCategoriesToTransactionCategoryCreateWithSubCategories } from '@/lib/category.ts';

type SetupCategoryStep = 'expense' | 'income' | 'transfer';

interface StepConfig {
    readonly key: SetupCategoryStep;
    readonly categoryType: CategoryType;
    readonly stepNumber: number;
    readonly progress: number;
    readonly title: string;
    readonly description: string;
    readonly prevRoute: string;
    readonly prevStep: string;
    readonly nextRoute: string;
    readonly nextStep: string;
}

interface PresetCategoryItem {
    readonly key: string;
    readonly category: LocalizedPresetCategory;
    readonly subNames: string;
}

const props = defineProps<{
    f7route: Router.Route;
    f7router: Router.Router;
}>();

const { tt, getCurrentLanguageTag, getAllTransactionDefaultCategories } = useI18n();
const { showToast } = useI18nUIComponents();

const transactionCategoriesStore = useTransactionCategoriesStore();

const submitting = ref<boolean>(false);
const selectedKeys = ref<string[]>([]);

const currentStep = computed<SetupCategoryStep>(() => {
    const raw = (props.f7route.params?.['type'] || 'expense').toString().toLowerCase();
    if (raw === 'income' || raw === 'transfer') {
        return raw;
    }
    return 'expense';
});

const stepConfig = computed<StepConfig>(() => {
    switch (currentStep.value) {
        case 'income':
            return {
                key: 'income',
                categoryType: CategoryType.Income,
                stepNumber: 4,
                progress: 80,
                title: tt('Income Categories'),
                description: tt('Select the income categories you want to start with. You can edit them later.'),
                prevRoute: '/setup/category/expense',
                prevStep: 'expense',
                nextRoute: '/setup/category/transfer',
                nextStep: 'transfer'
            };
        case 'transfer':
            return {
                key: 'transfer',
                categoryType: CategoryType.Transfer,
                stepNumber: 5,
                progress: 100,
                title: tt('Transfer Categories'),
                description: tt('Select the transfer categories you want to start with. You can edit them later.'),
                prevRoute: '/setup/category/income',
                prevStep: 'income',
                nextRoute: '/setup/welcome',
                nextStep: 'welcome'
            };
        case 'expense':
        default:
            return {
                key: 'expense',
                categoryType: CategoryType.Expense,
                stepNumber: 3,
                progress: 60,
                title: tt('Expense Categories'),
                description: tt('Select the expense categories you want to start with. You can edit them later.'),
                prevRoute: '/setup/account',
                prevStep: 'account',
                nextRoute: '/setup/category/income',
                nextStep: 'income'
            };
    }
});

const presetCategories = computed<PresetCategoryItem[]>(() => {
    const grouped = getAllTransactionDefaultCategories(stepConfig.value.categoryType, getCurrentLanguageTag());
    const list = grouped[stepConfig.value.categoryType] || [];
    return list.map((category, index) => ({
        key: `${stepConfig.value.key}_${index}_${category.name}`,
        category,
        subNames: category.subCategories.map(sub => sub.name).join(', ')
    }));
});

const selectableItems = computed<PresetCategoryItem[]>(() =>
    presetCategories.value.filter(item => !alreadyExists(item.category.name))
);

const isAllSelected = computed<boolean>(() =>
    selectableItems.value.length > 0 && selectableItems.value.every(item => selectedKeys.value.includes(item.key))
);

function alreadyExists(name: string): boolean {
    const existing = transactionCategoriesStore.allTransactionCategories[stepConfig.value.categoryType] || [];
    const lower = name.toLowerCase();
    return existing.some(cat => cat.name.toLowerCase() === lower);
}

function initSelection(): void {
    selectedKeys.value = selectableItems.value.map(item => item.key);
}

function toggleCategory(key: string, checked: boolean): void {
    if (checked) {
        if (!selectedKeys.value.includes(key)) {
            selectedKeys.value = [...selectedKeys.value, key];
        }
    } else {
        selectedKeys.value = selectedKeys.value.filter(item => item !== key);
    }
}

function toggleSelectAll(): void {
    if (isAllSelected.value) {
        selectedKeys.value = [];
    } else {
        selectedKeys.value = selectableItems.value.map(item => item.key);
    }
}

function goBack(): void {
    if (submitting.value) {
        return;
    }

    localStorage.setItem('takagelo_onboarding_step', stepConfig.value.prevStep);
    props.f7router.navigate(stepConfig.value.prevRoute, {
        clearPreviousHistory: true,
        browserHistory: false,
    });
}

function goNextStep(): void {
    localStorage.setItem('takagelo_onboarding_step', stepConfig.value.nextStep);
    props.f7router.navigate(stepConfig.value.nextRoute, {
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

    const toCreate = presetCategories.value
        .filter(item => selectedKeys.value.includes(item.key) && !alreadyExists(item.category.name))
        .map(item => item.category);

    if (toCreate.length < 1) {
        goNextStep();
        return;
    }

    submitting.value = true;
    showLoading(() => submitting.value);

    try {
        const submitCategories = localizedPresetCategoriesToTransactionCategoryCreateWithSubCategories(toCreate);
        await transactionCategoriesStore.addPresetCategories({
            categories: submitCategories
        });
        await transactionCategoriesStore.loadAllCategories({ force: false });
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
        showToast(message || 'Failed to save categories');
    } finally {
        submitting.value = false;
        hideLoading();
    }
}

async function onPageAfterIn(): Promise<void> {
    if (!transactionCategoriesStore.allTransactionCategoriesMap || Object.keys(transactionCategoriesStore.allTransactionCategoriesMap).length === 0) {
        try {
            await transactionCategoriesStore.loadAllCategories({ force: false });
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

.setup-step-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
}

.setup-step-badge {
    font-size: 13px;
    font-weight: 600;
    color: var(--f7-theme-color);
}

.setup-select-toggle {
    font-size: 13px;
    font-weight: 500;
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

.setup-step-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
}

.setup-step-badge {
    font-size: 13px;
    font-weight: 600;
    color: var(--f7-theme-color);
}

.setup-select-toggle {
    font-size: 13px;
    font-weight: 500;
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