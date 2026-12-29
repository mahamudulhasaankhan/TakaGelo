<template>
    <f7-page ptr @ptr:refresh="reload" @page:beforein="onPageBeforeIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="friendName"></f7-nav-title>
        </f7-navbar>

        <f7-block-title>{{ tt('Balance') }}</f7-block-title>
        <f7-list strong inset dividers class="slim-list">
            <f7-list-item :title="balanceTitle" :after="formatAmount(Math.abs(balance))" :class="balance > 0 ? 'balance-receivable' : balance < 0 ? 'balance-payable' : ''">
                <template #subtitle v-if="friendBillCount > 0 || friendSettledTotal > 0">
                    <span>{{ tt('Bills') }}: {{ friendBillCount }} · {{ tt('Settled total') }}: {{ formatAmount(friendSettledTotal) }}</span>
                </template>
                <template #footer v-if="friend && (friend.phone || friend.note)">
                    <span v-if="friend.phone">{{ friend.phone }}</span>
                    <span v-if="friend.note">{{ friend.phone ? ' · ' : '' }}{{ friend.note }}</span>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block>
            <f7-button fill raised :disabled="balance === 0" @click="openSettleSheet">{{ tt('Settle Up') }}</f7-button>
            <f7-row tag="div" class="margin-top-half">
                <f7-col>
                    <f7-button fill raised color="blue" icon-f7="plus_square" @click="addSplitBill">{{ tt('Add Split Bill') }}</f7-button>
                </f7-col>
                <f7-col>
                    <f7-button fill raised color="gray" icon-f7="square_arrow_up" @click="shareReminder">{{ tt('Send gentle reminder') }}</f7-button>
                </f7-col>
            </f7-row>
            <f7-button raised color="gray" class="margin-top-half" icon-f7="doc_text" @click="shareStatement">{{ tt('Share Statement') }}</f7-button>
            <p class="text-align-center margin-top-half">
                <f7-link @click="editPaymentInfo">{{ tt('My Payment Info') }}</f7-link>
            </p>
        </f7-block>

        <f7-block-title>{{ tt('History') }}</f7-block-title>
        <f7-list strong inset dividers class="slim-list" v-if="timeline.length > 0">
            <f7-list-item
                v-for="entry in timeline"
                :key="entry.key"
                swipeout
                :link="entry.kind === 'expense' ? '#' : undefined"
                :no-chevron="entry.kind === 'expense'"
                @click="entry.kind === 'expense' ? editExpense(entry.id) : undefined"
            >
                <template #title>
                    <span>{{ entry.title }}</span>
                    <span class="entry-delta" :class="entry.delta >= 0 ? 'text-income' : 'text-expense'">
                        {{ entry.delta > 0 ? `${tt('I get')} ${formatAmount(entry.delta)}` : entry.delta < 0 ? `${tt('They get')} ${formatAmount(-entry.delta)}` : tt('Settled') }}
                    </span>
                </template>
                <template #subtitle>
                    <span>{{ entry.subtitle }}</span>
                </template>
                <template #footer>
                    <span>{{ formatDate(entry.time) }} · {{ tt('Balance') }}: {{ formatAmount(entry.runningBalance) }}</span>
                </template>
                <f7-swipeout-actions right>
                    <f7-swipeout-button v-if="entry.kind === 'expense'" color="blue" close @click="duplicateExpense(entry.id)">{{ tt('Duplicate') }}</f7-swipeout-button>
                    <f7-swipeout-button v-if="entry.kind === 'expense'" color="orange" close @click="editExpense(entry.id)">{{ tt('Edit') }}</f7-swipeout-button>
                    <f7-swipeout-button color="red" close @click="removeEntry(entry)">{{ tt('Delete') }}</f7-swipeout-button>
                </f7-swipeout-actions>
            </f7-list-item>
        </f7-list>
        <f7-block v-else>
            <p>{{ tt('No split bills with this friend yet.') }}</p>
        </f7-block>

        <f7-sheet style="height: auto" swipe-to-close swipe-handler=".swipe-handler" :opened="showSettleSheet" @sheet:closed="showSettleSheet = false">
            <div class="swipe-handler"></div>
            <f7-page-content class="margin-top no-padding-top">
                <div class="display-flex padding justify-content-space-between align-items-center">
                    <div class="sheet-action"><f7-link @click="showSettleSheet = false">{{ tt('Cancel') }}</f7-link></div>
                    <div class="sheet-title">{{ tt('Settle Up') }}</div>
                    <div class="sheet-action text-align-right"><f7-link strong :class="{ disabled: savingSettle }" @click="saveSettlement">{{ tt('Save') }}</f7-link></div>
                </div>
                <div class="padding-horizontal padding-bottom">
                    <f7-segmented strong class="margin-bottom">
                        <f7-button :active="settleDirection === 'friend_paid_me'" @click="settleDirection = 'friend_paid_me'">{{ tt('Friend pays me') }}</f7-button>
                        <f7-button :active="settleDirection === 'i_paid_friend'" @click="settleDirection = 'i_paid_friend'">{{ tt('I pay friend') }}</f7-button>
                    </f7-segmented>
                    <f7-list class="no-margin">
                        <f7-list-input :label="tt('Amount')" type="number" v-model:value="settleAmountText" clear-button></f7-list-input>
                        <f7-list-input :label="tt('Account (optional, blank = cash)')" type="select" v-model:value="settleAccountId">
                            <option value="">{{ tt('Cash / no account') }}</option>
                            <option v-for="account in plainAccounts" :key="account.id" :value="account.id">{{ account.name }}</option>
                        </f7-list-input>
                        <f7-list-input :label="tt('Note')" v-model:value="settleComment" clear-button></f7-list-input>
                    </f7-list>
                </div>
            </f7-page-content>
        </f7-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents } from '@/lib/ui/mobile.ts';
