// Shared hint-matching for voice-parsed transactions.
//
// parseBanglaVoiceTransaction() only produces textual hints ('food', 'bkash', ...);
// turning those hints into concrete account/category ids is needed by several entry
// points (Home voice sheet, transaction Edit page numpad voice). Keeping the
// matching in one place prevents the rules from drifting apart.

import { type TransactionType } from '@/core/transaction.ts';
import { getFirstAvailableSubCategoryId, isSubCategoryIdAvailable, transactionTypeToCategoryType } from '@/lib/category.ts';
import type { TransactionCategory } from '@/models/transaction_category.ts';
import type { ParsedVoiceTransaction } from './voiceParser.ts';

export interface VoiceAccountLike {
    readonly id: string;
    readonly name: string;
}

export interface VoiceCategoryLike {
    readonly id: string;
    readonly name: string;
    readonly type: number;
}

export function matchAccountByHint<T extends VoiceAccountLike>(accounts: readonly T[], hint: string | null | undefined): T | undefined {
    if (!hint) {
        return undefined;
    }

    const normalizedHint = hint.toLowerCase();
    return accounts.find(acc => acc.name.toLowerCase().includes(normalizedHint));
}

export function resolveVoiceCategoryId(
    parsed: Pick<ParsedVoiceTransaction, 'type' | 'categoryHint'>,
    allCategoriesMap: Record<string, VoiceCategoryLike>,
    categoriesByType: Record<number, Array<{
        readonly id: string;
        readonly hidden?: boolean;
        readonly subCategories?: ReadonlyArray<{ readonly id: string; readonly hidden?: boolean }>;
    }>>
): string | undefined {
    if (!parsed.categoryHint) {
        return undefined;
    }

    const categoryType = transactionTypeToCategoryType(parsed.type as TransactionType);

    if (categoryType === null) {
        return undefined;
    }

    const hint = parsed.categoryHint.toLowerCase();
    const matchedCategory = Object.values(allCategoriesMap).find(cat =>
        cat.type === categoryType && cat.name.toLowerCase().includes(hint));

    if (!matchedCategory) {
        return undefined;
    }

    const categoriesOfType = categoriesByType[categoryType] ?? [];

    return isSubCategoryIdAvailable(categoriesOfType as TransactionCategory[], matchedCategory.id)
        ? matchedCategory.id
        : getFirstAvailableSubCategoryId(categoriesOfType as TransactionCategory[], matchedCategory.id);
}
