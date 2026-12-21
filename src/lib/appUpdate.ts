import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Filesystem, FilesystemDirectory, Encoding } from '@capacitor/filesystem';

import { getClientVersionInfo } from '@/lib/version.ts';
import logger from '@/lib/logger.ts';

const GITHUB_REPO = 'mahamudulhasaankhan/TakaGelo';
const GITHUB_API_BASE = `https://api.github.com/repos/${GITHUB_REPO}`;
const APK_ASSET_NAME = 'TakaGelo.apk';
const DOWNLOAD_FILE_NAME = 'TakaGelo.apk';

export interface UpdateInfo {
    available: boolean;
    latestVersion: string;
    currentVersion: string;
    downloadUrl: string | null;
    releaseNotes: string | null;
    error: string | null;
}

export interface UpdateState {
    checking: boolean;
    updateAvailable: boolean;
    latestVersion: string;
    currentVersion: string;
    downloadUrl: string | null;
    releaseNotes: string | null;
    checkingError: string | null;
    downloading: boolean;
    downloadProgress: number;
    downloaded: boolean;
    downloadError: string | null;
    installing: boolean;
    installed: boolean;
    installError: string | null;
    canInstallUnknownApps: boolean | null;
}

/** Normalize a GitHub release tag like "android-v1.2.0" → "1.2.0". */
function normalizeVersion(tag: string): string {
    return tag
        .replace(/^android-/i, '')
        .replace(/^v/, '')
        .trim();
}

/** Compare two semantic version strings. Returns 1 if a > b, -1 if a < b, 0 if equal. */
function compareVersions(a: string, b: string): number {
    const pa = a.split('.').map(p => parseInt(p, 10) || 0);
    const pb = b.split('.').map(p => parseInt(p, 10) || 0);
    const len = Math.max(pa.length, pb.length);

    for (let i = 0; i < len; i++) {
        const xa = pa[i] || 0;
        const xb = pb[i] || 0;
        if (xa > xb) return 1;
        if (xa < xb) return -1;
    }

    return 0;
}

export function getDefaultUpdateState(): UpdateState {
    return {
        checking: false,
        updateAvailable: false,
        latestVersion: '',
        currentVersion: '',
        downloadUrl: null,
        releaseNotes: null,
        checkingError: null,
        downloading: false,
        downloadProgress: 0,
        downloaded: false,
        downloadError: null,
        installing: false,
        installed: false,
        installError: null,
        canInstallUnknownApps: null,
    };
}

/**
 * Check GitHub Releases API for a newer APK.
 * Fully offline-safe: network failures return an error info instead of throwing,
 * so the app never freezes or crashes.
 */
export async function checkForUpdate(): Promise<UpdateInfo> {
    const clientInfo = getClientVersionInfo();
    const currentVersion = normalizeVersion(clientInfo.version || '0.0.0');

    logger.info('checking for app update', { currentVersion });

    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);

        const response = await fetch(`${GITHUB_API_BASE}/releases/latest`, {
            signal: controller.signal,
            headers: { Accept: 'application/vnd.github+json' },
        });

        clearTimeout(timeout);

        if (!response.ok) {
            return {
                available: false,
                latestVersion: currentVersion,
                currentVersion,
                downloadUrl: null,
                releaseNotes: null,
                error: `GitHub API responded with status ${response.status}`,
            };
        }

        const data = await response.json();

        const rawTag: string = data.tag_name || data.name || '';
        const latestVersion = normalizeVersion(rawTag);

        const downloadUrl: string | null =
            data.assets && Array.isArray(data.assets)
                ? (data.assets as Array<{ name: string; browser_download_url: string }>).find(
                      asset => asset.name === APK_ASSET_NAME,
                  )?.browser_download_url ?? null
                : null;

        const releaseNotes: string | null = data.body || null;

        const available = latestVersion.length > 0 && compareVersions(latestVersion, currentVersion) > 0;

        logger.info('app update check completed', {
            currentVersion,
            latestVersion,
            available,
        });

        return {
            available,
            latestVersion,
            currentVersion,
            downloadUrl,
            releaseNotes,
            error: null,
        };
    } catch (error) {
        // Offline / network failure: silently skip, never crash the app.
        const message = error instanceof Error ? error.message : String(error);
        logger.info('app update check skipped (offline or network error)', { message });

        return {
            available: false,
            latestVersion: currentVersion,
            currentVersion,
            downloadUrl: null,
            releaseNotes: null,
            error: message,
        };
    }
}