import { useFriendsStore } from '@/stores/friend.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useUserStore } from '@/stores/user.ts';
import { AccountType } from '@/core/account.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import {
    ME_PARTICIPANT_ID,
    SPLIT_SYSTEM_ACCOUNT_COMMENT,
    buildSplitReminderMessage,
    getMyPayments,
    toMinorUnits,
    type SettlementDirection
} from '@/lib/friends.ts';

const props = defineProps<{
    f7router: Router.Router;
    f7route?: { query?: Record<string, string> };
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showToast, showConfirm, showPrompt } = useI18nUIComponents();
const friendsStore = useFriendsStore();
const accountsStore = useAccountsStore();
const userStore = useUserStore();

const friendId = computed<string>(() => props.f7route?.query?.['id'] ?? '');
const friend = computed(() => friendsStore.friends.find(f => f.id === friendId.value));
const friendName = computed<string>(() => friend.value?.name ?? tt('Friend'));
const balance = computed<number>(() => friendsStore.friendBalances[friendId.value] ?? 0);
const balanceTitle = computed<string>(() => balance.value > 0 ? tt('I get') : balance.value < 0 ? tt('They get') : tt('No pending balance'));

const friendBillCount = computed<number>(() =>
    friendsStore.sharedExpenses.filter(exp => exp.participants.some(p => p.participantId === friendId.value)).length
);

const friendSettledTotal = computed<number>(() =>
    friendsStore.settlements
        .filter(s => s.friendId === friendId.value)
        .reduce((sum, s) => sum + s.amount, 0)
);

const plainAccounts = computed(() => {
    const accounts = accountsStore.allPlainAccounts?.length ? accountsStore.allPlainAccounts : accountsStore.allAccounts;
    return accounts.filter(a => a.type === AccountType.SingleAccount.type && a.comment !== SPLIT_SYSTEM_ACCOUNT_COMMENT);
});

interface TimelineEntry {
    key: string;
    kind: 'expense' | 'settlement';
    id: string;
    title: string;
    subtitle: string;
    delta: number;
    time: number;
    runningBalance: number;
}

