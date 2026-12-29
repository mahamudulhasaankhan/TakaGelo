<template>
    <f7-page ptr @ptr:refresh="reload" @page:beforein="onPageBeforeIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Split Expense')"></f7-nav-title>
            <f7-nav-right>
                <f7-link icon-f7="plus" :aria-label="tt('Add Friend')" @click="showQuickAdd = true"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <div class="split-hero-card margin">
            <div class="split-hero-label">{{ tt('Net Balance') }}</div>
            <div class="split-hero-amount" :class="netBalance > 0 ? 'text-income' : netBalance < 0 ? 'text-expense' : 'text-color-gray'">{{ netBalanceText }}</div>
            <div class="split-hero-caption">{{ netBalanceCaption }}</div>
            <div class="split-hero-pills">
                <div class="split-pill split-pill-in">
                    <span class="split-pill-label">{{ tt('To receive') }}</span>
                    <span class="split-pill-value">{{ formatAmount(friendsStore.totalReceivable) }}</span>
                </div>
                <div class="split-pill split-pill-out">
                    <span class="split-pill-label">{{ tt('To pay') }}</span>
                    <span class="split-pill-value">{{ formatAmount(friendsStore.totalPayable) }}</span>
                </div>
            </div>
        </div>

        <f7-block class="margin-vertical-half">
            <f7-row tag="div">
                <f7-col>
                    <f7-button fill raised icon-f7="plus_square" @click="props.f7router.navigate('/friend/split/add')">{{ tt('New Split Bill') }}</f7-button>
                </f7-col>
                <f7-col>
                    <f7-button raised icon-f7="person_3" @click="props.f7router.navigate('/friend/groups')">{{ tt('Groups') }}</f7-button>
                </f7-col>
            </f7-row>
        </f7-block>

        <f7-block-title>{{ tt('Friends') }}</f7-block-title>
        <f7-segmented strong round class="margin-horizontal margin-bottom-half" v-if="visibleFriends.length > 0">
            <f7-button :active="filterMode === 'all'" @click="filterMode = 'all'">{{ tt('All') }}</f7-button>
            <f7-button :active="filterMode === 'receivable'" @click="filterMode = 'receivable'">{{ tt('Receivable') }}</f7-button>
            <f7-button :active="filterMode === 'payable'" @click="filterMode = 'payable'">{{ tt('Payable') }}</f7-button>
        </f7-segmented>
        <f7-list strong inset dividers class="slim-list margin-bottom-half" v-if="visibleFriends.length > 0">
            <f7-list-input type="search" :placeholder="tt('Search friends')" v-model:value="searchText" clear-button></f7-list-input>
        </f7-list>
        <f7-list strong inset dividers class="slim-list" v-if="displayFriends.length > 0">
            <f7-list-item
                swipeout
                link="#"
                no-chevron
                :key="friend.id"
                v-for="friend in displayFriends"
                @click="onFriendTap(friend.id)"
            >
                <template #media>
                    <span class="friend-avatar" :style="{ backgroundColor: `#${friend.color || '8bc34a'}` }">{{ friend.name.charAt(0).toUpperCase() }}</span>
                </template>
                <template #title>
                    <span>{{ friend.name }}</span>
                    <span class="friend-balance friend-balance-pill" :class="balancePillClass(friend.id)">{{ balanceText(friend.id) }}</span>
                </template>
                <template #subtitle>
                    <span>{{ friendReasonText(friend) }}</span>
                </template>
                <f7-swipeout-actions right>
                    <f7-swipeout-button v-if="balanceOf(friend.id) !== 0" color="green" close @click="openDetail(friend.id)">{{ tt('Settle Up') }}</f7-swipeout-button>
                    <f7-swipeout-button color="orange" close @click="startEdit(friend)">{{ tt('Edit') }}</f7-swipeout-button>
                    <f7-swipeout-button color="red" close @click="remove(friend)">{{ tt('Archive') }}</f7-swipeout-button>
                </f7-swipeout-actions>
            </f7-list-item>
        </f7-list>
        <f7-block v-else-if="visibleFriends.length > 0 && displayFriends.length === 0">
            <p>{{ tt('No friends found') }}</p>
            <f7-button outline color="gray" @click="clearFilters">{{ tt('Clear') }}</f7-button>
        </f7-block>
        <f7-block v-else-if="!friendsStore.loaded">
            <f7-preloader></f7-preloader>
        </f7-block>
        <f7-block v-else class="text-align-center">
            <p class="text-color-gray">{{ tt('Add a friend to start splitting bills effortlessly.') }}</p>
            <f7-button fill @click="showQuickAdd = true">{{ tt('Add Friend') }}</f7-button>
        </f7-block>

        <template v-if="recentSplitBills.length > 0">
            <f7-block-title>{{ tt('Recent Split Bills') }}</f7-block-title>
            <f7-list strong inset dividers class="slim-list">
                <f7-list-item
                    link="#"
                    no-chevron
                    :key="bill.id"
                    v-for="bill in recentSplitBills"
                    @click="props.f7router.navigate(`/friend/split/add?id=${bill.id}`)"
                >
                    <template #title>
                        <span>{{ bill.title || tt('Split Bill') }}</span>
                        <span class="friend-balance friend-balance-pill" :class="recentBillPillClass(bill)">{{ recentBillBadgeText(bill) }}</span>
                    </template>
                    <template #subtitle>
                        <span>{{ formatRecentBillSubtitle(bill) }}</span>
                    </template>
                </f7-list-item>
            </f7-list>
        </template>

        <f7-list strong inset dividers class="slim-list margin-bottom">
            <f7-list-item accordion-item :title="tt('Tools')">
                <f7-accordion-content>
                    <f7-block class="margin-vertical-half">
                        <f7-button raised :class="{ disabled: checkingIntegrity }" @click="runCheck">{{ tt('Check records') }}</f7-button>
                        <template v-if="integrityReport">
                            <p class="integrity-line" :class="integrityReport.balanced ? 'text-income' : 'text-expense'">
                                {{ integrityReport.balanced ? tt('Everything looks balanced!') : tt('Records need repair') }}
                            </p>
                            <p class="integrity-line text-color-gray" v-if="!integrityReport.balanced">
                                {{ tt('Missing linked transactions') }}: {{ integrityReport.missingLinkedTransactionIds.length }}
                                · {{ tt('Orphan linked transactions') }}: {{ integrityReport.orphanLinkedTransactionIds.length }}
                                · {{ tt('Unmarked linked transactions') }}: {{ integrityReport.unmarkedLinkedTransactionIds.length }}
                            </p>
                            <f7-button v-if="!integrityReport.balanced" fill color="orange" :class="{ disabled: repairingIntegrity }" @click="repair">{{ tt('Repair records') }}</f7-button>
                        </template>
                        <template v-if="visibleFriends.length > 1">
                            <f7-button raised class="margin-top-half" :active="mergeMode" @click="toggleMergeMode">{{ tt('Merge friends') }}</f7-button>
                            <template v-if="mergeMode">
                                <p class="text-color-gray" style="font-size: 12px">{{ tt('Select two friends (first one is kept)') }}: {{ mergeSelectedIds.length }}/2</p>
                                <f7-button fill color="orange" :class="{ disabled: mergeSelectedIds.length !== 2 || merging }" @click="confirmMerge">{{ tt('Merge selected friends') }}</f7-button>
                            </template>
                        </template>
                    </f7-block>
                </f7-accordion-content>
            </f7-list-item>
        </f7-list>

        <friend-quick-add-sheet v-model:show="showQuickAdd" @saved="onFriendSaved"></friend-quick-add-sheet>

        <f7-sheet style="height: auto" swipe-to-close swipe-handler=".swipe-handler" :opened="showEditSheet" @sheet:closed="showEditSheet = false">
            <div class="swipe-handler"></div>
            <f7-page-content class="margin-top no-padding-top">
                <div class="display-flex padding justify-content-space-between align-items-center">
                    <div class="sheet-action"><f7-link @click="showEditSheet = false">{{ tt('Cancel') }}</f7-link></div>
                    <div class="sheet-title">{{ tt('Edit Friend') }}</div>
                    <div class="sheet-action text-align-right"><f7-link strong @click="saveEdit">{{ tt('Save') }}</f7-link></div>
                </div>
                <div class="padding-horizontal padding-bottom">
                    <f7-list class="no-margin">
                        <f7-list-input :label="tt('Name')" v-model:value="editingName" clear-button></f7-list-input>
                        <f7-list-input :label="tt('Phone / bKash No')" v-model:value="editingPhone" clear-button></f7-list-input>
                        <f7-list-input :label="tt('Note')" v-model:value="editingNote" clear-button></f7-list-input>
                    </f7-list>
                </div>
            </f7-page-content>
        </f7-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { Router } from 'framework7/types';

