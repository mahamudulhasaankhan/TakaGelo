import { describe, expect, it } from 'vitest';

import {
    applyBudgetEdit,
    calculateBudgetProgress,
    calculateTotalBudget,
    calculateTodayExpense,
    createBudgetAmountConverter,
    formatBudgetInputAmount,
    getBudgetProgressColor,
    getMonthElapsedFraction,
    isMonthEndEstimateReliable,
    parseBudgetInputAmount,
    rootCategoryId,
    sanitizeMonthlyBudgets,
    type MonthlyBudgets
} from '../budget.ts';
import type { JsonRecord } from '../local/store.ts';

const NOW = new Date(2026, 11, 25, 12, 0, 0); // Dec 25, 2026 local

function tx(overrides: JsonRecord): JsonRecord {
    return {
        type: 3,
        categoryId: 'food',
        sourceAmount: 100,
        time: Math.floor(Date.UTC(2026, 11, 25, 4, 0, 0) / 1000),
        utcOffset: 360, // UTC+6, lands on Dec 25 local
        ...overrides
    };
}

describe('calculateBudgetProgress', () => {
    const budgets: MonthlyBudgets = { total: 1000, categories: { food: 500 } };

    it('sums current-month expenses for total and categories', () => {
        const progress = calculateBudgetProgress(budgets, [
            tx({ sourceAmount: 200 }),
            tx({ sourceAmount: '300' })
        ], {}, NOW);

        expect(progress.totalSpent).toBe(500);
        // Total budget is derived: sum of category budgets (500), stored total (1000) ignored.
        expect(progress.totalBudget).toBe(500);
        expect(progress.totalPercent).toBe(100);
        expect(progress.totalRemaining).toBe(0);
        expect(progress.categories).toEqual([
            { categoryId: 'food', budget: 500, spent: 500, percent: 100, remaining: 0 }
        ]);
    });

    it('ignores income, transfers and other months', () => {
        const progress = calculateBudgetProgress(budgets, [
            tx({ type: 2, sourceAmount: 999 }),
            tx({ type: 4, sourceAmount: 999 }),
            tx({ sourceAmount: 999, time: Math.floor(Date.UTC(2026, 10, 25, 4) / 1000) }),
            tx({ sourceAmount: 100 })
        ], {}, NOW);

        expect(progress.totalSpent).toBe(100);
        expect(progress.categories[0]?.spent).toBe(100);
    });

    it('rolls subcategory spending up to the budgeted parent category', () => {
        const progress = calculateBudgetProgress(budgets, [
            tx({ categoryId: 'food-restaurant', sourceAmount: 250 })
        ], { 'food-restaurant': 'food', food: '0' }, NOW);

        expect(progress.categories).toEqual([
            { categoryId: 'food', budget: 500, spent: 250, percent: 50, remaining: 250 }
        ]);
    });

    it('reports over-budget percentages above 100', () => {
        const progress = calculateBudgetProgress(budgets, [tx({ sourceAmount: 1500 })], {}, NOW);

        expect(progress.totalBudget).toBe(500);
        expect(progress.totalPercent).toBe(300);
        expect(progress.totalRemaining).toBe(-1000);
    });

    it('sums multiple category budgets into the total', () => {
        const progress = calculateBudgetProgress(
            { total: 9999, categories: { food: 500, travel: 300 } },
            [tx({ sourceAmount: 400 }), tx({ categoryId: 'travel', sourceAmount: 200 })],
            {},
            NOW
        );

        expect(progress.totalBudget).toBe(800);
        expect(progress.totalSpent).toBe(600);
        expect(progress.totalPercent).toBe(75);
        expect(progress.totalRemaining).toBe(200);
    });

    it('handles no budgets set', () => {
        const progress = calculateBudgetProgress({ total: 0, categories: {} }, [tx({})], {}, NOW);

        expect(progress.totalPercent).toBe(0);
        expect(progress.categories).toEqual([]);
        expect(progress.totalSpent).toBe(100);
        expect(progress.budgetedSpent).toBe(0);
    });

    it('bases percent and remaining on budgeted categories only', () => {
        const progress = calculateBudgetProgress(budgets, [
            tx({ sourceAmount: 200 }),
            tx({ categoryId: 'travel', sourceAmount: 300 })
        ], {}, NOW);

        expect(progress.totalSpent).toBe(500);
        expect(progress.budgetedSpent).toBe(200);
        expect(progress.totalPercent).toBe(40);
        expect(progress.totalRemaining).toBe(300);
    });

    it('converts foreign-currency amounts when a converter is supplied', () => {
        const convertAmount = createBudgetAmountConverter({
            defaultCurrency: 'BDT',
            getAccountCurrency: (accountId) => accountId === 'usd-account' ? 'USD' : 'BDT',
            convert: (amount, fromCurrency) => fromCurrency === 'USD' ? amount * 2 : null
        });

        const progress = calculateBudgetProgress(
            budgets,
            [tx({ sourceAccountId: 'usd-account', sourceAmount: 100 })],
            {},
            NOW,
            convertAmount
        );

        expect(progress.totalSpent).toBe(200);
        expect(progress.budgetedSpent).toBe(200);
        expect(progress.categories[0]?.spent).toBe(200);
    });

    it('falls back to the raw amount when no exchange rate is available', () => {
        const convertAmount = createBudgetAmountConverter({
            defaultCurrency: 'BDT',
            getAccountCurrency: () => 'USD',
            convert: () => null
        });

        const progress = calculateBudgetProgress(
            budgets,
            [tx({ sourceAccountId: 'usd-account', sourceAmount: 100 })],
            {},
            NOW,
            convertAmount
        );

        expect(progress.totalSpent).toBe(100);
    });
});

