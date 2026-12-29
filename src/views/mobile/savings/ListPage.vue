<template>
    <f7-page ptr @ptr:refresh="reload" @page:beforein="onPageBeforeIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Savings Goals')"></f7-nav-title>
            <f7-nav-right>
                <f7-link icon-f7="plus" :aria-label="tt('Add Goal')" @click="openAddGoalSheet"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <div class="savings-hero-card margin">
            <div class="savings-hero-label">{{ tt('Total Saved') }}</div>
            <div class="savings-hero-amount text-income">{{ formatAmount(goalsStore.totalSaved) }}</div>
            <div class="savings-hero-caption" v-if="goalsStore.totalTarget > 0">
                {{ formatAmount(goalsStore.totalTarget) }} · {{ goalsStore.overallPercent }}%
            </div>
            <div class="savings-hero-caption" v-else>
                {{ tt('Set a goal and track your savings effortlessly.') }}
            </div>
            <div class="savings-progress-track margin-top-half" v-if="goalsStore.totalTarget > 0">
                <div class="savings-progress-fill" :style="{ width: `${goalsStore.overallPercent}%` }"></div>
            </div>
        </div>

        <f7-block class="margin-vertical-half">
            <f7-button fill raised icon-f7="plus_circle" @click="openAddGoalSheet">{{ tt('Add Goal') }}</f7-button>
        </f7-block>

        <f7-list strong inset dividers class="slim-list" v-if="activeGoals.length > 0">
            <f7-list-item
                swipeout
                link="#"
                no-chevron
                :key="goal.id"
                v-for="goal in activeGoals"
                @click="openContributeSheet(goal)"
            >
                <template #media>
                    <span class="goal-avatar" :style="{ backgroundColor: `#${goal.color || '34c759'}` }">
                        {{ goal.name.charAt(0).toUpperCase() || '৳' }}
                    </span>
                </template>
                <template #title>
                    <span>{{ goal.name }}</span>
                    <span class="goal-badge" :class="goalsStore.progressOf(goal) >= 100 ? 'pill-done' : 'pill-active'">
                        {{ goalsStore.progressOf(goal) >= 100 ? tt('Goal reached!') : `${goalsStore.progressOf(goal)}%` }}
                    </span>
                </template>
                <template #subtitle>
                    <span>{{ formatAmount(goalsStore.savedOf(goal.id)) }} / {{ formatAmount(goal.targetAmount) }}</span>
                </template>
                <template #footer>
                    <div class="goal-progress-wrap">
                        <div class="savings-progress-track">
                            <div class="savings-progress-fill" :style="{ width: `${goalsStore.progressOf(goal)}%`, backgroundColor: `#${goal.color || '34c759'}` }"></div>
                        </div>
                        <span class="goal-meta">{{ goalMetaText(goal) }}</span>
                    </div>
                </template>
                <f7-swipeout-actions right>
                    <f7-swipeout-button color="green" close @click="openContributeSheet(goal)">{{ tt('Add Money') }}</f7-swipeout-button>
                    <f7-swipeout-button color="orange" close @click="toggleArchive(goal)">{{ tt('Archive') }}</f7-swipeout-button>
                    <f7-swipeout-button color="red" close @click="confirmDelete(goal)">{{ tt('Delete') }}</f7-swipeout-button>
                </f7-swipeout-actions>
            </f7-list-item>
        </f7-list>
        <f7-block v-else class="text-align-center">
            <p class="text-color-gray">{{ tt('No savings goals yet. Tap Add Goal to get started!') }}</p>
        </f7-block>

        <f7-list strong inset dividers class="slim-list margin-bottom" v-if="archivedGoals.length > 0">
            <f7-list-item accordion-item :title="`${tt('Archived')} (${archivedGoals.length})`">
                <f7-accordion-content>
                    <f7-list class="no-margin">
                        <f7-list-item swipeout :key="goal.id" v-for="goal in archivedGoals" :title="goal.name" :after="`${formatAmount(goalsStore.savedOf(goal.id))} / ${formatAmount(goal.targetAmount)}`">
                            <f7-swipeout-actions right>
                                <f7-swipeout-button color="blue" close @click="toggleArchive(goal)">{{ tt('Restore') }}</f7-swipeout-button>
                                <f7-swipeout-button color="red" close @click="confirmDelete(goal)">{{ tt('Delete') }}</f7-swipeout-button>
                            </f7-swipeout-actions>
                        </f7-list-item>
                    </f7-list>
                </f7-accordion-content>
            </f7-list-item>
        </f7-list>

        <!-- Add Goal Sheet -->
        <f7-sheet style="height: auto" swipe-to-close swipe-handler=".swipe-handler" :opened="showAddGoalSheet" @sheet:closed="showAddGoalSheet = false">
            <div class="swipe-handler"></div>
            <f7-page-content class="margin-top no-padding-top">
                <div class="display-flex padding justify-content-space-between align-items-center">
                    <div class="sheet-action"><f7-link @click="showAddGoalSheet = false">{{ tt('Cancel') }}</f7-link></div>
                    <div class="sheet-title">{{ tt('Add Goal') }}</div>
                    <div class="sheet-action text-align-right"><f7-link strong :class="{ disabled: savingGoal }" @click="saveGoal">{{ tt('Save') }}</f7-link></div>
                </div>
                <div class="padding-horizontal padding-bottom">
                    <f7-list class="no-margin">
                        <f7-list-input :label="tt('Goal Name')" type="text" :placeholder="'New Phone, Eid Fund...'" v-model:value="newGoalName" clear-button></f7-list-input>
                        <f7-list-input :label="tt('Target Amount')" type="number" :placeholder="'0'" v-model:value="newGoalTargetText" clear-button></f7-list-input>
                        <f7-list-input :label="tt('Target Date (optional)')" type="date" v-model:value="newGoalDeadlineText"></f7-list-input>
                        <f7-list-input :label="tt('Note')" type="text" v-model:value="newGoalNote" clear-button></f7-list-input>
                    </f7-list>
                    <div class="color-picker-row margin-top-half">
                        <span
                            v-for="hex in goalColors"
                            :key="hex"
                            class="color-dot"
                            :class="{ selected: newGoalColor === hex }"
                            :style="{ backgroundColor: `#${hex}` }"
                            @click="newGoalColor = hex"
                        ></span>
                    </div>
                </div>
            </f7-page-content>
        </f7-sheet>

        <!-- Contribute / Withdraw Sheet -->
        <f7-sheet style="height: auto" swipe-to-close swipe-handler=".swipe-handler" :opened="showContributeSheet" @sheet:closed="showContributeSheet = false">
            <div class="swipe-handler"></div>
            <f7-page-content class="margin-top no-padding-top">
                <div class="display-flex padding justify-content-space-between align-items-center">
                    <div class="sheet-action"><f7-link @click="showContributeSheet = false">{{ tt('Cancel') }}</f7-link></div>
                    <div class="sheet-title">{{ activeGoal?.name || tt('Add Money') }}</div>
                    <div class="sheet-action text-align-right"><f7-link strong :class="{ disabled: savingContribution }" @click="saveContribution">{{ tt('Save') }}</f7-link></div>
                </div>
                <div class="padding-horizontal padding-bottom" v-if="activeGoal">
                    <f7-segmented strong round class="margin-bottom">
                        <f7-button round :active="contribDirection === 'add'" @click="contribDirection = 'add'">{{ tt('Add Money') }}</f7-button>
                        <f7-button round :active="contribDirection === 'withdraw'" @click="contribDirection = 'withdraw'">{{ tt('Withdraw') }}</f7-button>
                    </f7-segmented>
                    <f7-list class="no-margin">
                        <f7-list-input :label="tt('Amount')" type="number" :placeholder="'0'" v-model:value="contribAmountText" clear-button></f7-list-input>
                        <f7-list-input :label="tt('Note')" type="text" v-model:value="contribNote" clear-button></f7-list-input>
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
import { useSavingsGoalsStore } from '@/stores/savingsGoal.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { toMinorUnits, type SavingsDirection, type SavingsGoalRecord } from '@/lib/savingsGoals.ts';

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showConfirm, showToast } = useI18nUIComponents();
const goalsStore = useSavingsGoalsStore();

