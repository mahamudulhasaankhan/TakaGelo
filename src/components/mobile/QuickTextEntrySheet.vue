<template>
    <f7-sheet swipe-to-close swipe-handler=".swipe-handler" style="height:auto;" :opened="show" @sheet:open="onOpen" @sheet:closed="onClose">
        <f7-toolbar class="toolbar-with-swipe-handler">
            <div class="swipe-handler"></div>
            <div class="left">
                <f7-link icon-f7="xmark" :aria-label="tt('Cancel')" @click="close"></f7-link>
            </div>
            <div class="center">{{ tt('Quick Text Entry') }}</div>
            <div class="right">
                <f7-button round fill :disabled="!text.trim()" :aria-label="tt('Confirm')" @click="confirm">
                    {{ tt('Confirm') }}
                </f7-button>
            </div>
        </f7-toolbar>
        <f7-page-content>
            <div class="padding-horizontal padding-bottom padding-top-half">
                <f7-list strong inset class="no-margin">
                    <f7-list-input
                        type="textarea"
                        autocomplete="off"
                        clear-button
                        :placeholder="tt('e.g. আজকে রিকশা ভাড়া ৫০ টাকা')"
                        :value="text"
                        @input="onTextInput"
                        @input:clear="text = ''"
                    ></f7-list-input>
                </f7-list>

                <f7-list strong inset dividers class="margin-top-half no-margin-bottom" v-if="text.trim()">
                    <f7-list-item :title="tt('Type')">
                        <template #after>
                            <span>{{ typeLabel }}</span>
                        </template>
                    </f7-list-item>
                    <f7-list-item :title="tt('Amount')">
                        <template #after>
                            <span>{{ parsed.amount !== null ? parsed.amount : '-' }}</span>
                        </template>
                    </f7-list-item>
                    <f7-list-item :title="tt('Category')" v-if="parsed.categoryHint">
                        <template #after>
                            <span>{{ parsed.categoryHint }}</span>
                        </template>
                    </f7-list-item>
                    <f7-list-item :title="tt('Account')" v-if="parsed.accountHint">
                        <template #after>
                            <span>{{ parsed.accountHint }}</span>
                        </template>
                    </f7-list-item>
                </f7-list>

                <div class="margin-top-half">
                    <f7-button fill large round :disabled="!text.trim()" @click="confirm">
                        {{ tt('Confirm') }}
                    </f7-button>
                </div>
            </div>
        </f7-page-content>
    </f7-sheet>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { TransactionType } from '@/core/transaction.ts';
import { parseBanglaVoiceTransaction } from '@/lib/local/voiceParser.ts';
import { useI18n } from '@/locales/helpers.ts';

defineProps<{
    show: boolean;
}>();

const emit = defineEmits<{
    (e: 'update:show', value: boolean): void;
    (e: 'text:confirm', value: string): void;
}>();

const { tt } = useI18n();
const text = ref<string>('');

const parsed = computed(() => parseBanglaVoiceTransaction(text.value));

const typeLabel = computed<string>(() => {
    if (parsed.value.type === TransactionType.Income) {
        return tt('Income');
    } else if (parsed.value.type === TransactionType.Transfer) {
        return tt('Transfer');
    }
    return tt('Expense');
});

function onTextInput(event: Event): void {
    const target = event.target as HTMLTextAreaElement | HTMLInputElement | null;
    if (target) {
        text.value = target.value;
    }
}

function confirm(): void {
    const trimmed = text.value.trim();
    if (!trimmed) {
        return;
    }
    emit('text:confirm', trimmed);
    emit('update:show', false);
}

function close(): void {
    emit('update:show', false);
}

function onOpen(): void {
    text.value = '';
}

function onClose(): void {
    text.value = '';
}
</script>
