package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.BuildConfig
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.framework.LabeledInput
import com.takagelo.framework.TkList
import com.takagelo.framework.TkSwitch
import com.takagelo.framework.Ui

/**
 * গুগেল ড্রাইভ সিঙ্ক স্ক্রিন (স্ট্যান্ডার্ড সংস্করণ)।
 *
 * গুগুল ক্লায়েন্ট আইডি বিল্ড সময়ে GOOGLE_CLIENT_ID এনভ boundary থেকে নেওয়া হয় (BuildConfig.GOOGLE_CLIENT_ID)।
 * ইউজারকে ম্যানুয়ালি লিখতে হয় না — পুরনো 앱ের VITE_GOOGLE_CLIENT_ID চেয়ে একই পর্যায়।
 *
 * আমদানি/রপ্তানি পাসফ্রেজে এনক্রিপ্টেড (AES/GCM via javax.crypto)।
 * রিমোট ও লোকাল _updatedAt ভিত্তি মার্জ করা হয় (last-write-wins + টোম্বস্টোন ডিলিট)।
 * সমস্ত নেটওয়ার্ক কল ব্যাকগ্রাউন্ড থ্রেডে চলে।
 */
class DriveSyncActivity : Activity() {

    private lateinit var dbHelper: DbHelper

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        dbHelper = DbHelper(this)
        Ui.installTopBar(this, "Google Drive Sync")

        val root = Ui.screenRoot(this)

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

        val emailText = TextView(this).apply {
            textSize = 14f
        }
        root.addView(emailText)

        val lastSyncText = TextView(this).apply {
            textSize = 14f
        }
        root.addView(lastSyncText)

        // স্ট্যাটাস রিফ্রেশ
        fun refreshStatus() {
            val email = DriveOAuth.getConnectedEmail(this@DriveSyncActivity)
            val token = DriveOAuth.getAccessToken(this@DriveSyncActivity)
            val lastSync = DriveOAuth.getLastSyncAt(this@DriveSyncActivity)

            if (token != null) {
                statusText.text = "সংযুক্ত — টোকেন সেভ করা হয়েছে"
            } else {
                statusText.text = "সংযুক্ত নেই"
            }
            emailText.text = if (email != null) "গুগল অ্যাকাউন্ট: $email" else ""
            lastSyncText.text = if (lastSync > 0) "শেষ সিঙ্ক: ${java.text.SimpleDateFormat("dd MMM yy, hh:mm a", java.util.Locale.getDefault()).format(java.util.Date(lastSync))}" else ""
        }
        refreshStatus()

        root.addView(Ui.button(this, "গুগল অ্যাকাউন্টে সাইন ইন করুন") {
            val clientId = BuildConfig.GOOGLE_CLIENT_ID
            if (clientId.isBlank()) {
                Toast.makeText(this@DriveSyncActivity, "GOOGLE_CLIENT_ID কনফিগার করেন (export GOOGLE_CLIENT_ID=... && ./gradlew assembleDebug)", Toast.LENGTH_LONG).show()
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
                refreshStatus()
            }
        })

        root.addView(Ui.button(this, "ব্যাকআপ এখনই") {
            val token = DriveOAuth.getAccessToken(this) ?: run {
                Toast.makeText(this@DriveSyncActivity, "প্রথমে সাইন ইন করুন", Toast.LENGTH_SHORT).show()
                return@button
            }
            // ব্যাকগ্রাউন্ড থ্রেডে নেটওয়ার্ক কল
            Thread {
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
                    DriveOAuth.markSynced(this@DriveSyncActivity)
                    runOnUiThread {
                        Toast.makeText(this@DriveSyncActivity, "ব্যাকআপ আপলোড করা হয়েছে", Toast.LENGTH_SHORT).show()
                        refreshStatus()
                    }
                } catch (e: Exception) {
                    runOnUiThread {
                        Toast.makeText(this@DriveSyncActivity, "ব্যাকআপ ব্যর্থ: ${e.message}", Toast.LENGTH_LONG).show()
                    }
                }
            }.start()
        })

        root.addView(Ui.button(this, "রেস্টোর (ড্রাইভ থেকে ডাউনলোড)") {
            val token = DriveOAuth.getAccessToken(this) ?: run {
                Toast.makeText(this@DriveSyncActivity, "প্রথমে সাইন ইন করুন", Toast.LENGTH_SHORT).show()
                return@button
            }
            Thread {
                try {
                    val folderId = DriveClient.findOrCreateBackupFolder(token)
                    val fileId = DriveClient.findSyncFile(token, folderId)
                    if (fileId == null) {
                        runOnUiThread {
                            Toast.makeText(this@DriveSyncActivity, "ড্রাইভে কোনো ব্যাকআপ নেই", Toast.LENGTH_SHORT).show()
                        }
                        return@Thread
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
                    DriveOAuth.markSynced(this@DriveSyncActivity)
                    runOnUiThread {
                        Toast.makeText(this@DriveSyncActivity, "রেস্টোর সফল (মার্জ করা হয়েছে)", Toast.LENGTH_SHORT).show()
                        refreshStatus()
                    }
                } catch (e: Exception) {
                    runOnUiThread {
                        Toast.makeText(this@DriveSyncActivity, "রেস্টোর ব্যর্থ: ${e.message}", Toast.LENGTH_LONG).show()
                    }
                }
            }.start()
        })

        root.addView(Ui.button(this, "ডিসকানেক্ট") {
            DriveOAuth.clearToken(this)
            DriveCrypto.clearPassphrase(this)
            statusText.text = "সংযুক্ত নেই"
            emailText.text = ""
            lastSyncText.text = ""
            Toast.makeText(this@DriveSyncActivity, "ডিসকানেক্ট করা হয়েছে", Toast.LENGTH_SHORT).show()
        })
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        setIntent(intent)
        DriveOAuth.handleRedirectIntent(this, intent) { success ->
            if (success) {
                Toast.makeText(this, "সাইন ইন সফল", Toast.LENGTH_SHORT).show()
            } else {
                Toast.makeText(this, "সাইন ইন ব্যর্থ", Toast.LENGTH_SHORT).show()
            }
            // রিফ্রেশ স্ট্যাটাস
            val email = DriveOAuth.getConnectedEmail(this)
            val token = DriveOAuth.getAccessToken(this)
            // findViewById নেই, তাই শুধু 토স্ট দেখানো হবে
        }
    }

    companion object {
        fun start(activity: Activity) {
            activity.startActivity(Intent(activity, DriveSyncActivity::class.java))
        }
    }
}