const goalColors = ['34c759', '007aff', 'ff9500', 'af52de', 'ff3b30', '00c7be'];

const showAddGoalSheet = ref<boolean>(false);
const newGoalName = ref<string>('');
const newGoalTargetText = ref<string>('');
const newGoalDeadlineText = ref<string>('');
const newGoalColor = ref<string>('34c759');
const newGoalNote = ref<string>('');
const savingGoal = ref<boolean>(false);

const showContributeSheet = ref<boolean>(false);
const activeGoal = ref<SavingsGoalRecord | null>(null);
const contribDirection = ref<SavingsDirection>('add');
const contribAmountText = ref<string>('');
const contribNote = ref<string>('');
const savingContribution = ref<boolean>(false);

const activeGoals = computed<SavingsGoalRecord[]>(() => goalsStore.goals.filter(g => !g.archived));
const archivedGoals = computed<SavingsGoalRecord[]>(() => goalsStore.goals.filter(g => g.archived));

function formatAmount(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(toMinorUnits(amount)));
}

function goalMetaText(goal: SavingsGoalRecord): string {
    const remaining = goalsStore.remainingOf(goal);
    if (remaining <= 0) {
        return tt('Goal reached!');
    }
    const parts: string[] = [`${formatAmount(remaining)} ${tt('left')}`];
    const daysLeft = goalsStore.daysLeftOf(goal);
    const daily = goalsStore.dailyNeededOf(goal);
    if (daysLeft !== null && daysLeft > 0) {
        parts.push(`${daysLeft}d`);
        if (daily !== null && daily > 0) {
            parts.push(`${formatAmount(daily)}/${tt('day')}`);
        }
    }
    return parts.join(' · ');
}

