<template>
    <f7-page @page:beforein="onPageBeforeIn" @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="isEditing ? tt('Edit Split Bill') : tt('New Split Bill')"></f7-nav-title>
            <f7-nav-right>
                <f7-link icon-f7="checkmark_alt" :class="{ disabled: !canSave }" :aria-label="tt('Save')" @click="trySave"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-block class="subnav-segmented-bar">
            <f7-segmented strong round :class="{ 'readonly': isEditing }">
                <f7-button round :text="tt('Expense')" :disabled="isEditing" @click="switchToTransactionType(3)"></f7-button>
                <f7-button round :text="tt('Income')" :disabled="isEditing" @click="switchToTransactionType(2)"></f7-button>
                <f7-button round :text="tt('Transfer')" :disabled="isEditing" @click="switchToTransactionType(4)"></f7-button>
                <f7-button round :text="tt('Split')" :active="true"></f7-button>
            </f7-segmented>
        </f7-block>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-item
                class="transaction-edit-amount text-expense"
                link="#" no-chevron
                :header="tt('Total Amount')"
                :title="formatAmount(parsedTotal)"
                @click="showAmountSheet = true"
            >
                <number-pad-sheet :min-value="0"
                                  :currency="userStore.currentUserDefaultCurrency"
                                  :voice-enabled="voiceEnabledForAmount"
                                  v-model:show="showAmountSheet"
                                  v-model="totalAmountMinor"
                                  @voice:result="onVoiceResult"
                ></number-pad-sheet>
            </f7-list-item>

            <f7-list-item
                class="list-item-with-header-and-title list-item-title-hide-overflow"
                link="#" no-chevron
                :header="tt('Category')"
                @click="showCategorySheet = true"
            >
                <template #title>
                    <div class="list-item-custom-title" v-if="categoryId && primaryCategoryName">
                        <span>{{ primaryCategoryName }}</span>
                        <template v-if="secondaryCategoryName">
                            <f7-icon class="category-separate-icon icon-with-direction" f7="chevron_right"></f7-icon>
                            <span>{{ secondaryCategoryName }}</span>
                        </template>
                    </div>
                    <div class="list-item-custom-title" v-else>
                        <span>{{ tt('None') }}</span>
                    </div>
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
                <template #after v-if="myPaymentRows.length > 1">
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

        <f7-block v-if="recentFriends.length > 0">
            <div class="recent-friends-label">{{ tt('Recent friends') }}</div>
            <f7-chip
                class="recent-friend-chip"
                :text="friend.name"
                :key="friend.id"
                v-for="friend in recentFriends"
                @click="toggleFriendById(friend.id, !selectedFriendIds.includes(friend.id))"
            >
                <template #media>
                    <f7-icon :f7="selectedFriendIds.includes(friend.id) ? 'checkmark_circle_fill' : 'person_circle'"></f7-icon>
                </template>
            </f7-chip>
        </f7-block>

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
        <f7-segmented class="margin-horizontal margin-bottom-half" strong round>
            <f7-button :active="payerMode === 'single'" @click="setPayerMode('single')">{{ tt('Single') }}</f7-button>
            <f7-button :active="payerMode === 'multiple'" @click="setPayerMode('multiple')">{{ tt('Multiple') }}</f7-button>
        </f7-segmented>
        <div class="payer-mode-panel">
            <div v-if="payerMode === 'single'" key="payer-single">
                <f7-list strong inset dividers class="slim-list no-margin-top">
                    <f7-list-item
                        class="list-item-with-header-and-title"
                        link="#" no-chevron
                        :header="tt('Paid By')"
                        :title="payerDisplayName"
                        @click="showPayerSheet = true"
                    ></f7-list-item>
                </f7-list>
            </div>
            <div v-else key="payer-multiple">
                <f7-list strong inset dividers class="slim-list no-margin-top margin-bottom-half">
                    <f7-list-item v-for="row in participantRows" :key="'paid-' + row.id" :title="row.name">
                        <template #after>
                            <input class="exact-amount-input" type="number" inputmode="decimal" placeholder="0"
                                   :value="row.paidText" @input="onPaidInput(row.id, $event)"
                                   :aria-label="`${row.name} ${tt('Paid')}`" />
                        </template>
                    </f7-list-item>
                </f7-list>
                <f7-block class="no-margin-top margin-bottom-half">
                    <p class="remaining-line" :class="paidRemaining !== 0 ? 'text-expense' : 'text-color-gray'">
                        {{ tt('Paid remaining') }}: {{ formatAmount(paidRemaining) }}
                    </p>
                    <p v-if="selectedFriendIds.length < 1" class="remaining-line text-expense">
                        {{ tt('Select a friend') }}
                    </p>
                </f7-block>
            </div>
        </div>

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
                    <span>{{ tt('Share') }}: {{ formatAmount(row.shareAmount) }} · {{ tt('Paid') }}: {{ formatAmount(row.paidAmount) }}</span>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block v-if="participantRows.length > 0">
            <p class="remaining-line" :class="shareRemaining !== 0 ? 'text-expense' : 'text-color-gray'">
                {{ tt('Share remaining') }}: {{ formatAmount(shareRemaining) }}
            </p>
        </f7-block>

        <f7-block class="split-preview-box" v-if="participantRows.length > 0 && parsedTotal > 0">
            <div class="split-preview-row">
                <span>{{ tt('Your share') }}:</span>
                <strong>{{ formatAmount(splitPreview.myShare) }}</strong>
            </div>
            <div class="split-preview-row" v-for="(deduction, index) in splitPreview.walletDeductions" :key="`wallet-${index}`">
                <span>{{ paymentAccountName(deduction.accountId) }} {{ tt('Paid') }}:</span>
                <strong>{{ formatAmount(deduction.amount) }}</strong>
            </div>
            <div class="split-preview-row" v-for="delta in visibleFriendDeltas" :key="`friend-${delta.participantId}`">
                <span>{{ friendsStore.getFriendName(delta.participantId) }}:</span>
                <strong :class="delta.delta > 0 ? 'text-income' : 'text-expense'">
                    {{ delta.delta > 0 ? `${tt('Will receive')} ${formatAmount(delta.delta)}` : `${tt('Will pay')} ${formatAmount(-delta.delta)}` }}
                </strong>
            </div>
        </f7-block>

        <f7-block>
            <f7-button fill raised :class="{ disabled: !canSave }" @click="trySave">{{ tt('Save Split Bill') }}</f7-button>
            <div class="save-block-box" v-if="!canSave && saveBlockReasons.length > 0">
                <span class="save-block-label">{{ tt('Save disabled') }}:</span>
                <span class="save-block-text">{{ saveBlockReasons.join(' · ') }}</span>
            </div>
            <p class="text-color-gray" style="font-size: 12px">
                {{ tt('Only your own share is booked as expense from your account. If a friend paid, your share is booked against your split balance.') }}
            </p>
        </f7-block>

        <f7-actions close-by-outside-click close-on-escape :opened="showPayerSheet" @actions:closed="showPayerSheet = false">
            <f7-actions-group>
                <f7-actions-button @click="payerId = ME_PARTICIPANT_ID">{{ tt('You') }}</f7-actions-button>
                <f7-actions-button v-for="friend in selectedFriends" :key="friend.id" @click="payerId = friend.id">{{ friend.name }}</f7-actions-button>
            </f7-actions-group>
            <f7-actions-group>
                <f7-actions-button bold close>{{ tt('Cancel') }}</f7-actions-button>
            </f7-actions-group>
        </f7-actions>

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
import { COLLECTIONS, getLocalStore } from '@/lib/local/adapter.ts';
import { CategoryType } from '@/core/category.ts';
import { AccountType } from '@/core/account.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import {
    ME_PARTICIPANT_ID,
    SPLIT_SYSTEM_ACCOUNT_COMMENT,
    buildSplitPreview,
    equalShares,
    getMyPayments,
    roundMoney,
    toMinorUnits,
    validateSharedExpense,
    type FriendRecord,
    type MyPayment,
    type SplitParticipant
} from '@/lib/friends.ts';
import { isTransactionFromSpeechRecognitionEnabled } from '@/lib/server_settings.ts';
import type { ParsedVoiceTransaction } from '@/lib/local/voiceParser.ts';
import { matchAccountByHint, resolveVoiceCategoryId } from '@/lib/local/voiceApply.ts';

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
const payerMode = ref<'single' | 'multiple'>('single');
const paidByMeAccountId = ref<string>('');
const selectedFriendIds = ref<string[]>([]);
const splitMode = ref<'equal' | 'exact'>('equal');
const exactShareTexts = ref<Record<string, string>>({});
// Per-participant manual "paid" overrides for multiple payers. Participants
// without an entry fall back to the quick-fill Paid By preset (single payer).
const manualPaidTexts = ref<Record<string, string>>({});
const showQuickAdd = ref<boolean>(false);
const saving = ref<boolean>(false);

