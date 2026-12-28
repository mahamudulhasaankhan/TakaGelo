package com.takagelo.personal.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

import com.takagelo.personal.MainActivity;
import com.takagelo.personal.R;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.text.DecimalFormat;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;

public class TakaGeloWidgetProvider extends AppWidgetProvider {

    public static final String EXTRA_QUICK_ACTION = "extra_quick_action";
    public static final String QUICK_ACTION_EXPENSE = "expense";
    public static final String QUICK_ACTION_VOICE = "voice";
    public static final String QUICK_ACTION_SPLIT = "split";

    private static final String SUMMARY_FILE = "widget-summary.json";
    private static final DecimalFormat AMOUNT_FORMAT = new DecimalFormat("#,##0");
    // Taka sign (BDT), as unicode escape to avoid source-encoding issues.
    private static final String TAKA = "\u09F3";

    // Rule: use the device zone so the rollover month matches the JS budget
    // calculation, which uses the device-local current date.
    private static final ZoneId APP_ZONE = ZoneId.systemDefault();

    @Override
    public void onReceive(Context context, Intent intent) {
        // At the day/month rollover (ACTION_DATE_CHANGED fires at midnight) the
        // cached summary still describes the previous month. JS only runs while
        // the app is open, so reset the month fields natively from the cached
        // monthBudget: no transactions can exist yet in the new month at 00:00,
        // and the full budget is available again. The next app foreground will
        // recompute exact values via widgetSync.
        String action = intent.getAction();
        if (Intent.ACTION_DATE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            resetSummaryIfMonthChanged(context);
            return;
        }
        super.onReceive(context, intent);
    }

    private static void resetSummaryIfMonthChanged(Context context) {
        try {
            JSONObject summary = readSummary(context);
            // JS writes updatedAt as epoch MILLISECONDS (Date.getTime(), 13 digits).
            // Values >= 1e12 are therefore millis; anything smaller is treated as
            // legacy seconds. Reading millis as seconds would give a year ~58955
            // and wipe the widget figures every midnight.
            long updatedAt = summary.optLong("updatedAt", 0);
            if (updatedAt <= 0) {
                return;
            }

            Instant summaryInstant = updatedAt >= 1_000_000_000_000L
                    ? Instant.ofEpochMilli(updatedAt)
                    : Instant.ofEpochSecond(updatedAt);

            ZoneId zone = APP_ZONE;
            YearMonth summaryMonth = YearMonth.from(summaryInstant.atZone(zone));
            YearMonth currentMonth = YearMonth.from(Instant.now().atZone(zone));

            if (summaryMonth.equals(currentMonth)) {
                return;
            }

            summary.put("todayExpense", 0);
            summary.put("monthExpense", 0);
            if (summary.has("monthBudget") && !summary.isNull("monthBudget")) {
                summary.put("monthRemaining", summary.optDouble("monthBudget", 0));
            } else {
                summary.remove("monthRemaining");
            }
            summary.put("updatedAt", Instant.now().toEpochMilli());

            File file = new File(context.getFilesDir(), SUMMARY_FILE);
            try (FileOutputStream output = new FileOutputStream(file)) {
                output.write(summary.toString().getBytes(StandardCharsets.UTF_8));
            }

            refreshAll(context);
        } catch (Exception ignored) {
            // Best effort only; the next app foreground recomputes via widgetSync.
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void refreshAll(Context context) {
        if (context == null) {
            return;
        }
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, TakaGeloWidgetProvider.class);
        int[] appWidgetIds = manager.getAppWidgetIds(component);
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, manager, appWidgetId);
        }
    }

    private static void updateWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_takagelo);
        JSONObject summary = readSummary(context);

        views.setTextViewText(R.id.widget_today, "Today: " + formatAmount(summary.optDouble("todayExpense", 0)));
        views.setTextViewText(R.id.widget_month, "This month: " + formatAmount(summary.optDouble("monthExpense", 0)));

        if (summary.has("monthRemaining") && !summary.isNull("monthRemaining")) {
            views.setTextViewText(R.id.widget_budget, "Budget left: " + formatAmount(summary.optDouble("monthRemaining", 0)));
        } else {
            views.setTextViewText(R.id.widget_budget, "Balance: " + formatAmount(summary.optDouble("totalBalance", 0)));
        }

        views.setOnClickPendingIntent(R.id.widget_root, createActionIntent(context, 0, null));
        views.setOnClickPendingIntent(R.id.widget_action_expense, createActionIntent(context, 1, QUICK_ACTION_EXPENSE));
        views.setOnClickPendingIntent(R.id.widget_action_voice, createActionIntent(context, 2, QUICK_ACTION_VOICE));
        views.setOnClickPendingIntent(R.id.widget_action_split, createActionIntent(context, 3, QUICK_ACTION_SPLIT));

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    private static PendingIntent createActionIntent(Context context, int requestCode, String quickAction) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (quickAction != null) {
            intent.putExtra(EXTRA_QUICK_ACTION, quickAction);
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static String formatAmount(double amount) {
        return TAKA + AMOUNT_FORMAT.format(amount);
    }

    private static JSONObject readSummary(Context context) {
        try {
            File file = new File(context.getFilesDir(), SUMMARY_FILE);
            if (!file.exists()) {
                return new JSONObject();
            }
            try (FileInputStream input = new FileInputStream(file)) {
                byte[] bytes = input.readAllBytes();
                return new JSONObject(new String(bytes, StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            return new JSONObject();
        }
    }
}
