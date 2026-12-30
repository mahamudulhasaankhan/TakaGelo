import { describe, expect, test } from 'vitest';
import { TransactionType } from '@/core/transaction.ts';
import { extractAmount, normalizeBanglaDigits, parseBanglaVoiceTransaction } from '../voiceParser.ts';

describe('Bangla voice transaction parser', () => {
    test('normalizes Bangla digits to ASCII', () => {
        expect(normalizeBanglaDigits('৫০ টাকা এবং ১,২৫০')).toBe('50 টাকা এবং 1,250');
    });

    test('extracts numeric and word amounts in Bangla', () => {
        expect(extractAmount('আজকে রিকশা ভাড়া ৫০ টাকা')).toBe(50);
        expect(extractAmount('রহিমের কাছ থেকে এক হাজার টাকা পেলাম')).toBe(1000);
        expect(extractAmount('বাজার খরচ ৫০০ টাকা')).toBe(500);
        expect(extractAmount('চা খেয়েছি বিশ টাকা')).toBe(20);
        expect(extractAmount('পাঁচশো টাকা দিলাম')).toBe(500);
        expect(extractAmount('কফি 120.50')).toBe(120.5);
    });

    test('detects expense with transport hint', () => {
        const result = parseBanglaVoiceTransaction('আজকে রিকশা ভাড়া ৫০ টাকা');
        expect(result.type).toBe(TransactionType.Expense);
        expect(result.amount).toBe(50);
        expect(result.amountMinor).toBe(5000);
        expect(result.categoryHint).toBe('transport');
        expect(result.comment).toBe('আজকে রিকশা ভাড়া ৫০ টাকা');
    });

    test('detects income from Bangla phrase', () => {
        const result = parseBanglaVoiceTransaction('বেতন পেলাম ৩০ হাজার টাকা');
        expect(result.type).toBe(TransactionType.Income);
        expect(result.amount).toBe(30000);
        expect(result.amountMinor).toBe(3000000);
        expect(result.categoryHint).toBe('salary');
    });

    test('detects transfer and bKash account hint', () => {
        const result = parseBanglaVoiceTransaction('বিকাশে ৫০০ টাকা ক্যাশ আউট');
        expect(result.type).toBe(TransactionType.Transfer);
        expect(result.amount).toBe(500);
        expect(result.accountHint).toBe('bkash');
    });

    test('prioritizes rent over transport for বাসা ভাড়া', () => {
        const result = parseBanglaVoiceTransaction('বাসা ভাড়া ৮০০০ টাকা');
        expect(result.type).toBe(TransactionType.Expense);
        expect(result.categoryHint).toBe('rent');
        expect(result.amount).toBe(8000);
    });

    test('detects food category from Banglish', () => {
        const result = parseBanglaVoiceTransaction('lunch 180 taka cash');
        expect(result.type).toBe(TransactionType.Expense);
        expect(result.amount).toBe(180);
        expect(result.categoryHint).toBe('food');
        expect(result.accountHint).toBe('cash');
    });

    test('does not match short ASCII keywords inside unrelated words', () => {
        // "cha" must not match "recharge", and "bus" must not match "business"
        const recharge = parseBanglaVoiceTransaction('mobile recharge 100 taka');
        expect(recharge.categoryHint).toBe('utilities');

        const business = parseBanglaVoiceTransaction('business expense 500');
        expect(business.categoryHint).toBeNull();
    });
});
