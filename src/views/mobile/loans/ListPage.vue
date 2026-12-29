<template>
    <f7-page ptr @ptr:refresh="reload" @page:beforein="onPageBeforeIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Loans')"></f7-nav-title>
            <f7-nav-right>
                <f7-link icon-f7="plus" :aria-label="tt('Add Loan')" @click="openAddSheet"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <div class="loan-hero-card margin">
            <div class="loan-hero-label">{{ tt('Net Balance') }}</div>
            <div class="loan-hero-amount" :class="loansStore.netBalance > 0 ? 'text-income' : loansStore.netBalance < 0 ? 'text-expense' : 'text-color-gray'">{{ netBalanceText }}</div>
            <div class="loan-hero-caption">{{ netBalanceCaption }}</div>
            <div class="loan-hero-pills">
                <div class="loan-pill loan-pill-in">
                    <span class="loan-pill-label">{{ tt('To receive') }}</span>
                    <span class="loan-pill-value">{{ formatAmount(loansStore.totalReceivable) }}</span>
                </div>
                <div class="loan-pill loan-pill-out">
                    <span class="loan-pill-label">{{ tt('To pay') }}</span>
                    <span class="loan-pill-value">{{ formatAmount(loansStore.totalPayable) }}</span>
                </div>
            </div>
        </div>

        <f7-block class="margin-vertical-half">
            <f7-button fill raised icon-f7="plus_circle" @click="openAddSheet">{{ tt('Add Loan') }}</f7-button>
        </f7-block>

        <f7-segmented strong round class="margin-horizontal margin-bottom-half" v-if="loansStore.loans.length > 0">
            <f7-button :active="filterMode === 'all'" @click="filterMode = 'all'">{{ tt('All') }}</f7-button>
            <f7-button :active="filterMode === 'gave'" @click="filterMode = 'gave'">{{ tt('I gave') }}</f7-button>
            <f7-button :active="filterMode === 'took'" @click="filterMode = 'took'">{{ tt('I took') }}</f7-button>
            <f7-button :active="filterMode === 'settled'" @click="filterMode = 'settled'">{{ tt('Settled') }}</f7-button>
        </f7-segmented>

        <f7-list strong inset dividers class="slim-list" v-if="filteredLoans.length > 0">
            <f7-list-item
                swipeout
                link="#"
                no-chevron
                :key="loan.id"
                v-for="loan in filteredLoans"
                @click="onLoanTap(loan)"
            >
                <template #media>
                    <span class="loan-avatar" :class="loan.direction === 'gave' ? 'avatar-in' : 'avatar-out'">
                        {{ loan.personName.charAt(0).toUpperCase() || '?' }}
                    </span>
                </template>
                <template #title>
                    <span>{{ loan.personName }}</span>
                    <span class="loan-badge" :class="badgeClass(loan)">{{ badgeText(loan) }}</span>
                </template>
                <template #subtitle>
                    <span>{{ loanSubtitle(loan) }}</span>
                </template>
                <template #footer>
                    <div class="loan-progress-wrap" v-if="loan.amount > 0">
                        <div class="loan-progress-track">
                            <div class="loan-progress-fill" :class="loan.direction === 'gave' ? 'fill-in' : 'fill-out'" :style="{ width: `${progressPercent(loan)}%` }"></div>
                        </div>
                        <span class="loan-meta">{{ formatDate(loan.time) }}<template v-if="loan.note"> · {{ loan.note }}</template></span>
                    </div>
                </template>
                <f7-swipeout-actions right>
                    <f7-swipeout-button v-if="remainingOf(loan) > 0" color="green" close @click="openRepaySheet(loan)">{{ tt('Repay') }}</f7-swipeout-button>
                    <f7-swipeout-button color="red" close @click="confirmDelete(loan)">{{ tt('Delete') }}</f7-swipeout-button>
                </f7-swipeout-actions>
            </f7-list-item>
        </f7-list>
        <f7-block v-else-if="loansStore.loans.length > 0" class="text-align-center">
            <p class="text-color-gray">{{ tt('No records in this filter') }}</p>
            <f7-button outline color="gray" @click="filterMode = 'all'">{{ tt('All') }}</f7-button>
        </f7-block>
        <f7-block v-else class="text-align-center">
            <p class="text-color-gray">{{ tt('Track money you gave or took without mixing it into Split Expense.') }}</p>
        </f7-block>

        <!-- Add Loan Sheet -->
        <f7-sheet style="height: auto" swipe-to-close swipe-handler=".swipe-handler" :opened="showAddSheet" @sheet:closed="showAddSheet = false">
            <div class="swipe-handler"></div>
            <f7-page-content class="margin-top no-padding-top">
                <div class="display-flex padding justify-content-space-between align-items-center">
                    <div class="sheet-action"><f7-link @click="showAddSheet = false">{{ tt('Cancel') }}</f7-link></div>
                    <div class="sheet-title">{{ tt('Add Loan') }}</div>
                    <div class="sheet-action text-align-right"><f7-link strong :class="{ disabled: savingAdd }" @click="saveAddLoan">{{ tt('Save') }}</f7-link></div>
                </div>
                <div class="padding-horizontal padding-bottom">
                    <f7-segmented strong round class="margin-bottom">
                        <f7-button round :active="addDirection === 'gave'" @click="addDirection = 'gave'">{{ tt('I gave') }}</f7-button>
                        <f7-button round :active="addDirection === 'took'" @click="addDirection = 'took'">{{ tt('I took') }}</f7-button>
                    </f7-segmented>
                    <f7-list class="no-margin">
                        <f7-list-input :label="tt('Name')" type="text" :placeholder="tt('Person name')" v-model:value="addPersonName" clear-button></f7-list-input>
                        <f7-list-input :label="tt('Amount')" type="number" :placeholder="'0'" v-model:value="addAmountText" clear-button></f7-list-input>
                        <f7-list-input :label="tt('Account')" type="select" v-model:value="addAccountId">
                            <option value="">{{ tt('No wallet link') }}</option>
                            <option v-for="account in plainAccounts" :key="account.id" :value="account.id">{{ account.name }}</option>
                        </f7-list-input>
                        <f7-list-input :label="tt('Note')" type="text" v-model:value="addNote" clear-button></f7-list-input>
                    </f7-list>
                </div>
            </f7-page-content>
        </f7-sheet>

        <!-- Repay Loan Sheet -->
        <f7-sheet style="height: auto" swipe-to-close swipe-handler=".swipe-handler" :opened="showRepaySheet" @sheet:closed="showRepaySheet = false">
            <div class="swipe-handler"></div>
            <f7-page-content class="margin-top no-padding-top">
                <div class="display-flex padding justify-content-space-between align-items-center">
                    <div class="sheet-action"><f7-link @click="showRepaySheet = false">{{ tt('Cancel') }}</f7-link></div>
                    <div class="sheet-title">{{ tt('Repay') }}</div>
                    <div class="sheet-action text-align-right"><f7-link strong :class="{ disabled: savingRepay }" @click="saveRepayment">{{ tt('Save') }}</f7-link></div>
                </div>
                <div class="padding-horizontal padding-bottom" v-if="activeLoan">
                    <p class="text-color-gray margin-top-none margin-bottom-half" style="font-size: 13px">
                        {{ activeLoan.personName }} · {{ activeLoan.direction === 'gave' ? tt('I get') : tt('They get') }} {{ formatAmount(remainingOf(activeLoan)) }}
                    </p>
                    <f7-list class="no-margin">
                        <f7-list-input :label="tt('Amount')" type="number" v-model:value="repayAmountText" clear-button></f7-list-input>
                        <f7-list-input :label="tt('Account')" type="select" v-model:value="repayAccountId">
                            <option value="">{{ tt('No wallet link') }}</option>
                            <option v-for="account in plainAccounts" :key="account.id" :value="account.id">{{ account.name }}</option>
                        </f7-list-input>
                        <f7-list-input :label="tt('Note')" type="text" v-model:value="repayNote" clear-button></f7-list-input>
                    </f7-list>
                </div>
            </f7-page-content>
        </f7-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents } from '@/lib/ui/mobile.ts';
