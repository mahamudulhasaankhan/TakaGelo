package com.takagelo.personal.plugins;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static AppUpdatePlugin instance;

    public AppUpdatePlugin() {
        instance = this;
    }

    @PluginMethod
    public void downloadAPK(PluginCall call) {
        String url = call.getString("url");
        String fileName = call.getString("fileName", "TakaGelo.apk");

        if (url == null || url.isEmpty()) {
            call.reject("No download URL provided");
            return;
        }

        Context context = getContext();
        if (context == null) {
            call.reject("Context not available");
            return;
        }

        try {
            File outputDir = context.getExternalFilesDir(null);
            if (outputDir == null) {
                outputDir = context.getFilesDir();
            }
            File outputFile = new File(outputDir, fileName);
            // Delete any stale APK so DownloadManager does not rename the new file to TakaGelo-1.apk
            if (outputFile.exists()) {
                outputFile.delete();
            }
            Uri apkUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                outputFile
            );

            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("TakaGelo Update");
            request.setDescription("Downloading APK...");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalFilesDir(context, null, fileName);
            request.allowScanningByMediaScanner();
            request.setMimeType("application/vnd.android.package-archive");

            DownloadManager downloadManager = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
            if (downloadManager == null) {
                call.reject("DownloadManager not available");
                return;
            }

            long downloadId = downloadManager.enqueue(request);

            // Store call for completion callback via BroadcastReceiver
            DownloadCompletionReceiver.setPendingCall(call, downloadId, outputFile.getAbsolutePath());

            // Register receiver for download completion
            IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.registerReceiver(DownloadCompletionReceiver.getReceiver(), filter, Context.RECEIVER_EXPORTED);
            } else {
                context.registerReceiver(DownloadCompletionReceiver.getReceiver(), filter);
            }

            // Resolve immediately with downloadId; completion will be signaled to JS via plugin call save
            call.resolve(new JSObject() {{
                put("downloadId", downloadId);
                put("filePath", outputFile.getAbsolutePath());
                put("uri", apkUri.toString());
                put("status", "downloading");
            }});
        } catch (Exception e) {
            call.reject("Failed to start download: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getDownloadProgress(PluginCall call) {
        int downloadId = call.getInt("downloadId", -1);

        if (downloadId < 0) {
            call.reject("No download ID provided");
            return;
        }

        Context context = getContext();
        if (context == null) {
            call.reject("Context not available");
            return;
        }

        DownloadManager downloadManager = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
        if (downloadManager == null) {
            call.reject("DownloadManager not available");
            return;
        }

        DownloadManager.Query query = new DownloadManager.Query();
        query.setFilterById(downloadId);
        Cursor cursor = downloadManager.query(query);

        try {
            if (cursor != null && cursor.moveToFirst()) {
                int bytesDownloadedIdx = cursor.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR);
                int totalSizeIdx = cursor.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES);

                long bytesDownloaded = bytesDownloadedIdx >= 0 ? cursor.getLong(bytesDownloadedIdx) : 0;
                long totalSize = totalSizeIdx >= 0 ? cursor.getLong(totalSizeIdx) : 0;

                int percent = 0;
                if (totalSize > 0) {
                    percent = (int) ((bytesDownloaded * 100) / totalSize);
                }

                JSObject result = new JSObject();
                result.put("downloadId", downloadId);
                result.put("bytesDownloaded", bytesDownloaded);
                result.put("totalSize", totalSize);
                result.put("percent", percent);
                call.resolve(result);
            } else {
                call.reject("Download not found");
            }
        } finally {
            if (cursor != null) {
                cursor.close();
            }
        }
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

    /**
     * BroadcastReceiver to handle download completion.
     * Resolves the pending plugin call when download finishes.
     */
    public static class DownloadCompletionReceiver extends BroadcastReceiver {

        private static PluginCall pendingCall;
        private static long pendingDownloadId = -1;
        private static String pendingFilePath;

        static void setPendingCall(PluginCall call, long downloadId, String filePath) {
            pendingCall = call;
            pendingDownloadId = downloadId;
            pendingFilePath = filePath;
        }

        static BroadcastReceiver getReceiver() {
            return new DownloadCompletionReceiver();
        }

        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || pendingCall == null) {
                return;
            }

            long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
            if (id != pendingDownloadId) {
                return;
            }

            DownloadManager downloadManager = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
            if (downloadManager == null) {
                pendingCall.reject("DownloadManager not available");
                pendingCall = null;
                return;
            }

            DownloadManager.Query query = new DownloadManager.Query();
            query.setFilterById(pendingDownloadId);
            Cursor cursor = downloadManager.query(query);

            boolean success = false;
            if (cursor != null && cursor.moveToFirst()) {
                int statusIndex = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
                if (statusIndex >= 0) {
                    int status = cursor.getInt(statusIndex);
                    // DownloadManager.STATUS_SUCCESSFUL = 8
                    success = (status == 8);
                }
                cursor.close();
            }

            if (success && pendingFilePath != null) {
                pendingCall.resolve(new JSObject() {{
                    put("downloadId", pendingDownloadId);
                    put("filePath", pendingFilePath);
                    put("status", "completed");
                }});

                // Notify JS that download is complete
                if (instance != null) {
                    JSObject data = new JSObject();
                    data.put("filePath", pendingFilePath);
                    instance.notifyListeners("downloadComplete", data);
                }
            } else {
                pendingCall.reject("Download failed or incomplete");
            }

            pendingCall = null;
            pendingDownloadId = -1;
            pendingFilePath = null;

            try {
                context.unregisterReceiver(this);
            } catch (Exception e) {
                // Ignore
            }
        }
    }
}