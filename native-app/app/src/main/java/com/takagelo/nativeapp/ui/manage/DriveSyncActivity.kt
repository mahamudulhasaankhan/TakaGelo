package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.framework.Ui
import java.io.File
import java.io.FileOutputStream
import java.io.FileInputStream

/**
 * গুগেল ড্রাইভ সিঙ্ক স্ক্রিন।
 *
 * पूर्व condition: Google Cloud Console-এ একটি ওয়েব অপ্লিকেশন ওঅথ ক্লায়েন্ট তৈরি করে
 * ক্লায়েন্ট আইডি নিতে হবে। এখানে `GOOGLE_CLIENT_ID` কনস্ট্যান্টে বসাতে হবে।
 */
class DriveSyncActivity : Activity() {

    // ⚠️ আপনার Google Cloud Console-এ পাওয়া ওয়েব অপ্লিকেশন ক্লায়েন্ট আইডি এখানে বসান।
    private const val GOOGLE_CLIENT_ID = ""

    private lateinit var dbHelper: DbHelper

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        dbHelper = DbHelper(this)
        Ui.installTopBar(this, "Google Drive Sync")

        val root = Ui.screenRoot(this)

        root.addView(Ui.label(this, "অ্যাক্সেস টোকেন"))
        val statusText = TextView(this).apply {
            text = "সংযুক্ত নেই"
            textSize = 16f
        }
        root.addView(statusText)

        root.addView(Ui.button(this, "গুগল অ্যাকাউন্টে সাইন ইন করুন") {
            if (GOOGLE_CLIENT_ID.isBlank()) {
                Toast.makeText(this@DriveSyncActivity, "GOOGLE_CLIENT_ID কনফিগার করুন", Toast.LENGTH_LONG).show()
                return@button
            }
            DriveOAuth.startAuth(this@DriveSyncActivity, GOOGLE_CLIENT_ID) { success ->
                if (success) {
                    statusText.text = "সংযুক্ত — টোকেন সেভ করা হয়েছে"
                    Toast.makeText(this@DriveSyncActivity, "সাইন ইন সফল", Toast.LENGTH_SHORT).show()
                } else {
                    statusText.text = "সংযুক্ত নেই"
                    Toast.makeText(this@DriveSyncActivity, "সাইন ইন ব্যর্থ", Toast.LENGTH_SHORT).show()
                }
                // ফিরে আসতে মূল ভিউ সেট করা প্রয়োজন (WebView চলে গিয়েছে)
                recreate()
            }
        })

        root.addView(Ui.button(this, "ব্যাকআপ এখনই") {
            val token = DriveOAuth.getAccessToken(this) ?: run {
                Toast.makeText(this@DriveSyncActivity, "প্রথমে সাইন ইন করুন", Toast.LENGTH_SHORT).show()
                return@button
            }
            try {
                val json = DriveBackup.exportSnapshot(dbHelper.writableDatabase)
                val folderId = DriveClient.findOrCreateBackupFolder(token)
                val existing = DriveClient.findSyncFile(token, folderId)
                DriveClient.uploadSyncFile(token, existing, folderId, json)
                Toast.makeText(this@DriveSyncActivity, "ব্যাকআপ আপলোড করা হয়েছে", Toast.LENGTH_SHORT).show()
            } catch (e: Exception) {
                Toast.makeText(this@DriveSyncActivity, "ব্যাকআপ ব্যর্থ: ${e.message}", Toast.LENGTH_LONG).show()
            }
        })

        root.addView(Ui.button(this, "রেস্টোর (ড্রাইভ থেকে ডাউনলোড)") {
            val token = DriveOAuth.getAccessToken(this) ?: run {
                Toast.makeText(this@DriveSyncActivity, "প্রথমে সাইন ইন করুন", Toast.LENGTH_SHORT).show()
                return@button
            }
            try {
                val folderId = DriveClient.findOrCreateBackupFolder(token)
                val fileId = DriveClient.findSyncFile(token, folderId)
                if (fileId == null) {
                    Toast.makeText(this@DriveSyncActivity, "ড্রাইভে কোনো ব্যাকআপ নেই", Toast.LENGTH_SHORT).show()
                    return@button
                }
                val json = DriveClient.downloadFile(token, fileId)
                DriveBackup.importSnapshot(dbHelper.writableDatabase, json)
                Toast.makeText(this@DriveSyncActivity, "রেস্টোর সফল", Toast.LENGTH_SHORT).show()
            } catch (e: Exception) {
                Toast.makeText(this@DriveSyncActivity, "রেস্টোর ব্যর্থ: ${e.message}", Toast.LENGTH_LONG).show()
            }
        })

        root.addView(Ui.button(this, "ডিসকানেক্ট") {
            DriveOAuth.clearToken(this)
            statusText.text = "সংযুক্ত নেই"
            Toast.makeText(this@DriveSyncActivity, "ডিসকানেক্ট করা হয়েছে", Toast.LENGTH_SHORT).show()
        })

        // টোকেন আছে কিনা চেক করে স্ট্যাটাস দেখানো
        if (DriveOAuth.getAccessToken(this) != null) {
            statusText.text = "সংযুক্ত — টোকেন সেভ করা হয়েছে"
        }
    }

    companion object {
        fun start(activity: Activity) {
            activity.startActivity(Intent(activity, DriveSyncActivity::class.java))
        }
    }
}