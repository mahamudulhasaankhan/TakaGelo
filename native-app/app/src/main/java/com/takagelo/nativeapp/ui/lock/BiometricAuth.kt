package com.takagelo.nativeapp.ui.lock

import android.app.Activity
import android.content.Context
import android.hardware.fingerprint.FingerprintManager
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper

/**
 * বায়োমেট্রিক আনলক (আঙুলের ছাপ / ফেস আইডি) — শুধুমাত্র Android Framework API।
 * কোনো তৃতীয় পক্ষের লাইব্রেরি ব্যবহার করা হয়নি।
 *
 * minSdk 26 তে BiometricPrompt (API 28+) নেই, তাই:
 * - API 28+ → BiometricPrompt
 * - API 23-27 → FingerprintManager (ডপ্রিকেটেড কিন্তু কাজ করে)
 *
 * ব্যবহার:
 *   val bio = BiometricAuth.create(context)
 *   if (bio != null && bio.isAvailable) bio.authenticate(activity) { onSuccess() }
 */
class BiometricAuth private constructor(
    private val context: Context,
    private val fingerprintManager: FingerprintManager?,
) {

    companion object {
        fun create(context: Context): BiometricAuth? {
            val fingerprintManager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                context.getSystemService(Context.FINGERPRINT_SERVICE) as FingerprintManager?
            } else {
                null
            }
            return BiometricAuth(context, fingerprintManager)
        }
    }

    /** ডিভাইসে বায়োমেট্রিক সাপোর্ট কিনা। */
    val isAvailable: Boolean
        get() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return true // BiometricPrompt মেনু দেখাবে
            }
            return fingerprintManager?.isHardwareDetected == true
                && fingerprintManager?.hasEnrolledFingerprints() == true
        }

    /** নিশ্চিত করুন ব্যবহারকারী বায়োমেট্রিকস এনরোল করেছে কিনা। */
    fun isEnrolled(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return true
        }
        return fingerprintManager?.hasEnrolledFingerprints() == true
    }

    /**
     * ব্যবহারকারীকে অথেনটিকেট করুন। সফল হলে onSuccess কল করবে।
     */
    fun authenticate(activity: Activity, onSuccess: () -> Unit, onError: (String) -> Unit) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            authenticateBiometricPrompt(activity, onSuccess, onError)
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            authenticateFingerprint(activity, onSuccess, onError)
        } else {
            onError("Biometric not supported on this device")
        }
    }

    private fun authenticateBiometricPrompt(
        activity: Activity,
        onSuccess: () -> Unit,
        onError: (String) -> Unit
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            onError("BiometricPrompt requires Android 9+")
            return
        }
        val executor = activity.mainExecutor
        val cancellation = android.os.CancellationSignal()
        val prompt = android.hardware.biometrics.BiometricPrompt.Builder(activity)
            .setTitle("Unlock TakaGelo")
            .setSubtitle("Use your fingerprint or face to unlock")
            .setNegativeButton("Cancel", executor) { _, _ -> onError("Cancelled") }
            .build()
        prompt.authenticate(
            cancellation,
            executor,
            object : android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(
                    result: android.hardware.biometrics.BiometricPrompt.AuthenticationResult
                ) {
                    super.onAuthenticationSucceeded(result)
                    PinLock.sessionUnlocked = true
                    PinLock.markActive(activity)
                    onSuccess()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    super.onAuthenticationError(errorCode, errString)
                    onError(errString.toString())
                }

                override fun onAuthenticationFailed() {
                    super.onAuthenticationFailed()
                    onError("Authentication failed")
                }
            }
        )
    }

    @Suppress("DEPRECATION")
    private fun authenticateFingerprint(
        activity: Activity,
        onSuccess: () -> Unit,
        onError: (String) -> Unit
    ) {
        val callback = object : FingerprintManager.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: FingerprintManager.AuthenticationResult) {
                super.onAuthenticationSucceeded(result)
                onSuccess()
            }

            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                super.onAuthenticationError(errorCode, errString)
                onError(errString.toString())
            }

            override fun onAuthenticationFailed() {
                super.onAuthenticationFailed()
                onError("Authentication failed")
            }
        }
        fingerprintManager?.authenticate(null, null, 0, callback, null)
    }
}