<template>
    <f7-page @page:beforein="onPageBeforeIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="isEditing ? tt('Edit Split Bill') : tt('New Split Bill')"></f7-nav-title>
            <f7-nav-right>
                <f7-link icon-f7="checkmark_alt" :class="{ disabled: !canSave }" :aria-label="tt('Save')" @click="save"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-item
                class="transaction-edit-amount"
                link="#" no-chevron
                :header="tt('Total Amount')"
                :title="formatAmount(parsedTotal)"
                @click="showAmountSheet = true"
            >
                <number-pad-sheet :min-value="0"
                                  :currency="userStore.currentUserDefaultCurrency"
                                  v-model:show="showAmountSheet"
                                  v-model="totalAmountMinor"
                ></number-pad-sheet>
            </f7-list-item>

            <f7-list-item
                class="list-item-with-header-and-title list-item-title-hide-overflow"
                link="#" no-chevron
                :header="tt('Category')"
                @click="showCategorySheet = true"
            >
                <template #title>
                    <span>{{ categoryDisplayName }}</span>
                </template>
                <tree-view-selection-sheet primary-key-field="id" primary-title-field="name"
                                           primary-icon-field="icon" primary-icon-type-field="iconType" primary-icon-type="category" primary-color-field="color"
                                           primary-hidden-field="hidden" primary-sub-items-field="subCategories"
                                           secondary-key-field="id" secondary-value-field="id" secondary-title-field="name"
                                           secondary-icon-field="icon" secondary-icon-type-field="iconType" secondary-icon-type="category" secondary-color-field="color"
                                           secondary-hidden-field="hidden"
                                           :enable-filter="true" :filter-placeholder="tt('Find category')" :filter-no-items-text="tt('No available category')"
                                           :items="expenseCategories"
                                           v-model:show="showCategorySheet"
                                           v-model="categoryId">
                </tree-view-selection-sheet>
            </f7-list-item>

            <f7-list-item
                class="list-item-with-header-and-title"
                link="#" no-chevron
                :header="tt('Account')"
                :title="firstPaymentAccountName"
                @click="openPaymentAccountSheet(0)"
                v-if="myPaidAmount > 0 && myPaymentRows[0]"
            >
                <two-column-list-item-selection-sheet primary-key-field="id" primary-value-field="category"
                                                      primary-title-field="name" primary-footer-field="displayBalance"
                                                      primary-icon-field="icon" primary-icon-type-field="iconType" primary-icon-type="account"
                                                      primary-sub-items-field="accounts"
                                                      :primary-title-i18n="true"
                                                      secondary-key-field="id" secondary-value-field="id"
                                                      secondary-title-field="name" secondary-footer-field="displayBalance"
                                                      secondary-icon-field="icon" secondary-icon-type-field="iconType" secondary-icon-type="account" secondary-color-field="color"
                                                      :enable-filter="true" :filter-placeholder="tt('Find account')" :filter-no-items-text="tt('No available account')"
                                                      :items="categorizedAccounts"
                                                      v-model:show="showPaymentAccountSheet"
                                                      v-model="paymentAccountSelection"
                                                      @update:model-value="onPaymentAccountSelected">
                </two-column-list-item-selection-sheet>
                <template #after>
                    <input class="exact-amount-input" type="number" :value="myPaymentRows[0].amountText" @input="onPaymentAmountInput(0, $event)" :aria-label="tt('Amount')" @click.stop />
                </template>
            </f7-list-item>

            <f7-list-item
                class="transaction-edit-datetime list-item-with-header-and-title"
                link="#" no-chevron
            >
                <template #header>
                    <div @click="showDateTimeSheet = true">{{ tt('Transaction Time') }}</div>
                </template>
                <template #title>
                    <div @click="showDateTimeSheet = true">{{ splitTimeDisplay }}</div>
                </template>
                <date-time-selection-sheet :init-mode="'date'"
                                           :timezone-utc-offset="splitTimezoneOffset"
                                           :model-value="splitTime"
                                           v-model:show="showDateTimeSheet"
                                           @update:model-value="onSplitTimeChange">
                </date-time-selection-sheet>
            </f7-list-item>

            <f7-list-item
                link="#" no-chevron
                class="list-item-with-header-and-title list-item-title-hide-overflow"
                :header="tt('Tags')"
                @click="showTagSheet = true"
            >
                <transaction-tag-selection-sheet :allow-add-new-tag="true" :enable-filter="true"
                                                 v-model:show="showTagSheet"
                                                 v-model="tagIds">
                </transaction-tag-selection-sheet>
                <template #footer>
                    <f7-block class="margin-top-half no-padding no-margin" v-if="tagIds.length">
                        <f7-chip class="transaction-edit-tag"
                                 :text="allTagsMap[tagId]?.name ?? ''"
                                 :key="tagId"
                                 v-for="tagId in tagIds">
                            <template #media>
                                <f7-icon f7="number"></f7-icon>
                            </template>
                        </f7-chip>
                    </f7-block>
                    <f7-block class="margin-top-half no-padding no-margin" v-else>
                        <f7-chip class="transaction-edit-tag" :text="tt('None')"></f7-chip>
                    </f7-block>
                </template>
            </f7-list-item>

            <f7-list-input :label="tt('Title')" :placeholder="tt('e.g. Kacchi dinner')" v-model:value="title" clear-button></f7-list-input>
            <f7-list-input type="textarea" :label="tt('Note')" :placeholder="tt('Optional')" v-model:value="comment"></f7-list-input>
        </f7-list>

        <f7-block-title>{{ tt('Split With Friends') }}</f7-block-title>
        <f7-block-title>{{ tt('Who was there?') }}</f7-block-title>
        <f7-list strong inset dividers class="slim-list">
            <f7-list-item :title="tt('You')" checkbox checked disabled></f7-list-item>
            <f7-list-item v-for="friend in activeFriends" :key="friend.id" :title="friend.name" checkbox
                          :checked="selectedFriendIds.includes(friend.id)" @change="toggleFriend(friend.id, $event)"></f7-list-item>
            <f7-list-item link="#" no-chevron :title="tt('Add New Friend')" @click="showQuickAdd = true">
                <template #media><f7-icon f7="plus_circle_fill"></f7-icon></template>
            </f7-list-item>
        </f7-list>

        <f7-block-title>{{ tt('Who paid the bill?') }}</f7-block-title>
        <f7-list strong inset dividers class="slim-list">
            <f7-list-item
                class="list-item-with-header-and-title"
                link="#" no-chevron
                :header="tt('Paid By')"
                :title="payerDisplayName"
                @click="showPayerSheet = true"
            ></f7-list-item>
        </f7-list>

        <f7-actions close-by-outside-click close-on-escape :opened="showPayerSheet" @actions:closed="showPayerSheet = false">
            <f7-actions-group>
                <f7-actions-button @click="payerId = ME_PARTICIPANT_ID">{{ tt('You') }}</f7-actions-button>
                <f7-actions-button v-for="friend in selectedFriends" :key="friend.id" @click="payerId = friend.id">{{ friend.name }}</f7-actions-button>
            </f7-actions-group>
            <f7-actions-group>
                <f7-actions-button bold close>{{ tt('Cancel') }}</f7-actions-button>
            </f7-actions-group>
        </f7-actions>

        <f7-block-title>{{ tt('How to split?') }}</f7-block-title>
        <f7-segmented class="margin-horizontal" strong round>
            <f7-button :active="splitMode === 'equal'" @click="splitMode = 'equal'">{{ tt('Equal') }}</f7-button>
            <f7-button :active="splitMode === 'exact'" @click="splitMode = 'exact'">{{ tt('Exact Amount') }}</f7-button>
        </f7-segmented>

        <f7-list strong inset dividers class="slim-list margin-top" v-if="participantRows.length > 0">
            <f7-list-item v-for="row in participantRows" :key="row.id">
                <template #title><span>{{ row.name }}</span></template>
                <template #after>
                    <span v-if="splitMode === 'exact'">
                        <input class="exact-amount-input" type="number" :value="row.exactText" @input="onExactInput(row.id, $event)" :aria-label="`${row.name} ${tt('Share')}`" />
                    </span>
                    <span v-else>{{ formatAmount(row.shareAmount) }}</span>
                </template>
                <template #footer>
                    <span>{{ tt('Share') }}: {{ formatAmount(row.shareAmount) }} · {{ tt('Paid') }}:</span>
                    <input class="exact-amount-input paid-amount-input" type="number" :value="row.paidText" @input="onPaidInput(row.id, $event)" :aria-label="`${row.name} ${tt('Paid')}`" />
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block v-if="participantRows.length > 0">
            <p class="remaining-line" :class="{ 'text-expense': shareRemaining !== 0 }">
                {{ tt('Share remaining') }}: {{ formatAmount(shareRemaining) }}
            </p>
            <p class="remaining-line" :class="{ 'text-expense': paidRemaining !== 0 }">
                {{ tt('Paid remaining') }}: {{ formatAmount(paidRemaining) }}
            </p>
        </f7-block>

        <template v-if="myPaidAmount > 0 && myPaymentRows.length > 1">
            <f7-block-title>{{ tt('Paid From Accounts') }}</f7-block-title>
            <f7-list strong inset dividers class="slim-list">
                <f7-list-item v-for="entry in extraPaymentEntries" :key="entry.index" link="#" no-chevron @click="openPaymentAccountSheet(entry.index)">
                    <template #title>
                        <span>{{ paymentAccountName(entry.payment.accountId) }}</span>
                    </template>
                    <template #after>
                        <input class="exact-amount-input" type="number" :value="entry.payment.amountText" @input="onPaymentAmountInput(entry.index, $event)" :aria-label="tt('Amount')" @click.stop />
                        <f7-link class="payment-remove-link" icon-f7="trash" @click.stop="removeMyPayment(entry.index)"></f7-link>
                    </template>
                </f7-list-item>
                <f7-list-item link="#" no-chevron :title="tt('Add Payment')" @click="addMyPayment">
                    <template #media><f7-icon f7="plus_circle_fill"></f7-icon></template>
                </f7-list-item>
            </f7-list>
            <f7-block v-if="myPaymentsRemaining !== 0">
                <p class="remaining-line text-expense">{{ tt('Paid remaining') }}: {{ formatAmount(myPaidAmount - myPaymentsSum) }}</p>
            </f7-block>
        </template>
        <f7-block v-else-if="myPaidAmount > 0">
            <f7-button @click="addMyPayment">{{ tt('Add Payment') }}</f7-button>
        </f7-block>

        <f7-block>
            <f7-button fill raised :class="{ disabled: !canSave }" @click="save">{{ tt('Save Split Bill') }}</f7-button>
            <p class="text-color-gray" style="font-size: 12px">
                {{ tt('Only your own share is booked as expense from your account. If a friend paid, your share is booked against your split balance.') }}
            </p>
        </f7-block>

        <friend-quick-add-sheet v-model:show="showQuickAdd" @saved="onFriendQuickAdded"></friend-quick-add-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import type { Router } from 'framework7/types';