import FriendQuickAddSheet from '@/components/mobile/FriendQuickAddSheet.vue';
import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents } from '@/lib/ui/mobile.ts';
import { useFriendsStore } from '@/stores/friend.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { useUserStore } from '@/stores/user.ts';
import { ME_PARTICIPANT_ID, toMinorUnits, type FriendRecord, type SharedExpense, type SplitIntegrityReport } from '@/lib/friends.ts';

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showConfirm, showToast } = useI18nUIComponents();
const friendsStore = useFriendsStore();
const userStore = useUserStore();
const integrityReport = ref<SplitIntegrityReport | undefined>(undefined);
const checkingIntegrity = ref<boolean>(false);
const repairingIntegrity = ref<boolean>(false);

const showQuickAdd = ref<boolean>(false);
const showEditSheet = ref<boolean>(false);
const editingFriend = ref<FriendRecord | undefined>(undefined);
const editingName = ref<string>('');
const editingPhone = ref<string>('');
const editingNote = ref<string>('');
const mergeMode = ref<boolean>(false);
const mergeSelectedIds = ref<string[]>([]);
const merging = ref<boolean>(false);

const visibleFriends = computed<FriendRecord[]>(() => friendsStore.friends.filter(f => !f.archived));

const searchText = ref<string>('');
const filterMode = ref<'all' | 'receivable' | 'payable'>('all');

