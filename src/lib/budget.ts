// Monthly budget calculation (pure functions over local records).
// Amounts are plain numbers in the default currency.

import { TX_EXPENSE, num, str } from './local/adapterHelpers.ts';
import type { JsonRecord } from './local/store.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

export interface MonthlyBudgets {
    total: number;
    categories: Record<string, number>;
}

export const EMPTY_MONTHLY_BUDGETS: MonthlyBudgets = {
    total: 0,
    categories: {}
};

// Total budget is derived, never entered manually: it is always the sum of
// the per-category budgets. (The stored `total` field is kept only for
// backward-compatible backup/KV shapes and is recomputed on sanitize.)
export function calculateTotalBudget(categories: Record<string, number>): number {
    let total = 0;

    for (const amount of Object.values(categories)) {
        if (Number.isFinite(amount) && amount > 0) {
            total += amount;
        }
    }

    return total;
}

export interface CategoryBudgetProgress {
    categoryId: string;
    budget: number;
    spent: number;
    percent: number;
    remaining: number;
}

export interface BudgetProgress {
    totalBudget: number;
    // Spending in budgeted categories only; totalPercent/totalRemaining are based on this
    // so that total remaining equals the sum of category remainings.
    budgetedSpent: number;
    // All spending this month (including categories without a budget).
    totalSpent: number;
    totalPercent: number;
    totalRemaining: number;
    categories: CategoryBudgetProgress[];
}

// Converts a stored transaction amount into default-currency budget units.
// Returning the amount unchanged when no exchange rate is available keeps the
// previous behaviour for single-currency users.
export type BudgetAmountConverter = (amount: number, tx: JsonRecord) => number;

export interface BudgetAmountConverterContext {
    defaultCurrency: string;
    getAccountCurrency: (accountId: string) => string | undefined;
    convert: (amount: number, fromCurrency: string, toCurrency: string) => number | null;
}

export function createBudgetAmountConverter(context: BudgetAmountConverterContext): BudgetAmountConverter {
    return (amount, tx) => {
        const currency = context.getAccountCurrency(str(tx['sourceAccountId'])) ?? context.defaultCurrency;

        if (currency === context.defaultCurrency) {
            return amount;
        }

        return context.convert(amount, currency, context.defaultCurrency) ?? amount;
    };
}

interface YearMonthDay {
    year: number;
    month: number;
    day: number;
}

function shiftedDateParts(timeSeconds: number, utcOffsetMinutes: number): YearMonthDay {
    const shifted = new Date((timeSeconds + utcOffsetMinutes * 60) * 1000);
    return {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate()
    };
}

// The app timezone is fixed to Bangladesh (Asia/Dhaka, UTC+6). "Now" must be
// read in that fixed offset — not the device timezone — so it is comparable
// with transaction-local date parts.
const BD_OFFSET_MINUTES = 360;

function currentDateParts(now: Date): YearMonthDay {
    return shiftedDateParts(Math.floor(now.getTime() / 1000), BD_OFFSET_MINUTES);
}

export function rootCategoryId(categoryId: string, parentMap: Record<string, string>): string {
    let current = categoryId;
    const seen = new Set<string>();

    while (!seen.has(current)) {
        const parent = parentMap[current];
        if (!parent || parent === '0' || parent === current) {
            break;
        }
        seen.add(current);
        current = parent;
    }

    return current;
}

export function calculateBudgetProgress(
    budgets: MonthlyBudgets,
    transactions: JsonRecord[],
    parentMap: Record<string, string> = {},
    now: Date = new Date(),
    convertAmount?: BudgetAmountConverter
): BudgetProgress {
    const current = currentDateParts(now);
    let totalSpent = 0;
    const spentByCategory = new Map<string, number>();

    for (const tx of transactions) {
        if (num(tx['type']) !== TX_EXPENSE) {
            continue;
        }

        const parts = shiftedDateParts(num(tx['time']), num(tx['utcOffset']));
        if (parts.year !== current.year || parts.month !== current.month) {
            continue;
        }

        const rawAmount = num(tx['sourceAmount']);
        const amount = convertAmount ? convertAmount(rawAmount, tx) : rawAmount;
        totalSpent += amount;

        const categoryId = str(tx['categoryId']);
        if (categoryId) {
            const rootId = rootCategoryId(categoryId, parentMap);
            spentByCategory.set(rootId, (spentByCategory.get(rootId) ?? 0) + amount);
        }
    }

    const categories: CategoryBudgetProgress[] = Object.entries(budgets.categories)
        .filter(([, budget]) => budget > 0)
        .map(([categoryId, budget]) => {
            const spent = spentByCategory.get(categoryId) ?? 0;
            return {
                categoryId,
                budget,
                spent,
                percent: budget > 0 ? (spent * 100) / budget : 0,
                remaining: budget - spent
            };
        })
        .sort((a, b) => b.percent - a.percent);

    const totalBudget = calculateTotalBudget(budgets.categories);
    const budgetedSpent = categories.reduce((sum, category) => sum + category.spent, 0);

    return {
        totalBudget,
        budgetedSpent,
        totalSpent,
        totalPercent: totalBudget > 0 ? (budgetedSpent * 100) / totalBudget : 0,
        totalRemaining: totalBudget - budgetedSpent,
        categories
    };
}

