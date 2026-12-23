package com.takagelo.nativeapp.ui.lock

import android.content.Context
import android.util.Base64
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * 6-digit PIN app lock (Phase 4). PIN is stored only as a
 * PBKDF2WithHmacSHA256 hash + random salt in SharedPreferences ("pin_lock").
 * [sessionUnlocked] gates the current process only.
 * Auto-lock timeout: app locks again after [AUTO_LOCK_MINUTES] minutes of
 * inactivity (app in background).
 */
object PinLock {

    @Volatile var sessionUnlocked: Boolean = false

    private const val PREFS = "pin_lock"
    private const val ITERATIONS = 65_536
    private const val SALT_BYTES = 16
    private const val AUTO_LOCK_MINUTES = 5
    private const val LAST_ACTIVE_KEY = "last_active_ms"

    fun isEnabled(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("enabled", false)

    fun setPin(context: Context, pin: String) {
        val salt = ByteArray(SALT_BYTES).also { SecureRandom().nextBytes(it) }
        val hash = hash(pin, salt)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean("enabled", true)
            .putString("salt", Base64.encodeToString(salt, Base64.NO_WRAP))
            .putString("hash", Base64.encodeToString(hash, Base64.NO_WRAP))
            .apply()
        sessionUnlocked = true
        markActive(context)
    }

    fun disable(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .clear().apply()
        sessionUnlocked = false
    }

    fun verify(context: Context, pin: String): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (!prefs.getBoolean("enabled", false)) return true
        val saltB64 = prefs.getString("salt", null) ?: return false
        val hashB64 = prefs.getString("hash", null) ?: return false
        val salt = Base64.decode(saltB64, Base64.NO_WRAP)
        val expected = Base64.decode(hashB64, Base64.NO_WRAP)
        val actual = hash(pin, salt)
        if (actual.size != expected.size) return false
        var diff = 0
        for (i in actual.indices) diff = diff or (actual[i].toInt() xor expected[i].toInt())
        if (diff == 0) {
            sessionUnlocked = true
            markActive(context)
        }
        return diff == 0
    }

    /** অটো-লক চেক করুন। তাইমআউট পেরে গেলে false রিটার্ন করবে। */
    fun isAutoLocked(context: Context): Boolean {
        if (!isEnabled(context) || sessionUnlocked) return false
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val lastActive = prefs.getLong(LAST_ACTIVE_KEY, 0)
        if (lastActive == 0) return true // কখনো অ্যাক্টিভ নেই → লক
        if (lastActive == 0L) return true // কখনো অ্যাক্টিভ নেই → লক
        val elapsed = System.currentTimeMillis() - lastActive
        return elapsed > AUTO_LOCK_MINUTES * 60 * 1000
    }

    /** অ্যাপ এCtivity ওপেন করার সময় কল করুন। */
    fun markActive(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putLong(LAST_ACTIVE_KEY, System.currentTimeMillis())
            .apply()
    }

    private fun hash(pin: String, salt: ByteArray): ByteArray {
        val factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        val spec = PBEKeySpec(pin.toCharArray(), salt, ITERATIONS, 256)
        return factory.generateSecret(spec).encoded
    }
}
