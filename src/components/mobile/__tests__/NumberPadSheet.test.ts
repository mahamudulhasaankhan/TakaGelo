// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';

vi.mock('framework7-vue', () => ({
    f7ready: () => undefined
}));

vi.mock('@/locales/helpers.ts', () => ({
    useI18n: () => ({
        tt: (key: string) => key,
        getAllLocalizedDigits: () => ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
        getCurrentNumeralSystemType: () => ({
            replaceWesternArabicDigitsToLocalizedDigits: (text: string) => text
        }),
        getCurrentDecimalSeparator: () => '.',
        // Real parsers return stored minor units (major amount scaled by the currency factor).
        parseAmountFromLocalizedNumerals: (text: string) => Number.parseFloat(text) * 100,
        parseAmountFromWesternArabicNumerals: (text: string) => Number.parseFloat(text) * 100,
        formatAmountToWesternArabicNumeralsWithoutDigitGrouping: (value: { toString: () => string }, currency?: string) => {
            const raw = Number.parseFloat(value.toString());
            // Model values are stored minor units; like the real formatter, divide by the currency fraction.
            const fraction = currency === 'BDT' ? 100 : 1;
            return String(raw / fraction);
        },
        appendDigitGroupingSymbolAndDecimalSeparator: (text: string) => text
    })
}));

vi.mock('@/lib/ui/mobile.ts', () => ({
    useI18nUIComponents: () => ({
        showToast: vi.fn(),
        showConfirm: vi.fn()
    }),
    isiOS: () => false
}));

const speechMocks = vi.hoisted(() => ({
    isSupported: vi.fn(() => true),
    requestPermissions: vi.fn(async () => true),
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    removeAll: vi.fn(async () => undefined),
    resultCb: null as ((r: { text: string; isFinal: boolean }) => void) | null,
    stateCb: null as ((s: string) => void) | null,
    errorCb: null as ((e: string) => void) | null
}));

vi.mock('@/lib/speech.ts', () => ({
    BENGALI_BD: 'bn-BD',
    hasSeenVoiceDisclosure: () => true,
    markVoiceDisclosureSeen: () => undefined,
    speechService: {
        isSupported: speechMocks.isSupported,
        requestPermissions: speechMocks.requestPermissions,
        start: speechMocks.start,
        stop: speechMocks.stop,
        removeAll: speechMocks.removeAll,
        onResult: (cb: (r: { text: string; isFinal: boolean }) => void) => {
            speechMocks.resultCb = cb;
            return () => { speechMocks.resultCb = null; };
        },
        onState: (cb: (s: string) => void) => {
            speechMocks.stateCb = cb;
            return () => { speechMocks.stateCb = null; };
        },
        onError: (cb: (e: string) => void) => {
            speechMocks.errorCb = cb;
            return () => { speechMocks.errorCb = null; };
        }
    }
}));

import NumberPadSheet from '../NumberPadSheet.vue';

const passthroughStub = {
    template: '<div><slot /></div>'
};

const buttonStub = {
    props: ['iconF7'],
    template: '<button v-bind="$attrs" @click="$emit(\'click\', $event)"><slot /></button>',
    emits: ['click']
};

function mountPad(props: Record<string, unknown> = {}) {
    return mount(NumberPadSheet, {
        props: {
            modelValue: 50000,
            show: true,
            currency: 'BDT',
            ...props
        },
        global: {
            stubs: {
                'f7-sheet': passthroughStub,
                'f7-page-content': passthroughStub,
                'f7-popover': passthroughStub,
                'f7-list': passthroughStub,
                'f7-list-item': passthroughStub,
                'f7-button': buttonStub,
                'f7-icon': { template: '<i />' }
            }
        }
    });
}

describe('NumberPadSheet', () => {
    it('renders the amount with a per-instance scoped value id', () => {
        const first = mountPad();
        const second = mountPad();

        const firstId = first.find('span.numpad-value').attributes('id');
        const secondId = second.find('span.numpad-value').attributes('id');

        expect(firstId).toMatch(/^numpad-value-/);
        expect(firstId).not.toBe('numpad-value');
        expect(secondId).not.toBe(firstId);
        expect(first.text()).toContain('500');
    });

    it('hides the mic button unless voice is enabled', async () => {
        const withoutVoice = mountPad();
        expect(withoutVoice.find('[aria-label="speechRecognition.start"]').exists()).toBe(false);

        const withVoice = mountPad({ voiceEnabled: true });
        const micButton = withVoice.find('[aria-label="speechRecognition.start"]');
        expect(micButton.exists()).toBe(true);

        await micButton.trigger('click');
        expect(speechMocks.requestPermissions).toHaveBeenCalled();
        expect(speechMocks.start).toHaveBeenCalledWith('bn-BD');
    });

    it('emits update:show false when the hide button is tapped', async () => {
        const wrapper = mountPad();
        const hideButton = wrapper.find('[aria-label="Hide"]');

        expect(hideButton.exists()).toBe(true);
        await hideButton.trigger('click');

        expect(wrapper.emitted('update:show')).toEqual([[false]]);
    });

    it('applies a final voice result to the amount and emits voice:result', async () => {
        const wrapper = mountPad({ voiceEnabled: true });

        await wrapper.find('[aria-label="speechRecognition.start"]').trigger('click');
        expect(speechMocks.resultCb).not.toBeNull();

        speechMocks.resultCb?.({ text: '80 taka lunch', isFinal: true });

        const emitted = wrapper.emitted('voice:result');
        expect(emitted).toBeTruthy();
        const parsed = (emitted as unknown[][])[0]?.[0] as { amount: number | null; amountMinor: number | null };
        expect(parsed.amount).toBe(80);
        expect(parsed.amountMinor).toBe(8000);
        // Live amount follows the pad's own value (80.00 BDT major units formatted)
        const modelUpdates = wrapper.emitted('update:modelValue') ?? [];
        expect(modelUpdates[modelUpdates.length - 1]).toEqual([8000]);
    });
});
