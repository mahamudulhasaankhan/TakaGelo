<template>
    <f7-segmented round class="add-transaction-button-group margin-horizontal" v-if="showDropdownMenu && hasTransactionAddMenuItems">
        <f7-button round large fill :icon-f7="finalDefaultActionIcon" :text="finalDefaultActionText" :style="buttonStyle"
                   @click="executeDefaultAction" />
        <f7-button round large fill class="add-transaction-menu-button" icon-f7="chevron_down"
                   :style="buttonStyle"
                   :popover-open="`.add-transaction-button-widget-popover-menu-${widgetId}`"
                   :aria-label="tt('More')"/>
    </f7-segmented>

    <f7-segmented round class="add-transaction-button-group margin-horizontal" v-else-if="!showDropdownMenu || !hasTransactionAddMenuItems" >
        <f7-button round large fill :icon-f7="finalDefaultActionIcon" :text="finalDefaultActionText" :style="buttonStyle"
                   @click="executeDefaultAction" />
    </f7-segmented>

    <f7-popover class="add-transaction-button-widget-popover-menu" :class="`add-transaction-button-widget-popover-menu-${widgetId}`">
        <f7-list dividers>
            <f7-list-item key="AddExpense" link="#" no-chevron popover-close
                          :title="tt('Expense')"
                          @click="emit('navigate', MobileOverviewWidgetNavigationType.Url, '/transaction/add?type=3')">
                <template #media>
                    <f7-icon f7="arrow_down_circle"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item key="AddIncome" link="#" no-chevron popover-close
                          :title="tt('Income')"
                          @click="emit('navigate', MobileOverviewWidgetNavigationType.Url, '/transaction/add?type=2')">
                <template #media>
                    <f7-icon f7="arrow_up_circle"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item key="AddTransfer" link="#" no-chevron popover-close
                          :title="tt('Transfer')"
                          @click="emit('navigate', MobileOverviewWidgetNavigationType.Url, '/transaction/add?type=4')">
                <template #media>
                    <f7-icon f7="arrow_left_arrow_right"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item key="AddSplitBill" link="#" no-chevron popover-close
                          :title="tt('Split Bill with Friends')"
                          @click="emit('navigate', MobileOverviewWidgetNavigationType.Url, '/friend/split/add')">
                <template #media>
                    <f7-icon f7="person_2_square_stack"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item key="AddTransaction" link="#" popover-close
                          :title="tt('Add Transaction')"
                          @click="emit('navigate', MobileOverviewWidgetNavigationType.Url, '/transaction/add')"
                          v-if="finalDefaultAction !== AddTransactionButtonDefaultAction.AddTransaction">
                <template #media>
                    <f7-icon f7="plus"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item key="AIClipboardTextRecognition" link="#" no-chevron popover-close
                          :title="tt('AI Clipboard Text Recognition')"
                          @click="emit('navigate', MobileOverviewWidgetNavigationType.AIClipboardTextRecognition)"
                          v-if="isTransactionFromAITextRecognitionEnabled() && finalDefaultAction !== AddTransactionButtonDefaultAction.AIClipboardTextRecognition">
                <template #media>
                    <f7-icon f7="wand_stars"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item key="AIImageRecognition" link="#" no-chevron popover-close
                          :title="tt('AI Image Recognition')"
                          @click="emit('navigate', MobileOverviewWidgetNavigationType.AIImageRecognition)"
                          v-if="isTransactionFromAIImageRecognitionEnabled() && finalDefaultAction !== AddTransactionButtonDefaultAction.AIImageRecognition">
                <template #media>
                    <f7-icon f7="wand_stars"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item key="SpeechRecognition" link="#" no-chevron popover-close
                          :title="tt('Speech Recognition')"
                          @click="emit('navigate', MobileOverviewWidgetNavigationType.SpeechRecognition)"
                          v-if="isTransactionFromSpeechRecognitionEnabled() && finalDefaultAction !== AddTransactionButtonDefaultAction.SpeechRecognition">
                <template #media>
                    <f7-icon f7="mic_fill"></f7-icon>
                </template>
            </f7-list-item>
            <f7-list-item popover-close link="#" :key="template.id" :title="template.name"
                          @click="emit('navigate', MobileOverviewWidgetNavigationType.Url, '/transaction/add?templateId=' + template.id)"
                          v-for="template in finalTransactionTemplates">
                <template #media>
                    <f7-icon f7="doc_plaintext"></f7-icon>
                </template>
            </f7-list-item>
        </f7-list>
    </f7-popover>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useEnvironmentsStore } from '@/stores/environment.ts';
