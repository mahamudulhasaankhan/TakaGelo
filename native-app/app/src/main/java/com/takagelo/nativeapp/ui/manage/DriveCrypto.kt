package com.takagelo.nativeapp.ui.manage

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * ব্যাকআপ ফাইল এনক্রিপশন/ডিক্রিপশন — শুধুমাত্র Android Framework API (`javax.crypto`)।
 * কোনো থার্ড-পার্টি লাইব্রেরি নেই।
 *
 * কৌশল:
 * - পাসফ্রেজ থেকে কী ডেরাইভ: PBKDF2WithHmacSHA256 (সাল্ট ১৬ বাইট, ইটারেশন ১০০,০০০)
 * - ডেটা এনক্রিপ্ট: AES/GCM/NoPadding (১২-বাইট আইভি, ১২৮-বাইট ট্যাগ)
 * - ফরম্যাট: [salt:16][iv:12][ciphertext+tag:n]
 */
object DriveCrypto {

    private const val PREFS = "drive_crypto_prefs"
    private const val KEY_PASSPHRASE = "drive_crypto_passphrase"

    private val random = SecureRandom()
    private const val SALT_LEN = 16
    private const val IV_LEN = 12
    private const val PBKDF2_ITERATIONS = 100_000

    /** পাসফ্রেজ সেভ করা আছে কিনা। */
    fun hasPassphrase(context: Context): Boolean {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_PASSPHRASE, null)?.isNotEmpty() == true
    }

    /** সেভ করা পাসফ্রেজ ফেরত দেয় (নলে হতে পারে)। */
    fun getSavedPassphrase(context: Context): String? {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_PASSPHRASE, null)
    }

    /** পাসফ্রেজ সেভ করুন (অ্যাপের প্রাইভেট SharedPreferences-এ)। */
    fun savePassphrase(context: Context, passphrase: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_PASSPHRASE, passphrase)
            .apply()
    }

    /** পাসফ্রেজ মুছে ফেলুন (এনক্রিপশন বন্ধ করুন)। */
    fun clearPassphrase(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_PASSPHRASE)
            .apply()
    }

    /** পাঠ্য এনক্রিপ্ট করে বাইট আয়ারে রিটার্ন করে। পাসফ্রেজ খালি থাকলে সादा পাঠ্য (UTF-8)। */
    fun encrypt(plaintext: String, passphrase: String?): ByteArray {
        val data = plaintext.toByteArray()
        if (passphrase.isNullOrBlank()) return data

        val salt = ByteArray(SALT_LEN)
        random.nextBytes(salt)
        val key = deriveKey(passphrase, salt)

        val iv = ByteArray(IV_LEN)
        random.nextBytes(iv)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        val encrypted = cipher.doFinal(data)

        val out = ByteArray(SALT_LEN + IV_LEN + encrypted.size)
        System.arraycopy(salt, 0, out, 0, SALT_LEN)
        System.arraycopy(iv, 0, out, SALT_LEN, IV_LEN)
        System.arraycopy(encrypted, 0, out, SALT_LEN + IV_LEN, encrypted.size)
        return out
    }

    /** বাইট আয়ার ডিক্রিপ্ট করে পাঠ্য রিটার্ন করে। প্রথম ১৬+১২ বাইট নো-পাসফ্রেজ ফরম্যাটDetect করে। */
    fun decrypt(ciphertext: ByteArray, passphrase: String?): String {
        if (passphrase.isNullOrBlank() || ciphertext.size <= SALT_LEN + IV_LEN) {
            return String(ciphertext)
        }

        val salt = ByteArray(SALT_LEN)
        val iv = ByteArray(IV_LEN)
        System.arraycopy(ciphertext, 0, salt, 0, SALT_LEN)
        System.arraycopy(ciphertext, SALT_LEN, iv, 0, IV_LEN)
        val encrypted = ByteArray(ciphertext.size - SALT_LEN - IV_LEN)
        System.arraycopy(ciphertext, SALT_LEN + IV_LEN, encrypted, 0, encrypted.size)

        val key = deriveKey(passphrase, salt)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        val decrypted = cipher.doFinal(encrypted)
        return String(decrypted)
    }

    private fun deriveKey(passphrase: String, salt: ByteArray): SecretKey {
        val spec = PBEKeySpec(passphrase.toCharArray(), salt, PBKDF2_ITERATIONS, 256)
        val factory = javax.crypto.SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        val key = factory.generateSecret(spec)
        return SecretKeySpec(key.encoded, "AES")
    }
}