import FriendQuickAddSheet from '@/components/mobile/FriendQuickAddSheet.vue';
import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents } from '@/lib/ui/mobile.ts';
import { useFriendsStore } from '@/stores/friend.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useUserStore } from '@/stores/user.ts';
import { useSettingsStore } from '@/stores/setting.ts';
import { useTransactionTagsStore } from '@/stores/transactionTag.ts';
import { getTransactionPrimaryCategoryName, getTransactionSecondaryCategoryName } from '@/lib/category.ts';
import { getTimezoneOffsetMinutes, parseDateTimeFromUnixTimeWithTimezoneOffset } from '@/lib/datetime.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';
import { CategoryType } from '@/core/category.ts';
import { AccountType } from '@/core/account.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import {
    ME_PARTICIPANT_ID,
    SPLIT_SYSTEM_ACCOUNT_COMMENT,
    equalShares,
    getMyPayments,
    roundMoney,
    toMinorUnits,
    validateSharedExpense,
    type FriendRecord,
    type MyPayment,
    type SplitParticipant
} from '@/lib/friends.ts';

const props = defineProps<{
    f7router: Router.Router;
    f7route?: { query?: Record<string, string> };
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency, formatDateTimeToLongDate, formatDateTimeToLongTime, getCategorizedAccountsWithDisplayBalance } = useI18n();
const { showToast } = useI18nUIComponents();
const friendsStore = useFriendsStore();
const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const userStore = useUserStore();
const settingsStore = useSettingsStore();
const transactionTagsStore = useTransactionTagsStore();

