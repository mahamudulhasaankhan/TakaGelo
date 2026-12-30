import { describe, expect, it } from 'vitest';
import type { InternalAxiosRequestConfig } from 'axios';

import {
    COLLECTIONS,
    TX_EXPENSE,
    TX_INCOME,
    TX_MODIFY_BALANCE,
    TX_TRANSFER,
    formatAmount,
    formatAmountWithCurrency,
    formDataFileToDataUrl,
    num,
    offlineError,
    ok,
    parseBody,
    str
} from '../adapterHelpers.ts';

function configWith(data: unknown): InternalAxiosRequestConfig {
    return { data } as unknown as InternalAxiosRequestConfig;
}

describe('adapterHelpers constants', () => {
    it('exposes the expected collections and transaction types', () => {
        expect(COLLECTIONS.accounts).toBe('accounts');
        expect(COLLECTIONS.transactions).toBe('transactions');
        expect([TX_MODIFY_BALANCE, TX_INCOME, TX_EXPENSE, TX_TRANSFER]).toEqual([1, 2, 3, 4]);
    });
});

describe('formatAmount', () => {
    it('rounds to 8 decimal places', () => {
        expect(formatAmount(1.234567891)).toBe('1.23456789');
        expect(formatAmount(100)).toBe('100');
    });

    it('normalizes negative zero to 0', () => {
        expect(formatAmount(-0)).toBe('0');
    });

    it('respects a custom fraction (e.g. KWD → 3 decimals)', () => {
        expect(formatAmount(1.23456789, 3)).toBe('1.235');
        expect(formatAmount(100, 3)).toBe('100');
        expect(formatAmount(0.1234, 3)).toBe('0.123');
    });
});

describe('formatAmountWithCurrency', () => {
    it('uses currency fraction: KWD 3 decimals', () => {
        expect(formatAmountWithCurrency(1.23456789, 'KWD')).toBe('1.235');
        expect(formatAmountWithCurrency(0.1, 'KWD')).toBe('0.100');
    });

    it('uses currency fraction: BDT 2 decimals', () => {
        expect(formatAmountWithCurrency(1.234567891, 'BDT')).toBe('1.23');
    });

    it('falls back to 8 decimals for unknown currency', () => {
        expect(formatAmountWithCurrency(1.234567891, 'XXX')).toBe('1.23456789');
    });
});

describe('num / str', () => {
    it('parses numeric strings and passes numbers through', () => {
        expect(num('42.5')).toBe(42.5);
        expect(num(7)).toBe(7);
    });

    it('falls back for non-finite or non-numeric values', () => {
        expect(num('abc', 9)).toBe(9);
        expect(num(Number.NaN, 3)).toBe(3);
        expect(num(Number.POSITIVE_INFINITY, 3)).toBe(3);
        expect(num(undefined)).toBe(0);
    });

    it('only accepts strings for str', () => {
        expect(str('hello')).toBe('hello');
        expect(str(42, 'fallback')).toBe('fallback');
        expect(str(undefined)).toBe('');
    });
});

describe('parseBody', () => {
    it('parses a JSON string body', () => {
        expect(parseBody(configWith('{"a":1}'))).toEqual({ a: 1 });
    });

    it('returns {} for invalid JSON', () => {
        expect(parseBody(configWith('not json'))).toEqual({});
    });

    it('passes plain object bodies through and rejects arrays/FormData', () => {
        expect(parseBody(configWith({ a: 1 }))).toEqual({ a: 1 });
        expect(parseBody(configWith([1, 2]))).toEqual({});
        expect(parseBody(configWith(new FormData()))).toEqual({});
        expect(parseBody(configWith(undefined))).toEqual({});
    });
});

describe('ok / offlineError', () => {
    it('wraps results in the success envelope', () => {
        const config = configWith({});
        const response = ok(config, { id: '1' });

        expect(response.status).toBe(200);
        expect(response.config).toBe(config);
        expect(response.data).toEqual({ success: true, result: { id: '1' } });
    });

    it('builds a 404 offline error carrying the config', () => {
        const config = configWith({});
        const error = offlineError(config, 'offline') as Error & { config?: unknown; response?: { status: number; data: Record<string, unknown> } };

        expect(error.message).toBe('offline');
        expect(error.config).toBe(config);
        expect(error.response?.status).toBe(404);
        expect(error.response?.data['success']).toBe(false);
        expect(error.response?.data['errorMessage']).toBe('offline');
    });
});

describe('formDataFileToDataUrl', () => {
    it('returns empty string for non-FormData input', async () => {
        await expect(formDataFileToDataUrl('nope')).resolves.toBe('');
        await expect(formDataFileToDataUrl(undefined)).resolves.toBe('');
    });
});
