import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

import { getClientVersionInfo } from '@/lib/version.ts';
import logger from '@/lib/logger.ts';

interface AppUpdateCapacitorPlugin {
    downloadAPK(options: { url: string; fileName: string; sha256?: string }): Promise<{ downloadId?: number }>;
    addListener(event: string, cb: (data: unknown) => void): void;
    removeListener(event: string, cb: (data: unknown) => void): void;
    getDownloadProgress(options: { downloadId: number }): Promise<{ percent?: number; status?: string; error?: string; filePath?: string }>;
    installAPK(options: { filePath: string }): Promise<void>;
    deleteDownloadedAPK?(options: { fileName?: string }): Promise<{ deleted?: boolean }>;
    checkInstallPermission(options: Record<string, never>): Promise<{ canInstall?: boolean | string }>;
    openUnknownSourcesSettings(options: Record<string, never>): Promise<void>;
}

function getAppUpdatePlugin(): AppUpdateCapacitorPlugin | null {
    const plugins = (Capacitor as unknown as { Plugins?: { AppUpdate?: AppUpdateCapacitorPlugin } }).Plugins;
    return plugins?.AppUpdate ?? null;
}

const GITHUB_REPO = 'mahamudulhasaankhan/TakaGelo';
const GITHUB_API_BASE = `https://api.github.com/repos/${GITHUB_REPO}`;
const GITHUB_RAW_PACKAGE_URL = `https://raw.githubusercontent.com/${GITHUB_REPO}/main/package.json`;
const JSDELIVR_PACKAGE_URL = `https://cdn.jsdelivr.net/gh/${GITHUB_REPO}@main/package.json`;
const GITHUB_RELEASE_DOWNLOAD_URL = (version: string): string =>
    `https://github.com/${GITHUB_REPO}/releases/download/android-v${version}/${APK_ASSET_NAME}`;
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
 * Check for a newer APK without hitting the unauthenticated GitHub REST API
 * 60 req/hr rate limit (uses raw.githubusercontent.com CDN for the latest version,
 * and falls back to the Releases API only when needed / for release notes).
 */
