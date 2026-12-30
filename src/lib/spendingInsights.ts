// 100% offline spending insights generator.
// Computes crisp, actionable insights directly from local transactions,
// monthly budget progress, and shared split bills.

import type { JsonRecord } from './local/store.ts';
import type { SharedExpense } from './friends.ts';
import { ME_PARTICIPANT_ID } from './friends.ts';
import { TX_EXPENSE } from './local/adapterHelpers.ts';

export type SpendingInsightKind = 'category_trend' | 'budget_pace' | 'top_friend' | 'empty';

export interface SpendingInsight {
    id: string;
    kind: SpendingInsightKind;
    icon: string;
    tone: 'positive' | 'warning' | 'neutral';
    text: string;
}

export interface ComputeInsightsInput {
    transactions: readonly JsonRecord[];
    categoryNames: Record<string, string>;
    categoryParents?: Record<string, string>;
    sharedExpenses: readonly SharedExpense[];
    friendNames: Record<string, string>;
    budgetPercent?: number;
    budgetRemaining?: number;
    hasBudget?: boolean;
    now?: Date;
}

// App timezone is fixed to Asia/Dhaka (UTC+6). Bounds are expressed in
// "wall-clock pseudo unix time" (UTC parts), and each transaction is shifted
// by its own utcOffset into the same space before comparison — so device
// timezone never affects month bucketing.
const BD_OFFSET_MINUTES = 360;

function getMonthBounds(date: Date): { currentStart: number; currentEnd: number; prevStart: number; daysLeft: number } {
    const bdNow = new Date(date.getTime() + BD_OFFSET_MINUTES * 60_000);
    const year = bdNow.getUTCFullYear();
    const month = bdNow.getUTCMonth();
    const currentStart = Math.floor(Date.UTC(year, month, 1) / 1000);
    const nextMonthStart = Math.floor(Date.UTC(year, month + 1, 1) / 1000);
    const prevStart = Math.floor(Date.UTC(year, month - 1, 1) / 1000);
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const daysLeft = Math.max(0, lastDay - bdNow.getUTCDate());
    return { currentStart, currentEnd: nextMonthStart, prevStart, daysLeft };
}

function topLevelCategoryId(categoryId: string, parents?: Record<string, string>): string {
    if (!categoryId || !parents) {
        return categoryId;
    }
    const parent = parents[categoryId];
    return parent && parent !== '0' ? parent : categoryId;
}

export function computeSpendingInsights(input: ComputeInsightsInput): SpendingInsight[] {
    const now = input.now ?? new Date();
    const { currentStart, currentEnd, prevStart, daysLeft } = getMonthBounds(now);
    const insights: SpendingInsight[] = [];

    // 1. Month-over-month category trend
    const currentByCat = new Map<string, number>();
    const prevByCat = new Map<string, number>();

    for (const tx of input.transactions) {
        if (Number(tx['type']) !== TX_EXPENSE) {
            continue;
        }
        const time = Number(tx['time']);
        const amount = Number(tx['sourceAmount']);
        if (!Number.isFinite(time) || !Number.isFinite(amount) || amount <= 0) {
            continue;
        }
        const rawCatId = String(tx['categoryId'] ?? '');
        const catId = topLevelCategoryId(rawCatId, input.categoryParents);
        if (!catId) {
            continue;
        }
        const wallTime = time + Number(tx['utcOffset'] ?? BD_OFFSET_MINUTES) * 60;
        if (wallTime >= currentStart && wallTime < currentEnd) {
            currentByCat.set(catId, (currentByCat.get(catId) ?? 0) + amount);
        } else if (wallTime >= prevStart && wallTime < currentStart) {
            prevByCat.set(catId, (prevByCat.get(catId) ?? 0) + amount);
        }
    }

    let bestTrend: { name: string; pct: number; diff: number } | null = null;
    for (const [catId, currentAmount] of currentByCat.entries()) {
        const prevAmount = prevByCat.get(catId) ?? 0;
        if (prevAmount <= 0) {
            continue;
        }
        const pct = Math.round(((currentAmount - prevAmount) / prevAmount) * 100);
        const diff = Math.abs(currentAmount - prevAmount);
        if (Math.abs(pct) < 5) {
            continue;
        }
        if (!bestTrend || diff > bestTrend.diff) {
            bestTrend = { name: input.categoryNames[catId] ?? 'Category', pct, diff };
        }
    }

    if (bestTrend) {
        const higher = bestTrend.pct > 0;
        insights.push({
            id: 'category-trend',
            kind: 'category_trend',
            icon: higher ? 'arrow_up_right_circle_fill' : 'arrow_down_right_circle_fill',
            tone: higher ? 'warning' : 'positive',
            text: `${bestTrend.name}: ${Math.abs(bestTrend.pct)}% ${higher ? 'higher' : 'lower'} than last month`
        });
    }

    // 2. Budget pacing insight
    if (input.hasBudget && typeof input.budgetPercent === 'number' && Number.isFinite(input.budgetPercent)) {
        const pct = Math.round(input.budgetPercent);
        const tone = pct >= 100 ? 'warning' : pct >= 80 ? 'warning' : 'positive';
        const suffix = daysLeft === 1 ? '1 day left' : `${daysLeft} days left`;
        insights.push({
            id: 'budget-pace',
            kind: 'budget_pace',
            icon: pct >= 100 ? 'exclamationmark_triangle_fill' : 'chart_bar_fill',
            tone,
            text: pct >= 100
                ? `Budget exceeded (${pct}%), ${suffix}`
                : `${pct}% of budget used, ${suffix}`
        });
    }

    // 3. Top shared-bill friend
    const friendCounts = new Map<string, number>();
    for (const expense of input.sharedExpenses) {
        for (const p of expense.participants) {
            if (p.participantId === ME_PARTICIPANT_ID) {
                continue;
            }
            friendCounts.set(p.participantId, (friendCounts.get(p.participantId) ?? 0) + 1);
        }
    }
    const topFriend = [...friendCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topFriend && topFriend[1] > 0) {
        const name = input.friendNames[topFriend[0]] ?? 'Friend';
        const count = topFriend[1];
        insights.push({
            id: 'top-friend',
            kind: 'top_friend',
            icon: 'person_2_fill',
            tone: 'neutral',
            text: `Most bills shared with ${name} (${count} ${count === 1 ? 'bill' : 'bills'})`
        });
    }

    if (insights.length === 0) {
        insights.push({
            id: 'empty',
            kind: 'empty',
            icon: 'lightbulb',
            tone: 'neutral',
            text: 'Add a few more expenses or split bills to unlock insights.'
        });
    }

    return insights;
}