import { useLoansStore } from '@/stores/loan.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { AccountType } from '@/core/account.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { SPLIT_SYSTEM_ACCOUNT_COMMENT } from '@/lib/friends.ts';
import { LOAN_SYSTEM_ACCOUNT_COMMENT, toMinorUnits, type LoanDirection, type LoanRecord } from '@/lib/loans.ts';

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showConfirm, showToast } = useI18nUIComponents();
const loansStore = useLoansStore();
const accountsStore = useAccountsStore();

const filterMode = ref<'all' | 'gave' | 'took' | 'settled'>('all');

const showAddSheet = ref<boolean>(false);
const addDirection = ref<LoanDirection>('gave');
const addPersonName = ref<string>('');
const addAmountText = ref<string>('');
const addAccountId = ref<string>('');
const addNote = ref<string>('');
const savingAdd = ref<boolean>(false);

const showRepaySheet = ref<boolean>(false);
const activeLoan = ref<LoanRecord | null>(null);
const repayAmountText = ref<string>('');
const repayAccountId = ref<string>('');
const repayNote = ref<string>('');
const savingRepay = ref<boolean>(false);

const plainAccounts = computed(() => {
    const accounts = accountsStore.allPlainAccounts?.length ? accountsStore.allPlainAccounts : accountsStore.allAccounts;
    return accounts.filter(a =>
        a.type === AccountType.SingleAccount.type
        && a.comment !== SPLIT_SYSTEM_ACCOUNT_COMMENT
        && a.comment !== LOAN_SYSTEM_ACCOUNT_COMMENT
    );
});