const title = ref<string>('');
const totalAmountMinor = ref<number>(0);
const comment = ref<string>('');
const categoryId = ref<string>('');
const payerId = ref<string>(ME_PARTICIPANT_ID);
const paidByMeAccountId = ref<string>('');
const selectedFriendIds = ref<string[]>([]);
const splitMode = ref<'equal' | 'exact'>('equal');
const exactShareTexts = ref<Record<string, string>>({});
// Per-participant manual "paid" overrides for multiple payers. Participants
// without an entry fall back to the quick-fill Paid By preset (single payer).
const manualPaidTexts = ref<Record<string, string>>({});
const showQuickAdd = ref<boolean>(false);
const saving = ref<boolean>(false);

const showAmountSheet = ref<boolean>(false);
const showCategorySheet = ref<boolean>(false);
const showDateTimeSheet = ref<boolean>(false);
const showTagSheet = ref<boolean>(false);
const splitTime = ref<number>(Math.floor(Date.now() / 1000));
const tagIds = ref<string[]>([]);
const splitTimezoneOffset = computed<number>(() => getTimezoneOffsetMinutes(splitTime.value));
const splitTimeDisplay = computed<string>(() => {
    const dateTime = parseDateTimeFromUnixTimeWithTimezoneOffset(splitTime.value, splitTimezoneOffset.value);
    return `${formatDateTimeToLongDate(dateTime)} ${formatDateTimeToLongTime(dateTime)}`;
});