const LAST_SPLIT_ACCOUNT_KEY = 'takagelo_last_split_account_id';

function readLastSplitAccountId(): string | null {
    try {
        return localStorage.getItem(LAST_SPLIT_ACCOUNT_KEY);
    } catch {
        return null;
    }
}

function writeLastSplitAccountId(accountId: string): void {
    try {
        localStorage.setItem(LAST_SPLIT_ACCOUNT_KEY, accountId);
    } catch {
        // ignore storage errors
    }
}

function triggerHaptic(pattern: number | number[] = 15): void {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(pattern);
    }
}

function trySave(): void {
    triggerHaptic();
    if (canSave.value) {
        void save();
    } else {
        triggerHaptic([10, 40, 10]);
    }
}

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
        if (row.accountId) {
            writeLastSplitAccountId(row.accountId);
        }
    }
}

const activeFriends = computed<FriendRecord[]>(() => friendsStore.friends.filter(f => !f.archived));
const selectedFriends = computed<FriendRecord[]>(() => activeFriends.value.filter(f => selectedFriendIds.value.includes(f.id)));

const plainAccounts = computed(() => {
    const accounts = accountsStore.allPlainAccounts?.length ? accountsStore.allPlainAccounts : accountsStore.allAccounts;
    return accounts.filter(a => a.type === AccountType.SingleAccount.type && a.comment !== SPLIT_SYSTEM_ACCOUNT_COMMENT);
});

