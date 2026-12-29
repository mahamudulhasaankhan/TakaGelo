import { ref, computed } from 'vue';
import { defineStore } from 'pinia';

import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import { newRecordId, type JsonRecord } from '@/lib/local/store.ts';
import services from '@/lib/services.ts';
import { getTimezoneOffsetMinutes } from '@/lib/datetime.ts';
import { TransactionType } from '@/core/transaction.ts';
import { AccountCategory } from '@/core/account.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useUserStore } from '@/stores/user.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import {
    LOAN_SYSTEM_ACCOUNT_COMMENT,
    LOAN_SYSTEM_ACCOUNT_NAME,
    computeLoanTotals,
    getLoanRemainingAmount,
    getLoanRepaidAmount,
    loanToRecord,
    recordToLoan,
    recordToRepayment,
    repaymentToRecord,
    roundMoney,
    toMinorUnits,
    type LoanDirection,
    type LoanRecord,
    type LoanRepaymentRecord
} from '@/lib/loans.ts';

export async function ensureLoanSystemAccount(currency: string): Promise<string> {
    const store = getLocalStore();
    const existing = store.getAll(COLLECTIONS.accounts).find(a => a['comment'] === LOAN_SYSTEM_ACCOUNT_COMMENT);
    if (existing && typeof existing['id'] === 'string') {
        const patch: JsonRecord = {};
        if (existing['hidden'] !== true) {
            patch['hidden'] = true;
        }
        if (existing['name'] !== LOAN_SYSTEM_ACCOUNT_NAME) {
            patch['name'] = LOAN_SYSTEM_ACCOUNT_NAME;
        }
        if (existing['category'] !== AccountCategory.DebtAccount.type) {
            patch['category'] = AccountCategory.DebtAccount.type;
        }
        if (Object.keys(patch).length > 0) {
            await store.put(COLLECTIONS.accounts, { ...existing, ...patch });
        }
        return existing['id'];
    }
    const record: JsonRecord = {
        id: newRecordId(),
        name: LOAN_SYSTEM_ACCOUNT_NAME,
        parentId: '0',
        category: AccountCategory.DebtAccount.type,
        type: 1,
        icon: '',
        iconType: 0,
        color: '',
        currency: currency || 'BDT',
        balance: '0',
        balanceTime: Math.floor(Date.now() / 1000),
        comment: LOAN_SYSTEM_ACCOUNT_COMMENT,
        displayOrder: 9998,
        hidden: true
    };
    const stored = await store.put(COLLECTIONS.accounts, record);
    return String(stored['id']);
}

function resolveTransferCategoryId(): string {
    const categoriesStore = useTransactionCategoriesStore();
    const list = categoriesStore.allTransactionCategories[TransactionType.Transfer] || [];
    for (const parent of list) {
        if (parent.subCategories && parent.subCategories.length > 0) {
            return parent.subCategories[0]!.id;
        }
        return parent.id;
    }
    return '';
}

async function createLoanTransfer(input: {
    sourceAccountId: string;
    destinationAccountId: string;
    amount: number;
    time: number;
    comment: string;
}): Promise<string> {
    const categoryId = resolveTransferCategoryId();
    const response = await services.addTransaction({
        type: TransactionType.Transfer,
        categoryId,
        time: input.time,
        utcOffset: getTimezoneOffsetMinutes(input.time),
        sourceAccountId: input.sourceAccountId,
        destinationAccountId: input.destinationAccountId,
        sourceAmount: toMinorUnits(input.amount),
        destinationAmount: toMinorUnits(input.amount),
        hideAmount: false,
        tagIds: [],
        pictureIds: [],
        comment: input.comment,
        clientSessionId: newRecordId()
    });
    const txId = response.data?.result?.id;
    if (!txId) {
        throw new Error('Failed to create loan transfer transaction');
    }
    return txId;
}