const filteredFriends = computed<FriendRecord[]>(() => {
    const query = searchText.value.trim().toLowerCase();
    if (!query) {
        return visibleFriends.value;
    }
    return visibleFriends.value.filter(friend =>
        friend.name.toLowerCase().includes(query) || friend.phone.toLowerCase().includes(query));
});

const displayFriends = computed<FriendRecord[]>(() => {
    if (filterMode.value === 'all') {
        return filteredFriends.value;
    }
    return filteredFriends.value.filter(friend => {
        const balance = balanceOf(friend.id);
        return filterMode.value === 'receivable' ? balance > 0 : balance < 0;
    });
});

const netBalance = computed<number>(() => friendsStore.totalReceivable - friendsStore.totalPayable);
const netBalanceText = computed<string>(() => {
    const val = netBalance.value;
    if (val > 0) {
        return `+${formatAmount(val)}`;
    }
    if (val < 0) {
        return `−${formatAmount(-val)}`;
    }
    return formatAmount(0);
});
const netBalanceCaption = computed<string>(() => {
    const val = netBalance.value;
    if (val > 0) {
        return `${tt('I get')} ${formatAmount(val)}`;
    }
    if (val < 0) {
        return `${tt('They get')} ${formatAmount(-val)}`;
    }
    return tt('Everyone is all settled up');
});

const recentSplitBills = computed<SharedExpense[]>(() => {
    return [...friendsStore.sharedExpenses]
        .sort((a, b) => b.time - a.time)
        .slice(0, 5);
});