export async function checkForUpdate(): Promise<UpdateInfo> {
    const clientInfo = getClientVersionInfo();
    const currentVersion = normalizeVersion(clientInfo.version || '0.0.0');

    logger.info('checking for app update', { currentVersion });

    try {
        // 1. Primary: CDN-hosted package.json (no 60/hr API rate limit)
        let latestVersion = '';
        let downloadUrl: string | null = null;
        let releaseNotes: string | null = null;

        try {
            const rawController = new AbortController();
            const rawTimeout = setTimeout(() => rawController.abort(), 15000);
            const rawResponse = await fetch(`${GITHUB_RAW_PACKAGE_URL}?t=${Date.now()}`, {
                signal: rawController.signal,
                cache: 'no-store',
            });
            clearTimeout(rawTimeout);

            if (rawResponse.ok) {
                const pkg = await rawResponse.json() as { version?: string };
                if (pkg?.version) {
                    latestVersion = normalizeVersion(pkg.version);
                    downloadUrl = GITHUB_RELEASE_DOWNLOAD_URL(latestVersion);
                }
            }
        } catch (rawError) {
            logger.info('raw package.json update check failed, trying jsDelivr mirror', {
                message: rawError instanceof Error ? rawError.message : String(rawError),
            });
        }

        // 1b. Secondary CDN mirror (no 60/hr GitHub API rate limit)
        if (!latestVersion) {
            try {
                const mirrorController = new AbortController();
                const mirrorTimeout = setTimeout(() => mirrorController.abort(), 12000);
                const mirrorResponse = await fetch(`${JSDELIVR_PACKAGE_URL}?t=${Date.now()}`, {
                    signal: mirrorController.signal,
                    cache: 'no-store',
                });
                clearTimeout(mirrorTimeout);

                if (mirrorResponse.ok) {
                    const pkg = await mirrorResponse.json() as { version?: string };
                    if (pkg?.version) {
                        latestVersion = normalizeVersion(pkg.version);
                        downloadUrl = GITHUB_RELEASE_DOWNLOAD_URL(latestVersion);
                    }
                }
            } catch (mirrorError) {
                logger.info('jsDelivr package.json update check failed, falling back to GitHub API', {
                    message: mirrorError instanceof Error ? mirrorError.message : String(mirrorError),
                });
            }
        }

        const rawPackageNewer = Boolean(latestVersion && compareVersions(latestVersion, currentVersion) > 0);
        // 2. Verify against the actual published GitHub Release so we never
        // advertise a version whose APK is still building (or failed to upload)
        // and would return HTTP 404 on download.
        const needApiFallback = !latestVersion;
        const shouldVerifyRelease = rawPackageNewer;
        let releaseVerified = false;

        if (needApiFallback || shouldVerifyRelease) {
            try {
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), 10000);
                const response = await fetch(`${GITHUB_API_BASE}/releases/latest`, {
                    signal: controller.signal,
                    headers: { Accept: 'application/vnd.github+json' },
                });
                clearTimeout(timeout);

                if (!response.ok) {
                    if (needApiFallback) {
                        return {
                            available: false,
                            latestVersion: currentVersion,
                            currentVersion,
                            downloadUrl: null,
                            releaseNotes: null,
                            error: response.status === 403
                                ? 'Update server is busy (rate limit). Please try again later.'
                                : `GitHub API responded with status ${response.status}`,
                        };
                    }
                } else {
                    const data = await response.json();
                    const rawTag: string = data.tag_name || data.name || '';
                    const apiVersion = normalizeVersion(rawTag);

                    const apiDownloadUrl: string | null =
                        data.assets && Array.isArray(data.assets)
                            ? (data.assets as Array<{ name: string; browser_download_url: string }>).find(
                                  asset => asset.name === APK_ASSET_NAME,
                              )?.browser_download_url ?? null
                            : null;

                    if (apiVersion) {
                        latestVersion = apiVersion;
                        downloadUrl = apiDownloadUrl;
                        releaseVerified = true;
                    }

                    if (data.body) {
                        releaseNotes = data.body;
                    }
                }
            } catch (apiError) {
                if (needApiFallback) {
                    throw apiError;
                }
                // Release API unavailable (e.g. rate limit); fall back to HEAD check below.
            }
        }

        if (!latestVersion) {
            return {
                available: false,
                latestVersion: currentVersion,
                currentVersion,
                downloadUrl: null,
                releaseNotes: null,
                error: 'Could not determine latest version',
            };
        }

        // If the GitHub API didn't verify the release (e.g. rate limit), run a
        // best-effort HEAD check. Only suppress the prompt on an explicit HTTP 404
        // (APK not uploaded yet). Do NOT suppress on CORS/redirect errors in
        // Android WebView, since GitHub redirects release downloads to S3.
        if (shouldVerifyRelease && !releaseVerified && downloadUrl) {
            try {
                const headController = new AbortController();
                const headTimeout = setTimeout(() => headController.abort(), 8000);
                const headResponse = await fetch(downloadUrl, {
                    method: 'HEAD',
                    signal: headController.signal,
                    cache: 'no-store',
                });
                clearTimeout(headTimeout);

                if (headResponse.ok) {
                    releaseVerified = true;
                } else if (headResponse.status === 404) {
                    logger.info('release APK not available yet (404), skipping update prompt', {
                        latestVersion,
                        status: headResponse.status,
                    });
                    return {
                        available: false,
                        latestVersion: currentVersion,
                        currentVersion,
                        downloadUrl: null,
                        releaseNotes: null,
                        error: null,
                    };
                } else {
                    logger.info('release HEAD check returned non-404 status, proceeding with update', {
                        latestVersion,
                        status: headResponse.status,
                    });
                    releaseVerified = true;
                }
            } catch (headError) {
                logger.info('release HEAD check blocked (likely WebView CORS on redirect), proceeding with update', {
                    latestVersion,
                    message: headError instanceof Error ? headError.message : String(headError),
                });
                releaseVerified = true;
            }
        }

        const available = latestVersion.length > 0
            && compareVersions(latestVersion, currentVersion) > 0
            && Boolean(downloadUrl);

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
 * Uses native Android DownloadManager via Capacitor plugin.
 * Resolves only when download is 100% complete (via BroadcastReceiver).
 * Reports progress via the onProgress callback (polled every second).
 */
/** Best-effort fetch of the published `<apkUrl>.sha256` checksum sidecar. */
async function fetchExpectedSha256(downloadUrl: string): Promise<string | undefined> {
    try {
        const response = await fetch(`${downloadUrl}.sha256`, { cache: 'no-store' });
        if (!response.ok) {
            return undefined;
        }
        const token = (await response.text()).trim().split(/\s+/)[0] ?? '';
        return /^[0-9a-f]{64}$/i.test(token) ? token.toLowerCase() : undefined;
    } catch {
        return undefined;
    }
}

