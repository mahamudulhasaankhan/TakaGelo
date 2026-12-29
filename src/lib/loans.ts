import type { JsonRecord } from './local/store.ts';
import { roundMoney, toMinorUnits } from './friends.ts';

export const LOAN_SYSTEM_ACCOUNT_NAME = 'Loan Account';
export const LOAN_SYSTEM_ACCOUNT_COMMENT = 'takagelo-loan-system';

export type LoanDirection = 'gave' | 'took';

export interface LoanRecord {
    id: string;
    personName: string;
    direction: LoanDirection;
    amount: number;
    accountId: string;
    time: number;
    dueDate?: number;
    note: string;
    linkedTxId?: string;
    createdAt: number;
}

export interface LoanRepaymentRecord {
    id: string;
    loanId: string;
    amount: number;
    accountId: string;
    time: number;
    note: string;
    linkedTxId?: string;
    createdAt: number;
}

export { roundMoney, toMinorUnits };

export function getLoanRepaidAmount(loanId: string, repayments: readonly LoanRepaymentRecord[]): number {
    const sum = repayments
        .filter(r => r.loanId === loanId)
        .reduce((acc, r) => acc + r.amount, 0);
    return roundMoney(sum);
}

export function getLoanRemainingAmount(loan: LoanRecord, repayments: readonly LoanRepaymentRecord[]): number {
    const repaid = getLoanRepaidAmount(loan.id, repayments);
    return roundMoney(Math.max(0, loan.amount - repaid));
}

export function computeLoanTotals(
    loans: readonly LoanRecord[],
    repayments: readonly LoanRepaymentRecord[]
): { totalReceivable: number; totalPayable: number; netBalance: number } {
    let totalReceivable = 0;
    let totalPayable = 0;

    for (const loan of loans) {
        const remaining = getLoanRemainingAmount(loan, repayments);
        if (remaining <= 0) {
            continue;
        }
        if (loan.direction === 'gave') {
            totalReceivable += remaining;
        } else {
            totalPayable += remaining;
        }
    }

    totalReceivable = roundMoney(totalReceivable);
    totalPayable = roundMoney(totalPayable);
    return {
        totalReceivable,
        totalPayable,
        netBalance: roundMoney(totalReceivable - totalPayable)
    };
}

export function loanToRecord(loan: LoanRecord): JsonRecord {
    return {
        id: loan.id,
        personName: loan.personName,
        direction: loan.direction,
        amount: loan.amount,
        accountId: loan.accountId,
        time: loan.time,
        dueDate: loan.dueDate ?? null,
        note: loan.note,
        linkedTxId: loan.linkedTxId ?? null,
        createdAt: loan.createdAt
    };
}

export function recordToLoan(record: JsonRecord): LoanRecord {
    return {
        id: String(record['id'] ?? ''),
        personName: typeof record['personName'] === 'string' ? record['personName'] : '',
        direction: record['direction'] === 'took' ? 'took' : 'gave',
        amount: Number(record['amount'] ?? 0) || 0,
        accountId: typeof record['accountId'] === 'string' ? record['accountId'] : '',
        time: Number(record['time'] ?? 0) || 0,
        dueDate: typeof record['dueDate'] === 'number' && record['dueDate'] > 0 ? record['dueDate'] : undefined,
        note: typeof record['note'] === 'string' ? record['note'] : '',
        linkedTxId: typeof record['linkedTxId'] === 'string' && record['linkedTxId'] ? record['linkedTxId'] : undefined,
        createdAt: Number(record['createdAt'] ?? 0) || 0
    };
}

export function repaymentToRecord(repayment: LoanRepaymentRecord): JsonRecord {
    return {
        id: repayment.id,
        loanId: repayment.loanId,
        amount: repayment.amount,
        accountId: repayment.accountId,
        time: repayment.time,
        note: repayment.note,
        linkedTxId: repayment.linkedTxId ?? null,
        createdAt: repayment.createdAt
    };
}

export function recordToRepayment(record: JsonRecord): LoanRepaymentRecord {
    return {
        id: String(record['id'] ?? ''),
        loanId: typeof record['loanId'] === 'string' ? record['loanId'] : '',
        amount: Number(record['amount'] ?? 0) || 0,
        accountId: typeof record['accountId'] === 'string' ? record['accountId'] : '',
        time: Number(record['time'] ?? 0) || 0,
        note: typeof record['note'] === 'string' ? record['note'] : '',
        linkedTxId: typeof record['linkedTxId'] === 'string' && record['linkedTxId'] ? record['linkedTxId'] : undefined,
        createdAt: Number(record['createdAt'] ?? 0) || 0
    };
}
