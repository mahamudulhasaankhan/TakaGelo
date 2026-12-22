package com.takagelo.nativeapp.ui.manage

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import com.takagelo.nativeapp.MainActivity
import com.takagelo.nativeapp.R

/**
 * AlarmManager-based scheduled transaction reminder receiver (framework only).
 */
class ScheduleReminderReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val title = intent.getStringExtra(EXTRA_TITLE) ?: "Scheduled transaction due"
        val message = intent.getStringExtra(EXTRA_MESSAGE) ?: "Open TakaGelo to review your scheduled transactions."
        val notificationId = intent.getIntExtra(EXTRA_ID, 1001)

        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Scheduled Transactions",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply {
                description = "Reminders for upcoming scheduled transactions"
            }
            nm.createNotificationChannel(channel)
        }

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentPending = PendingIntent.getActivity(
            context,
            notificationId,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(context, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(context)
        }

        val notification = builder
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle(title)
            .setContentText(message)
            .setContentIntent(contentPending)
            .setAutoCancel(true)
            .build()

        nm.notify(notificationId, notification)
    }

    companion object {
        const val CHANNEL_ID = "takagelo_schedules"
        const val EXTRA_TITLE = "title"
        const val EXTRA_MESSAGE = "message"
        const val EXTRA_ID = "notification_id"

        /** Schedule a one-shot reminder notification at [triggerAtMillis]. */
        fun schedule(
            context: Context,
            requestCode: Int,
            triggerAtMillis: Long,
            title: String,
            message: String,
        ) {
            if (triggerAtMillis <= System.currentTimeMillis()) return
            val am = context.getSystemService(AlarmManager::class.java) ?: return
            val intent = Intent(context, ScheduleReminderReceiver::class.java).apply {
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_MESSAGE, message)
                putExtra(EXTRA_ID, requestCode)
            }
            val pending = PendingIntent.getBroadcast(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pending)
        }

        fun cancel(context: Context, requestCode: Int) {
            val am = context.getSystemService(AlarmManager::class.java) ?: return
            val intent = Intent(context, ScheduleReminderReceiver::class.java)
            val pending = PendingIntent.getBroadcast(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            am.cancel(pending)
        }
    }
}