function onSplitTimeChange(value: number | string): void {
    const parsed = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
        splitTime.value = parsed;
    }
}

interface MyPaymentRow {
    accountId: string;
    amountText: string;
}

const myPaymentRows = ref<MyPaymentRow[]>([{ accountId: '', amountText: '' }]);
const myPaymentsManuallyEdited = ref<boolean>(false);

function onPaymentAmountInput(index: number, event: Event): void {
    myPaymentsManuallyEdited.value = true;
    const row = myPaymentRows.value[index];
    if (row) {
        row.amountText = (event.target as HTMLInputElement).value;
    }
}

function addMyPayment(): void {
    myPaymentsManuallyEdited.value = true;
    myPaymentRows.value = [...myPaymentRows.value, { accountId: paidByMeAccountId.value, amountText: '' }];
}

function removeMyPayment(index: number): void {
    myPaymentRows.value = myPaymentRows.value.filter((_, i) => i !== index);
}

const showPaymentAccountSheet = ref<boolean>(false);
const paymentAccountSelection = ref<string>('');
const activePaymentIndex = ref<number>(-1);

function paymentAccountName(accountId: string): string {
    if (!accountId) {
        return tt('Select account');
    }
    return accountsStore.allAccountsMap[accountId]?.name ?? tt('Select account');
}

function openPaymentAccountSheet(index: number): void {
    activePaymentIndex.value = index;
    paymentAccountSelection.value = myPaymentRows.value[index]?.accountId ?? '';
    showPaymentAccountSheet.value = true;
}

