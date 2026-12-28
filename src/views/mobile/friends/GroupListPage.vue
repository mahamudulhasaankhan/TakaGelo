<template>
    <f7-page ptr @ptr:refresh="reload" @page:beforein="onPageBeforeIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Groups')"></f7-nav-title>
            <f7-nav-right>
                <f7-link icon-f7="plus" :aria-label="tt('Add')" @click="openAddSheet"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <template v-if="friendsStore.groups.length > 0">
            <f7-card v-for="summary in groupSummaries" :key="summary.group.id" outline class="group-card">
                <f7-card-header class="display-flex justify-content-space-between align-items-center">
                    <strong>{{ summary.group.name }}</strong>
                    <f7-link color="red" icon-f7="trash" :aria-label="tt('Delete')" @click="removeGroup(summary.group)"></f7-link>
                </f7-card-header>
                <f7-card-content>
                    <p class="group-meta text-color-gray">
                        {{ summary.memberNames }} · {{ tt('Total Amount') }}: {{ formatAmount(summary.totalSpent) }}
                    </p>
                    <p v-if="summary.group.note" class="group-meta text-color-gray">{{ summary.group.note }}</p>
                    <div v-if="summary.debts.length > 0" class="group-debts">
                        <div class="group-debt-row" v-for="(debt, index) in summary.debts" :key="index">
                            <span>{{ friendsStore.getFriendName(debt.from) }} → {{ friendsStore.getFriendName(debt.to) }}</span>
                            <strong>{{ formatAmount(debt.amount) }}</strong>
                        </div>
                    </div>
                    <p v-else class="text-color-gray">{{ tt('Settled') }}</p>
                    <f7-button small fill class="margin-top-half" icon-f7="plus_square" @click="startGroupSplit(summary.group)">
                        {{ tt('New Split Bill') }}
                    </f7-button>
                </f7-card-content>
            </f7-card>
        </template>
        <f7-block v-else>
            <p class="text-color-gray">{{ tt('No data') }}</p>
            <f7-button fill icon-f7="plus" @click="openAddSheet">{{ tt('Add') }}</f7-button>
        </f7-block>

        <f7-sheet style="height: auto" swipe-to-close swipe-handler=".swipe-handler" :opened="showAddSheet" @sheet:closed="showAddSheet = false">
            <div class="swipe-handler"></div>
            <f7-page-content class="margin-top no-padding-top">
                <div class="display-flex padding justify-content-space-between align-items-center">
                    <div class="sheet-action"><f7-link @click="showAddSheet = false">{{ tt('Cancel') }}</f7-link></div>
                    <div class="sheet-title">{{ tt('Groups') }}</div>
                    <div class="sheet-action text-align-right">
                        <f7-link strong :class="{ disabled: !newName.trim() || selectedMemberIds.length < 1 }" @click="saveGroup">{{ tt('Save') }}</f7-link>
                    </div>
                </div>
                <div class="padding-horizontal padding-bottom">
                    <f7-list class="no-margin">
                        <f7-list-input :label="tt('Name')" placeholder="Cox's Bazar Tour" v-model:value="newName" clear-button></f7-list-input>
                        <f7-list-input :label="tt('Note')" :placeholder="tt('Optional')" v-model:value="newNote" clear-button></f7-list-input>
                        <f7-list-item v-for="friend in activeFriends" :key="friend.id" :title="friend.name" checkbox
                                      :checked="selectedMemberIds.includes(friend.id)" @change="toggleMember(friend.id, $event)"></f7-list-item>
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
import { parseBigDecimal } from '@/lib/numeral.ts';
import { ME_PARTICIPANT_ID, toMinorUnits, type FriendRecord } from '@/lib/friends.ts';
import { computeGroupMemberBalances, simplifyGroupDebts, type SplitGroup } from '@/lib/splitGroups.ts';

const props = defineProps<{ f7router: Router.Router }>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showConfirm, showToast } = useI18nUIComponents();
const friendsStore = useFriendsStore();

const showAddSheet = ref<boolean>(false);
const newName = ref<string>('');
const newNote = ref<string>('');
const selectedMemberIds = ref<string[]>([]);

const activeFriends = computed<FriendRecord[]>(() => friendsStore.friends.filter(f => !f.archived));

const groupSummaries = computed(() => friendsStore.groups.map(group => {
    const memberSet = new Set([ME_PARTICIPANT_ID, ...group.memberIds]);
    const matchingExpenses = friendsStore.sharedExpenses.filter(exp => {
        if (exp.groupId === group.id) {
            return true;
        }
        return !exp.groupId && exp.participants.every(p => memberSet.has(p.participantId))
            && exp.participants.some(p => p.participantId !== ME_PARTICIPANT_ID && memberSet.has(p.participantId));
    });
    const totalSpent = matchingExpenses.reduce((sum, e) => sum + e.totalAmount, 0);
    const balances = computeGroupMemberBalances(matchingExpenses);
    const debts = simplifyGroupDebts(balances);
    const memberNames = [tt('You'), ...group.memberIds.map(id => friendsStore.getFriendName(id))].join(', ');
    return { group, totalSpent, debts, memberNames };
}));

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(toMinorUnits(amount)));
}

function openAddSheet(): void {
    newName.value = '';
    newNote.value = '';
    selectedMemberIds.value = [];
    showAddSheet.value = true;
}

function toggleMember(friendId: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    selectedMemberIds.value = checked
        ? [...new Set([...selectedMemberIds.value, friendId])]
        : selectedMemberIds.value.filter(id => id !== friendId);
}

async function saveGroup(): Promise<void> {
    if (!newName.value.trim() || selectedMemberIds.value.length < 1) {
        return;
    }
    await friendsStore.addGroup({
        name: newName.value,
        memberIds: selectedMemberIds.value,
        note: newNote.value
    });
    showAddSheet.value = false;
    showToast(tt('Saved'));
}

function removeGroup(group: SplitGroup): void {
    showConfirm(`${tt('Delete')} ${group.name}?`, async () => {
        await friendsStore.deleteGroup(group.id);
    });
}

function startGroupSplit(group: SplitGroup): void {
    friendsStore.setPendingSplitDraft({
        totalAmountMinor: 0,
        categoryId: '',
        accountId: '',
        time: Math.floor(Date.now() / 1000),
        tagIds: [],
        comment: group.name,
        friendIds: [...group.memberIds],
        payerId: ME_PARTICIPANT_ID
    });
    props.f7router.navigate('/friend/split/add?fromTransaction=1');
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
.group-card {
    margin: 12px 16px;
}
.group-meta {
    margin: 0 0 6px;
    font-size: 13px;
}
.group-debts {
    margin: 8px 0;
}
.group-debt-row {
    display: flex;
    justify-content: space-between;
    font-size: 14px;
    padding: 3px 0;
    font-variant-numeric: tabular-nums;
}
.sheet-action {
    flex: 0 0 72px;
}
.sheet-title {
    flex: 1;
    text-align: center;
    font-size: 15px;
    font-weight: 600;
}
</style>
