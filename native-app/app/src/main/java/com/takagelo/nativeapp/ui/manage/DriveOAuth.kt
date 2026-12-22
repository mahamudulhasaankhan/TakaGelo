package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * গুগেল ড্রাইভ ওঅথ ২.০ (অথORIZATION_CODE ফ্লো) WebView ভিত্তি।
 * কোনো تھার্ড-পার্টি লাইব্রেরি ব্যবহার করে নেই — শুধুমাত্র Android SDK WebView।
 *
 * ব্যবহার以前ে: Google Cloud Console-এ একটি ওয়েব অপ্লিকেশন ওঅথ ক্লায়েন্ট তৈরি করে
 * ক্লায়েন্ট আইডি নিতে হবে। রিডাইরেক্ট URI হিসেবে `http://localhost` ব্যবহার করা যায়।
 */
object DriveOAuth {

    private const val PREFS = "drive_oauth_prefs"
    private const val KEY_ACCESS_TOKEN = "drive_access_token"
    private const val KEY_EXPIRY = "drive_access_token_expiry"

    private const val AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
    private const val TOKEN_URL = "https://oauth2.googleapis.com/token"
    private const val REDIRECT_URI = "http://localhost"
    private const val SCOPE = "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email"

    /** সেভ করা অ্যাক্সেস টোকেন ফেরত দেয় (বleid যদি মেয়াদ círcে থাকে)। */
    fun getAccessToken(context: Context): String? {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val token = prefs.getString(KEY_ACCESS_TOKEN, null) ?: return null
        val expiry = prefs.getLong(KEY_EXPIRY, 0)
        return if (System.currentTimeMillis() < expiry - 60_000) token else null
    }

    /** টোকেন সেভ করে। */
    fun saveToken(context: Context, accessToken: String, expiresInSeconds: Long) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(KEY_ACCESS_TOKEN, accessToken)
            .putLong(KEY_EXPIRY, System.currentTimeMillis() + expiresInSeconds * 1000)
            .apply()
    }

    fun clearToken(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
    }

    /**
     * ওঅথ শুরু করে: WebView খোলে গুগেল সাইন-ইন পেজে। ইউজার অনুমতি দিলে রিডাইরেক্ট_URL থেকে কোড বের করে
     * টোকেন এক্সচেঞ্জ করে। `onAuthResult`-এ সফল বা ব্যর্থতা রিপোর্ট করে।
     */
    fun startAuth(activity: Activity, clientId: String, onAuthResult: (Boolean) -> Unit) {
        if (clientId.isBlank()) {
            onAuthResult(false)
            return
        }

        val webView = WebView(activity)
        webView.settings.javaScriptEnabled = true
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                val uri = Uri.parse(url)
                if (uri.host == "localhost" && uri.scheme == "http") {
                    val code = uri.getQueryParameter("code")
                    if (code != null) {
                        exchangeCode(activity, clientId, code) { success ->
                            onAuthResult(success)
                        }
                    } else {
                        val error = uri.getQueryParameter("error")
                        if (error != null) onAuthResult(false)
                    }
                    return true
                }
                return false
            }
        }

        val authUrl = "$AUTH_URL?client_id=$clientId&redirect_uri=$REDIRECT_URI&" +
            "response_type=code&scope=${java.net.URLEncoder.encode(SCOPE, "UTF-8")}&" +
            "access_type=offline&prompt=consent"

        activity.setContentView(webView)
        webView.loadUrl(authUrl)
    }

    private fun exchangeCode(activity: Activity, clientId: String, code: String, onResult: (Boolean) -> Unit) {
        val body = "code=$code&client_id=$clientId&redirect_uri=$REDIRECT_URI&grant_type=authorization_code"
        try {
            val url = java.net.URL(TOKEN_URL)
            val conn = url.openConnection() as java.net.HttpURLConnection
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
            conn.outputStream.use { out -> out.write(body.toByteArray()) }
            val response = conn.inputStream.use { it.readBytes().toString() }
            val token = parseAccessToken(response)
            val expiresIn = parseExpiresIn(response)
            if (token != null) {
                saveToken(activity, token, expiresIn)
                onResult(true)
            } else {
                onResult(false)
            }
        } catch (e: Exception) {
            onResult(false)
        }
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
}