export const useLoansStore = defineStore('loans', () => {
    const loans = ref<LoanRecord[]>([]);
    const repayments = ref<LoanRepaymentRecord[]>([]);
    const loaded = ref<boolean>(false);

    const totals = computed(() => computeLoanTotals(loans.value, repayments.value));
    const totalReceivable = computed<number>(() => totals.value.totalReceivable);
    const totalPayable = computed<number>(() => totals.value.totalPayable);
    const netBalance = computed<number>(() => totals.value.netBalance);

    function loadLoansData(): void {
        try {
            const store = getLocalStore();
            loans.value = store.getAll(COLLECTIONS.loans)
                .map(recordToLoan)
                .sort((a, b) => b.time - a.time);
            repayments.value = store.getAll(COLLECTIONS.loanRepayments)
                .map(recordToRepayment)
                .sort((a, b) => b.time - a.time);
        } catch {
            loans.value = [];
            repayments.value = [];
        } finally {
            loaded.value = true;
        }
    }

    function repaidOf(loanId: string): number {
        return getLoanRepaidAmount(loanId, repayments.value);
    }

    function remainingOf(loan: LoanRecord): number {
        return getLoanRemainingAmount(loan, repayments.value);
    }

    async function addLoan(input: {
        personName: string;
        direction: LoanDirection;
        amount: number;
        accountId: string;
        note?: string;
        dueDate?: number;
        time?: number;
    }): Promise<LoanRecord> {
        const cleanName = input.personName.trim();
        const cleanAmount = roundMoney(input.amount);
        if (!cleanName) {
            throw new Error('Please enter a name');
        }
        if (!(cleanAmount > 0)) {
            throw new Error('Please enter a valid amount');
        }

        const userStore = useUserStore();
        const currency = userStore.currentUserDefaultCurrency || 'BDT';
        const loanAccountId = await ensureLoanSystemAccount(currency);
        const accountsStore = useAccountsStore();
        const txTime = input.time ?? Math.floor(Date.now() / 1000);
        const noteText = (input.note ?? '').trim();

        let linkedTxId: string | undefined;
        if (input.accountId) {
            const sourceId = input.direction === 'gave' ? input.accountId : loanAccountId;
            const destId = input.direction === 'gave' ? loanAccountId : input.accountId;
            const comment = input.direction === 'gave'
                ? `Loan to ${cleanName}${noteText ? ` · ${noteText}` : ''}`
                : `Loan from ${cleanName}${noteText ? ` · ${noteText}` : ''}`;
            linkedTxId = await createLoanTransfer({
                sourceAccountId: sourceId,
                destinationAccountId: destId,
                amount: cleanAmount,
                time: txTime,
                comment
            });
        }

        const loan: LoanRecord = {
            id: newRecordId(),
            personName: cleanName,
            direction: input.direction,
            amount: cleanAmount,
            accountId: input.accountId,
            time: txTime,
            dueDate: input.dueDate,
            note: noteText,
            linkedTxId,
            createdAt: Math.floor(Date.now() / 1000)
        };

        await getLocalStore().put(COLLECTIONS.loans, loanToRecord(loan));
        loadLoansData();
        await accountsStore.loadAllAccounts({ force: true });
        return loan;
    }

    async function repayLoan(input: {
        loanId: string;
        amount: number;
        accountId: string;
        note?: string;
        time?: number;
    }): Promise<LoanRepaymentRecord> {
        const loan = loans.value.find(l => l.id === input.loanId);
        if (!loan) {
            throw new Error('Loan not found');
        }
        const cleanAmount = roundMoney(input.amount);
        if (!(cleanAmount > 0)) {
            throw new Error('Please enter a valid amount');
        }

        const userStore = useUserStore();
        const currency = userStore.currentUserDefaultCurrency || 'BDT';
        const loanAccountId = await ensureLoanSystemAccount(currency);
        const accountsStore = useAccountsStore();
        const txTime = input.time ?? Math.floor(Date.now() / 1000);
        const noteText = (input.note ?? '').trim();

        let linkedTxId: string | undefined;
        if (input.accountId) {
            // Reverse direction of original loan transfer
            const sourceId = loan.direction === 'gave' ? loanAccountId : input.accountId;
            const destId = loan.direction === 'gave' ? input.accountId : loanAccountId;
            const comment = loan.direction === 'gave'
                ? `Loan repaid by ${loan.personName}${noteText ? ` · ${noteText}` : ''}`
                : `Loan repaid to ${loan.personName}${noteText ? ` · ${noteText}` : ''}`;
            linkedTxId = await createLoanTransfer({
                sourceAccountId: sourceId,
                destinationAccountId: destId,
                amount: cleanAmount,
                time: txTime,
                comment
            });
        }

        const repayment: LoanRepaymentRecord = {
            id: newRecordId(),
            loanId: loan.id,
            amount: cleanAmount,
            accountId: input.accountId,
            time: txTime,
            note: noteText,
            linkedTxId,
            createdAt: Math.floor(Date.now() / 1000)
        };

        await getLocalStore().put(COLLECTIONS.loanRepayments, repaymentToRecord(repayment));
        loadLoansData();
        await accountsStore.loadAllAccounts({ force: true });
        return repayment;
    }

    async function deleteLoan(loanId: string): Promise<void> {
        const store = getLocalStore();
        const loan = loans.value.find(l => l.id === loanId);
        const loanReps = repayments.value.filter(r => r.loanId === loanId);
        const accountsStore = useAccountsStore();

        for (const rep of loanReps) {
            if (rep.linkedTxId) {
                try {
                    await services.deleteTransaction({ id: rep.linkedTxId });
                } catch {
                    // ignore already deleted tx
                }
            }
            await store.remove(COLLECTIONS.loanRepayments, rep.id);
        }

        if (loan?.linkedTxId) {
            try {
                await services.deleteTransaction({ id: loan.linkedTxId });
            } catch {
                // ignore already deleted tx
            }
        }

        await store.remove(COLLECTIONS.loans, loanId);
        loadLoansData();
        await accountsStore.loadAllAccounts({ force: true });
    }

    return {
        loans,
        repayments,
        loaded,
        totalReceivable,
        totalPayable,
        netBalance,
        loadLoansData,
        repaidOf,
        remainingOf,
        addLoan,
        repayLoan,
        deleteLoan
    };
});
