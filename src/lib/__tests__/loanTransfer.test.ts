import { describe, expect, it } from 'vitest';
import {
    getLoanTransferKind,
    isLoanGroupName,
    isLoanOriginKind,
    isLoanSettleKind
} from '../loanTransfer.ts';

describe('loanTransfer category helpers', () => {
    it('detects Loan & Debt group and transfer kinds accurately', () => {
        expect(isLoanGroupName('Loan & Debt')).toBe(true);
        expect(isLoanGroupName('loan & debt')).toBe(true);
        expect(isLoanGroupName('Savings')).toBe(false);

        expect(getLoanTransferKind('Loan & Debt', 'Lending Money')).toBe('lending');
        expect(getLoanTransferKind('Loan & Debt', 'Borrowing Money')).toBe('borrowing');
        expect(getLoanTransferKind('Loan & Debt', 'Repayment')).toBe('repayment');
        expect(getLoanTransferKind('Loan & Debt', 'Debt Collection')).toBe('collection');
        expect(getLoanTransferKind('Savings', 'Lending Money')).toBeNull();
    });

    it('distinguishes loan origin vs settle kinds', () => {
        expect(isLoanOriginKind('lending')).toBe(true);
        expect(isLoanOriginKind('borrowing')).toBe(true);
        expect(isLoanOriginKind('repayment')).toBe(false);
        expect(isLoanSettleKind('repayment')).toBe(true);
        expect(isLoanSettleKind('collection')).toBe(true);
        expect(isLoanSettleKind('lending')).toBe(false);
    });
});