import { useTransactionTemplatesStore } from '@/stores/transactionTemplate.ts';

import type { ColorValue } from '@/core/color.ts';
import { MobileOverviewWidgetNavigationType, AddTransactionButtonDefaultAction } from '@/core/overview_layout.ts';

import { DEFAULT_MOBILE_ADD_TRANSACTION_BUTTON_BACKGROUND_COLOR } from '@/consts/color.ts';

import type { TransactionTemplate } from '@/models/transaction_template.ts';

import { getContrastTextColor } from '@/lib/color.ts';
import {
    isTransactionFromAITextRecognitionEnabled,
    isTransactionFromAIImageRecognitionEnabled,
    isTransactionFromSpeechRecognitionEnabled
} from '@/lib/server_settings.ts';

const props = defineProps<{
    widgetId: string;
    title?: string;
    defaultAction?: AddTransactionButtonDefaultAction;
    templateId?: string;
    showDropdownMenu: boolean;
    lightBackgroundColor?: ColorValue;
    darkBackgroundColor?: ColorValue;
}>();

const emit = defineEmits<{
    (e: 'navigate', type: MobileOverviewWidgetNavigationType, path?: string): void;
}>();

const { tt } = useI18n();

const environmentsStore = useEnvironmentsStore();
const transactionTemplatesStore = useTransactionTemplatesStore();

const allNormalTransactionTemplates = computed<TransactionTemplate[]>(() => transactionTemplatesStore.allVisibleNormalTemplates);
const defaultTemplate = computed<TransactionTemplate | undefined>(() => transactionTemplatesStore.allNormalTransactionTemplatesMap[props.templateId ?? '']);

const finalDefaultAction = computed<AddTransactionButtonDefaultAction>(() => {
    if (props.defaultAction === AddTransactionButtonDefaultAction.AddTransactionFromTemplate && defaultTemplate.value) {
        return AddTransactionButtonDefaultAction.AddTransactionFromTemplate;
    } else if (props.defaultAction === AddTransactionButtonDefaultAction.AIClipboardTextRecognition && isTransactionFromAITextRecognitionEnabled()) {
        return AddTransactionButtonDefaultAction.AIClipboardTextRecognition;
    } else if (props.defaultAction === AddTransactionButtonDefaultAction.AIImageRecognition && isTransactionFromAIImageRecognitionEnabled()) {
        return AddTransactionButtonDefaultAction.AIImageRecognition;
    } else if (props.defaultAction === AddTransactionButtonDefaultAction.SpeechRecognition && isTransactionFromSpeechRecognitionEnabled()) {
        return AddTransactionButtonDefaultAction.SpeechRecognition;
    }

    return AddTransactionButtonDefaultAction.AddTransaction;
});

const finalDefaultActionIcon = computed<string>(() => {
    if (finalDefaultAction.value === AddTransactionButtonDefaultAction.AIClipboardTextRecognition || finalDefaultAction.value === AddTransactionButtonDefaultAction.AIImageRecognition) {
        return 'wand_stars';
    } else if (finalDefaultAction.value === AddTransactionButtonDefaultAction.SpeechRecognition) {
        return 'mic_fill';
    }

    return 'plus';
});