const netBalanceText = computed<string>(() => {
    const val = loansStore.netBalance;
    if (val > 0) {
        return `+${formatAmount(val)}`;
    }
    if (val < 0) {
        return `−${formatAmount(-val)}`;
    }
    return formatAmount(0);
});

const netBalanceCaption = computed<string>(() => {
    const val = loansStore.netBalance;
    if (val > 0) {
        return `${tt('I get')} ${formatAmount(val)}`;
    }
    if (val < 0) {
        return `${tt('They get')} ${formatAmount(-val)}`;
    }
    return tt('Everyone is all settled up');
});

const filteredLoans = computed<LoanRecord[]>(() => {
    return loansStore.loans.filter(loan => {
        const remaining = loansStore.remainingOf(loan);
        if (filterMode.value === 'settled') {
            return remaining <= 0;
        }
        if (filterMode.value === 'gave') {
            return loan.direction === 'gave' && remaining > 0;
        }
        if (filterMode.value === 'took') {
            return loan.direction === 'took' && remaining > 0;
        }
        return true;
    });
});

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(toMinorUnits(amount)));
}

function formatDate(unixSeconds: number): string {
    return new Date(unixSeconds * 1000).toLocaleDateString();
}

function remainingOf(loan: LoanRecord): number {
    return loansStore.remainingOf(loan);
}

function repaidOf(loan: LoanRecord): number {
    return loansStore.repaidOf(loan.id);
}

function progressPercent(loan: LoanRecord): number {
    if (!(loan.amount > 0)) {
        return 0;
    }
    return Math.min(100, Math.round((repaidOf(loan) / loan.amount) * 100));
}

function badgeClass(loan: LoanRecord): string {
    const remaining = remainingOf(loan);
    if (remaining <= 0) {
        return 'pill-even';
    }
    return loan.direction === 'gave' ? 'pill-in' : 'pill-out';
}

function badgeText(loan: LoanRecord): string {
    const remaining = remainingOf(loan);
    if (remaining <= 0) {
        return tt('Settled');
    }
    return loan.direction === 'gave'
        ? `${tt('I get')} ${formatAmount(remaining)}`
        : `${tt('They get')} ${formatAmount(remaining)}`;
}

function loanSubtitle(loan: LoanRecord): string {
    const repaid = repaidOf(loan);
    const label = loan.direction === 'gave' ? tt('I gave') : tt('I took');
    if (repaid > 0) {
        return `${label} ${formatAmount(loan.amount)} · ${tt('Paid')}: ${formatAmount(repaid)}`;
    }
    return `${label} ${formatAmount(loan.amount)}`;
}

function openAddSheet(): void {
    addDirection.value = 'gave';
    addPersonName.value = '';
    addAmountText.value = '';
    addAccountId.value = plainAccounts.value[0]?.id ?? '';
    addNote.value = '';
    showAddSheet.value = true;
}

function onLoanTap(loan: LoanRecord): void {
    if (remainingOf(loan) > 0) {
        openRepaySheet(loan);
    }
}

function openRepaySheet(loan: LoanRecord): void {
    activeLoan.value = loan;
    repayAmountText.value = String(remainingOf(loan));
    repayAccountId.value = loan.accountId || plainAccounts.value[0]?.id || '';
    repayNote.value = '';
    showRepaySheet.value = true;
}

async function saveAddLoan(): Promise<void> {
    if (savingAdd.value) {
        return;
    }
    const amount = Number.parseFloat(addAmountText.value);
    savingAdd.value = true;
    try {
        await loansStore.addLoan({
            personName: addPersonName.value,
            direction: addDirection.value,
            amount,
            accountId: addAccountId.value,
            note: addNote.value
        });
        showAddSheet.value = false;
        showToast(tt('Loan saved'));
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        savingAdd.value = false;
    }
}