function getBillMyDelta(bill: SharedExpense): number {
    const myEntry = bill.participants.find(p => p.participantId === ME_PARTICIPANT_ID);
    if (!myEntry) {
        return 0;
    }
    return myEntry.paidAmount - myEntry.shareAmount;
}

function recentBillPillClass(bill: SharedExpense): string {
    const delta = getBillMyDelta(bill);
    if (delta > 0) {
        return 'pill-in';
    }
    if (delta < 0) {
        return 'pill-out';
    }
    return 'pill-even';
}

function recentBillBadgeText(bill: SharedExpense): string {
    const delta = getBillMyDelta(bill);
    if (delta > 0) {
        return `${tt('I get')} ${formatAmount(delta)}`;
    }
    if (delta < 0) {
        return `${tt('They get')} ${formatAmount(-delta)}`;
    }
    return tt('Settled');
}

function formatRecentBillSubtitle(bill: SharedExpense): string {
    const friendsPart = bill.participants.filter(p => p.participantId !== ME_PARTICIPANT_ID);
    const friendPaidTotal = friendsPart.reduce((sum, p) => sum + p.paidAmount, 0);
    const friendNames = friendsPart.map(p => friendsStore.getFriendName(p.participantId));
    const whoPaid = friendsPart.length === 1 && friendNames[0]
        ? `${friendNames[0]} ${tt('Paid').toLowerCase()}: ${formatAmount(friendPaidTotal)}`
        : `${tt('I paid')}: ${formatAmount(bill.totalAmount - friendPaidTotal)}`;
    return `${tt('Bill')} ${formatAmount(bill.totalAmount)} · ${whoPaid}`;
}

function friendReasonText(friend: FriendRecord): string {
    const bills = friendsStore.sharedExpenses
        .filter(exp => exp.participants.some(p => p.participantId === friend.id))
        .sort((a, b) => b.time - a.time);

    if (bills.length > 0) {
        const latest = bills[0]!;
        const countLabel = bills.length === 1 ? `1 ${tt('bill')}` : `${bills.length} ${tt('bills')}`;
        return `${countLabel} · ${tt('Last')}: ${latest.title || tt('Split Bill')} (${formatAmount(latest.totalAmount)})`;
    }

    const settlementsCount = friendsStore.settlements.filter(s => s.friendId === friend.id).length;
    if (settlementsCount > 0) {
        return tt('All settled up');
    }

    return friend.phone || tt('All settled up');
}

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(toMinorUnits(amount)));
}

function balanceOf(friendId: string): number {
    return friendsStore.friendBalances[friendId] ?? 0;
}

function balancePillClass(friendId: string): string {
    const balance = balanceOf(friendId);
    if (balance > 0) {
        return 'pill-in';
    } else if (balance < 0) {
        return 'pill-out';
    }
    return 'pill-even';
}

function balanceText(friendId: string): string {
    const balance = balanceOf(friendId);
    if (balance > 0) {
        return `${tt('I get')} ${formatAmount(balance)}`;
    } else if (balance < 0) {
        return `${tt('They get')} ${formatAmount(-balance)}`;
    }
    return tt('Settled');
}

function openDetail(friendId: string): void {
    props.f7router.navigate(`/friend/detail?id=${friendId}`);
}

function onFriendTap(friendId: string): void {
    if (!mergeMode.value) {
        openDetail(friendId);
        return;
    }
    if (mergeSelectedIds.value.includes(friendId)) {
        mergeSelectedIds.value = mergeSelectedIds.value.filter(id => id !== friendId);
    } else if (mergeSelectedIds.value.length < 2) {
        mergeSelectedIds.value = [...mergeSelectedIds.value, friendId];
    }
}

function toggleMergeMode(): void {
    mergeMode.value = !mergeMode.value;
    mergeSelectedIds.value = [];
}

