<template>
    <div class="split-expense-section">
        <f7-block-title>{{ tt('Split With Friends') }}</f7-block-title>

        <f7-block v-if="recentFriends.length > 0" class="no-margin-top margin-bottom-half">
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
        <f7-list strong inset dividers class="slim-list no-margin-top">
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
                            <input class="split-amount-input" type="number" inputmode="decimal" placeholder="0"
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

        <f7-list strong inset dividers class="slim-list margin-top-half" v-if="participantRows.length > 0">
            <f7-list-item v-for="row in participantRows" :key="row.id">
                <template #title><span>{{ row.name }}</span></template>
                <template #after>
                    <span v-if="splitMode === 'exact'">
                        <input class="split-amount-input" type="number" inputmode="decimal" placeholder="0"
                               :value="row.exactText" @input="onExactInput(row.id, $event)"
                               :aria-label="`${row.name} ${tt('Share')}`" />
                    </span>
                    <span v-else>{{ formatAmount(row.shareAmount) }}</span>
                </template>
                <template #footer>
                    <span>{{ tt('Share') }}: {{ formatAmount(row.shareAmount) }} · {{ tt('Paid') }}: {{ formatAmount(row.paidAmount) }}</span>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block class="no-margin-top margin-bottom-half" v-if="participantRows.length > 0">
            <p class="remaining-line" :class="shareRemaining !== 0 ? 'text-expense' : 'text-color-gray'">
                {{ tt('Share remaining') }}: {{ formatAmount(shareRemaining) }}
            </p>
        </f7-block>

        <f7-block class="split-preview-box" v-if="participantRows.length > 0 && parsedTotal > 0">
            <div class="split-preview-row">
                <span>{{ tt('Your share') }}:</span>
                <strong>{{ formatAmount(splitPreview.myShare) }}</strong>
            </div>
            <div class="split-preview-row" v-if="myPaidAmount > 0 && accountName">
                <span>{{ accountName }} {{ tt('Paid') }}:</span>
                <strong>{{ formatAmount(myPaidAmount) }}</strong>
            </div>
            <div class="split-preview-row" v-for="delta in visibleFriendDeltas" :key="`friend-${delta.participantId}`">
                <span>{{ friendsStore.getFriendName(delta.participantId) }}:</span>
                <strong :class="delta.delta > 0 ? 'text-income' : 'text-expense'">
                    {{ delta.delta > 0 ? `${tt('Will receive')} ${formatAmount(delta.delta)}` : `${tt('Will pay')} ${formatAmount(-delta.delta)}` }}
                </strong>
            </div>
        </f7-block>

        <f7-block class="no-margin-top margin-bottom" v-if="saveBlockReasons.length > 0">
            <div class="save-block-box">
                <span class="save-block-label">{{ tt('Save disabled') }}:</span>
                <span class="save-block-text">{{ saveBlockReasons.join(' · ') }}</span>
            </div>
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
    </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';

import FriendQuickAddSheet from '@/components/mobile/FriendQuickAddSheet.vue';
import { useI18n } from '@/locales/helpers.ts';
import { useFriendsStore } from '@/stores/friend.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import {
    ME_PARTICIPANT_ID,
    buildSplitPreview,
    equalShares,
    roundMoney,
    toMinorUnits,
    type FriendRecord,
    type SharedExpense,
    type SplitParticipant
} from '@/lib/friends.ts';