async function saveRepayment(): Promise<void> {
    if (!activeLoan.value || savingRepay.value) {
        return;
    }
    const amount = Number.parseFloat(repayAmountText.value);
    savingRepay.value = true;
    try {
        await loansStore.repayLoan({
            loanId: activeLoan.value.id,
            amount,
            accountId: repayAccountId.value,
            note: repayNote.value
        });
        showRepaySheet.value = false;
        showToast(tt('Repayment saved'));
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        savingRepay.value = false;
    }
}

function confirmDelete(loan: LoanRecord): void {
    showConfirm(`${tt('Delete')} ${loan.personName}?`, async () => {
        try {
            await loansStore.deleteLoan(loan.id);
            showToast(tt('Loan deleted'));
        } catch (error) {
            showToast(error instanceof Error ? error.message : String(error));
        }
    });
}

function reload(done: () => void): void {
    loansStore.loadLoansData();
    done();
}

function onPageBeforeIn(): void {
    loansStore.loadLoansData();
}
</script>

<style scoped>
.loan-hero-card {
    background: var(--f7-block-strong-bg-color, var(--f7-list-bg-color));
    color: var(--f7-text-color);
    border-radius: 14px;
    padding: 16px;
    text-align: center;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
}
:global(.dark) .loan-hero-card {
    background: var(--f7-block-strong-bg-color, #1c1c1e);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}
.loan-hero-label {
    font-size: 12px;
    color: var(--f7-color-gray);
    text-transform: uppercase;
    letter-spacing: 0.4px;
}
.loan-hero-amount {
    font-size: 28px;
    font-weight: 700;
    margin-top: 4px;
}
.loan-hero-caption {
    font-size: 13px;
    color: var(--f7-color-gray);
    margin-top: 2px;
}
.loan-hero-pills {
    display: flex;
    gap: 10px;
    margin-top: 14px;
}
.loan-pill {
    flex: 1;
    border-radius: 10px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 2px;
}
.loan-pill-in {
    background: rgba(52, 199, 89, 0.14);
    color: var(--f7-color-green);
}
:global(.dark) .loan-pill-in {
    background: rgba(48, 209, 88, 0.18);
    color: #30d158;
}
.loan-pill-out {
    background: rgba(255, 59, 48, 0.14);
    color: var(--f7-color-red);
}
:global(.dark) .loan-pill-out {
    background: rgba(255, 69, 58, 0.18);
    color: #ff453a;
}
.loan-pill-label {
    font-size: 11px;
    opacity: 0.9;
}
.loan-pill-value {
    font-size: 14px;
    font-weight: 600;
}
.loan-avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    color: #fff;
    font-weight: 600;
}
.avatar-in {
    background: #34c759;
}
.avatar-out {
    background: #ff3b30;
}
.loan-badge {
    float: right;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
}
.pill-in {
    background: rgba(52, 199, 89, 0.14);
    color: var(--f7-color-green);
}
:global(.dark) .pill-in {
    background: rgba(48, 209, 88, 0.18);
    color: #30d158;
}
.pill-out {
    background: rgba(255, 59, 48, 0.14);
    color: var(--f7-color-red);
}
:global(.dark) .pill-out {
    background: rgba(255, 69, 58, 0.18);
    color: #ff453a;
}
.pill-even {
    background: rgba(142, 142, 147, 0.14);
    color: var(--f7-color-gray);
}
:global(.dark) .pill-even {
    background: rgba(142, 142, 147, 0.22);
    color: #aeaeb2;
}
.loan-progress-wrap {
    margin-top: 4px;
}
.loan-progress-track {
    height: 4px;
    border-radius: 999px;
    background: rgba(142, 142, 147, 0.2);
    overflow: hidden;
    margin-bottom: 4px;
}
.loan-progress-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 200ms ease;
}
.fill-in {
    background: var(--f7-color-green);
}
.fill-out {
    background: var(--f7-color-red);
}
.loan-meta {
    font-size: 11px;
    color: var(--f7-color-gray);
}
.sheet-action {
    flex: 0 0 72px;
}
.sheet-action .link {
    padding-top: 10px;
    padding-bottom: 10px;
}
.sheet-title {
    flex: 1;
    min-width: 0;
    text-align: center;
    font-size: 15px;
    font-weight: 600;
}
</style>
