import { describe, expect, it } from 'vitest';

import { TransactionType } from '@/core/transaction.ts';
import { CategoryType } from '@/core/category.ts';
import { matchAccountByHint, resolveVoiceCategoryId, type VoiceCategoryLike } from '../voiceApply.ts';

describe('matchAccountByHint', () => {
    const accounts = [
        { id: 'cash-id', name: 'Cash' },
        { id: 'bkash-id', name: 'bKash Personal' },
        { id: 'nagad-id', name: 'Nagad' }
    ];

    it('matches case-insensitively by substring', () => {
        expect(matchAccountByHint(accounts, 'bkash')?.id).toBe('bkash-id');
        expect(matchAccountByHint(accounts, 'BKASH')?.id).toBe('bkash-id');
        expect(matchAccountByHint(accounts, 'personal')?.id).toBe('bkash-id');
    });

    it('returns undefined for missing or unmatched hints', () => {
        expect(matchAccountByHint(accounts, null)).toBeUndefined();
        expect(matchAccountByHint(accounts, undefined)).toBeUndefined();
        expect(matchAccountByHint(accounts, '')).toBeUndefined();
        expect(matchAccountByHint(accounts, 'rocket')).toBeUndefined();
    });
});

describe('resolveVoiceCategoryId', () => {
    const categories: Record<string, VoiceCategoryLike> = {
        food: { id: 'food', name: 'Food & Drinks', type: CategoryType.Expense },
        'food-restaurant': { id: 'food-restaurant', name: 'Restaurant', type: CategoryType.Expense },
        salary: { id: 'salary', name: 'Salary', type: CategoryType.Income }
    };
    const byType = {
        [CategoryType.Expense]: [{
            id: 'food',
            subCategories: [
                { id: 'food-restaurant' },
                { id: 'food-home' }
            ]
        }],
        [CategoryType.Income]: [{
            id: 'salary',
            subCategories: [{ id: 'salary-main' }]
        }]
    };

    it('resolves a primary category to its first available subcategory', () => {
        expect(resolveVoiceCategoryId(
            { type: TransactionType.Expense, categoryHint: 'food' },
            categories,
            byType
        )).toBe('food-restaurant');
    });

    it('keeps an available subcategory id unchanged', () => {
        expect(resolveVoiceCategoryId(
            { type: TransactionType.Expense, categoryHint: 'restaurant' },
            categories,
            byType
        )).toBe('food-restaurant');
    });

    it('only matches categories of the parsed transaction type', () => {
        expect(resolveVoiceCategoryId(
            { type: TransactionType.Income, categoryHint: 'food' },
            categories,
            byType
        )).toBeUndefined();
    });

    it('returns undefined for missing or unmatched hints', () => {
        expect(resolveVoiceCategoryId({ type: TransactionType.Expense, categoryHint: null }, categories, byType)).toBeUndefined();
        expect(resolveVoiceCategoryId({ type: TransactionType.Expense, categoryHint: 'transport' }, categories, byType)).toBeUndefined();
    });
});
