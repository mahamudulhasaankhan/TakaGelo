// 100% offline Bangla / Banglish / English voice-to-transaction parser.
// Extracts type, amount, category hint, account hint and comment from spoken text.

import { TransactionType } from '@/core/transaction.ts';

export interface ParsedVoiceTransaction {
    readonly type: TransactionType;
    readonly amount: number | null;
    readonly amountMinor: number | null;
    readonly categoryHint: string | null;
    readonly accountHint: string | null;
    readonly comment: string;
}

const BANGLA_DIGITS: Record<string, string> = {
    '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
    '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9'
};

const BANGLA_NUMBER_WORDS: Record<string, number> = {
    'এক': 1, 'দুই': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5,
    'ছয়': 6, 'ছয়': 6, 'সাত': 7, 'আট': 8, 'নয়': 9, 'নয়': 9,
    'দশ': 10, 'এগারো': 11, 'বারো': 12, 'তেরো': 13, 'চৌদ্দ': 14,
    'পনেরো': 15, 'পনের': 15, 'ষোলো': 16, 'ষোল': 16, 'সতেরো': 17,
    'আঠারো': 18, 'উনিশ': 19, 'বিশ': 20, 'কুড়ি': 20, 'কুড়ি': 20,
    'পঁচিশ': 25, 'ত্রিশ': 30, 'পঁয়ত্রিশ': 35, 'চল্লিশ': 40,
    'পঁয়তাল্লিশ': 45, 'পঞ্চাশ': 50, 'ষাট': 60, 'সত্তর': 70,
    'আশি': 80, 'নব্বই': 90,
    'একশো': 100, 'একশ': 100, 'দুইশো': 200, 'দুশো': 200,
    'তিনশো': 300, 'চারশো': 400, 'পাঁচশো': 500, 'পাঁচশ': 500,
    'দেড়শো': 150, 'দেড়শো': 150, 'আড়াইশো': 250, 'আড়াইশো': 250,
    'দেড়': 1.5, 'আড়াই': 2.5
};

const MULTIPLIERS: Record<string, number> = {
    'শো': 100, 'শত': 100, 'শ': 100, 'hundred': 100,
    'হাজার': 1000, 'হাজা': 1000, 'hajar': 1000, 'thousand': 1000,
    'লাখ': 100000, 'লক্ষ': 100000, 'lakh': 100000
};

const INCOME_KEYWORDS = [
    'পেলাম', 'পেয়েছি', 'পেয়েছি', 'পাইছি', 'পেলে', 'আয়', 'আয়',
    'বেতন', 'স্যালারি', 'বোনাস', 'লাভ', 'পাঠালো', 'পাঠিয়েছে', 'পাঠিয়েছে',
    'দিছে', 'ফেরত পেলাম', 'রিসিভ', 'ক্রেডিট',
    'pelam', 'paisi', 'paici', 'beton', 'salary', 'income', 'bonus',
    'received', 'receive', 'earned', 'credited'
];

const TRANSFER_KEYWORDS = [
    'ট্রান্সফার', 'স্থানান্তর', 'ক্যাশ আউট', 'ক্যাশ ইন', 'সেন্ড মানি',
    'পাঠালাম', 'পাঠিয়েছি', 'পাঠিয়েছি',
    'transfer', 'cash out', 'cash in', 'send money'
];

const ACCOUNT_KEYWORDS: ReadonlyArray<{ readonly hint: string; readonly keywords: readonly string[] }> = [
    { hint: 'bkash', keywords: ['বিকাশ', 'বিকাশে', 'bkash'] },
    { hint: 'nagad', keywords: ['নগদ', 'নগদে', 'nagad'] },
    { hint: 'rocket', keywords: ['রকেট', 'রকেটে', 'rocket'] },
    { hint: 'upay', keywords: ['উপায়', 'উপায়ে', 'upay'] },
    { hint: 'bank', keywords: ['ব্যাংক', 'ব্যাংকে', 'bank', 'dbbl', 'city bank', 'islami bank'] },
    { hint: 'card', keywords: ['কার্ড', 'কার্ডে', 'card', 'credit card', 'debit card'] },
    { hint: 'cash', keywords: ['ক্যাশ', 'cash'] }
];