export function calculateTodayExpense(transactions: JsonRecord[], now: Date = new Date()): number {
    const current = currentDateParts(now);
    let total = 0;

    for (const tx of transactions) {
        if (num(tx['type']) !== TX_EXPENSE) {
            continue;
        }

        const parts = shiftedDateParts(num(tx['time']), num(tx['utcOffset']));
        if (parts.year === current.year && parts.month === current.month && parts.day === current.day) {
            total += num(tx['sourceAmount']);
        }
    }

    return total;
}

// Shared progress colour: green below 80%, orange 80-99%, red at/over budget.
export function getBudgetProgressColor(percent: number): string {
    if (percent >= 100) {
        return 'var(--f7-color-red)';
    } else if (percent >= 80) {
        return 'var(--f7-color-orange)';
    }
    return 'var(--f7-color-green)';
}

// Parse a user-typed budget amount into stored units (amount * AMOUNT_FACTOR).
// Accepts dot or comma decimals and thousand groupings ("1,000.50", "1.000,50", "1000,5").
export function parseBudgetInputAmount(text: string | undefined): number {
    if (!text) {
        return 0;
    }
    let normalized = text.trim().replace(/[\s\u00A0]/g, '');
    if (!normalized) {
        return 0;
    }
    const lastDot = normalized.lastIndexOf('.');
    const lastComma = normalized.lastIndexOf(',');
    if (lastDot >= 0 && lastComma >= 0) {
        // The last separator is the decimal one; the other is grouping.
        if (lastComma > lastDot) {
            normalized = normalized.replaceAll('.', '').replace(',', '.');
        } else {
            normalized = normalized.replaceAll(',', '');
        }
    } else if (lastComma >= 0) {
        const parts = normalized.split(',');
        if (parts.length > 2) {
            // Multiple commas: grouping ("1,000,000") unless the last group is
            // not 3 digits, in which case the last comma is the decimal point.
            const last = parts[parts.length - 1] ?? '';
            if (last.length === 3) {
                normalized = normalized.replaceAll(',', '');
            } else {
                const prefix = parts.slice(0, -1).join('').replaceAll(',', '');
                normalized = prefix + '.' + last;
            }
        } else if (parts.length === 2 && (parts[1] ?? '').length === 3 && /^\d{1,3}$/.test(parts[0] ?? '')) {
            // "1,000" / "100,500" — thousand grouping, not a decimal comma.
            normalized = normalized.replace(',', '');
        } else {
            normalized = normalized.replace(',', '.');
        }
    }
    if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
        return 0;
    }
    const parsed = Number.parseFloat(normalized);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * AMOUNT_FACTOR) : 0;
}

export function formatBudgetInputAmount(storedAmount: number): string {
    if (!Number.isFinite(storedAmount) || storedAmount <= 0) {
        return '';
    }
    return String(storedAmount / AMOUNT_FACTOR);
}

// Fraction of the current month already elapsed (by whole days), clamped to [0, 1].
export function getMonthElapsedFraction(dayOfMonth: number, maxDayOfMonth: number): number {
    if (!Number.isFinite(dayOfMonth) || !Number.isFinite(maxDayOfMonth) || maxDayOfMonth <= 0) {
        return 0;
    }
    return Math.min(1, Math.max(0, dayOfMonth / maxDayOfMonth));
}

// Month-end forecasts from the first couple of days are wildly inflated
// (a single purchase on day 1 projects to a full month of it), so only
// show the estimate once a few days have passed.
export const MIN_DAY_FOR_MONTH_END_ESTIMATE = 4;

export function isMonthEndEstimateReliable(dayOfMonth: number): boolean {
    return dayOfMonth >= MIN_DAY_FOR_MONTH_END_ESTIMATE;
}

// Apply a single edit-sheet save: the key is a category id -- a stored amount
// of 0 (empty/zero input) removes it. The total is never edited directly; it
// is recomputed as the sum of category budgets by sanitizeMonthlyBudgets.
// (The legacy 'total' key is accepted as a no-op for old callers.)
export function applyBudgetEdit(budgets: MonthlyBudgets, key: string, storedAmount: number): MonthlyBudgets {
    const categories: Record<string, number> = { ...budgets.categories };

    if (key !== 'total') {
        if (storedAmount > 0) {
            categories[key] = storedAmount;
        } else {
            delete categories[key];
        }
    }

    return sanitizeMonthlyBudgets({ categories });
}

export function sanitizeMonthlyBudgets(value: unknown): MonthlyBudgets {
    if (!value || typeof value !== 'object') {
        return { total: 0, categories: {} };
    }

    const record = value as Record<string, unknown>;
    const categories: Record<string, number> = {};
    const rawCategories = record['categories'];

    if (rawCategories && typeof rawCategories === 'object' && !Array.isArray(rawCategories)) {
        for (const [categoryId, amount] of Object.entries(rawCategories as Record<string, unknown>)) {
            const parsed = num(amount);
            if (categoryId && parsed > 0) {
                categories[categoryId] = parsed;
            }
        }
    }

    return {
        // Derived from the categories; any stored/manual total is discarded.
        total: calculateTotalBudget(categories),
        categories
    };
}