function onPaymentAccountSelected(value: string | number): void {
    const row = myPaymentRows.value[activePaymentIndex.value];
    if (row) {
        row.accountId = String(value ?? '');
    }
}

const activeFriends = computed<FriendRecord[]>(() => friendsStore.friends.filter(f => !f.archived));
const selectedFriends = computed<FriendRecord[]>(() => activeFriends.value.filter(f => selectedFriendIds.value.includes(f.id)));

const plainAccounts = computed(() => {
    const accounts = accountsStore.allPlainAccounts?.length ? accountsStore.allPlainAccounts : accountsStore.allAccounts;
    return accounts.filter(a => a.type === AccountType.SingleAccount.type && a.comment !== SPLIT_SYSTEM_ACCOUNT_COMMENT);
});

const expenseCategories = computed(() => transactionCategoriesStore.allTransactionCategories[CategoryType.Expense] ?? []);

const categoryDisplayName = computed<string>(() => {
    if (!categoryId.value) {
        return tt('None');
    }
    const primary = getTransactionPrimaryCategoryName(categoryId.value, expenseCategories.value);
    const secondary = getTransactionSecondaryCategoryName(categoryId.value, expenseCategories.value);
    return secondary ? `${primary} / ${secondary}` : primary;
});

const categorizedAccounts = computed(() => getCategorizedAccountsWithDisplayBalance(
    accountsStore.allVisiblePlainAccounts.filter(a => a.comment !== SPLIT_SYSTEM_ACCOUNT_COMMENT),
    settingsStore.appSettings.showAccountBalance,
    settingsStore.appSettings.accountCategoryOrders
));

const allTagsMap = computed(() => transactionTagsStore.allTransactionTagsMap);

const parsedTotal = computed<number>(() => roundMoney(totalAmountMinor.value / AMOUNT_FACTOR));

interface ParticipantRow {
    id: string;
    name: string;
    shareAmount: number;
    paidAmount: number;
    paidText: string;
    exactText: string;
}

function paidAmountFor(participantId: string): number {
    const manual = manualPaidTexts.value[participantId];
    if (typeof manual !== 'undefined') {
        return roundMoney(Number(manual.replace(',', '.')) || 0);
    }
    return payerId.value === participantId ? parsedTotal.value : 0;
}

// Changing the quick-fill preset resets manual paid overrides.
const suppressPaidReset = ref<boolean>(false);
watch(payerId, () => {
    if (suppressPaidReset.value) {
        suppressPaidReset.value = false;
        return;
    }
    manualPaidTexts.value = {};
});

const participantRows = computed<ParticipantRow[]>(() => {
    const ids = [ME_PARTICIPANT_ID, ...selectedFriendIds.value];
    const shares = splitMode.value === 'equal'
        ? equalShares(parsedTotal.value, ids.length)
        : ids.map(id => roundMoney(Number((exactShareTexts.value[id] ?? '').replace(',', '.')) || 0));

    return ids.map((id, index) => ({
        id,
        name: id === ME_PARTICIPANT_ID ? tt('You') : friendsStore.getFriendName(id),
        shareAmount: shares[index] ?? 0,
        paidAmount: paidAmountFor(id),
        paidText: manualPaidTexts.value[id] ?? (payerId.value === id && parsedTotal.value > 0 ? String(parsedTotal.value) : ''),
        exactText: exactShareTexts.value[id] ?? ''
    }));
});

const myPaidAmount = computed<number>(() => participantRows.value.find(r => r.id === ME_PARTICIPANT_ID)?.paidAmount ?? 0);

function buildMyPayments(): MyPayment[] {
    if (myPaidAmount.value <= 0) {
        return [];
    }
    return myPaymentRows.value
        .map(row => ({ accountId: row.accountId, amount: roundMoney(Number(row.amountText.replace(',', '.')) || 0) }))
        .filter(p => p.accountId || p.amount > 0);
}