const CATEGORY_KEYWORDS: ReadonlyArray<{ readonly hint: string; readonly keywords: readonly string[] }> = [
    { hint: 'food', keywords: ['ভাত', 'খাবার', 'চা', 'কফি', 'নাস্তা', 'লাঞ্চ', 'ডিনার', 'বিরিয়ানি', 'রেস্টুরেন্ট', 'খেলাম', 'খেয়েছি', 'খেয়েছি', 'খাইছি', 'ফুড', 'cha', 'bhat', 'lunch', 'dinner', 'breakfast', 'food', 'coffee', 'snack'] },
    { hint: 'transport', keywords: ['রিকশা', 'রিক্সা', 'বাস', 'সিএনজি', 'উবার', 'পাঠাও', 'ভাড়া', 'ভাড়া', 'তেল', 'পেট্রোল', 'গাড়ি', 'ট্রেন', 'rickshaw', 'bus', 'cng', 'uber', 'pathao', 'vara', 'fare', 'fuel', 'transport'] },
    { hint: 'health', keywords: ['ওষুধ', 'ঔষধ', 'ডাক্তার', 'হাসপাতাল', 'ফার্মেসি', 'টেস্ট', 'মেডিকেল', 'medicine', 'doctor', 'hospital', 'pharmacy', 'health'] },
    { hint: 'shopping', keywords: ['কিনলাম', 'কিনেছি', 'কিনছি', 'বাজার', 'শপিং', 'জামা', 'কাপড়', 'জুতা', 'মার্কেট', 'bazar', 'shopping', 'clothes', 'shoes', 'market'] },
    { hint: 'utilities', keywords: ['বিদ্যুৎ', 'কারেন্ট', 'পানি', 'গ্যাস', 'ইন্টারনেট', 'ওয়াইফাই', 'মোবাইল', 'রিচার্জ', 'বিল', 'বিদ্যুৎ বিল', 'bill', 'internet', 'wifi', 'recharge', 'electricity', 'gas', 'water'] },
    { hint: 'rent', keywords: ['বাসা ভাড়া', 'বাসা ভাড়া', 'রুম ভাড়া', 'বাড়ি ভাড়া', 'rent', 'basha vara'] },
    { hint: 'salary', keywords: ['বেতন', 'স্যালারি', 'বোনাস', 'salary', 'bonus'] },
    { hint: 'education', keywords: ['বই', 'খাতা', 'কলম', 'টিউশন', 'ফি', 'কোর্স', 'book', 'tuition', 'course', 'education', 'school', 'college'] }
];

export function normalizeBanglaDigits(text: string): string {
    return text.replace(/[০-৯]/g, (digit) => BANGLA_DIGITS[digit] ?? digit);
}

export function extractAmount(text: string): number | null {
    const normalized = normalizeBanglaDigits(text).replace(/,/g, '');

    // Check numeric value with optional multiplier (e.g. "2 হাজার", "500 টাকা")
    const numMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(হাজার|হাজা|লাখ|লক্ষ|শো|শত|hajar|thousand|lakh|hundred)?/i);
    if (numMatch && numMatch[1]) {
        const base = Number.parseFloat(numMatch[1]);
        const multKey = numMatch[2]?.toLowerCase();
        const mult = multKey ? (MULTIPLIERS[multKey] ?? 1) : 1;
        if (Number.isFinite(base) && base > 0) {
            return base * mult;
        }
    }

    // Fallback: Bangla number words (e.g. "এক হাজার", "পাঁচশো", "পঞ্চাশ")
    const tokens = normalized.toLowerCase().split(/\s+/).filter(Boolean);
    let total = 0;
    let current = 0;
    let found = false;

    for (const token of tokens) {
        const wordVal = BANGLA_NUMBER_WORDS[token];
        const multVal = MULTIPLIERS[token];

        if (wordVal !== undefined) {
            current += wordVal;
            found = true;
        } else if (multVal !== undefined) {
            total += (current > 0 ? current : 1) * multVal;
            current = 0;
            found = true;
        }
    }

    const combined = total + current;
    return found && combined > 0 ? combined : null;
}

function matchesKeyword(lowerText: string, kw: string): boolean {
    if (/^[a-z0-9\s]+$/i.test(kw)) {
        const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(lowerText);
    }

    return lowerText.includes(kw);
}

function detectType(lowerText: string): TransactionType {
    if (INCOME_KEYWORDS.some((kw) => matchesKeyword(lowerText, kw))) {
        return TransactionType.Income;
    }

    if (TRANSFER_KEYWORDS.some((kw) => matchesKeyword(lowerText, kw))) {
        return TransactionType.Transfer;
    }

    return TransactionType.Expense;
}

function detectHint(
    lowerText: string,
    table: ReadonlyArray<{ readonly hint: string; readonly keywords: readonly string[] }>
): string | null {
    for (const entry of table) {
        if (entry.keywords.some((kw) => matchesKeyword(lowerText, kw))) {
            return entry.hint;
        }
    }

    return null;
}

export function parseBanglaVoiceTransaction(rawText: string): ParsedVoiceTransaction {
    const comment = rawText.trim();
    const lowerText = comment.toLowerCase();
    const amount = extractAmount(comment);
    const amountMinor = amount !== null ? Math.round(amount * 100) : null;

    // Check rent before transport since "বাসা ভাড়া" contains "ভাড়া"
    const categoryHint = detectHint(lowerText, [
        CATEGORY_KEYWORDS.find((c) => c.hint === 'rent')!,
        ...CATEGORY_KEYWORDS.filter((c) => c.hint !== 'rent')
    ]);

    return {
        type: detectType(lowerText),
        amount,
        amountMinor,
        categoryHint,
        accountHint: detectHint(lowerText, ACCOUNT_KEYWORDS),
        comment
    };
}
