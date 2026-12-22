package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.framework.LabeledInput
import com.takagelo.framework.TkList
import com.takagelo.framework.TkSwitch
import com.takagelo.framework.Ui

/**
 * গুগেল ড্রাইভ সিঙ্ক স্ক্রিন (স্ট্যান্ডার্ড সংস্করণ)।
 *
 * Google Cloud Console-এ একটি ওয়েব অপ্লিকেশন ওঅথ ক্লায়েন্ট তৈরি করে ক্লায়েন্ট আইডি নিতে হবে।
 * এই স্ক্রিনে আইডি লিখে সেভ করলে ওই সেশনেই সাইন ইন করা যাবে।
 *
 * আমদানি/রপ্তানি পাসফ্রেজে এনক্রিপ্টেড (AES/GCM via javax.crypto)।
 * রিমোট ও লোকাল `_updatedAt` ভিত্তি মার্জ করা হয় (last-write-wins + টোম্বস্টোন ডিলিট)।
 */
class DriveSyncActivity : Activity() {

    private const val PREFS = "drive_sync_prefs"
    private const val KEY_CLIENT_ID = "drive_client_id"

    private lateinit var dbHelper: DbHelper

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        dbHelper = DbHelper(this)
        Ui.installTopBar(this, "Google Drive Sync")

        val root = Ui.screenRoot(this)
        val prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)

        // ----- ক্লায়েন্ট আইডি সেকশন -----
        root.addView(Ui.label(this, "গুগেল ক্লায়েন্ট আইডি"))
        val clientIdInput = LabeledInput(this, "ক্লায়েন্ট আইডি", "অ্যাপসের ওয়েব ক্লায়েন্ট আইডি বসান")
        clientIdInput.setText(prefs.getString(KEY_CLIENT_ID, ""))
        root.addView(clientIdInput)
        root.addView(Ui.button(this, "ক্লায়েন্ট আইডি সেভ করুন") {
            val id = clientIdInput.text()
            if (id.isBlank()) {
                Toast.makeText(this@DriveSyncActivity, "ক্লায়েন্ট আইডি খালি থাকতে পারবে না", Toast.LENGTH_SHORT).show()
                return@button
            }
            prefs.edit().putString(KEY_CLIENT_ID, id).apply()
            Toast.makeText(this@DriveSyncActivity, "ক্লায়েন্ট আইডি সেভ করা হয়েছে", Toast.LENGTH_SHORT).show()
        })

        // ----- পাসফ্রেজ (ঐচ্ছিক) -----
        root.addView(Ui.label(this, "ব্যাকআপ পাসফ্রেজ (ঐচ্ছিক) — এনক্রিপশন"))
        val passInput = LabeledInput(this, "পাসফ্রেজ লিখুন", "খালি থাকলে সাদা JSON আপলোড হবে")
        root.addView(passInput)
        val encryptSwitch = TkSwitch(this).apply {
            text = "এনক্রিপ্টেড ব্যাকআপ"
            isChecked = DriveCrypto.hasPassphrase(this@DriveSyncActivity)
            setPadding(0, Ui.dp(this@DriveSyncActivity, 6), 0, Ui.dp(this@DriveSyncActivity, 6))
            setOnCheckedChangeListener { _, checked ->
                if (checked) {
                    val p = passInput.text()
                    if (p.isBlank()) {
                        Toast.makeText(this@DriveSyncActivity, "প্রথমে পাসফ্রেজ লিখুন", Toast.LENGTH_SHORT).show()
                        isChecked = false
                    } else {
                        DriveCrypto.savePassphrase(this@DriveSyncActivity, p)
                    }
                } else {
                    DriveCrypto.clearPassphrase(this@DriveSyncActivity)
                }
            }
        }
        root.addView(TkList.row(this, "এনক্রিপ্টেড ব্যাকআপ", "", media = encryptSwitch, chevron = false))

        if (!DriveCrypto.hasPassphrase(this@DriveSyncActivity)) {
            root.addView(Ui.bodyText(this, "পাসফ্রেজ খালি থাকলে ব্যাকআপ সাদা JSON আকারে আপলোড হবে।"))
        }

        root.addView(Ui.label(this, "অ্যাক্সেস টোকেন"))
        val statusText = TextView(this).apply {
            text = "সংযুক্ত নেই"
            textSize = 16f
        }
        root.addView(statusText)

        root.addView(Ui.button(this, "গুগল অ্যাকাউন্টে সাইন ইন করুন") {
            val clientId = prefs.getString(KEY_CLIENT_ID, "")
            if (clientId.isBlank()) {
                Toast.makeText(this@DriveSyncActivity, "প্রথমে ক্লায়েন্ট আইডি সেভ করুন", Toast.LENGTH_LONG).show()
                return@button
            }
            DriveOAuth.startAuth(this@DriveSyncActivity, clientId) { success ->
                if (success) {
                    statusText.text = "সংযুক্ত — টোকেন সেভ করা হয়েছে"
                    Toast.makeText(this@DriveSyncActivity, "সাইন ইন সফল", Toast.LENGTH_SHORT).show()
                } else {
                    statusText.text = "সংযুক্ত নেই"
                    Toast.makeText(this@DriveSyncActivity, "সাইন ইন ব্যর্থ", Toast.LENGTH_SHORT).show()
                }
                recreate()
            }
        })

        root.addView(Ui.button(this, "ব্যাকআপ এখনই") {
            val token = DriveOAuth.getAccessToken(this) ?: run {
                Toast.makeText(this@DriveSyncActivity, "প্রথমে সাইন ইন করুন", Toast.LENGTH_SHORT).show()
                return@button
            }
            try {
                val plainJson = DriveBackup.exportSnapshot(dbHelper.writableDatabase)
                val passphrase = if (DriveCrypto.hasPassphrase(this@DriveSyncActivity)) passInput.text() else null
                val encryptedBytes = DriveCrypto.encrypt(plainJson, passphrase)
                val content = if (passphrase != null) {
                    android.util.Base64.encodeToString(encryptedBytes, android.util.Base64.DEFAULT)
                } else plainJson
                val folderId = DriveClient.findOrCreateBackupFolder(token)
                val existing = DriveClient.findSyncFile(token, folderId)
                DriveClient.uploadSyncFile(token, existing, folderId, content)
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
                val remoteContent = DriveClient.downloadFile(token, fileId)
                val passphrase = if (DriveCrypto.hasPassphrase(this@DriveSyncActivity)) passInput.text() else null
                val decryptedJson = if (passphrase != null) {
                    val bytes = android.util.Base64.decode(remoteContent, android.util.Base64.DEFAULT)
                    DriveCrypto.decrypt(bytes, passphrase)
                } else remoteContent
                val localJson = DriveBackup.exportSnapshot(dbHelper.writableDatabase)
                val mergedJson = DriveSyncLogic.mergeSnapshots(localJson, decryptedJson)
                DriveBackup.importSnapshot(dbHelper.writableDatabase, mergedJson)
                Toast.makeText(this@DriveSyncActivity, "রেস্টোর সফল (মার্জ করা হয়েছে)", Toast.LENGTH_SHORT).show()
            } catch (e: Exception) {
                Toast.makeText(this@DriveSyncActivity, "রেস্টোর ব্যর্থ: ${e.message}", Toast.LENGTH_LONG).show()
            }
        })

        root.addView(Ui.button(this, "ডিসকানেক্ট") {
            DriveOAuth.clearToken(this)
            DriveCrypto.clearPassphrase(this)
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