function confirmMerge(): void {
    const [targetId, sourceId] = mergeSelectedIds.value;
    if (!targetId || !sourceId || merging.value) {
        return;
    }
    const targetName = friendsStore.getFriendName(targetId);
    const sourceName = friendsStore.getFriendName(sourceId);
    showConfirm(`${tt('Merge')} ${sourceName} ${tt('into')} ${targetName}?`, async () => {
        merging.value = true;
        try {
            await friendsStore.mergeFriends(targetId, sourceId);
            mergeMode.value = false;
            mergeSelectedIds.value = [];
            showToast(tt('Friends merged'));
        } catch (e) {
            showToast(e instanceof Error ? e.message : String(e));
        } finally {
            merging.value = false;
        }
    });
}

function onFriendSaved(friend: FriendRecord): void {
    openDetail(friend.id);
}

function startEdit(friend: FriendRecord): void {
    editingFriend.value = friend;
    editingName.value = friend.name;
    editingPhone.value = friend.phone;
    editingNote.value = friend.note;
    showEditSheet.value = true;
}

async function saveEdit(): Promise<void> {
    if (!editingFriend.value || !editingName.value.trim()) {
        return;
    }
    await friendsStore.updateFriend({
        ...editingFriend.value,
        name: editingName.value,
        phone: editingPhone.value,
        note: editingNote.value
    });
    showEditSheet.value = false;
}

async function remove(friend: FriendRecord): Promise<void> {
    await friendsStore.archiveOrDeleteFriend(friend.id);
}

function runCheck(): void {
    checkingIntegrity.value = true;
    try {
        integrityReport.value = friendsStore.runIntegrityCheck();
    } finally {
        checkingIntegrity.value = false;
    }
}

async function repair(): Promise<void> {
    repairingIntegrity.value = true;
    try {
        integrityReport.value = await friendsStore.repairIntegrity(userStore.currentUserDefaultCurrency);
    } finally {
        repairingIntegrity.value = false;
    }
}

function clearFilters(): void {
    searchText.value = '';
    filterMode.value = 'all';
}

function reload(done?: () => void): void {
    friendsStore.loadFriendsData();
    done?.();
}

function onPageBeforeIn(): void {
    friendsStore.loadFriendsData();
}
</script>

<style scoped>
.split-hero-card {
    background: var(--f7-block-strong-bg-color, var(--f7-list-bg-color));
    color: var(--f7-text-color);
    border-radius: 14px;
    padding: 16px;
    text-align: center;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
}
:global(.dark) .split-hero-card {
    background: var(--f7-block-strong-bg-color, #1c1c1e);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}
.split-hero-label {
    font-size: 12px;
    color: var(--f7-color-gray);
    text-transform: uppercase;
    letter-spacing: 0.4px;
}
.split-hero-amount {
    font-size: 28px;
    font-weight: 700;
    margin-top: 4px;
}
.split-hero-caption {
    font-size: 13px;
    color: var(--f7-color-gray);
    margin-top: 2px;
}
.split-hero-pills {
    display: flex;
    gap: 10px;
    margin-top: 14px;
}
.split-pill {
    flex: 1;
    border-radius: 10px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 2px;
}
.split-pill-in {
    background: rgba(52, 199, 89, 0.14);
    color: var(--f7-color-green);
}
:global(.dark) .split-pill-in {
    background: rgba(48, 209, 88, 0.18);
    color: #30d158;
}
.split-pill-out {
    background: rgba(255, 59, 48, 0.14);
    color: var(--f7-color-red);
}
:global(.dark) .split-pill-out {
    background: rgba(255, 69, 58, 0.18);
    color: #ff453a;
}
.split-pill-label {
    font-size: 11px;
    opacity: 0.9;
}
.split-pill-value {
    font-size: 14px;
    font-weight: 600;
}
.friend-balance-pill {
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 12px;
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
.friend-avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    color: #fff;
    font-weight: 600;
}
.friend-balance {
    float: right;
    font-size: 13px;
    font-weight: 600;
}
.balance-receivable .item-after {
    color: var(--f7-color-green);
}
.balance-payable .item-after {
    color: var(--f7-color-red);
}
.integrity-line {
    font-size: 13px;
    margin: 6px 0;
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
