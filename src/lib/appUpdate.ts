import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

import { getClientVersionInfo } from '@/lib/version.ts';
import logger from '@/lib/logger.ts';

const GITHUB_REPO = 'mahamudulhasaankhan/TakaGelo';
const GITHUB_API_BASE = `https://api.github.com/repos/${GITHUB_REPO}`;
const APK_ASSET_NAME = 'TakaGelo.apk';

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
    downloadError: string | null;
    downloaded: boolean;
    installed: boolean;
    installError: string | null;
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
        downloadError: null,
        downloaded: false,
        installed: false,
        installError: null,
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
 * Open the direct GitHub Release APK download link in the system browser,
 * so the APK downloads to the device Downloads folder.
 */
export async function openDownloadUrl(downloadUrl: string): Promise<void> {
    if (!downloadUrl) {
        throw new Error('No download URL available');
    }

    logger.info('opening app update download link', { downloadUrl });

    if (Capacitor.isNativePlatform()) {
        try {
            const { Browser } = await import('@capacitor/browser');
            await Browser.open({ url: downloadUrl });
            return;
        } catch (error) {
            logger.warn('capacitor browser open failed, falling back to window.open', error);
        }
    }

    window.open(downloadUrl, '_system');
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