const timeline = computed<TimelineEntry[]>(() => {
    const entries: Omit<TimelineEntry, 'runningBalance'>[] = [];

    for (const expense of friendsStore.sharedExpenses) {
        const participant = expense.participants.find(p => p.participantId === friendId.value);
        if (!participant) {
            continue;
        }
        const myEntry = expense.participants.find(p => p.participantId === ME_PARTICIPANT_ID);
        const myPaymentNames = getMyPayments(expense)
            .map(p => accountsStore.allAccountsMap[p.accountId]?.name)
            .filter((name): name is string => !!name);
        const paidFromText = myPaymentNames.length > 0
            ? ` · ${myPaymentNames.join(', ')}`
            : '';
        const delta = participant.shareAmount - participant.paidAmount;
        const summarySubtitle = delta >= 0
            ? `${tt('Bill')} ${formatAmount(expense.totalAmount)} · ${tt('Should pay')}: ${formatAmount(participant.shareAmount)} · ${tt('Paid')}: ${formatAmount(participant.paidAmount)}${paidFromText}`
            : `${tt('Bill')} ${formatAmount(expense.totalAmount)} · ${tt('My share')}: ${formatAmount(myEntry?.shareAmount ?? 0)} · ${tt('Paid')}: ${formatAmount(participant.paidAmount)}${paidFromText}`;
        entries.push({
            key: `expense-${expense.id}`,
            kind: 'expense',
            id: expense.id,
            title: expense.title || tt('Split Bill'),
            subtitle: summarySubtitle,
            delta,
            time: expense.time
        });
    }

    for (const settlement of friendsStore.settlements) {
        if (settlement.friendId !== friendId.value) {
            continue;
        }
        entries.push({
            key: `settlement-${settlement.id}`,
            kind: 'settlement',
            id: settlement.id,
            title: settlement.direction === 'friend_paid_me' ? tt('Settlement received') : tt('Settlement paid'),
            subtitle: settlement.accountId
                ? `${settlement.comment || tt('Settle Up')} · ${accountsStore.allAccountsMap[settlement.accountId]?.name ?? ''}`
                : (settlement.comment || tt('Settle Up')),
            delta: settlement.direction === 'friend_paid_me' ? -settlement.amount : settlement.amount,
            time: settlement.time
        });
    }

    entries.sort((a, b) => a.time - b.time);
    let running = 0;
    const withRunning = entries.map(entry => {
        running += entry.delta;
        return { ...entry, runningBalance: running };
    });
    return withRunning.reverse();
});

const showSettleSheet = ref<boolean>(false);
const settleDirection = ref<SettlementDirection>('friend_paid_me');
const settleAmountText = ref<string>('');
const settleAccountId = ref<string>('');
const settleComment = ref<string>('');
const savingSettle = ref<boolean>(false);

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(toMinorUnits(amount)));
}

function formatDate(unixSeconds: number): string {
    return new Date(unixSeconds * 1000).toLocaleDateString();
}

function openSettleSheet(): void {
    settleDirection.value = balance.value < 0 ? 'i_paid_friend' : 'friend_paid_me';
    settleAmountText.value = String(Math.abs(balance.value));
    settleComment.value = '';
    if (!settleAccountId.value && plainAccounts.value.length > 0) {
        settleAccountId.value = plainAccounts.value[0]?.id ?? '';
    }
    showSettleSheet.value = true;
}

function addSplitBill(): void {
    props.f7router.navigate(`/friend/split/add?friendId=${friendId.value}`);
}

async function copyText(text: string): Promise<boolean> {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        // fall through to the textarea fallback
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
        copied = document.execCommand('copy');
    } catch {
        copied = false;
    }
    textarea.remove();
    return copied;
}

async function shareReminder(): Promise<void> {
    const expenseTitles = friendsStore.sharedExpenses
        .filter(expense => expense.participants.some(p => p.participantId === friendId.value))
        .map(expense => expense.title || tt('Split Bill'));
    const firstLine = balance.value > 0
        ? `${friendName.value}, ${tt('Will receive')} ${formatAmount(balance.value)}`
        : balance.value < 0
            ? `${friendName.value}, ${tt('Will pay')} ${formatAmount(-balance.value)}`
            : `${friendName.value}, ${tt('Settled')}`;
    const message = buildSplitReminderMessage({
        firstLine,
        expenseTitles,
        paymentInfo: friendsStore.loadMyPaymentInfo()
    });

    await shareText(message);
}

async function shareText(message: string): Promise<void> {
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
        try {
            await navigator.share({ text: message });
            return;
        } catch {
            // user cancelled or share failed: fall back to copy
        }
    }
    if (await copyText(message)) {
        showToast(tt('Copied to clipboard'));
    }
}