describe('rootCategoryId', () => {
    it('follows parent chain and stops at root or cycles', () => {
        expect(rootCategoryId('a', { a: 'b', b: 'c', c: '0' })).toBe('c');
        expect(rootCategoryId('a', { a: 'b', b: 'a' })).toBe('a');
        expect(rootCategoryId('x', {})).toBe('x');
    });
});

describe('calculateTodayExpense', () => {
    it('only counts today expenses', () => {
        const total = calculateTodayExpense([
            tx({ sourceAmount: 120 }),
            tx({ sourceAmount: 80, time: Math.floor(Date.UTC(2026, 11, 24, 4) / 1000) }),
            tx({ type: 2, sourceAmount: 500 })
        ], NOW);

        expect(total).toBe(120);
    });
});

describe('getBudgetProgressColor', () => {
    it('is green below 80%, orange 80-99%, red at/over 100%', () => {
        expect(getBudgetProgressColor(0)).toBe('var(--f7-color-green)');
        expect(getBudgetProgressColor(79.9)).toBe('var(--f7-color-green)');
        expect(getBudgetProgressColor(80)).toBe('var(--f7-color-orange)');
        expect(getBudgetProgressColor(99)).toBe('var(--f7-color-orange)');
        expect(getBudgetProgressColor(100)).toBe('var(--f7-color-red)');
        expect(getBudgetProgressColor(150)).toBe('var(--f7-color-red)');
    });
});

describe('parseBudgetInputAmount / formatBudgetInputAmount', () => {
    it('scales by AMOUNT_FACTOR=100 (1000 -> 100000)', () => {
        expect(parseBudgetInputAmount('1000')).toBe(100000);
        expect(formatBudgetInputAmount(100000)).toBe('1000');
    });

    it('accepts comma decimals and thousand groupings', () => {
        expect(parseBudgetInputAmount('12,5')).toBe(1250);
        expect(parseBudgetInputAmount('1,000.50')).toBe(100050);
        expect(parseBudgetInputAmount('1.000,50')).toBe(100050);
        expect(parseBudgetInputAmount(' 250 ')).toBe(25000);
    });

    it('treats empty, zero, negative and junk as removal (0)', () => {
        expect(parseBudgetInputAmount('')).toBe(0);
        expect(parseBudgetInputAmount(undefined)).toBe(0);
        expect(parseBudgetInputAmount('0')).toBe(0);
        expect(parseBudgetInputAmount('-5')).toBe(0);
        expect(parseBudgetInputAmount('abc')).toBe(0);
        expect(formatBudgetInputAmount(0)).toBe('');
        expect(formatBudgetInputAmount(-100)).toBe('');
    });
});

describe('calculateTotalBudget', () => {
    it('sums positive category budgets and ignores the rest', () => {
        expect(calculateTotalBudget({ food: 500, travel: 300 })).toBe(800);
        expect(calculateTotalBudget({ food: 500, bad: -1, worse: Number.NaN, inf: Number.POSITIVE_INFINITY })).toBe(500);
        expect(calculateTotalBudget({})).toBe(0);
    });
});

describe('applyBudgetEdit (edit sheet save)', () => {
    const budgets: MonthlyBudgets = { total: 1000, categories: { food: 500 } };

    it('sets and replaces category budgets, recomputing the derived total', () => {
        expect(applyBudgetEdit(budgets, 'food', 750)).toEqual({ total: 750, categories: { food: 750 } });
        expect(applyBudgetEdit(budgets, 'travel', 300)).toEqual({ total: 800, categories: { food: 500, travel: 300 } });
    });

    it('treats the legacy total key as a no-op (total is derived)', () => {
        expect(applyBudgetEdit(budgets, 'total', 2000)).toEqual({ total: 500, categories: { food: 500 } });
        expect(applyBudgetEdit(budgets, 'total', 0)).toEqual({ total: 500, categories: { food: 500 } });
    });

    it('removes the budget when the stored amount is 0, shrinking the total', () => {
        expect(applyBudgetEdit(budgets, 'food', 0)).toEqual({ total: 0, categories: {} });
    });

    it('does not mutate the input', () => {
        applyBudgetEdit(budgets, 'food', 0);
        expect(budgets).toEqual({ total: 1000, categories: { food: 500 } });
    });
});

describe('month elapsed / estimate reliability', () => {
    it('computes a clamped elapsed fraction', () => {
        expect(getMonthElapsedFraction(15, 30)).toBe(0.5);
        expect(getMonthElapsedFraction(1, 31)).toBeCloseTo(1 / 31);
        expect(getMonthElapsedFraction(31, 31)).toBe(1);
        expect(getMonthElapsedFraction(0, 30)).toBe(0);
        expect(getMonthElapsedFraction(10, 0)).toBe(0);
    });

    it('hides month-end estimates for the first days of the month', () => {
        expect(isMonthEndEstimateReliable(1)).toBe(false);
        expect(isMonthEndEstimateReliable(3)).toBe(false);
        expect(isMonthEndEstimateReliable(4)).toBe(true);
        expect(isMonthEndEstimateReliable(28)).toBe(true);
    });
});

describe('sanitizeMonthlyBudgets', () => {
    it('drops invalid and non-positive entries and derives total from categories', () => {
        expect(sanitizeMonthlyBudgets({
            total: '5000',
            categories: { food: 300, bad: -1, worse: 'x' }
        })).toEqual({ total: 300, categories: { food: 300 } });
    });

    it('defaults for missing data', () => {
        expect(sanitizeMonthlyBudgets(undefined)).toEqual({ total: 0, categories: {} });
        expect(sanitizeMonthlyBudgets(null)).toEqual({ total: 0, categories: {} });
    });
});
