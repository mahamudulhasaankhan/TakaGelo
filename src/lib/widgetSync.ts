// Keeps the Android home-screen widget summary file up to date.
// The widget (TakaGeloWidgetProvider) reads this JSON from the app's
// internal files dir; JS only runs in-app, so the file is refreshed on
// app launch/foreground and after transaction changes.

import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

import { calculateBudgetProgress, calculateTodayExpense, sanitizeMonthlyBudgets } from './budget.ts';
import { COLLECTIONS, getLocalStore } from './local/adapter.ts';
import { accountOutput } from './local/adapterOutputs.ts';
import { num } from './local/adapterHelpers.ts';
import logger from './logger.ts';

// Access the native AppUpdate plugin directly (same pattern as
// appUpdate.ts) to avoid an import cycle appUpdate -> ... -> widgetSync.
interface AppUpdateNativePlugin {
    refreshHomeWidget?: (options: Record<string, never>) => Promise<void>;
    requestPinHomeWidget?: (options: Record<string, never>) => Promise<{ supported?: boolean; requested?: boolean }>;
}

function getNativeAppUpdatePlugin(): AppUpdateNativePlugin | undefined {
    const plugins = (Capacitor as unknown as { Plugins?: { AppUpdate?: AppUpdateNativePlugin } }).Plugins;
    return plugins?.AppUpdate;
}

async function refreshNativeHomeWidget(): Promise<void> {
    await getNativeAppUpdatePlugin()?.refreshHomeWidget?.({});
}

export async function pinHomeWidget(): Promise<{ supported: boolean; requested: boolean }> {
    await syncHomeWidgetSummary();

    const plugin = getNativeAppUpdatePlugin();
    if (!plugin?.requestPinHomeWidget) {
        return { supported: false, requested: false };
    }

    const result = await plugin.requestPinHomeWidget({});
    return {
        supported: result?.supported === true,
        requested: result?.requested === true
    };
}

export const WIDGET_SUMMARY_FILE = 'widget-summary.json';
export const BUDGETS_KV_KEY = 'monthlyBudgets';

export interface HomeWidgetSummary {
    todayExpense: number;
    monthExpense: number;
    totalBalance: number;
    monthBudget: number | null;
    monthRemaining: number | null;
    updatedAt: number;
}

export function buildHomeWidgetSummary(now: Date = new Date()): HomeWidgetSummary {
    const store = getLocalStore();
    const transactions = store.getAll(COLLECTIONS.transactions);
    const budgets = sanitizeMonthlyBudgets(store.getKv<unknown>(BUDGETS_KV_KEY));
    const progress = calculateBudgetProgress(budgets, transactions, {}, now);

    let totalBalance = 0;
    for (const account of store.getAll(COLLECTIONS.accounts)) {
        if (account['hidden'] === true) {
            continue;
        }
        totalBalance += num(accountOutput(store, account, false)['balance']);
    }

    return {
        todayExpense: calculateTodayExpense(transactions, now),
        monthExpense: progress.totalSpent,
        totalBalance,
        monthBudget: budgets.total > 0 ? budgets.total : null,
        monthRemaining: budgets.total > 0 ? progress.totalRemaining : null,
        updatedAt: now.getTime()
    };
}

export async function syncHomeWidgetSummary(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
        return;
    }

    try {
        const summary = buildHomeWidgetSummary();
        await Filesystem.writeFile({
            path: WIDGET_SUMMARY_FILE,
            directory: Directory.Data,
            data: JSON.stringify(summary)
        });
        await refreshNativeHomeWidget();
    } catch (error) {
        logger.warn('failed to sync home widget summary', error);
    }
}
