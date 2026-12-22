package com.takagelo.nativeapp.domain

import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * Passphrase encryption for backup files: PBKDF2WithHmacSHA256 (65,536
 * iterations) + AES/GCM/NoPadding. Payload = Base64(salt[16] || iv[12] || ciphertext).
 * Pure JVM crypto (javax.crypto) so it is unit-testable off-device.
 */
object BackupCrypto {

    private const val ITERATIONS = 65_536
    private const val SALT_BYTES = 16
    private const val IV_BYTES = 12
    private const val KEY_BITS = 256
    private const val TAG_BITS = 128

    fun encrypt(plaintext: String, passphrase: String): String {
        val random = SecureRandom()
        val salt = ByteArray(SALT_BYTES).also { random.nextBytes(it) }
        val iv = ByteArray(IV_BYTES).also { random.nextBytes(it) }
        val key = deriveKey(passphrase, salt)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        val ciphertext = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        return Base64.getEncoder().encodeToString(salt + iv + ciphertext)
    }

    /** Throws on wrong passphrase or corrupt payload (GCM auth failure). */
    fun decrypt(payload: String, passphrase: String): String {
        val all = Base64.getMimeDecoder().decode(payload.trim())
        require(all.size > SALT_BYTES + IV_BYTES) { "Invalid backup payload" }
        val salt = all.copyOfRange(0, SALT_BYTES)
        val iv = all.copyOfRange(SALT_BYTES, SALT_BYTES + IV_BYTES)
        val ciphertext = all.copyOfRange(SALT_BYTES + IV_BYTES, all.size)
        val key = deriveKey(passphrase, salt)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        return String(cipher.doFinal(ciphertext), Charsets.UTF_8)
    }

    private fun deriveKey(passphrase: String, salt: ByteArray): SecretKeySpec {
        val factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        val spec = PBEKeySpec(passphrase.toCharArray(), salt, ITERATIONS, KEY_BITS)
        val encoded = factory.generateSecret(spec).encoded
        return SecretKeySpec(encoded, "AES")
    }
}
