import { describe, expect, it } from 'vitest';
import {
    isSavingsDepositCategoryNames,
    isSavingsGroupName,
    isSavingsWithdrawCategoryNames,
    isSavingsWithdrawName
} from '../savingsTransfer.ts';

describe('savingsTransfer category helpers', () => {
    it('detects Savings group and Withdraw Savings names case-insensitively', () => {
        expect(isSavingsGroupName('Savings')).toBe(true);
        expect(isSavingsGroupName('savings')).toBe(true);
        expect(isSavingsGroupName('Loan & Debt')).toBe(false);

        expect(isSavingsWithdrawName('Withdraw Savings')).toBe(true);
        expect(isSavingsWithdrawName('withdraw savings')).toBe(true);
        expect(isSavingsWithdrawName('Study Fund')).toBe(false);
    });

    it('distinguishes savings deposits from withdrawals', () => {
        expect(isSavingsDepositCategoryNames('Savings', 'Study Fund')).toBe(true);
        expect(isSavingsDepositCategoryNames('Savings', 'General Savings')).toBe(true);
        expect(isSavingsDepositCategoryNames('Savings', 'Withdraw Savings')).toBe(false);
        expect(isSavingsDepositCategoryNames('General Transfer', 'Bank Transfer')).toBe(false);

        expect(isSavingsWithdrawCategoryNames('Savings', 'Withdraw Savings')).toBe(true);
        expect(isSavingsWithdrawCategoryNames('Savings', 'Study Fund')).toBe(false);
    });
});