const props = defineProps<{
    totalAmountMinor: number;
    accountId: string;
    categoryId: string;
    time: number;
    tagIds: string[];
    comment: string;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const friendsStore = useFriendsStore();
const accountsStore = useAccountsStore();

const selectedFriendIds = ref<string[]>([]);
const payerMode = ref<'single' | 'multiple'>('single');
const payerId = ref<string>(ME_PARTICIPANT_ID);
const splitMode = ref<'equal' | 'exact'>('equal');
const exactShareTexts = ref<Record<string, string>>({});
const manualPaidTexts = ref<Record<string, string>>({});
const showQuickAdd = ref<boolean>(false);
const showPayerSheet = ref<boolean>(false);

const activeFriends = computed<FriendRecord[]>(() => friendsStore.friends.filter(f => !f.archived));
const selectedFriends = computed<FriendRecord[]>(() => activeFriends.value.filter(f => selectedFriendIds.value.includes(f.id)));
const payerDisplayName = computed<string>(() => payerId.value === ME_PARTICIPANT_ID ? tt('You') : friendsStore.getFriendName(payerId.value));
const accountName = computed<string>(() => props.accountId ? (accountsStore.allAccountsMap[props.accountId]?.name ?? '') : '');
const parsedTotal = computed<number>(() => roundMoney(props.totalAmountMinor / AMOUNT_FACTOR));

const recentFriends = computed<FriendRecord[]>(() => {
    const counts = new Map<string, { count: number; lastTime: number }>();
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

interface ParticipantRow {
    id: string;
    name: string;
    shareAmount: number;
    paidAmount: number;
    paidText: string;
    exactText: string;
}

function paidAmountFor(participantId: string): number {
    if (payerMode.value === 'multiple') {
        const manual = manualPaidTexts.value[participantId];
        return roundMoney(Number((manual ?? '').replace(',', '.')) || 0);
    }
    return payerId.value === participantId ? parsedTotal.value : 0;
}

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
        paidText: payerMode.value === 'multiple'
            ? (manualPaidTexts.value[id] ?? '')
            : (payerId.value === id && parsedTotal.value > 0 ? String(parsedTotal.value) : ''),
        exactText: exactShareTexts.value[id] ?? ''
    }));
});

const myPaidAmount = computed<number>(() => participantRows.value.find(r => r.id === ME_PARTICIPANT_ID)?.paidAmount ?? 0);
const shareRemaining = computed<number>(() => roundMoney(parsedTotal.value - participantRows.value.reduce((sum, r) => sum + r.shareAmount, 0)));
const paidRemaining = computed<number>(() => roundMoney(parsedTotal.value - participantRows.value.reduce((sum, r) => sum + r.paidAmount, 0)));

const splitPreview = computed(() => buildSplitPreview(
    buildParticipants(),
    myPaidAmount.value > 0 && props.accountId ? [{ accountId: props.accountId, amount: myPaidAmount.value }] : []
));
const visibleFriendDeltas = computed(() => splitPreview.value.friendDeltas.filter(d => d.delta !== 0));

const saveBlockReasons = computed<string[]>(() => {
    const reasons: string[] = [];
    if (!(parsedTotal.value > 0)) {
        reasons.push(tt('Enter total amount'));
    }
    if (!props.categoryId) {
        reasons.push(tt('Select a category'));
    }
    if (selectedFriendIds.value.length < 1) {
        reasons.push(tt('Select a friend'));
    }
    if (parsedTotal.value > 0 && shareRemaining.value !== 0) {
        reasons.push(`${tt('Share remaining')}: ${formatAmount(shareRemaining.value)}`);
    }
    if (parsedTotal.value > 0 && paidRemaining.value !== 0) {
        reasons.push(`${tt('Paid remaining')}: ${formatAmount(paidRemaining.value)}`);
    }
    if (myPaidAmount.value > 0 && !props.accountId) {
        reasons.push(tt('Select account for payment'));
    }
    return reasons;
});

const canSave = computed<boolean>(() => saveBlockReasons.value.length === 0);

watch(payerId, () => {
    if (payerMode.value === 'single') {
        manualPaidTexts.value = {};
    }
});

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(toMinorUnits(amount)));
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
    }
    payerMode.value = mode;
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

function buildSharedExpenseInput(): Omit<SharedExpense, 'id' | 'linkedTransactionIds'> {
    const myPaid = myPaidAmount.value;
    return {
        title: props.comment.trim(),
        totalAmount: parsedTotal.value,
        categoryId: props.categoryId,
        paidByMeAccountId: myPaid > 0 ? props.accountId : '',
        myPayments: myPaid > 0 && props.accountId ? [{ accountId: props.accountId, amount: myPaid }] : [],
        time: props.time,
        comment: props.comment.trim(),
        tagIds: [...props.tagIds],
        participants: buildParticipants()
    };
}

function reset(): void {
    selectedFriendIds.value = [];
    payerMode.value = 'single';
    payerId.value = ME_PARTICIPANT_ID;
    splitMode.value = 'equal';
    exactShareTexts.value = {};
    manualPaidTexts.value = {};
}

onMounted(() => {
    friendsStore.loadFriendsData();
});

defineExpose({
    canSave,
    saveBlockReasons,
    buildSharedExpenseInput,
    reset
});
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
.split-amount-input {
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