const finalDefaultActionText = computed<string>(() => {
    if (props.title) {
        return props.title;
    }

    if (finalDefaultAction.value === AddTransactionButtonDefaultAction.AddTransactionFromTemplate && defaultTemplate.value) {
        return defaultTemplate.value.name;
    } else if (finalDefaultAction.value === AddTransactionButtonDefaultAction.AIClipboardTextRecognition) {
        return tt('AI Clipboard Text Recognition');
    } else if (finalDefaultAction.value === AddTransactionButtonDefaultAction.AIImageRecognition) {
        return tt('AI Image Recognition');
    } else if (finalDefaultAction.value === AddTransactionButtonDefaultAction.SpeechRecognition) {
        return tt('Speech Recognition');
    }

    return tt('Add Transaction');
});

const finalTransactionTemplates = computed<TransactionTemplate[]>(() => {
    if (finalDefaultAction.value === AddTransactionButtonDefaultAction.AddTransactionFromTemplate && defaultTemplate.value) {
        return allNormalTransactionTemplates.value.filter((template: TransactionTemplate) => template.id !== defaultTemplate.value?.id);
    }

    return allNormalTransactionTemplates.value;
});

function executeDefaultAction(): void {
    if (finalDefaultAction.value === AddTransactionButtonDefaultAction.AddTransactionFromTemplate && defaultTemplate.value) {
        emit('navigate', MobileOverviewWidgetNavigationType.Url, '/transaction/add?templateId=' + defaultTemplate.value.id);
    } else if (finalDefaultAction.value === AddTransactionButtonDefaultAction.AIClipboardTextRecognition) {
        emit('navigate', MobileOverviewWidgetNavigationType.AIClipboardTextRecognition);
    } else if (finalDefaultAction.value === AddTransactionButtonDefaultAction.AIImageRecognition) {
        emit('navigate', MobileOverviewWidgetNavigationType.AIImageRecognition);
    } else if (finalDefaultAction.value === AddTransactionButtonDefaultAction.SpeechRecognition) {
        emit('navigate', MobileOverviewWidgetNavigationType.SpeechRecognition);
    } else {
        emit('navigate', MobileOverviewWidgetNavigationType.Url, '/transaction/add');
    }
}

const isDarkMode = computed<boolean>(() => environmentsStore.framework7DarkMode || false);
const backgroundColor = computed<ColorValue>(() => isDarkMode.value ?
    props.darkBackgroundColor ?? DEFAULT_MOBILE_ADD_TRANSACTION_BUTTON_BACKGROUND_COLOR :
    props.lightBackgroundColor ?? DEFAULT_MOBILE_ADD_TRANSACTION_BUTTON_BACKGROUND_COLOR);

const buttonStyle = computed<Record<string, string>>((): Record<string, string> => {
    if (backgroundColor.value === DEFAULT_MOBILE_ADD_TRANSACTION_BUTTON_BACKGROUND_COLOR) {
        return {};
    }

    return {
        '--f7-button-fill-bg-color': `#${backgroundColor.value}`,
        '--f7-button-fill-pressed-bg-color': `color-mix(in srgb, #${backgroundColor.value}, white 20%)`,
        '--f7-button-fill-text-color': `#${getContrastTextColor(backgroundColor.value)}`
    };
});

// The popover always contains the Expense/Income/Transfer/Split Bill shortcuts.
const hasTransactionAddMenuItems = computed<boolean>(() => true);
</script>

<style>
.add-transaction-button-group .add-transaction-menu-button {
    flex: 0 0 var(--f7-button-large-height);
    width: var(--f7-button-large-height);
    border-left: 1px solid var(--f7-segmented-raised-divider-color);

    > .icon {
        padding-inline-end: 2px;
    }
}

.add-transaction-button-widget-popover-menu .popover-inner {
    max-height: 400px;
    overflow-y: auto;
}
</style>
