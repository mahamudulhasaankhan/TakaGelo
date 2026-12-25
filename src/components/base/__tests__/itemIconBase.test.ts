import { describe, expect, it } from 'vitest';

import { ALL_ACCOUNT_ICONS, ALL_CATEGORY_ICONS, getFixedIconSvg } from '@/consts/icon.ts';

describe('getFixedIconSvg', () => {
    it('allows built-in account and category SVGs', () => {
        const accountSvg = Object.values(ALL_ACCOUNT_ICONS)[0]!.icon;
        const categorySvg = Object.values(ALL_CATEGORY_ICONS)[0]!.icon;

        expect(getFixedIconSvg(accountSvg)).toBe(accountSvg);
        expect(getFixedIconSvg(categorySvg)).toBe(categorySvg);
    });

    it('rejects arbitrary markup instead of rendering it via v-html', () => {
        expect(getFixedIconSvg('<script>alert(1)</script>')).toBe('');
        expect(getFixedIconSvg('<img src=x onerror=alert(1)>')).toBe('');
        expect(getFixedIconSvg('<svg onload=alert(1)></svg>')).toBe('');
        expect(getFixedIconSvg('<svg><circle r="1"/></svg>')).toBe('');
    });

    it('rejects empty and non-string ids', () => {
        expect(getFixedIconSvg('')).toBe('');
        expect(getFixedIconSvg(123)).toBe('');
    });
});
