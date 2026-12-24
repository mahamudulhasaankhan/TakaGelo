import { ref, computed } from 'vue';
import { defineStore } from 'pinia';
import { Capacitor } from '@capacitor/core';

import {
    checkForUpdateCached,
    downloadAPK,
    installAPK,
    checkInstallPermission,
    openInstallPermissionSettings,
    getAppUpdateSnooze,
    isAppUpdateSnoozed,
    snoozeAppUpdate,
    deleteDownloadedAPK,
    type UpdateInfo
} from '@/lib/appUpdate.ts';
import { useSettingsStore } from '@/stores/setting.ts';
import logger from '@/lib/logger.ts';

const APP_UPDATE_DOWNLOADED_KEY: string = 'ebk_app_update_downloaded';

interface DownloadedAppUpdate {
    version: string;
    filePath: string;
}

function loadDownloadedAppUpdate(): DownloadedAppUpdate | null {
    try {
        const raw = localStorage.getItem(APP_UPDATE_DOWNLOADED_KEY);
        if (!raw) {
            return null;
        }

        const parsed = JSON.parse(raw) as DownloadedAppUpdate;
        return parsed && typeof parsed.version === 'string' && typeof parsed.filePath === 'string' ? parsed : null;
    } catch {
        return null;
    }
}

export const useAppUpdateStore = defineStore('appUpdate', () => {
    const settingsStore = useSettingsStore();

    const updateInfo = ref<UpdateInfo | null>(null);
    const checking = ref<boolean>(false);
    const downloading = ref<boolean>(false);
    const downloadProgress = ref<number>(0);
    const downloadError = ref<string | null>(null);
    const snoozedVersion = ref<string>(getAppUpdateSnooze()?.version || '');
    const downloaded = ref<DownloadedAppUpdate | null>(loadDownloadedAppUpdate());

    const hasUpdate = computed<boolean>(() => !!updateInfo.value?.available);
    const latestVersion = computed<string>(() => updateInfo.value?.latestVersion || '');
    const isSnoozed = computed<boolean>(() => !!latestVersion.value && snoozedVersion.value === latestVersion.value && isAppUpdateSnoozed(latestVersion.value));
    const showBadge = computed<boolean>(() => hasUpdate.value && !isSnoozed.value);
    const isDownloaded = computed<boolean>(() => hasUpdate.value && !!downloaded.value && downloaded.value.version === latestVersion.value && latestVersion.value.length > 0);

    function clearDownloaded(deleteFile: boolean = false): void {
        downloaded.value = null;

        try {
            localStorage.removeItem(APP_UPDATE_DOWNLOADED_KEY);
        } catch {
            // storage unavailable
        }

        if (deleteFile) {
            void deleteDownloadedAPK();
        }
    }

    function setUpdateInfo(info: UpdateInfo): void {
        updateInfo.value = info;

        // A downloaded APK for a version that is no longer newer than the
        // installed app was already installed; forget it (record and file)
        // so the UI does not keep offering to install the current version
        // again and the APK does not linger in storage.
        if (!info.available && downloaded.value) {
            clearDownloaded(true);
        }
    }

    function markDownloaded(version: string, filePath: string): void {
        downloaded.value = { version: version, filePath: filePath };

        try {
            localStorage.setItem(APP_UPDATE_DOWNLOADED_KEY, JSON.stringify(downloaded.value));
        } catch {
            // storage unavailable
        }
    }

    function snoozeCurrentUpdate(): void {
        if (!latestVersion.value) {
            return;
        }

        snoozeAppUpdate(latestVersion.value);
        snoozedVersion.value = latestVersion.value;
    }

    async function downloadUpdate(): Promise<boolean> {
        const info = updateInfo.value;

        if (!info?.available || !info.downloadUrl || downloading.value) {
            return false;
        }

        downloading.value = true;
        downloadProgress.value = 0;
        downloadError.value = null;

        try {
            const result = await downloadAPK(info.downloadUrl, (percent) => {
                downloadProgress.value = percent;
            });
            markDownloaded(info.latestVersion, result.path);
            return true;
        } catch (error) {
            downloadError.value = error instanceof Error ? error.message : String(error);
            logger.warn('app update download failed', error);
            return false;
        } finally {
            downloading.value = false;
        }
    }

    /**
     * Launch the Android installer for the downloaded APK.
     * Returns false when the unknown-apps permission is missing (settings opened).
     */
    async function installDownloaded(): Promise<boolean> {
        if (!downloaded.value) {
            return false;
        }

        const canInstall = await checkInstallPermission();

        if (!canInstall) {
            await openInstallPermissionSettings();
            return false;
        }

        await installAPK(downloaded.value.filePath);
        // Keep the record and file until the next launch proves the new
        // version is installed (setUpdateInfo then clears both); deleting
        // here could race the system installer still reading the APK, and
        // a cancelled install should stay retryable.
        return true;
    }

    async function checkOnStartup(): Promise<UpdateInfo | null> {
        if (!Capacitor.isNativePlatform() || checking.value) {
            return updateInfo.value;
        }

        checking.value = true;

        try {
            const info = await checkForUpdateCached();
            setUpdateInfo(info);

            // Auto Update on = silently download in the background; installing still needs user confirmation.
            if (info.available && settingsStore.appSettings.autoUpdateApp && info.downloadUrl && !isDownloaded.value) {
                await downloadUpdate();
            }

            return info;
        } catch (error) {
            logger.warn('startup app update check failed', error);
            return updateInfo.value;
        } finally {
            checking.value = false;
        }
    }

    return {
        // states
        updateInfo,
        checking,
        downloading,
        downloadProgress,
        downloadError,
        downloaded,
        // computed states
        hasUpdate,
        latestVersion,
        isSnoozed,
        showBadge,
        isDownloaded,
        // functions
        setUpdateInfo,
        markDownloaded,
        clearDownloaded,
        snoozeCurrentUpdate,
        downloadUpdate,
        installDownloaded,
        checkOnStartup
    };
});
