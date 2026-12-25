import { describe, expect, it } from 'vitest';

import {
    calculateBudgetProgress,
    calculateTodayExpense,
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
        expect(progress.totalPercent).toBe(50);
        expect(progress.totalRemaining).toBe(500);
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

        expect(progress.totalPercent).toBe(150);
        expect(progress.totalRemaining).toBe(-500);
    });

    it('handles no budgets set', () => {
        const progress = calculateBudgetProgress({ total: 0, categories: {} }, [tx({})], {}, NOW);

        expect(progress.totalPercent).toBe(0);
        expect(progress.categories).toEqual([]);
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

describe('sanitizeMonthlyBudgets', () => {
    it('drops invalid and non-positive entries', () => {
        expect(sanitizeMonthlyBudgets({
            total: '5000',
            categories: { food: 300, bad: -1, worse: 'x' }
        })).toEqual({ total: 5000, categories: { food: 300 } });
    });

    it('defaults for missing data', () => {
        expect(sanitizeMonthlyBudgets(undefined)).toEqual({ total: 0, categories: {} });
        expect(sanitizeMonthlyBudgets(null)).toEqual({ total: 0, categories: {} });
    });
});
