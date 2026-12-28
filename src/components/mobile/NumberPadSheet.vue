<template>
    <f7-sheet swipe-to-close swipe-handler=".swipe-handler" class="numpad-sheet" style="height: auto"
              :data-numpad-id="sheetInstanceId"
              :backdrop="false"
              :opened="show" @sheet:open="onSheetOpen" @sheet:close="onSheetClose" @sheet:closed="onSheetClosed">
        <div class="swipe-handler"></div>
        <f7-page-content class="margin-top no-padding-top">
            <div class="margin-top padding-horizontal" v-if="hint">
                <span>{{ hint }}</span>
            </div>
            <div class="numpad-voice-status padding-horizontal" v-if="voiceListening">
                <span>{{ voiceInterim || tt('speechRecognition.listening') }}</span>
            </div>
            <div class="numpad-values" @click="onDisplayValueClick">
                <span :id="`numpad-value-${sheetInstanceId}`" class="numpad-value" :class="currentDisplayNumClass">{{ currentDisplay }}</span>
                <div class="numpad-value-actions">
                    <f7-button round class="numpad-value-action" :class="{ 'numpad-voice-listening': voiceListening }"
                               :icon-f7="voiceListening ? 'stop_fill' : 'mic_fill'"
                               :aria-label="tt('speechRecognition.start')"
                               v-if="voiceEnabled && voiceSupported" @click.stop="toggleVoice"></f7-button>
                    <f7-button round class="numpad-value-action" icon-f7="chevron_down"
                               :aria-label="tt('Hide')" @click.stop="close"></f7-button>
                </div>
            </div>

            <f7-popover class="paste-context-menu-popover" :target-el="`#numpad-value-${sheetInstanceId}`"
                        v-model:opened="showPastePopover">
                <f7-list class="paste-context-menu">
                    <f7-list-item link="#" no-chevron popover-close
                                  :title="tt('Paste')" @click="paste"></f7-list-item>
                </f7-list>
            </f7-popover>

            <div class="numpad-buttons">
                <f7-button class="numpad-button numpad-button-num" @pointerup="inputNum(1)">
                    <span class="numpad-button-text numpad-button-text-normal">{{ digits[1] }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num" @pointerup="inputNum(2)">
                    <span class="numpad-button-text numpad-button-text-normal">{{ digits[2] }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num no-right-border" @pointerup="inputNum(3)">
                    <span class="numpad-button-text numpad-button-text-normal">{{ digits[3] }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num" @pointerup="inputNum(4)">
                    <span class="numpad-button-text numpad-button-text-normal">{{ digits[4] }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num" @pointerup="inputNum(5)">
                    <span class="numpad-button-text numpad-button-text-normal">{{ digits[5] }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num no-right-border" @pointerup="inputNum(6)">
                    <span class="numpad-button-text numpad-button-text-normal">{{ digits[6] }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num" @pointerup="inputNum(7)">
                    <span class="numpad-button-text numpad-button-text-normal">{{ digits[7] }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num" @pointerup="inputNum(8)">
                    <span class="numpad-button-text numpad-button-text-normal">{{ digits[8] }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num no-right-border" @pointerup="inputNum(9)">
                    <span class="numpad-button-text numpad-button-text-normal">{{ digits[9] }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num no-bottom-border" @pointerup="inputDecimalSeparator()"
                        v-if="supportDecimalSeparator">
                    <span class="numpad-button-text numpad-button-text-normal">{{ decimalSeparator }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num no-bottom-border" @pointerup="inputDoubleNum(0)"
                        v-if="!supportDecimalSeparator">
                    <span class="numpad-button-text numpad-button-text-normal">{{ `${digits[0]}${digits[0]}` }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num no-bottom-border" @pointerup="inputNum(0)">
                    <span class="numpad-button-text numpad-button-text-normal">{{ digits[0] }}</span>
                </f7-button>
                <f7-button class="numpad-button numpad-button-num no-right-border no-bottom-border" :aria-label="tt('Delete')" @pointerup="backspace" @taphold="clear()">
                    <span class="numpad-button-text numpad-button-text-normal">
                        <f7-icon class="icon-with-direction" f7="delete_left"></f7-icon>
                    </span>
                </f7-button>
            </div>
        </f7-page-content>
    </f7-sheet>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue';
import type { Sheet, Popover } from 'framework7/types';
import { f7ready } from 'framework7-vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, isiOS } from '@/lib/ui/mobile.ts';

import { type BigDecimal, NumeralSystem } from '@/core/numeral.ts';
import { ALL_CURRENCIES } from '@/consts/currency.ts';
import { isNumber } from '@/lib/common.ts';
import { parseBigDecimal, isBigDecimal } from '@/lib/numeral.ts';
import { speechService, BENGALI_BD, hasSeenVoiceDisclosure, markVoiceDisclosureSeen } from '@/lib/speech.ts';
import { parseBanglaVoiceTransaction, type ParsedVoiceTransaction } from '@/lib/local/voiceParser.ts';
import logger from '@/lib/logger.ts';

const props = defineProps<{
    modelValue: number;
    minValue?: number;
    maxValue?: number;
    currency?: string;
    flipNegative?: boolean;
    hint?: string;
    show: boolean;
    voiceEnabled?: boolean;
}>();

const emit = defineEmits<{
    (e: 'update:modelValue', value: number): void;
    (e: 'update:show', value: boolean): void;
    (e: 'voice:result', value: ParsedVoiceTransaction): void;
}>();

const {
    tt,
    getAllLocalizedDigits,
    getCurrentNumeralSystemType,
    getCurrentDecimalSeparator,
    parseAmountFromLocalizedNumerals,
    parseAmountFromWesternArabicNumerals,
    formatAmountToWesternArabicNumeralsWithoutDigitGrouping,
    appendDigitGroupingSymbolAndDecimalSeparator
} = useI18n();
const { showToast, showConfirm } = useI18nUIComponents();

const isSupportClipboard = !!navigator.clipboard;
const sheetInstanceId = `numpad-${Math.random().toString(36).slice(2, 10)}`;

const currentValue = ref<string>(getInitedStringValue(props.modelValue, props.flipNegative));
const pastingAmount = ref<boolean>(false);
const showPastePopover = ref<boolean>(false);

let listenersAttached = false;
let hasAppliedPadding = false;

const numeralSystem = computed<NumeralSystem>(() => getCurrentNumeralSystemType());

const digits = computed<string[]>(() => getAllLocalizedDigits());
const decimalSeparator = computed<string>(() => getCurrentDecimalSeparator());

const supportDecimalSeparator = computed<boolean>(() => {
    if (!props.currency || !ALL_CURRENCIES[props.currency] || !isNumber(ALL_CURRENCIES[props.currency]!.fraction)) {
        return true;
    }

    return (ALL_CURRENCIES[props.currency]!.fraction as number) > 0;
});

const currentDisplay = computed<string>(() => {
    let finalCurrentValue = currentValue.value;
    let currentValueSuffix = '';

    if (finalCurrentValue && finalCurrentValue[finalCurrentValue.length - 1] === decimalSeparator.value) {
        finalCurrentValue = finalCurrentValue.substring(0, finalCurrentValue.length - 1);
        currentValueSuffix = decimalSeparator.value;
    }

    finalCurrentValue = appendDigitGroupingSymbolAndDecimalSeparator(numeralSystem.value.replaceWesternArabicDigitsToLocalizedDigits(finalCurrentValue));

    if (currentValueSuffix) {
        finalCurrentValue += currentValueSuffix;
    }

    return finalCurrentValue;
});

const currentDisplayNumClass = computed<string>(() => {
    if (currentDisplay.value && currentDisplay.value.length >= 28) {
        return 'numpad-value-extra-small';
    } else if (currentDisplay.value && currentDisplay.value.length >= 22) {
        return 'numpad-value-small';
    } else if (currentDisplay.value && currentDisplay.value.length >= 16) {
        return 'numpad-value-normal';
    } else {
        return 'numpad-value-large';
    }
});

function emitLiveValue(): void {
    let value: number = parseAmountFromWesternArabicNumerals(currentValue.value);

    if (Number.isNaN(value) || !Number.isFinite(value)) {
        value = 0;
    }

    if (props.flipNegative) {
        value = -value;
    }

    emit('update:modelValue', value);
}

function getInitedStringValue(value: number, flipNegative?: boolean): string {
    if (flipNegative) {
        value = -value;
    }

    return getStringValue(parseBigDecimal(value), true);
}

function getStringValue(value: BigDecimal, hideZero: boolean): string {
    if (!isBigDecimal(value)) {
        return '';
    }

    const textualNumber = formatAmountToWesternArabicNumeralsWithoutDigitGrouping(value, props.currency);

    const decimalSeparator = getCurrentDecimalSeparator();
    const decimalSeparatorPos = textualNumber.indexOf(decimalSeparator);

    if (decimalSeparatorPos < 0) {
        if (hideZero && textualNumber === NumeralSystem.WesternArabicNumerals.digitZero) {
            return '';
        }

        return textualNumber;
    }

    const integer = textualNumber.substring(0, decimalSeparatorPos);
    const decimals = textualNumber.substring(decimalSeparatorPos + 1, textualNumber.length);
    let newDecimals = '';

    for (let i = decimals.length - 1; i >= 0; i--) {
        if (decimals[i] !== NumeralSystem.WesternArabicNumerals.digitZero || newDecimals.length > 0) {
            newDecimals = decimals[i] + newDecimals;
        }
    }

    if (newDecimals.length < 1) {
        if (hideZero && integer === NumeralSystem.WesternArabicNumerals.digitZero) {
            return '';
        }

        return integer;
    }

    return `${integer}${decimalSeparator}${newDecimals}`;
}

function inputNum(num: number): void {
    if (currentValue.value === NumeralSystem.WesternArabicNumerals.digitZero) {
        currentValue.value = num.toString();
        emitLiveValue();
        return;
    } else if (currentValue.value === `-${NumeralSystem.WesternArabicNumerals.digitZero}`) {
        currentValue.value = '-' + num.toString();
        emitLiveValue();
        return;
    }

    const decimalSeparatorPos = currentValue.value.indexOf(decimalSeparator.value);

    if (decimalSeparatorPos >= 0 && currentValue.value.substring(decimalSeparatorPos + 1, currentValue.value.length).length >= 2) {
        return;
    }

    const newValue = currentValue.value + num.toString();

    if (isNumber(props.minValue)) {
        const current = parseAmountFromWesternArabicNumerals(newValue);

        if (current < (props.minValue)) {
            return;
        }
    }

    if (isNumber(props.maxValue)) {
        const current = parseAmountFromWesternArabicNumerals(newValue);

        if (current > (props.maxValue)) {
            return;
        }
    }

    currentValue.value = newValue;
    emitLiveValue();
}

function inputDoubleNum(num: number): void {
    inputNum(num);
    inputNum(num);
}

function inputDecimalSeparator(): void {
    if (currentValue.value.indexOf(decimalSeparator.value) >= 0) {
        return;
    }

    if (currentValue.value.length < 1) {
        currentValue.value = NumeralSystem.WesternArabicNumerals.digitZero;
    } else if (currentValue.value === '-') {
        currentValue.value = '-' + NumeralSystem.WesternArabicNumerals.digitZero;
    }

    currentValue.value = currentValue.value + decimalSeparator.value;
    emitLiveValue();
}

function backspace(): void {
    if (!currentValue.value || currentValue.value.length < 1) {
        return;
    }

    currentValue.value = currentValue.value.substring(0, currentValue.value.length - 1);
    emitLiveValue();
}

function clear(): void {
    currentValue.value = '';
    emitLiveValue();
}

function paste(): void {
    if (pastingAmount.value) {
        pastingAmount.value = false;
        return;
    }

    pastingAmount.value = true;

    navigator.clipboard.readText().then(text => {
        pastingAmount.value = false;

        if (!text) {
            return;
        }

        const parsedAmount = parseAmountFromLocalizedNumerals(text);

        if (Number.isNaN(parsedAmount) || !Number.isFinite(parsedAmount)) {
            showToast('Cannot parse amount from clipboard');
            return;
        }

        if (isNumber(props.minValue)) {
            if (parsedAmount < (props.minValue)) {
                showToast('Numeric Overflow');
                return;
            }
        }

        if (isNumber(props.maxValue)) {
            if (parsedAmount > (props.maxValue)) {
                showToast('Numeric Overflow');
                return;
            }
        }

        currentValue.value = getStringValue(parseBigDecimal(parsedAmount), false);
        emitLiveValue();
    }).catch(error => {
        // Do not set pastingAmount to false here
        // In iOS, system will show the paste context menu, if user click outside, the paste action should not be triggered again
        logger.error('failed to read clipboard text', error);
    });
}

const voiceSupported = ref<boolean>(speechService.isSupported());
const voiceListening = ref<boolean>(false);
const voiceInterim = ref<string>('');

function applyVoiceText(text: string): void {
    const trimmed = text.trim();

    if (!trimmed) {
        return;
    }

    const parsed = parseBanglaVoiceTransaction(trimmed);
    let { amountMinor } = parsed;

    if (parsed.amount !== null) {
        // ParsedVoiceTransaction.amountMinor assumes 2 fraction digits; recompute for the pad's currency.
        const fractionValue = props.currency && ALL_CURRENCIES[props.currency] ? ALL_CURRENCIES[props.currency]!.fraction : 2;
        const fraction = isNumber(fractionValue) ? (fractionValue as number) : 2;
        amountMinor = Math.round(parsed.amount * (10 ** fraction));

        const withinMin = !isNumber(props.minValue) || amountMinor >= (props.minValue as number);
        const withinMax = !isNumber(props.maxValue) || amountMinor <= (props.maxValue as number);

        if (withinMin && withinMax) {
            currentValue.value = getStringValue(parseBigDecimal(amountMinor), true);
            emitLiveValue();
        }
    }

    emit('voice:result', { ...parsed, amountMinor });
}

function stopVoiceListening(): void {
    voiceListening.value = false;
    voiceInterim.value = '';
    void speechService.stop();
}

const voiceUnsubscribers: Array<() => void> = [];

function cleanupVoice(): void {
    voiceListening.value = false;
    voiceInterim.value = '';
    voiceUnsubscribers.forEach((unsubscribe) => unsubscribe());
    voiceUnsubscribers.length = 0;
    void speechService.stop();
}

async function toggleVoice(): Promise<void> {
    if (voiceListening.value) {
        stopVoiceListening();
        return;
    }

    if (!hasSeenVoiceDisclosure()) {
        showConfirm('speechRecognition.disclosure', () => {
            markVoiceDisclosureSeen();
            void startVoiceListening();
        });
        return;
    }

    await startVoiceListening();
}

async function startVoiceListening(): Promise<void> {
    voiceUnsubscribers.forEach((unsubscribe) => unsubscribe());
    voiceUnsubscribers.length = 0;
    voiceInterim.value = '';

    try {
        const granted = await speechService.requestPermissions();

        if (!granted) {
            showToast(tt('speechRecognition.permissionDenied'));
            return;
        }

        voiceUnsubscribers.push(speechService.onResult((r) => {
            voiceInterim.value = r.text;

            if (r.isFinal) {
                voiceListening.value = false;
                applyVoiceText(r.text);
            }
        }));
        voiceUnsubscribers.push(speechService.onState((s) => {
            voiceListening.value = s === 'listening';
        }));
        voiceUnsubscribers.push(speechService.onError((error) => {
            voiceListening.value = false;
            logger.error('voice recognition failed', error);
            showToast(tt('speechRecognition.startFailed'));
        }));

        voiceListening.value = true;
        await speechService.start(BENGALI_BD);
    } catch (error) {
        voiceListening.value = false;
        logger.error('voice recognition start failed', error);
        showToast(tt('speechRecognition.startFailed'));
    }
}

function close(): void {
    emit('update:show', false);
}

function getActivePageContent(): HTMLElement | null {
    return document.querySelector<HTMLElement>('.view-main .page-current > .page-content')
        || document.querySelector<HTMLElement>('.page-current > .page-content');
}

function applyPageBottomPadding(): void {
    if (hasAppliedPadding) {
        return;
    }

    hasAppliedPadding = true;

    nextTick(() => {
        requestAnimationFrame(() => {
            if (!hasAppliedPadding) {
                return;
            }

            const sheetEl = document.querySelector<HTMLElement>(`.numpad-sheet[data-numpad-id="${sheetInstanceId}"]`);
            const height = sheetEl?.offsetHeight || 296;
            const pageContent = getActivePageContent();

            if (!pageContent) {
                return;
            }

            if (activeNumpadPaddingState.count === 0) {
                activeNumpadPaddingState.el = pageContent;
                activeNumpadPaddingState.originalPaddingBottom = pageContent.style.paddingBottom || '';
            }

            activeNumpadPaddingState.count++;
            if (activeNumpadPaddingState.el) {
                activeNumpadPaddingState.el.style.paddingBottom = `${height + 16}px`;
            }
        });
    });
}

function clearPageBottomPadding(): void {
    if (!hasAppliedPadding) {
        return;
    }

    hasAppliedPadding = false;

    if (activeNumpadPaddingState.count > 0) {
        activeNumpadPaddingState.count--;
    }

    if (activeNumpadPaddingState.count === 0 && activeNumpadPaddingState.el) {
        activeNumpadPaddingState.el.style.paddingBottom = activeNumpadPaddingState.originalPaddingBottom;
        activeNumpadPaddingState.el = null;
        activeNumpadPaddingState.originalPaddingBottom = '';
    }
}

function onOtherSheetOpen(sheet: Sheet.Sheet): void {
    if (sheet?.el?.dataset?.['numpadId'] === sheetInstanceId) {
        return;
    }

    close();
}

function onOtherPopoverOpen(popover: Popover.Popover): void {
    if (popover?.el?.classList?.contains('paste-context-menu-popover')) {
        return;
    }

    close();
}

function onOtherModalOpen(): void {
    close();
}

function onDocumentFocusIn(event: FocusEvent): void {
    const target = event.target as HTMLElement | null;

    if (!target) {
        return;
    }

    if (target.closest('.numpad-sheet')) {
        return;
    }

    const tagName = target.tagName.toLowerCase();

    if (tagName === 'input' || tagName === 'textarea' || target.isContentEditable) {
        close();
    }
}

function attachListeners(): void {
    if (listenersAttached) {
        return;
    }

    listenersAttached = true;
    document.addEventListener('focusin', onDocumentFocusIn, true);

    f7ready((f7) => {
        f7.on('sheetOpen', onOtherSheetOpen);
        f7.on('popoverOpen', onOtherPopoverOpen);
        f7.on('popupOpen', onOtherModalOpen);
        f7.on('actionsOpen', onOtherModalOpen);
        f7.on('dialogOpen', onOtherModalOpen);
        f7.on('pageBeforeOut', onOtherModalOpen);
    });
}

function detachListeners(): void {
    if (!listenersAttached) {
        return;
    }

    listenersAttached = false;
    document.removeEventListener('focusin', onDocumentFocusIn, true);

    f7ready((f7) => {
        f7.off('sheetOpen', onOtherSheetOpen);
        f7.off('popoverOpen', onOtherPopoverOpen);
        f7.off('popupOpen', onOtherModalOpen);
        f7.off('actionsOpen', onOtherModalOpen);
        f7.off('dialogOpen', onOtherModalOpen);
        f7.off('pageBeforeOut', onOtherModalOpen);
    });
}

function onSheetOpen(): void {
    currentValue.value = getInitedStringValue(props.modelValue, props.flipNegative);
    attachListeners();
    applyPageBottomPadding();
}

function onSheetClose(): void {
    cleanupVoice();
    detachListeners();
    clearPageBottomPadding();
}

function onSheetClosed(): void {
    detachListeners();
    clearPageBottomPadding();
    close();
}

onBeforeUnmount(() => {
    cleanupVoice();
    detachListeners();
    clearPageBottomPadding();
});

const numpadPaddingKey = '__takagelo_numpad_padding_state__';
const globalPaddingHost = globalThis as typeof globalThis & {
    [numpadPaddingKey]?: {
        count: number;
        el: HTMLElement | null;
        originalPaddingBottom: string;
    };
};
const activeNumpadPaddingState = globalPaddingHost[numpadPaddingKey] ?? (globalPaddingHost[numpadPaddingKey] = {
    count: 0,
    el: null,
    originalPaddingBottom: ''
});

function onDisplayValueClick(): void {
    if (!isSupportClipboard) {
        return;
    }

    if (isiOS()) {
        paste();
    } else {
        showPastePopover.value = true;
    }
}

watch(() => props.flipNegative, (newValue) => {
    currentValue.value = getInitedStringValue(props.modelValue, newValue);
});
</script>

<style>
.numpad-sheet {
    height: auto;
    box-shadow: 0 -6px 24px rgba(0, 0, 0, 0.14);
}

.dark .numpad-sheet {
    box-shadow: 0 -6px 24px rgba(0, 0, 0, 0.45);
}

.numpad-values {
    display: flex;
    align-items: center;
    border-bottom: 1px solid var(--f7-page-bg-color);
}

.numpad-voice-status {
    padding-top: 4px;
    font-size: 14px;
    color: var(--f7-color-red);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.numpad-value {
    display: flex;
    flex: 1;
    min-width: 0;
    position: relative;
    padding-inline-start: 16px;
    line-height: 1;
    height: var(--ebk-numpad-value-height);
    align-items: center;
    box-sizing: border-box;
    user-select: none;
}

.numpad-value-actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    padding-inline-end: 8px;
}

.numpad-value-action {
    width: 44px;
    height: 44px;
    min-width: 44px;
    padding: 0;
    color: var(--f7-color-gray);
}

.numpad-value-action.numpad-voice-listening {
    color: var(--f7-color-red);
    background-color: rgba(var(--f7-color-red-rgb, 255, 59, 48), 0.12);
}

.numpad-value-extra-small {
    font-size: var(--ebk-numpad-value-extra-small-font-size);
}

.numpad-value-small {
    font-size: var(--ebk-numpad-value-small-font-size);
}

.numpad-value-normal {
    font-size: var(--ebk-numpad-value-normal-font-size);
}

.numpad-value-large {
    font-size: var(--ebk-numpad-value-large-font-size);
}

.numpad-buttons {
    display: flex;
    flex-wrap: wrap;
}

.numpad-button {
    display: flex;
    position: relative;
    text-align: center;
    border-radius: 0;
    border-right: 1px solid var(--f7-page-bg-color);
    border-bottom: 1px solid var(--f7-page-bg-color);
    height: 60px;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    box-sizing: border-box;
    user-select: none;
    touch-action: manipulation;
    transition: transform 0.01s ease;
}

.numpad-button-num {
    width: calc(100% / 3);
}

.numpad-button-num:active {
    background-color: var(--f7-button-pressed-bg-color, rgba(var(--f7-theme-color-rgb), 0.15));
}

.numpad-button-num.active-state {
    background-color: rgba(var(--f7-color-black-rgb), .15);
}

.numpad-button-text {
    display: block;
    font-size: var(--ebk-numpad-normal-button-font-size);
    font-weight: normal;
    line-height: 1;
}

.numpad-button-text-normal {
    color: var(--f7-color-black);
}

.dark .numpad-button-text-normal {
    color: var(--f7-color-white);
}

.numpad-button-text-confirm {
    font-size: var(--ebk-numpad-confirm-button-font-size);
}
</style>
