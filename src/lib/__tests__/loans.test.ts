import { describe, expect, it } from 'vitest';
import {
    computeLoanTotals,
    getLoanRemainingAmount,
    getLoanRepaidAmount,
    loanToRecord,
    recordToLoan,
    recordToRepayment,
    repaymentToRecord,
    type LoanRecord,
    type LoanRepaymentRecord
} from '../loans.ts';

describe('loans math helpers', () => {
    const loans: LoanRecord[] = [
        { id: 'l1', personName: 'Rahim', direction: 'gave', amount: 500, accountId: 'a1', time: 1000, note: 'Lunch', createdAt: 1000 },
        { id: 'l2', personName: 'Karim', direction: 'took', amount: 1000, accountId: 'a2', time: 2000, note: 'Urgent', createdAt: 2000 },
        { id: 'l3', personName: 'Salma', direction: 'gave', amount: 200, accountId: 'a1', time: 3000, note: '', createdAt: 3000 }
    ];

    const repayments: LoanRepaymentRecord[] = [
        { id: 'r1', loanId: 'l1', amount: 200, accountId: 'a1', time: 1500, note: 'Partial', createdAt: 1500 },
        { id: 'r2', loanId: 'l3', amount: 200, accountId: 'a1', time: 3500, note: 'Full', createdAt: 3500 }
    ];

    it('computes repaid and remaining amounts correctly', () => {
        expect(getLoanRepaidAmount('l1', repayments)).toBe(200);
        expect(getLoanRemainingAmount(loans[0]!, repayments)).toBe(300);
        expect(getLoanRemainingAmount(loans[1]!, repayments)).toBe(1000);
        expect(getLoanRemainingAmount(loans[2]!, repayments)).toBe(0);
    });

    it('never returns negative remaining on overpayment', () => {
        const extra: LoanRepaymentRecord[] = [
            { id: 'r3', loanId: 'l3', amount: 300, accountId: 'a1', time: 3600, note: '', createdAt: 3600 }
        ];
        expect(getLoanRemainingAmount(loans[2]!, extra)).toBe(0);
    });

    it('computes total receivable, payable, and net balance accurately', () => {
        const totals = computeLoanTotals(loans, repayments);
        expect(totals.totalReceivable).toBe(300);
        expect(totals.totalPayable).toBe(1000);
        expect(totals.netBalance).toBe(-700);
    });

    it('round-trips loan and repayment records cleanly', () => {
        const loanBack = recordToLoan(loanToRecord(loans[0]!));
        expect(loanBack.personName).toBe('Rahim');
        expect(loanBack.direction).toBe('gave');
        expect(loanBack.amount).toBe(500);

        const repBack = recordToRepayment(repaymentToRecord(repayments[0]!));
        expect(repBack.loanId).toBe('l1');
        expect(repBack.amount).toBe(200);
    });
});