const expenseCategories = computed(() => transactionCategoriesStore.allTransactionCategories[CategoryType.Expense] ?? []);

const primaryCategoryName = computed<string>(() => categoryId.value ? getTransactionPrimaryCategoryName(categoryId.value, expenseCategories.value) : '');
const secondaryCategoryName = computed<string>(() => categoryId.value ? getTransactionSecondaryCategoryName(categoryId.value, expenseCategories.value) : '');

const voiceEnabledForAmount = computed<boolean>(() => isTransactionFromSpeechRecognitionEnabled());

function onVoiceResult(parsed: ParsedVoiceTransaction): void {
    if (parsed.amountMinor === null || parsed.amountMinor <= 0) {
        showToast(tt('speechRecognition.amountNotRecognized'));
        return;
    }

    if (parsed.comment && !title.value.trim()) {
        title.value = parsed.comment;
    }

    const matchedAccount = matchAccountByHint(plainAccounts.value, parsed.accountHint);
    if (matchedAccount) {
        paidByMeAccountId.value = matchedAccount.id;
        const firstRow = myPaymentRows.value[0];
        if (firstRow) {
            firstRow.accountId = matchedAccount.id;
        }
    }

    const resolvedCategoryId = resolveVoiceCategoryId(
        parsed,
        transactionCategoriesStore.allTransactionCategoriesMap,
        transactionCategoriesStore.allTransactionCategories
    );
    if (resolvedCategoryId) {
        categoryId.value = resolvedCategoryId;
    }
}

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

function setPayerMode(mode: 'single' | 'multiple'): void {
    if (payerMode.value === mode) {
        return;
    }
    if (mode === 'multiple') {
        const seeded: Record<string, string> = {};
        for (const id of [ME_PARTICIPANT_ID, ...selectedFriendIds.value]) {
            const existing = paidAmountFor(id);
            seeded[id] = existing > 0 ? String(existing) : '';
        }
        manualPaidTexts.value = seeded;
    } else {
        manualPaidTexts.value = {};
        myPaymentsManuallyEdited.value = false;
    }
    payerMode.value = mode;
}

function paidAmountFor(participantId: string): number {
    if (payerMode.value === 'multiple') {
        const manual = manualPaidTexts.value[participantId];
        return roundMoney(Number((manual ?? '').replace(',', '.')) || 0);
    }
    return payerId.value === participantId ? parsedTotal.value : 0;
}