async function shareStatement(): Promise<void> {
    const lines: string[] = [];
    lines.push(`${friendName.value} — ${tt('Split Expense')}`);
    lines.push(balance.value > 0
        ? `${tt('Will receive')}: ${formatAmount(balance.value)}`
        : balance.value < 0
            ? `${tt('Will pay')}: ${formatAmount(-balance.value)}`
            : `${tt('Settled')}`);
    lines.push('');
    const chronological = [...timeline.value].reverse();
    for (const entry of chronological) {
        const signed = entry.delta >= 0 ? `+${formatAmount(entry.delta)}` : `-${formatAmount(Math.abs(entry.delta))}`;
        lines.push(`${formatDate(entry.time)} | ${entry.title} | ${signed} | ${tt('Balance')}: ${formatAmount(entry.runningBalance)}`);
    }
    const paymentInfo = friendsStore.loadMyPaymentInfo();
    if (paymentInfo) {
        lines.push('');
        lines.push(paymentInfo);
    }
    await shareText(lines.join('\n'));
}

function editPaymentInfo(): void {
    showPrompt(tt('My Payment Info'), friendsStore.loadMyPaymentInfo(), value => {
        void friendsStore.saveMyPaymentInfo(value).then(() => showToast(tt('Saved')));
    });
}

function editExpense(expenseId: string): void {
    props.f7router.navigate(`/friend/split/add?id=${expenseId}`);
}

function duplicateExpense(expenseId: string): void {
    props.f7router.navigate(`/friend/split/add?duplicateId=${expenseId}`);
}

async function reload(done?: () => void): Promise<void> {
    try {
        friendsStore.loadFriendsData();
        await accountsStore.loadAllAccounts({ force: true });
    } finally {
        done?.();
    }
}

async function saveSettlement(): Promise<void> {
    if (savingSettle.value) {
        return;
    }
    const amount = Number(settleAmountText.value.replace(',', '.')) || 0;
    if (!(amount > 0)) {
        showToast(tt('Amount must be greater than 0'));
        return;
    }

    const exceedsBalance = amount > Math.abs(balance.value);
    const wrongDirection = (balance.value > 0 && settleDirection.value === 'i_paid_friend')
        || (balance.value < 0 && settleDirection.value === 'friend_paid_me');
    if (exceedsBalance || wrongDirection) {
        showConfirm(tt('Settlement amount is more than the current balance. Continue as advance payment?'), () => {
            void persistSettlement(amount);
        });
        return;
    }
    await persistSettlement(amount);
}

async function persistSettlement(amount: number): Promise<void> {
    savingSettle.value = true;
    try {
        await friendsStore.addSettlement({
            friendId: friendId.value,
            amount,
            direction: settleDirection.value,
            accountId: settleAccountId.value,
            time: Math.floor(Date.now() / 1000),
            comment: settleComment.value.trim()
        }, userStore.currentUserDefaultCurrency);
        await accountsStore.loadAllAccounts({ force: true });
        showSettleSheet.value = false;
        showToast(`${tt('Settled with')} ${friendName.value}`);
    } catch (e) {
        showToast(e instanceof Error ? e.message : String(e));
    } finally {
        savingSettle.value = false;
    }
}

async function removeEntry(entry: TimelineEntry): Promise<void> {
    showConfirm(tt('Delete this entry? The linked transaction will also be removed.'), async () => {
        if (entry.kind === 'expense') {
            await friendsStore.deleteSharedExpense(entry.id);
        } else {
            await friendsStore.deleteSettlement(entry.id);
        }
        await accountsStore.loadAllAccounts({ force: true });
        showToast(tt('Split bill deleted'));
    });
}

async function loadData(): Promise<void> {
    friendsStore.loadFriendsData();
    await accountsStore.loadAllAccounts({ force: false });
}

function onPageBeforeIn(): void {
    void loadData();
}
</script>

<style scoped>
.balance-receivable .item-after {
    color: var(--f7-color-green);
}
.balance-payable .item-after {
    color: var(--f7-color-red);
}
.entry-delta {
    float: right;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
}
.delete-link {
    margin-left: 8px;
    color: var(--f7-color-red);
}
.edit-link {
    margin-left: 8px;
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
