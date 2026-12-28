<template>
    <f7-page @page:beforein="onPageBeforeIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('New Split Bill')"></f7-nav-title>
            <f7-nav-right>
                <f7-link strong :class="{ disabled: saving }" @click="save">{{ tt('Save') }}</f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-list strong inset dividers class="slim-list">
            <f7-list-input :label="tt('Title')" :placeholder="tt('e.g. Kacchi dinner')" v-model:value="title" clear-button></f7-list-input>
            <f7-list-input :label="tt('Total Amount')" type="number" :placeholder="'0'" v-model:value="totalAmountText" clear-button></f7-list-input>
            <f7-list-input :label="tt('Category')" type="select" v-model:value="categoryId">
                <option value="">{{ tt('Select category') }}</option>
                <option v-for="category in flatExpenseCategories" :key="category.id" :value="category.id">{{ category.name }}</option>
            </f7-list-input>
            <f7-list-input :label="tt('Note')" :placeholder="tt('Optional')" v-model:value="comment" clear-button></f7-list-input>
        </f7-list>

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
            <f7-list-input :label="tt('Paid By')" type="select" v-model:value="payerId">
                <option :value="ME_PARTICIPANT_ID">{{ tt('You') }}</option>
                <option v-for="friend in selectedFriends" :key="friend.id" :value="friend.id">{{ friend.name }}</option>
            </f7-list-input>
            <f7-list-input v-if="myPaidAmount > 0" :label="tt('Paid From Account')" type="select" v-model:value="paidByMeAccountId">
                <option value="">{{ tt('Select account') }}</option>
                <option v-for="account in plainAccounts" :key="account.id" :value="account.id">{{ account.name }}</option>
            </f7-list-input>
        </f7-list>

        <f7-block-title>{{ tt('How to split?') }}</f7-block-title>
        <f7-segmented class="margin-horizontal" strong>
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

        <f7-block>
            <f7-button fill raised :class="{ disabled: saving }" @click="save">{{ tt('Save Split Bill') }}</f7-button>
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
import { CategoryType } from '@/core/category.ts';
import { AccountType } from '@/core/account.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import {
    ME_PARTICIPANT_ID,
    equalShares,
    roundMoney,
    toMinorUnits,
    validateSharedExpense,
    type FriendRecord,
    type SplitParticipant
} from '@/lib/friends.ts';

const props = defineProps<{ f7router: Router.Router }>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showToast } = useI18nUIComponents();
const friendsStore = useFriendsStore();
const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const userStore = useUserStore();

const title = ref<string>('');
const totalAmountText = ref<string>('');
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

const activeFriends = computed<FriendRecord[]>(() => friendsStore.friends.filter(f => !f.archived));
const selectedFriends = computed<FriendRecord[]>(() => activeFriends.value.filter(f => selectedFriendIds.value.includes(f.id)));

const plainAccounts = computed(() => {
    const accounts = accountsStore.allPlainAccounts?.length ? accountsStore.allPlainAccounts : accountsStore.allAccounts;
    return accounts.filter(a => a.type === AccountType.SingleAccount.type);
});

const flatExpenseCategories = computed(() => {
    const result: { id: string, name: string }[] = [];
    for (const category of transactionCategoriesStore.allTransactionCategories[CategoryType.Expense] ?? []) {
        result.push({ id: category.id, name: category.name });
        for (const sub of category.subCategories ?? []) {
            result.push({ id: sub.id, name: `${category.name} / ${sub.name}` });
        }
    }
    return result;
});

const parsedTotal = computed<number>(() => roundMoney(Number(totalAmountText.value.replace(',', '.')) || 0));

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
watch(payerId, () => {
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
    const input = {
        title: title.value.trim(),
        totalAmount: parsedTotal.value,
        categoryId: categoryId.value,
        paidByMeAccountId: myPaidAmount.value > 0 ? paidByMeAccountId.value : '',
        time: Math.floor(Date.now() / 1000),
        comment: comment.value.trim(),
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
        await friendsStore.addSharedExpense(input, userStore.currentUserDefaultCurrency);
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
    await Promise.all([
        accountsStore.loadAllAccounts({ force: false }),
        transactionCategoriesStore.loadAllCategories({ force: false })
    ]);
    if (!paidByMeAccountId.value && plainAccounts.value.length > 0) {
        paidByMeAccountId.value = plainAccounts.value[0]?.id ?? '';
    }
}

function onPageBeforeIn(): void {
    void loadData();
}
</script>

<style scoped>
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
