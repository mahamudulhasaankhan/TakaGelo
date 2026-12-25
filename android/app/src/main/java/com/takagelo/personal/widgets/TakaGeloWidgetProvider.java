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
import java.nio.charset.StandardCharsets;
import java.text.DecimalFormat;

public class TakaGeloWidgetProvider extends AppWidgetProvider {

    private static final String SUMMARY_FILE = "widget-summary.json";
    private static final DecimalFormat AMOUNT_FORMAT = new DecimalFormat("#,##0");
    // Taka sign (BDT), as unicode escape to avoid source-encoding issues.
    private static final String TAKA = "\u09F3";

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

        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, pendingIntent);

        appWidgetManager.updateAppWidget(appWidgetId, views);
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