const myPaymentsSum = computed<number>(() => roundMoney(buildMyPayments().reduce((sum, p) => sum + p.amount, 0)));
const myPaymentsRemaining = computed<number>(() => roundMoney(myPaidAmount.value - myPaymentsSum.value));

const extraPaymentEntries = computed(() => myPaymentRows.value.map((payment, index) => ({ payment, index })).filter(entry => entry.index > 0));

const showPayerSheet = ref<boolean>(false);
const payerDisplayName = computed<string>(() => payerId.value === ME_PARTICIPANT_ID ? tt('You') : friendsStore.getFriendName(payerId.value));
const firstPaymentAccountName = computed<string>(() => paymentAccountName(myPaymentRows.value[0]?.accountId ?? ''));


watch(myPaidAmount, value => {
    if (myPaymentsManuallyEdited.value || myPaymentRows.value.length !== 1) {
        return;
    }
    const row = myPaymentRows.value[0];
    if (row) {
        row.amountText = value > 0 ? String(value) : '';
    }
});

const shareRemaining = computed<number>(() => roundMoney(parsedTotal.value - participantRows.value.reduce((sum, r) => sum + r.shareAmount, 0)));
const paidRemaining = computed<number>(() => roundMoney(parsedTotal.value - participantRows.value.reduce((sum, r) => sum + r.paidAmount, 0)));

const canSave = computed<boolean>(() => {
    if (saving.value || !(parsedTotal.value > 0) || !categoryId.value || selectedFriendIds.value.length < 1) {
        return false;
    }
    if (shareRemaining.value !== 0 || paidRemaining.value !== 0) {
        return false;
    }
    if (myPaidAmount.value > 0) {
        const payments = buildMyPayments();
        return payments.length > 0 && payments.every(p => !!p.accountId) && myPaymentsRemaining.value === 0;
    }
    return true;
});

const editingExpenseId = computed<string>(() => props.f7route?.query?.['id'] ?? '');
const isEditing = computed<boolean>(() => !!editingExpenseId.value);
const appliedEditingId = ref<string>('');

function applyEditingExpense(): void {
    const expenseId = editingExpenseId.value;
    if (!expenseId || appliedEditingId.value === expenseId) {
        return;
    }
    const expense = friendsStore.sharedExpenses.find(e => e.id === expenseId);
    if (!expense) {
        return;
    }
    appliedEditingId.value = expenseId;
    title.value = expense.title;
    totalAmountMinor.value = toMinorUnits(expense.totalAmount);
    comment.value = expense.comment;
    categoryId.value = expense.categoryId;
    paidByMeAccountId.value = expense.paidByMeAccountId;
    splitTime.value = expense.time;
    tagIds.value = [...expense.tagIds];
    const existingPayments = getMyPayments(expense);
    myPaymentsManuallyEdited.value = true;
    myPaymentRows.value = existingPayments.length > 0
        ? existingPayments.map(p => ({ accountId: p.accountId, amountText: String(p.amount) }))
        : [{ accountId: expense.paidByMeAccountId, amountText: '' }];
    selectedFriendIds.value = expense.participants.filter(p => p.participantId !== ME_PARTICIPANT_ID).map(p => p.participantId);
    splitMode.value = 'exact';
    exactShareTexts.value = Object.fromEntries(expense.participants.map(p => [p.participantId, String(p.shareAmount)]));
    manualPaidTexts.value = Object.fromEntries(expense.participants.map(p => [p.participantId, String(p.paidAmount)]));
    const solePayer = expense.participants.find(p => p.paidAmount === expense.totalAmount);
    suppressPaidReset.value = true;
    payerId.value = solePayer ? solePayer.participantId : ME_PARTICIPANT_ID;
}

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(toMinorUnits(amount)));
}

function toggleFriend(friendId: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    if (checked) {
        selectedFriendIds.value = [...selectedFriendIds.value, friendId];
    } else {
        selectedFriendIds.value = selectedFriendIds.value.filter(id => id !== friendId);
        if (payerId.value === friendId) {
            payerId.value = ME_PARTICIPANT_ID;
        }
    }
}

