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

    it('emits update:show false when the hide button is tapped', async () => {
        const wrapper = mountPad();
        const hideButton = wrapper.find('[aria-label="Hide"]');

        expect(hideButton.exists()).toBe(true);
        await hideButton.trigger('click');

        expect(wrapper.emitted('update:show')).toEqual([[false]]);
    });
});
