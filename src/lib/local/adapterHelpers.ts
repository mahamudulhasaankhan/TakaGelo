// Pure helpers and constants for the local-mode axios adapter.
// Extracted from adapter.ts (no behavior change) so they can be unit-tested
// without standing up the full adapter.

import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';

import { ALL_CURRENCIES } from '@/consts/currency.ts';
import type { JsonRecord } from './store.ts';

export const LOCAL_TOKEN = 'takagelo-local-token';

export const COLLECTIONS = {
    accounts: 'accounts',
    categories: 'categories',
    tags: 'tags',
    tagGroups: 'tagGroups',
    transactions: 'transactions',
    templates: 'templates',
    pictures: 'pictures',
    explorations: 'explorations',
    importPresets: 'importPresets',
    customIcons: 'customIcons',
    friends: 'friends',
    sharedExpenses: 'sharedExpenses',
    settlements: 'settlements',
    splitGroups: 'splitGroups'
} as const;

// Auto-managed sub-account markers (also re-exported by loanTransfer.ts /
// savingsTransfer.ts). Defined here so balance computation can recognize
// them without a circular import.
export const LOAN_SUB_ACCOUNT_COMMENT = 'takagelo-loan-sub';
export const SAVINGS_SUB_ACCOUNT_COMMENT = 'takagelo-savings-sub';

// Transaction types mirror src/core/transaction.ts
export const TX_MODIFY_BALANCE = 1;
export const TX_INCOME = 2;
export const TX_EXPENSE = 3;
export const TX_TRANSFER = 4;

export function formatAmount(value: number, fraction: number = 8): string {
    const factor = Math.pow(10, fraction);
    const rounded = Math.round(value * factor) / factor;
    return Object.is(rounded, -0) ? '0' : String(rounded);
}

/** Format an amount using the currency's fraction (e.g. KWD → 3 decimals, BDT → 2). Preserves trailing zeros. */
export function formatAmountWithCurrency(value: number, currencyCode: string): string {
    const currency = ALL_CURRENCIES[currencyCode];
    const fraction = currency?.fraction ?? 8;
    const factor = Math.pow(10, fraction);
    const rounded = Math.round(value * factor) / factor;
    return Object.is(rounded, -0) ? '0' : rounded.toFixed(fraction);
}

export function num(value: unknown, fallback: number = 0): number {
    const parsed = typeof value === 'string' ? Number(value) : value;
    return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : fallback;
}

export function str(value: unknown, fallback: string = ''): string {
    return typeof value === 'string' ? value : fallback;
}

export function parseBody(config: InternalAxiosRequestConfig): JsonRecord {
    const data = config.data as unknown;

    if (typeof data === 'string') {
        try {
            return JSON.parse(data) as JsonRecord;
        } catch {
            return {};
        }
    }

    if (data && typeof data === 'object' && !Array.isArray(data) && !(data instanceof FormData)) {
        return data as JsonRecord;
    }

    return {};
}

export async function formDataFileToDataUrl(data: unknown): Promise<string> {
    if (!(data instanceof FormData)) {
        return '';
    }

    for (const value of data.values()) {
        if (value instanceof Blob) {
            return new Promise((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(str(reader.result));
                reader.onerror = () => resolve('');
                reader.readAsDataURL(value);
            });
        }
    }

    return '';
}

export function ok<T>(config: InternalAxiosRequestConfig, result: T): AxiosResponse<{ success: boolean; result: T }> {
    return {
        data: {
            success: true,
            result
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config
    };
}

export function offlineError(config: InternalAxiosRequestConfig, message: string): Error {
    const error = new Error(message) as Error & { response?: unknown; config?: InternalAxiosRequestConfig };
    error.config = config;
    error.response = {
        data: {
            success: false,
            errorCode: 0,
            errorMessage: message,
            path: ''
        },
        status: 404,
        statusText: 'Not Found',
        headers: {},
        config
    };
    return error;
}
