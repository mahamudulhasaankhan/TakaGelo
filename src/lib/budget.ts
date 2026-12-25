// Monthly budget calculation (pure functions over local records).
// Amounts are plain numbers in the default currency.

import { TX_EXPENSE, num, str } from './local/adapterHelpers.ts';
import type { JsonRecord } from './local/store.ts';

export interface MonthlyBudgets {
    total: number;
    categories: Record<string, number>;
}

export const EMPTY_MONTHLY_BUDGETS: MonthlyBudgets = {
    total: 0,
    categories: {}
};

export interface CategoryBudgetProgress {
    categoryId: string;
    budget: number;
    spent: number;
    percent: number;
    remaining: number;
}

export interface BudgetProgress {
    totalBudget: number;
    totalSpent: number;
    totalPercent: number;
    totalRemaining: number;
    categories: CategoryBudgetProgress[];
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

function currentDateParts(now: Date): YearMonthDay {
    return {
        year: now.getFullYear(),
        month: now.getMonth() + 1,
        day: now.getDate()
    };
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
    now: Date = new Date()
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

        const amount = num(tx['sourceAmount']);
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

    return {
        totalBudget: budgets.total,
        totalSpent,
        totalPercent: budgets.total > 0 ? (totalSpent * 100) / budgets.total : 0,
        totalRemaining: budgets.total - totalSpent,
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
        total: Math.max(0, num(record['total'])),
        categories
    };
}