function onExactInput(participantId: string, event: Event): void {
    exactShareTexts.value = {
        ...exactShareTexts.value,
        [participantId]: (event.target as HTMLInputElement).value
    };
}

function onPaidInput(participantId: string, event: Event): void {
    manualPaidTexts.value = {
        ...manualPaidTexts.value,
        [participantId]: (event.target as HTMLInputElement).value
    };
}

function onFriendQuickAdded(friend: FriendRecord): void {
    if (!selectedFriendIds.value.includes(friend.id)) {
        selectedFriendIds.value = [...selectedFriendIds.value, friend.id];
    }
}

function buildParticipants(): SplitParticipant[] {
    return participantRows.value.map(row => ({
        participantId: row.id,
        shareAmount: row.shareAmount,
        paidAmount: row.paidAmount
    }));
}

async function save(): Promise<void> {
    if (saving.value) {
        return;
    }
    const originalExpense = isEditing.value ? friendsStore.sharedExpenses.find(e => e.id === editingExpenseId.value) : undefined;
    const myPayments = buildMyPayments();
    const input = {
        title: title.value.trim(),
        totalAmount: parsedTotal.value,
        categoryId: categoryId.value,
        paidByMeAccountId: myPaidAmount.value > 0 ? (myPayments[0]?.accountId ?? paidByMeAccountId.value) : '',
        myPayments,
        time: splitTime.value,
        comment: comment.value.trim(),
        tagIds: [...tagIds.value],
        participants: buildParticipants()
    };
    const error = validateSharedExpense(input);
    if (error) {
        showToast(error);
        return;
    }
    if (!input.categoryId) {
        showToast(tt('Please select a category'));
        return;
    }
    if (myPaidAmount.value > 0 && !input.paidByMeAccountId) {
        showToast(tt('Please select the account you paid from'));
        return;
    }

    saving.value = true;
    try {
        if (isEditing.value && originalExpense) {
            await friendsStore.updateSharedExpense({ ...input, id: originalExpense.id, linkedTransactionIds: originalExpense.linkedTransactionIds }, userStore.currentUserDefaultCurrency);
        } else {
            await friendsStore.addSharedExpense(input, userStore.currentUserDefaultCurrency);
        }
        await accountsStore.loadAllAccounts({ force: true });
        const firstFriendId = selectedFriendIds.value[0];
        if (firstFriendId) {
            props.f7router.navigate(`/friend/detail?id=${firstFriendId}`);
        } else {
            props.f7router.navigate('/friend/list');
        }
    } catch (e) {
        showToast(e instanceof Error ? e.message : String(e));
    } finally {
        saving.value = false;
    }
}

async function loadData(): Promise<void> {
    friendsStore.loadFriendsData();
    applyEditingExpense();
    await Promise.all([
        accountsStore.loadAllAccounts({ force: false }),
        transactionCategoriesStore.loadAllCategories({ force: false }),
        transactionTagsStore.loadAllTags({ force: false })
    ]);
    if (!paidByMeAccountId.value && plainAccounts.value.length > 0) {
        paidByMeAccountId.value = plainAccounts.value[0]?.id ?? '';
    }
    const firstPaymentRow = myPaymentRows.value[0];
    if (firstPaymentRow && !firstPaymentRow.accountId && paidByMeAccountId.value) {
        firstPaymentRow.accountId = paidByMeAccountId.value;
    }
}

function onPageBeforeIn(): void {
    void loadData();
}
</script>

<style scoped>
.remaining-line {
    margin: 2px 0;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
}
.payment-remove-link {
    margin-left: 8px;
    color: var(--f7-color-red);
}
.exact-amount-input {
    width: 110px;
    border: none;
    background: transparent;
    text-align: right;
    font-size: 15px;
    font-variant-numeric: tabular-nums;
    color: inherit;
}
</style>