export async function downloadAPK(
    downloadUrl: string,
    onProgress?: (percent: number) => void,
    expectedSha256?: string,
): Promise<{ path: string }> {
    if (!Capacitor.isNativePlatform()) {
        throw new Error('App update download is only supported on native platforms');
    }

    const sha256 = expectedSha256 ?? await fetchExpectedSha256(downloadUrl);
    logger.info('downloading app update via native plugin', { downloadUrl, hasSha256: !!sha256 });

    const appUpdatePlugin = getAppUpdatePlugin();

    if (!appUpdatePlugin || !appUpdatePlugin.downloadAPK) {
        throw new Error('AppUpdate plugin not available');
    }

    return new Promise((resolve, reject) => {
        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        let pollInterval: ReturnType<typeof setInterval> | null = null;
        let downloadId: number | null = null;

        const cleanup = () => {
            if (timeoutId) clearTimeout(timeoutId);
            if (pollInterval) clearInterval(pollInterval);
            try {
                appUpdatePlugin.removeListener('downloadComplete', onComplete);
            } catch {
                // Ignore
            }
            try {
                appUpdatePlugin.removeListener('downloadFailed', onFailed);
            } catch {
                // Ignore
            }
        };

        const onComplete = (data: unknown) => {
            cleanup();
            const path = (data as { filePath?: string }).filePath || DOWNLOAD_FILE_NAME;
            resolve({ path });
        };

        const onFailed = (data: unknown) => {
            cleanup();
            const message = (data as { error?: string }).error || 'Download failed';
            reject(new Error(message));
        };

        // Listen for completion and failure events BEFORE starting download
        appUpdatePlugin.addListener('downloadComplete', onComplete);
        appUpdatePlugin.addListener('downloadFailed', onFailed);

        // Overall timeout: 5 minutes
        timeoutId = setTimeout(() => {
            cleanup();
            reject(new Error('Download timeout (5 minutes)'));
        }, 300000);

        // Poll download progress every 1 second. The poll is also the
        // fallback completion signal if the downloadComplete event is missed.
        pollInterval = setInterval(async () => {
            if (downloadId === null) return;
            try {
                const result = await appUpdatePlugin.getDownloadProgress?.({ downloadId });
                if (result?.status === 'completed') {
                    const path = result.filePath || DOWNLOAD_FILE_NAME;
                    cleanup();
                    resolve({ path });
                    return;
                }
                if (result?.status === 'failed') {
                    cleanup();
                    reject(new Error(result.error || 'Download failed'));
                    return;
                }
                if (result && typeof result.percent === 'number' && onProgress) {
                    onProgress(result.percent);
                }
            } catch {
                // Ignore polling errors
            }
        }, 1000);

        // Start the download (native plugin verifies SHA-256 when provided)
        appUpdatePlugin.downloadAPK({
            url: downloadUrl,
            fileName: DOWNLOAD_FILE_NAME,
            ...(sha256 ? { sha256 } : {})
        })
            .then((result: { downloadId?: number }) => {
                downloadId = result?.downloadId ?? null;
                // Download started (plugin resolved immediately)
                // We wait for downloadComplete event
            })
            .catch((error: unknown) => {
                cleanup();
                reject(error);
            });
    });
}

/** arrayBufferToBase64 helper - removed, no longer needed with native DownloadManager */

/**
 * Check if the app can install unknown apps (Android O+).
 */
export async function checkInstallPermission(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) {
        return true;
    }

    try {
        const appUpdatePlugin = getAppUpdatePlugin();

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
        const appUpdatePlugin = getAppUpdatePlugin();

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
        const appUpdatePlugin = getAppUpdatePlugin();

        if (!appUpdatePlugin || !appUpdatePlugin.installAPK) {
            throw new Error('AppUpdate plugin not available');
        }

        await appUpdatePlugin.installAPK({ filePath });
    } catch (error) {
        logger.error('failed to install APK via plugin', error);
        throw error;
    }
}

/**
 * Delete the previously downloaded update APK from the app's files folder.
 * Only call this once the downloaded version is no longer needed (for example
 * after the update has been installed and the app relaunched), never right
 * after launching the installer, which still needs to read the file.
 */
