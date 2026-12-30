package com.takagelo.personal.plugins;

import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Device-credential lock: wraps the app-lock secret with an AndroidKeyStore
 * AES key that requires biometric / device-credential authentication.
 * The plaintext secret never touches disk; only its ciphertext + IV are
 * stored (by the JS side in localStorage).
 */
@CapacitorPlugin(name = "DeviceLock")
public class DeviceLockPlugin extends Plugin {

    private static final String KEY_ALIAS = "takagelo_device_lock_key_v2";
    private static final int MIN_SDK_FOR_DEVICE_CREDENTIAL = 28;

    // Settlement is tracked per-call (see AtomicBoolean locals below) so
    // overlapping prompts cannot settle each other's PluginCall.

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);

        if (keyStore.containsAlias(KEY_ALIAS)) {
            return (SecretKey) keyStore.getKey(KEY_ALIAS, null);
        }

        KeyGenerator keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            // setUserAuthenticationParameters is available on Android 11 (API 30)+;
            // compileSdk is API 30+, so call it directly (no reflection needed).
            // validForDurationSeconds = 0 => require authentication on every use.
            // AUTH_BIOMETRIC_STRONG | AUTH_DEVICE_CREDENTIAL => fingerprint
            // AND phone PIN/pattern/password can both unlock the key.
            builder.setUserAuthenticationParameters(
                0,
                KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL
            );
        }

        keyGenerator.init(builder.build());
        return keyGenerator.generateKey();
    }

    private static boolean markSettled(AtomicBoolean settled) {
        return !settled.compareAndSet(false, true);
    }

    @PluginMethod
    public void available(PluginCall call) {
        boolean available = false;
        int code = BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE;

        try {
            if (Build.VERSION.SDK_INT >= MIN_SDK_FOR_DEVICE_CREDENTIAL && getContext() != null) {
                code = BiometricManager.from(getContext()).canAuthenticate(
                    BiometricManager.Authenticators.BIOMETRIC_STRONG
                        | BiometricManager.Authenticators.DEVICE_CREDENTIAL
                );
                available = code == BiometricManager.BIOMETRIC_SUCCESS;
            }
        } catch (Exception e) {
            // fall through with available=false
        }

        JSObject result = new JSObject();
        result.put("available", available);
        result.put("code", code);
        call.resolve(result);
    }

    @PluginMethod
    public void encryptSecret(PluginCall call) {
        String secret = call.getString("secret");

        if (secret == null || secret.isEmpty()) {
            call.reject("No secret provided");
            return;
        }

        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());

            promptUser(cipher, call, authenticatedCipher -> {
                byte[] encrypted = authenticatedCipher.doFinal(secret.getBytes(StandardCharsets.UTF_8));
                JSObject result = new JSObject();
                result.put("ciphertext", Base64.encodeToString(encrypted, Base64.NO_WRAP));
                result.put("iv", Base64.encodeToString(authenticatedCipher.getIV(), Base64.NO_WRAP));
                call.resolve(result);
            });
        } catch (Exception e) {
            call.reject("Failed to prepare encryption: " + e.getMessage());
        }
    }

    @PluginMethod
    public void decryptSecret(PluginCall call) {
        String ciphertext = call.getString("ciphertext");
        String iv = call.getString("iv");

        if (ciphertext == null || ciphertext.isEmpty() || iv == null || iv.isEmpty()) {
            call.reject("No ciphertext or iv provided");
            return;
        }

        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(
                Cipher.DECRYPT_MODE,
                getOrCreateKey(),
                new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP))
            );

            promptUser(cipher, call, authenticatedCipher -> {
                byte[] decrypted = authenticatedCipher.doFinal(Base64.decode(ciphertext, Base64.NO_WRAP));
                JSObject result = new JSObject();
                result.put("secret", new String(decrypted, StandardCharsets.UTF_8));
                call.resolve(result);
            });
        } catch (Exception e) {
            call.reject("Failed to prepare decryption: " + e.getMessage());
        }
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        FragmentActivity activity = getActivity();

        if (activity == null) {
            call.reject("Activity not available");
            return;
        }

        if (Build.VERSION.SDK_INT < MIN_SDK_FOR_DEVICE_CREDENTIAL) {
            call.reject("Device lock not supported on this Android version");
            return;
        }

        int code = BiometricManager.from(getContext()).canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_STRONG
                | BiometricManager.Authenticators.DEVICE_CREDENTIAL
        );
        if (code != BiometricManager.BIOMETRIC_SUCCESS) {
            call.reject("Device lock not available");
            return;
        }

        String title = call.getString("title", "Confirm identity");
        String subtitle = call.getString("subtitle", "Use fingerprint or screen lock");

        AtomicBoolean settled = new AtomicBoolean(false);
        activity.runOnUiThread(() -> {

            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(activity),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationError(int errorCode, CharSequence errString) {
                        super.onAuthenticationError(errorCode, errString);
                        if (!markSettled(settled)) {
                            call.reject(errString.toString());
                        }
                    }

                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        super.onAuthenticationSucceeded(result);
                        if (!markSettled(settled)) {
                            JSObject res = new JSObject();
                            res.put("authenticated", true);
                            call.resolve(res);
                        }
                    }

                    @Override
                    public void onAuthenticationFailed() {
                        super.onAuthenticationFailed();
                    }
                }
            );

            BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setAllowedAuthenticators(
                    BiometricManager.Authenticators.BIOMETRIC_STRONG
                        | BiometricManager.Authenticators.DEVICE_CREDENTIAL
                )
                .build();

            prompt.authenticate(promptInfo);
        });
    }

    @PluginMethod
    public void deleteKey(PluginCall call) {
        try {
            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);

            if (keyStore.containsAlias(KEY_ALIAS)) {
                keyStore.deleteEntry(KEY_ALIAS);
            }

            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to delete key: " + e.getMessage());
        }
    }

    private interface CipherCallback {
        void onCipherReady(Cipher cipher) throws Exception;
    }

    private void promptUser(Cipher cipher, PluginCall call, CipherCallback callback) {
        FragmentActivity activity = getActivity();

        if (activity == null) {
            call.reject("Activity not available");
            return;
        }

        AtomicBoolean settled = new AtomicBoolean(false);

        BiometricPrompt prompt = new BiometricPrompt(
            activity,
            ContextCompat.getMainExecutor(activity),
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationError(int errorCode, CharSequence errString) {
                    super.onAuthenticationError(errorCode, errString);

                    if (!markSettled(settled)) {
                        call.reject(errString.toString());
                    }
                }

                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    super.onAuthenticationSucceeded(result);

                    if (markSettled(settled)) {
                        return;
                    }

                    try {
                        Cipher authenticatedCipher = result.getCryptoObject() != null
                            ? result.getCryptoObject().getCipher()
                            : cipher;
                        callback.onCipherReady(authenticatedCipher);
                    } catch (Exception e) {
                        call.reject("Authentication succeeded but cipher operation failed: " + e.getMessage());
                    }
                }

                @Override
                public void onAuthenticationFailed() {
                    // Single attempt failed; the prompt stays open, so do not settle the call.
                    super.onAuthenticationFailed();
                }
            }
        );

        BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("Unlock TakaGelo")
            .setSubtitle("Use fingerprint, face, or your screen lock")
            .setAllowedAuthenticators(
                BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL
            )
            .build();

        activity.runOnUiThread(() -> prompt.authenticate(
            promptInfo,
            new BiometricPrompt.CryptoObject(cipher)
        ));
    }
}
