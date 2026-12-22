package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.*

/**
 * গুগেল ড্রাইভ ওঅথ ২.০ — সিস্টেম ব্রাউজার + পিকế (কোনো ওয়েবভিউ না, কোনো থার্ড-পার্টি লাইব্রেরি না)।
 *
 * ফ্লো:
 * ১. কোড_ভেরিফায়ার ও কোড_চ্যালেঞ্জ তৈরি (পিকế)
 * ২. সিস্টেম ব্রাউজারে গুগল সাইন-ইন ও অনুমতি পেজ খোলা
 * ৩. ব্রাউজার আমাদের কাস্টম ইউআরআই-এ রিডাইরেক্ট করে (com.takagelo.nativeapp:/oauth2redirect)
 * ৪. onclickOnNewIntent এ কোড নেওয়া, টোকেন এক্সচেঞ্জ করা
 */
object DriveOAuth {

    private const val PREFS = "drive_oauth_prefs"
    private const val KEY_ACCESS_TOKEN = "drive_access_token"
    private const val KEY_EXPIRY = "drive_access_token_expiry"
    private const val KEY_EMAIL = "drive_connected_email"
    private const val KEY_CODE_VERIFIER = "drive_pkce_code_verifier"
    private const val KEY_CLIENT_ID = "drive_oauth_client_id"

    private const val AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
    private const val TOKEN_URL = "https://oauth2.googleapis.com/token"
    private const val REDIRECT_URI = "com.takagelo.nativeapp:/oauth2redirect"
    private const val SCOPE = "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email"

    fun getAccessToken(context: Context): String? {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val token = prefs.getString(KEY_ACCESS_TOKEN, null) ?: return null
        val expiry = prefs.getLong(KEY_EXPIRY, 0)
        return if (System.currentTimeMillis() < expiry - 60_000) token else null
    }