// Changing the quick-fill preset resets manual paid overrides when in single mode.
const suppressPaidReset = ref<boolean>(false);
watch(payerId, () => {
    if (suppressPaidReset.value) {
        suppressPaidReset.value = false;
        return;
    }
    if (payerMode.value === 'single') {
        manualPaidTexts.value = {};
        myPaymentsManuallyEdited.value = false;
    }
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

const showPayerSheet = ref<boolean>(false);
const payerDisplayName = computed<string>(() => payerId.value === ME_PARTICIPANT_ID ? tt('You') : friendsStore.getFriendName(payerId.value));
const firstPaymentAccountName = computed<string>(() => paymentAccountName(myPaymentRows.value[0]?.accountId ?? ''));


watch(myPaidAmount, value => {
    if (myPaymentRows.value.length !== 1) {
        return;
    }
    const row = myPaymentRows.value[0];
    if (row) {
        if (!row.accountId && paidByMeAccountId.value) {
            row.accountId = paidByMeAccountId.value;
        }
        row.amountText = value > 0 ? String(value) : '';
        myPaymentsManuallyEdited.value = false;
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

// Clean explanation of why Save is still disabled, so the user instantly sees
// which field is still missing instead of guessing.
const saveBlockReasons = computed<string[]>(() => {
    const reasons: string[] = [];
    if (canSave.value) {
        return reasons;
    }
    if (selectedFriendIds.value.length < 1) {
        reasons.push(tt('Select a friend'));
    }
    if (!(parsedTotal.value > 0)) {
        reasons.push(tt('Enter total amount'));
    }
    if (!categoryId.value) {
        reasons.push(tt('Select a category'));
    }
    if (shareRemaining.value !== 0) {
        reasons.push(`${tt('Share remaining')}: ${formatAmount(shareRemaining.value)}`);
    }
    if (paidRemaining.value !== 0) {
        reasons.push(`${tt('Paid remaining')}: ${formatAmount(paidRemaining.value)}`);
    }
    if (myPaidAmount.value > 0) {
        const payments = buildMyPayments();
        if (payments.length === 0 || !payments.every(p => !!p.accountId)) {
            reasons.push(tt('Select account for payment'));
        } else if (myPaymentsRemaining.value !== 0) {
            reasons.push(`${tt('Paid remaining')}: ${formatAmount(myPaymentsRemaining.value)}`);
        }
    }
    return reasons;
});

const splitPreview = computed(() => buildSplitPreview(buildParticipants(), buildMyPayments()));
const visibleFriendDeltas = computed(() => splitPreview.value.friendDeltas.filter(d => d.delta !== 0));

const recentFriends = computed<FriendRecord[]>(() => {
    const counts = new Map<string, { count: number, lastTime: number }>();
    for (const expense of friendsStore.sharedExpenses) {
        for (const participant of expense.participants) {
            if (participant.participantId === ME_PARTICIPANT_ID) {
                continue;
            }
            const existing = counts.get(participant.participantId);
            counts.set(participant.participantId, {
                count: (existing?.count ?? 0) + 1,
                lastTime: Math.max(existing?.lastTime ?? 0, expense.time)
            });
        }
    }
    return [...counts.entries()]
        .sort((a, b) => b[1].count - a[1].count || b[1].lastTime - a[1].lastTime)
        .slice(0, 5)
        .map(([friendId]) => activeFriends.value.find(f => f.id === friendId))
        .filter((friend): friend is FriendRecord => !!friend);
});

const editingExpenseId = computed<string>(() => props.f7route?.query?.['id'] ?? '');
const duplicateExpenseId = computed<string>(() => props.f7route?.query?.['duplicateId'] ?? '');
const isEditing = computed<boolean>(() => !!editingExpenseId.value);
const appliedEditingId = ref<string>('');
const appliedDuplicateId = ref<string>('');

function prefillFromExpense(expense: NonNullable<typeof friendsStore.sharedExpenses[number]>, keepOriginalTime: boolean): void {
    title.value = expense.title;
    totalAmountMinor.value = toMinorUnits(expense.totalAmount);
    comment.value = expense.comment;
    categoryId.value = expense.categoryId;
    paidByMeAccountId.value = expense.paidByMeAccountId;
    if (keepOriginalTime) {
        splitTime.value = expense.time;
    }
    tagIds.value = [...expense.tagIds];
    const existingPayments = getMyPayments(expense);
    myPaymentsManuallyEdited.value = !keepOriginalTime ? false : true;
    myPaymentRows.value = existingPayments.length > 0
        ? existingPayments.map(p => ({ accountId: p.accountId, amountText: String(p.amount) }))
        : [{ accountId: expense.paidByMeAccountId, amountText: '' }];
    selectedFriendIds.value = expense.participants.filter(p => p.participantId !== ME_PARTICIPANT_ID).map(p => p.participantId);
    splitMode.value = 'exact';
    exactShareTexts.value = Object.fromEntries(expense.participants.map(p => [p.participantId, String(p.shareAmount)]));
    manualPaidTexts.value = Object.fromEntries(expense.participants.map(p => [p.participantId, String(p.paidAmount)]));
    const solePayer = expense.participants.find(p => p.paidAmount === expense.totalAmount);
    suppressPaidReset.value = true;
    payerMode.value = solePayer ? 'single' : 'multiple';
    payerId.value = solePayer ? solePayer.participantId : ME_PARTICIPANT_ID;
}

function applyEditingExpense(): void {
    const expenseId = editingExpenseId.value;
    if (expenseId && appliedEditingId.value !== expenseId) {
        const expense = friendsStore.sharedExpenses.find(e => e.id === expenseId);
        if (expense) {
            appliedEditingId.value = expenseId;
            prefillFromExpense(expense, true);
        }
        return;
    }

    const dupId = duplicateExpenseId.value;
    if (dupId && appliedDuplicateId.value !== dupId) {
        const expense = friendsStore.sharedExpenses.find(e => e.id === dupId);
        if (expense) {
            appliedDuplicateId.value = dupId;
            prefillFromExpense(expense, false);
        }
    }
}

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(toMinorUnits(amount)));
}

function toggleFriendById(friendId: string, checked: boolean): void {
    if (checked) {
        if (!selectedFriendIds.value.includes(friendId)) {
            selectedFriendIds.value = [...selectedFriendIds.value, friendId];
        }
    } else {
        selectedFriendIds.value = selectedFriendIds.value.filter(id => id !== friendId);
        if (payerId.value === friendId) {
            payerId.value = ME_PARTICIPANT_ID;
        }
    }
}

function toggleFriend(friendId: string, event: Event): void {
    toggleFriendById(friendId, (event.target as HTMLInputElement).checked);
}

function onExactInput(participantId: string, event: Event): void {
    exactShareTexts.value = {
        ...exactShareTexts.value,
        [participantId]: (event.target as HTMLInputElement).value
    };
}

function onPaidInput(participantId: string, event: Event): void {
    const rawValue = (event.target as HTMLInputElement).value;
    const next: Record<string, string> = {
        ...manualPaidTexts.value,
        [participantId]: rawValue
    };
    const ids = [ME_PARTICIPANT_ID, ...selectedFriendIds.value];
    if (ids.length === 2 && parsedTotal.value > 0) {
        const otherId = ids.find(id => id !== participantId);
        const entered = roundMoney(Number(rawValue.replace(',', '.')) || 0);
        if (otherId && entered >= 0 && entered <= parsedTotal.value) {
            const remainder = roundMoney(parsedTotal.value - entered);
            next[otherId] = remainder > 0 ? String(remainder) : '0';
        }
    }
    manualPaidTexts.value = next;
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
        const firstPaymentAccount = input.paidByMeAccountId;
        if (firstPaymentAccount) {
            writeLastSplitAccountId(firstPaymentAccount);
        }
        showToast(isEditing.value ? tt('Split bill updated') : tt('Split bill saved'));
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

const appliedPreselectFriendId = ref<string>('');
const appliedTransactionDraft = ref<boolean>(false);

function applyPreselectAndDraft(): void {
    if (isEditing.value) {
        return;
    }
    const friendId = props.f7route?.query?.['friendId'] ?? '';
    if (friendId && appliedPreselectFriendId.value !== friendId) {
        appliedPreselectFriendId.value = friendId;
        toggleFriendById(friendId, true);
    }

    if (props.f7route?.query?.['fromTransaction'] === '1' && !appliedTransactionDraft.value) {
        const draft = friendsStore.pendingSplitDraft;
        if (draft) {
            appliedTransactionDraft.value = true;
            totalAmountMinor.value = draft.totalAmountMinor;
            categoryId.value = draft.categoryId;
            paidByMeAccountId.value = draft.accountId;
            splitTime.value = draft.time;
            tagIds.value = [...draft.tagIds];
            title.value = draft.comment;
            payerMode.value = 'single';
            payerId.value = draft.payerId || ME_PARTICIPANT_ID;
            if (draft.friendIds && draft.friendIds.length > 0) {
                selectedFriendIds.value = [...new Set([...selectedFriendIds.value, ...draft.friendIds])];
            }
            manualPaidTexts.value = {};
            myPaymentsManuallyEdited.value = false;
            suppressPaidReset.value = true;
            const row = myPaymentRows.value[0];
            if (row) {
                if (draft.accountId) {
                    row.accountId = draft.accountId;
                }
                const draftMajor = roundMoney(draft.totalAmountMinor / AMOUNT_FACTOR);
                row.amountText = draftMajor > 0 ? String(draftMajor) : '';
            }
            friendsStore.setPendingSplitDraft(null);
        }
    }
}

function applyDefaultCategory(): void {
    if (categoryId.value || isEditing.value) {
        return;
    }
    const counts = new Map<string, number>();
    for (const tx of getLocalStore().getAll(COLLECTIONS.transactions)) {
        if (Number(tx['type']) !== 3) {
            continue;
        }
        const txCategoryId = String(tx['categoryId'] ?? '');
        if (txCategoryId && expenseCategories.value.some(c => c.id === txCategoryId || (c.subCategories ?? []).some(s => s.id === txCategoryId))) {
            counts.set(txCategoryId, (counts.get(txCategoryId) ?? 0) + 1);
        }
    }
    const topCategoryId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (topCategoryId) {
        categoryId.value = topCategoryId;
    }
}

async function loadData(): Promise<void> {
    friendsStore.loadFriendsData();
    applyEditingExpense();
    applyPreselectAndDraft();
    await Promise.all([
        accountsStore.loadAllAccounts({ force: false }),
        transactionCategoriesStore.loadAllCategories({ force: false }),
        transactionTagsStore.loadAllTags({ force: false })
    ]);
    const lastAccountId = readLastSplitAccountId();
    if (!paidByMeAccountId.value && plainAccounts.value.length > 0) {
        paidByMeAccountId.value = lastAccountId ?? plainAccounts.value[0]?.id ?? '';
    }
    const firstPaymentRow = myPaymentRows.value[0];
    if (firstPaymentRow && !firstPaymentRow.accountId && paidByMeAccountId.value) {
        firstPaymentRow.accountId = paidByMeAccountId.value;
    }
    applyDefaultCategory();
}

function switchToTransactionType(type: number): void {
    props.f7router.navigate(`/transaction/add?type=${type}&noTransactionDraft=true`, { reloadCurrent: true });
}

function onPageBeforeIn(): void {
    void loadData();
}

const autoOpenedAmountSheet = ref<boolean>(false);
function onPageAfterIn(): void {
    if (!autoOpenedAmountSheet.value && !isEditing.value && totalAmountMinor.value <= 0) {
        autoOpenedAmountSheet.value = true;
        showAmountSheet.value = true;
    }
}
</script>

<style scoped>
.recent-friends-label {
    font-size: 12px;
    color: var(--f7-color-gray);
    margin-bottom: 6px;
}
.recent-friend-chip {
    margin: 0 6px 6px 0;
}
.split-preview-box {
    border: 1px solid var(--f7-list-border-color);
    border-radius: 10px;
    padding: 10px 12px;
}
.split-preview-row {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font-size: 13px;
    padding: 2px 0;
    font-variant-numeric: tabular-nums;
}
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
    width: 112px;
    border: 1px solid var(--f7-list-border-color);
    border-radius: 8px;
    padding: 5px 10px;
    background: var(--f7-page-bg-color, transparent);
    text-align: right;
    font-size: 15px;
    font-variant-numeric: tabular-nums;
    color: inherit;
}

        .save-block-box {
            margin: 8px 0 0;
            padding: 8px 10px;
            background: rgba(255, 152, 0, 0.1);
            border-left: 3px solid var(--f7-color-orange, #ff9800);
            border-radius: 6px;
            font-size: 12px;
            display: flex;
            gap: 6px;
            align-items: flex-start;
        }
        .save-block-label {
            color: var(--f7-color-orange, #ff9800);
            font-weight: 600;
        }
        .save-block-text {
            color: inherit;
            flex: 1;
        }
</style>