function openAddGoalSheet(): void {
    newGoalName.value = '';
    newGoalTargetText.value = '';
    newGoalDeadlineText.value = '';
    newGoalColor.value = '34c759';
    newGoalNote.value = '';
    showAddGoalSheet.value = true;
}

function openContributeSheet(goal: SavingsGoalRecord): void {
    activeGoal.value = goal;
    contribDirection.value = 'add';
    contribAmountText.value = '';
    contribNote.value = '';
    showContributeSheet.value = true;
}

async function saveGoal(): Promise<void> {
    if (savingGoal.value) {
        return;
    }
    const targetAmount = Number.parseFloat(newGoalTargetText.value);
    const deadlineUnix = newGoalDeadlineText.value
        ? Math.floor(new Date(`${newGoalDeadlineText.value}T23:59:59`).getTime() / 1000)
        : undefined;
    savingGoal.value = true;
    try {
        await goalsStore.addGoal({
            name: newGoalName.value,
            targetAmount,
            deadline: deadlineUnix && Number.isFinite(deadlineUnix) ? deadlineUnix : undefined,
            color: newGoalColor.value,
            note: newGoalNote.value
        });
        showAddGoalSheet.value = false;
        showToast(tt('Goal saved'));
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        savingGoal.value = false;
    }
}

async function saveContribution(): Promise<void> {
    if (!activeGoal.value || savingContribution.value) {
        return;
    }
    const amount = Number.parseFloat(contribAmountText.value);
    savingContribution.value = true;
    try {
        await goalsStore.addContribution({
            goalId: activeGoal.value.id,
            amount,
            direction: contribDirection.value,
            note: contribNote.value
        });
        showContributeSheet.value = false;
        showToast(contribDirection.value === 'add' ? tt('Money added') : tt('Money withdrawn'));
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        savingContribution.value = false;
    }
}

async function toggleArchive(goal: SavingsGoalRecord): Promise<void> {
    await goalsStore.toggleArchiveGoal(goal.id);
}

function confirmDelete(goal: SavingsGoalRecord): void {
    showConfirm(`${tt('Delete')} ${goal.name}?`, async () => {
        await goalsStore.deleteGoal(goal.id);
        showToast(tt('Goal deleted'));
    });
}

function reload(done: () => void): void {
    goalsStore.loadGoalsData();
    done();
}

function onPageBeforeIn(): void {
    goalsStore.loadGoalsData();
}
</script>

<style scoped>
.savings-hero-card {
    background: var(--f7-block-strong-bg-color, var(--f7-list-bg-color));
    color: var(--f7-text-color);
    border-radius: 14px;
    padding: 16px;
    text-align: center;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
}
:global(.dark) .savings-hero-card {
    background: var(--f7-block-strong-bg-color, #1c1c1e);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}
.savings-hero-label {
    font-size: 12px;
    color: var(--f7-color-gray);
    text-transform: uppercase;
    letter-spacing: 0.4px;
}
.savings-hero-amount {
    font-size: 28px;
    font-weight: 700;
    margin-top: 4px;
}
.savings-hero-caption {
    font-size: 13px;
    color: var(--f7-color-gray);
    margin-top: 2px;
}
.savings-progress-track {
    height: 6px;
    border-radius: 999px;
    background: rgba(142, 142, 147, 0.2);
    overflow: hidden;
}
.savings-progress-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--f7-color-green);
    transition: width 220ms ease;
}
.goal-avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    color: #fff;
    font-weight: 600;
}
.goal-badge {
    float: right;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
}
.pill-active {
    background: rgba(0, 122, 255, 0.14);
    color: #007aff;
}
:global(.dark) .pill-active {
    background: rgba(10, 132, 255, 0.2);
    color: #0a84ff;
}
.pill-done {
    background: rgba(52, 199, 89, 0.14);
    color: var(--f7-color-green);
}
:global(.dark) .pill-done {
    background: rgba(48, 209, 88, 0.2);
    color: #30d158;
}
.goal-progress-wrap {
    margin-top: 4px;
}
.goal-meta {
    display: block;
    margin-top: 4px;
    font-size: 11px;
    color: var(--f7-color-gray);
}
.color-picker-row {
    display: flex;
    gap: 12px;
    justify-content: center;
    padding: 8px 0;
}
.color-dot {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    opacity: 0.65;
}
.color-dot.selected {
    opacity: 1;
    outline: 2px solid var(--f7-text-color);
    outline-offset: 2px;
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