    fun getConnectedEmail(context: Context): String? {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_EMAIL, null)
    }

    fun getLastSyncAt(context: Context): Long {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getLong("drive_last_sync_at", 0)
    }

    fun saveToken(context: Context, accessToken: String, email: String?, expiresInSeconds: Long) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(KEY_ACCESS_TOKEN, accessToken)
            .putLong(KEY_EXPIRY, System.currentTimeMillis() + expiresInSeconds * 1000)
            .putString(KEY_EMAIL, email)
            .apply()
    }

    fun markSynced(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putLong("drive_last_sync_at", System.currentTimeMillis())
            .apply()
    }

    fun clearToken(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
    }

    /**
     * সিস্টেম ব্রাউজারে ওঅথ শুরু করে। রিডাইরেক্টএর পর Activity.onNewIntent থেকে
     * handleRedirectIntent() ডাকা উচিত।
     */
    fun startAuth(activity: Activity, clientId: String, onAuthResult: (Boolean) -> Unit) {
        if (clientId.isBlank()) {
            onAuthResult(false)
            return
        }

        val prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(KEY_CLIENT_ID, clientId)
            .putBoolean("drive_auth_pending", true)
            .apply()

        // পিকের কোড_ভেরিফায়ার তৈরি
        val codeVerifier = generateCodeVerifier()
        val codeChallenge = generateCodeChallenge(codeVerifier)

        prefs.edit().putString(KEY_CODE_VERIFIER, codeVerifier).apply()

        val encodedScope = Uri.encode(SCOPE)
        val encodedRedirect = Uri.encode(REDIRECT_URI)

        val authUrl = "$AUTH_URL?client_id=$clientId&redirect_uri=$encodedRedirect&" +
            "response_type=code&scope=$encodedScope&" +
            "code_challenge=$codeChallenge&code_challenge_method=S256&" +
            "access_type=offline&prompt=consent"

        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(authUrl))
        intent.addFlags(Intent.FLAG_ACTIVITY_NO_HISTORY)
        activity.startActivity(intent)
    }

    /**
     * Activity.onNewIntent থেকে ডাকা উচিত। রিডাইরেক্ট ইউআরআই থেকে কোড বের করে
     * টোকেন এক্সচেঞ্জ করে।
     */
    fun handleRedirectIntent(activity: Activity, intent: Intent?, onResult: (Boolean) -> Unit) {
        val uri = intent?.data
        if (uri == null || uri.scheme != "com.takagelo.nativeapp") {
            onResult(false)
            return
        }

        val code = uri.getQueryParameter("code")
        val error = uri.getQueryParameter("error")
        if (error != null || code == null) {
            onResult(false)
            return
        }

        val prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val codeVerifier = prefs.getString(KEY_CODE_VERIFIER, "").orEmpty()
        val clientId = prefs.getString(KEY_CLIENT_ID, "").orEmpty()
        prefs.edit().remove(KEY_CODE_VERIFIER).apply()

        if (codeVerifier.isBlank() || clientId.isBlank()) {
            onResult(false)
            return
        }

        exchangeCode(activity, clientId, code, codeVerifier) { success ->
            prefs.edit().putBoolean("drive_auth_pending", false).apply()
            onResult(success)
        }
    }

    private fun exchangeCode(activity: Activity, clientId: String, code: String, codeVerifier: String, onResult: (Boolean) -> Unit) {
        Thread {
            try {
                val encodedRedirect = Uri.encode(REDIRECT_URI)
                val body = "code=$code&client_id=$clientId&code_verifier=$codeVerifier&redirect_uri=$encodedRedirect&grant_type=authorization_code"
                val url = java.net.URL(TOKEN_URL)
                val conn = url.openConnection() as java.net.HttpURLConnection
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
                conn.outputStream.use { out -> out.write(body.toByteArray()) }
                val response = conn.inputStream.use { `is` -> `is`.readBytes().toString(java.nio.charset.StandardCharsets.UTF_8) }
                val token = parseAccessToken(response)
                val expiresIn = parseExpiresIn(response)
                if (token != null) {
                    val email = fetchGoogleUserEmail(token)
                    activity.runOnUiThread {
                        saveToken(activity, token, email, expiresIn)
                        onResult(true)
                    }
                } else {
                    activity.runOnUiThread { onResult(false) }
                }
            } catch (e: Exception) {
                activity.runOnUiThread { onResult(false) }
            }
        }.start()
    }

    private fun fetchGoogleUserEmail(accessToken: String): String? {
        return try {
            val url = java.net.URL("https://www.googleapis.com/oauth2/v3/userinfo")
            val conn = url.openConnection() as java.net.HttpURLConnection
            conn.setRequestProperty("Authorization", "Bearer $accessToken")
            val response = conn.inputStream.use { `is` -> `is`.readBytes().toString(java.nio.charset.StandardCharsets.UTF_8) }
            val emailIdx = response.indexOf("\"email\"")
            if (emailIdx < 0) return null
            val start = response.indexOf('"', emailIdx + 8) + 1
            val end = response.indexOf('"', start)
            if (start > 0 && end > start) response.substring(start, end) else null
        } catch (e: Exception) { null }
    }

    private fun parseAccessToken(json: String): String? {
        val idx = json.indexOf("\"access_token\"")
        if (idx < 0) return null
        val start = json.indexOf('"', idx + 15) + 1
        val end = json.indexOf('"', start)
        return if (start > 0 && end > start) json.substring(start, end) else null
    }

    private fun parseExpiresIn(json: String): Long {
        val idx = json.indexOf("\"expires_in\"")
        if (idx < 0) return 3500
        val start = json.indexOf(':', idx) + 1
        val end = json.indexOfAny(charArrayOf(',', '}'), start)
        return json.substring(start, end).toLongOrNull() ?: 3500
    }

    private fun generateCodeVerifier(): String {
        val random = SecureRandom()
        val bytes = ByteArray(32)
        random.nextBytes(bytes)
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }

    private fun generateCodeChallenge(codeVerifier: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(codeVerifier.toByteArray())
        return Base64.getUrlEncoder().withoutPadding().encodeToString(digest)
    }
}
