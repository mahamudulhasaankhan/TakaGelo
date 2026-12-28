<template>
    <f7-list strong inset dividers class="overview-transaction-list no-margin-top margin-bottom" v-if="loading || editing || !hideWhenEmpty || hasBalance">
        <f7-list-item group-title v-if="showTitle">
            <small>{{ title || tt('Friends & Splits') }}</small>
        </f7-list-item>
        <f7-list-item class="item-title-full-line" :link="editing || loading ? undefined : '#'" @click="openFriendsPage">
            <template #title>
                <div class="display-flex justify-content-space-between align-items-center skeleton-text" v-if="loading">
                    <span>0.00</span>
                    <span>0.00</span>
                </div>
                <div class="display-flex justify-content-space-between align-items-center" v-else>
                    <div class="split-widget-col">
                        <small class="text-color-gray">{{ tt('Total Receivable') }}</small>
                        <div class="split-widget-amount text-income">{{ formatAmount(friendsStore.totalReceivable) }}</div>
                    </div>
                    <div class="split-widget-col text-align-right">
                        <small class="text-color-gray">{{ tt('Total Payable') }}</small>
                        <div class="split-widget-amount text-expense">{{ formatAmount(friendsStore.totalPayable) }}</div>
                    </div>
                    <f7-button v-if="!editing" small fill icon-f7="plus" class="split-widget-add-button" @click.stop="openNewSplit">{{ tt('New Split Bill') }}</f7-button>
                </div>
            </template>
        </f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useFriendsStore } from '@/stores/friend.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { toMinorUnits } from '@/lib/friends.ts';
import { MobileOverviewWidgetNavigationType } from '@/core/overview_layout.ts';

const props = defineProps<{
    loading: boolean;
    title?: string;
    showTitle: boolean;
    editing?: boolean;
    hideWhenEmpty?: boolean;
}>();

const hasBalance = computed<boolean>(() => friendsStore.totalReceivable > 0 || friendsStore.totalPayable > 0);

const emit = defineEmits<{
    (e: 'navigate', type: MobileOverviewWidgetNavigationType, path?: string): void;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const friendsStore = useFriendsStore();

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(toMinorUnits(amount)));
}

function openNewSplit(): void {
    if (props.loading || props.editing) {
        return;
    }
    emit('navigate', MobileOverviewWidgetNavigationType.Url, '/friend/split/add');
}

function openFriendsPage(): void {
    if (props.loading || props.editing) {
        return;
    }
    emit('navigate', MobileOverviewWidgetNavigationType.Url, '/friend/list');
}

function refresh(): void {
    friendsStore.loadFriendsData();
}

onMounted(() => {
    refresh();
});

// Refresh after the dashboard finishes (re)loading its data.
watch(() => props.loading, (newValue, oldValue) => {
    if (oldValue && !newValue) {
        refresh();
    }
});
</script>

<style scoped>
.split-widget-col {
    min-width: 0;
}

.split-widget-add-button {
    flex-shrink: 0;
    margin-inline-start: 8px;
}

.split-widget-amount {
    font-size: 1.2em;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
}
</style>