export async function deleteDownloadedAPK(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
        return;
    }

    try {
        const appUpdatePlugin = getAppUpdatePlugin();

        if (appUpdatePlugin?.deleteDownloadedAPK) {
            await appUpdatePlugin.deleteDownloadedAPK({ fileName: DOWNLOAD_FILE_NAME });
        }
    } catch (error) {
        logger.warn('failed to delete downloaded app update APK', error);
    }
}

export const APP_UPDATE_CHECK_INTERVAL_MS: number = 30 * 60 * 1000;
export const APP_UPDATE_SNOOZE_MS: number = 3 * 24 * 60 * 60 * 1000;

const APP_UPDATE_CHECK_CACHE_KEY: string = 'ebk_app_update_check';
const APP_UPDATE_SNOOZE_KEY: string = 'ebk_app_update_snooze';

export interface CachedAppUpdateCheck {
    checkedAt: number;
    latestVersion: string;
    downloadUrl: string | null;
    releaseNotes: string | null;
}

export interface AppUpdateSnooze {
    version: string;
    snoozedUntil: number;
}

export function getCurrentAppVersion(): string {
    return normalizeVersion(getClientVersionInfo().version || '0.0.0');
}

function getCachedAppUpdateCheck(): CachedAppUpdateCheck | null {
    try {
        const raw = localStorage.getItem(APP_UPDATE_CHECK_CACHE_KEY);
        if (!raw) {
            return null;
        }

        const parsed = JSON.parse(raw) as CachedAppUpdateCheck;
        return parsed && typeof parsed.checkedAt === 'number' && typeof parsed.latestVersion === 'string' ? parsed : null;
    } catch {
        return null;
    }
}

export function getAppUpdateSnooze(): AppUpdateSnooze | null {
    try {
        const raw = localStorage.getItem(APP_UPDATE_SNOOZE_KEY);
        if (!raw) {
            return null;
        }

        const parsed = JSON.parse(raw) as AppUpdateSnooze;
        return parsed && typeof parsed.version === 'string' && typeof parsed.snoozedUntil === 'number' ? parsed : null;
    } catch {
        return null;
    }
}

export function isAppUpdateSnoozed(version: string): boolean {
    const snooze = getAppUpdateSnooze();
    return !!snooze && snooze.version === version && Date.now() < snooze.snoozedUntil;
}

export function snoozeAppUpdate(version: string): void {
    try {
        const snooze: AppUpdateSnooze = { version: version, snoozedUntil: Date.now() + APP_UPDATE_SNOOZE_MS };
        localStorage.setItem(APP_UPDATE_SNOOZE_KEY, JSON.stringify(snooze));
    } catch {
        // storage unavailable
    }
}

/**
 * Check for an update, reusing the cached result when the last successful
 * check is younger than APP_UPDATE_CHECK_INTERVAL_MS (30 minutes).
 */
export async function checkForUpdateCached(force: boolean = false): Promise<UpdateInfo> {
    const cached = getCachedAppUpdateCheck();

    if (!force && cached && Date.now() - cached.checkedAt < APP_UPDATE_CHECK_INTERVAL_MS) {
        const currentVersion = getCurrentAppVersion();
        return {
            available: cached.latestVersion.length > 0 && compareVersions(cached.latestVersion, currentVersion) > 0,
            latestVersion: cached.latestVersion,
            currentVersion: currentVersion,
            downloadUrl: cached.downloadUrl,
            releaseNotes: cached.releaseNotes,
            error: null
        };
    }

    const info = await checkForUpdate();

    // Cache only settled results (skip caching when a newer release APK is not yet ready
    // so the very next app open sees the update as soon as CI finishes).
    const isLikelyStillBuilding = !info.available && !info.error && !info.downloadUrl && info.latestVersion === info.currentVersion;
    if (!info.error && !isLikelyStillBuilding) {
        try {
            const cacheEntry: CachedAppUpdateCheck = {
                checkedAt: Date.now(),
                latestVersion: info.latestVersion,
                downloadUrl: info.downloadUrl,
                releaseNotes: info.releaseNotes
            };
            localStorage.setItem(APP_UPDATE_CHECK_CACHE_KEY, JSON.stringify(cacheEntry));
        } catch {
            // storage unavailable
        }
    }

    return info;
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
