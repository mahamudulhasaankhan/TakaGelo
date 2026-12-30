package com.takagelo.personal.plugins;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.takagelo.personal.widgets.TakaGeloWidgetProvider;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static AppUpdatePlugin instance;

    // Download state, polled from JS via getDownloadProgress.
    private final AtomicBoolean downloading = new AtomicBoolean(false);
    private volatile int downloadPercent = 0;
    private volatile boolean downloadCompleted = false;
    private volatile String downloadError = null;
    private volatile String downloadFilePath = null;
    private volatile String expectedSha256 = null;

    public AppUpdatePlugin() {
        instance = this;
    }

    @PluginMethod
    public void downloadAPK(PluginCall call) {
        String url = call.getString("url");
        String fileName = call.getString("fileName", "TakaGelo.apk");
        String sha256 = call.getString("sha256");

        if (url == null || url.isEmpty()) {
            call.reject("No download URL provided");
            return;
        }

        // Defense-in-depth: only HTTPS downloads are allowed. Native
        // HttpURLConnection is not covered by the WebView mixed-content rule.
        if (!url.startsWith("https://")) {
            call.reject("Download URL must use HTTPS");
            return;
        }

        if (sha256 != null && !sha256.isEmpty()) {
            if (!sha256.matches("^[0-9a-fA-F]{64}$")) {
                call.reject("Invalid SHA-256 checksum: must be a 64-character hex string");
                return;
            }
            expectedSha256 = sha256.toLowerCase();
        } else {
            expectedSha256 = null;
        }

        Context context = getContext();
        if (context == null) {
            call.reject("Context not available");
            return;
        }

        // Already running: JS polls progress and listens for completion,
        // so just hand back the same download id without starting a second one.
        if (!downloading.compareAndSet(false, true)) {
            call.resolve(new JSObject() {{
                put("downloadId", 1);
                put("status", "downloading");
            }});
            return;
        }

        downloadPercent = 0;
        downloadCompleted = false;
        downloadError = null;
        downloadFilePath = null;

        Thread thread = new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                File outputDir = context.getExternalFilesDir(null);
                if (outputDir == null) {
                    outputDir = context.getFilesDir();
                }
                File outputFile = new File(outputDir, fileName);
                if (outputFile.exists()) {
                    outputFile.delete();
                }
                downloadFilePath = outputFile.getAbsolutePath();

                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(30000);
                connection.setReadTimeout(60000);
                connection.setRequestMethod("GET");
                connection.setRequestProperty("User-Agent", "TakaGelo-Updater");

                int responseCode = connection.getResponseCode();
                if (responseCode < 200 || responseCode >= 300) {
                    throw new IllegalStateException("HTTP " + responseCode);
                }

                long total = connection.getContentLengthLong();
                long downloaded = 0;

                try (InputStream input = connection.getInputStream();
                     FileOutputStream output = new FileOutputStream(outputFile)) {
                    byte[] buffer = new byte[8192];
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        output.write(buffer, 0, read);
                        downloaded += read;
                        if (total > 0) {
                            downloadPercent = (int) (downloaded * 100 / total);
                        }
                    }
                }

                // Verify SHA-256 checksum before signalling completion so a
                // tampered or truncated file is never installed or marked complete.
                if (expectedSha256 != null) {
                    try {
                        String actual = computeSha256(outputFile);
                        if (!actual.equals(expectedSha256)) {
                            throw new IllegalStateException(
                                "SHA-256 checksum mismatch: expected " + expectedSha256 + ", got " + actual
                            );
                        }
                    } catch (NoSuchAlgorithmException e) {
                        throw new IllegalStateException("SHA-256 algorithm unavailable", e);
                    }
                }

                downloadPercent = 100;
                downloadCompleted = true;

                String completedPath = downloadFilePath;
                new Handler(Looper.getMainLooper()).post(() -> notifyListeners("downloadComplete", new JSObject() {{
                    put("filePath", completedPath);
                }}));
            } catch (Exception e) {
                downloadError = e.getMessage() != null ? e.getMessage() : e.toString();
                String errorMessage = downloadError;
                new Handler(Looper.getMainLooper()).post(() -> notifyListeners("downloadFailed", new JSObject() {{
                    put("error", errorMessage);
                }}));
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
                downloading.set(false);
            }
        });
        thread.start();

        // Resolve immediately; JS polls getDownloadProgress and listens
        // for the downloadComplete/downloadFailed events.
        call.resolve(new JSObject() {{
            put("downloadId", 1);
            put("filePath", downloadFilePath);
            put("status", "downloading");
            put("sha256", expectedSha256);
        }});
    }

    /**
     * Computes the SHA-256 hex digest of a file.
     *
     * @throws NoSuchAlgorithmException if SHA-256 is not available on the device.
     */
    private static String computeSha256(File file) throws NoSuchAlgorithmException {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = fis.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
        } catch (java.io.IOException e) {
            throw new RuntimeException("Failed to read file for SHA-256 computation: " + e.getMessage(), e);
        }
        byte[] hashBytes = digest.digest();
        StringBuilder sb = new StringBuilder(hashBytes.length * 2);
        for (byte b : hashBytes) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    @PluginMethod
    public void requestPinHomeWidget(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve(new JSObject() {{
                put("supported", false);
                put("requested", false);
            }});
            return;
        }

        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                call.resolve(new JSObject() {{
                    put("supported", false);
                    put("requested", false);
                }});
                return;
            }

            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            boolean supported = manager.isRequestPinAppWidgetSupported();
            boolean requested = false;

            if (supported) {
                ComponentName provider = new ComponentName(context, TakaGeloWidgetProvider.class);
                requested = manager.requestPinAppWidget(provider, null, null);
            }

            boolean finalRequested = requested;
            call.resolve(new JSObject() {{
                put("supported", supported);
                put("requested", finalRequested);
            }});
        } catch (Exception e) {
            call.resolve(new JSObject() {{
                put("supported", false);
                put("requested", false);
            }});
        }
    }

    @PluginMethod
    public void refreshHomeWidget(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            TakaGeloWidgetProvider.refreshAll(context);
        }
        call.resolve();
    }

    @PluginMethod
    public void getDownloadProgress(PluginCall call) {
        JSObject result = new JSObject();
        result.put("percent", downloadPercent);
        if (downloading.get()) {
            result.put("status", "downloading");
        } else if (downloadError != null) {
            result.put("status", "failed");
            result.put("error", downloadError);
        } else if (downloadCompleted) {
            result.put("status", "completed");
        } else {
            result.put("status", "idle");
        }
        if (downloadFilePath != null) {
            result.put("filePath", downloadFilePath);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void installAPK(PluginCall call) {
        String filePath = call.getString("filePath");

        if (filePath == null || filePath.isEmpty()) {
            call.reject("No file path provided");
            return;
        }

        Context context = getContext();
        if (context == null) {
            call.reject("Context not available");
            return;
        }

        try {
            File apkFile = new File(filePath);
            if (!apkFile.exists() && !apkFile.isAbsolute()) {
                File outputDir = context.getExternalFilesDir(null);
                if (outputDir == null) {
                    outputDir = context.getFilesDir();
                }
                apkFile = new File(outputDir, filePath);
            }
            if (!apkFile.exists()) {
                call.reject("APK file not found: " + apkFile.getAbsolutePath());
                return;
            }

            // Verify the downloaded archive is actually an update for THIS
            // package, so a swapped file cannot be silently installed via
            // this plugin (Android additionally enforces same-signer).
            PackageManager pm = context.getPackageManager();
            String expectedPackage = context.getPackageName();
            String apkPackage = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), 0).packageName;
            if (!expectedPackage.equals(apkPackage)) {
                call.reject("Downloaded APK package mismatch: expected " + expectedPackage + ", got " + apkPackage);
                return;
            }

            // Defense-in-depth: verify SHA-256 before installing so a tampered
            // file cannot be installed even if it passed the download check.
            if (expectedSha256 != null) {
                try {
                    String actual = computeSha256(apkFile);
                    if (!actual.equals(expectedSha256)) {
                        call.reject("APK SHA-256 checksum mismatch during install: expected " + expectedSha256 + ", got " + actual);
                        return;
                    }
                } catch (NoSuchAlgorithmException e) {
                    call.reject("SHA-256 algorithm unavailable: " + e.getMessage());
                    return;
                }
            }

            Uri apkUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                apkFile
            );

            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            intent.setFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

            context.startActivity(intent);

            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to install APK: " + e.getMessage());
        }
    }

    @PluginMethod
    public void deleteDownloadedAPK(PluginCall call) {
        String fileName = call.getString("fileName", "TakaGelo.apk");

        Context context = getContext();
        if (context == null) {
            call.resolve(new JSObject() {{
                put("deleted", false);
            }});
            return;
        }

        File outputDir = context.getExternalFilesDir(null);
        if (outputDir == null) {
            outputDir = context.getFilesDir();
        }

        File outputFile = new File(outputDir, fileName);
        boolean deleted = !outputFile.exists() || outputFile.delete();

        call.resolve(new JSObject() {{
            put("deleted", deleted);
        }});
    }

    @PluginMethod
    public void checkInstallPermission(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context not available");
            return;
        }

        boolean canInstall = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            PackageManager pm = context.getPackageManager();
            canInstall = pm.canRequestPackageInstalls();
        }

        JSObject result = new JSObject();
        result.put("canInstall", canInstall);
        call.resolve(result);
    }

    @PluginMethod
    public void openUnknownSourcesSettings(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context not available");
            return;
        }

        try {
            Intent intent = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            intent.setData(Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to open settings: " + e.getMessage());
        }
    }
}