/**
 * Download the update APK inside the app (no browser).
 * Reports progress via the onProgress callback.
 */
export async function downloadAPK(
    downloadUrl: string,
    onProgress?: (percent: number) => void,
): Promise<{ path: string }> {
    if (!Capacitor.isNativePlatform()) {
        throw new Error('App update download is only supported on native platforms');
    }

    logger.info('downloading app update in-app', { downloadUrl });

    const response = await fetch(downloadUrl);

    if (!response.ok || !response.body) {
        throw new Error(`failed to download update (HTTP ${response.status})`);
    }

    const contentLength = response.headers.get('content-length');
    const totalSize = contentLength ? parseInt(contentLength, 10) : 0;

    const chunks: Uint8Array[] = [];
    let receivedSize = 0;

    const reader = response.body.getReader();

    while (true) {
        const { done, value } = await reader.read();

        if (done) {
            break;
        }

        if (value) {
            chunks.push(value);
            receivedSize += value.byteLength;

            if (totalSize > 0 && onProgress) {
                const percent = Math.round((receivedSize / totalSize) * 100);
                onProgress(percent);
            }
        }
    }

    const arrayBuffer = new Uint8Array(receivedSize).buffer;
    let offset = 0;

    for (const chunk of chunks) {
        new Uint8Array(arrayBuffer).set(chunk, offset);
        offset += chunk.byteLength;
    }

    const base64Data = arrayBufferToBase64(arrayBuffer);

    await Filesystem.writeFile({
        path: DOWNLOAD_FILE_NAME,
        data: base64Data,
        directory: FilesystemDirectory.Documents,
        encoding: Encoding.UTF8,
    });

    logger.info('app update downloaded in-app', { path: DOWNLOAD_FILE_NAME });

    return {
        path: DOWNLOAD_FILE_NAME,
    };
}

/** arrayBufferToBase64 helper */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';

    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]!);
    }

    return btoa(binary);
}

/**
 * Check if the app can install unknown apps (Android O+).
 */
export async function checkInstallPermission(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) {
        return true;
    }

    try {
        const plugins: any = (Capacitor as any).Plugins;
        const appUpdatePlugin = plugins.AppUpdate;

        if (!appUpdatePlugin || !appUpdatePlugin.checkInstallPermission) {
            return true;
        }

        const result = await appUpdatePlugin.checkInstallPermission({});
        return result.canInstall === true || result.canInstall === 'true';
    } catch (error) {
        logger.warn('failed to check install permission', error);
        return true;
    }
}

/**
 * Open Android settings to allow installing unknown apps for this app.
 */
export async function openInstallPermissionSettings(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
        return;
    }

    try {
        const plugins: any = (Capacitor as any).Plugins;
        const appUpdatePlugin = plugins.AppUpdate;

        if (appUpdatePlugin && appUpdatePlugin.openUnknownSourcesSettings) {
            await appUpdatePlugin.openUnknownSourcesSettings({});
        }
    } catch (error) {
        logger.warn('failed to open install permission settings', error);
    }
}

/**
 * Launch Android Package Installer to install the downloaded APK.
 */
export async function installAPK(filePath: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
        throw new Error('App update install is only supported on native platforms');
    }

    logger.info('installing app update via native installer', { filePath });

    try {
        const plugins: any = (Capacitor as any).Plugins;
        const appUpdatePlugin = plugins.AppUpdate;

        if (!appUpdatePlugin || !appUpdatePlugin.installAPK) {
            throw new Error('AppUpdate plugin not available');
        }

        await appUpdatePlugin.installAPK({ filePath });
    } catch (error) {
        logger.error('failed to install APK via plugin', error);
        throw error;
    }
}

/** Restart the application after the update is installed. */
export async function restartApp(): Promise<void> {
    logger.info('restarting app after update install');

    if (Capacitor.isNativePlatform()) {
        await App.exitApp();
    } else {
        window.location.reload();
    }
}

export { GITHUB_REPO, APK_ASSET_NAME };
