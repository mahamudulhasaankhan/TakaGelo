// Google Drive backup & sync for the local store.
//
// Uses the `drive.file` scope so TakaGelo creates a visible folder
// (`TakaGelo Backup`) in the signed-in user's Google Drive and keeps ONE
// single backup file (`takagelo-backup.json`) inside it.
// Sync = download (if any) -> per-record merge -> update the same file.
// Passphrase encryption is optional (used when provided; plain JSON by default
// for effortless one-tap backups like standard mobile apps).

import { Capacitor } from '@capacitor/core';

import { decryptJson, encryptJson } from './crypto.ts';
import type { LocalSnapshot, LocalStore } from './store.ts';
import { secureSecrets } from './secureSecrets.ts';

export const DRIVE_BACKUP_FOLDER_NAME = 'TakaGelo Backup';
export const DRIVE_SYNC_FILE_NAME = 'takagelo-backup.json';
export const GOOGLE_CLIENT_ID_STORAGE_KEY = 'takagelo_google_client_id';
export const DRIVE_CONNECTED_EMAIL_KEY = 'takagelo_drive_email';
export const DRIVE_AUTO_BACKUP_KEY = 'takagelo_drive_auto_backup';
export const DRIVE_PASSPHRASE_STORAGE_KEY = 'takagelo_drive_passphrase';
export const DRIVE_ACCESS_TOKEN_KEY = 'takagelo_drive_access_token';
export const DRIVE_ACCESS_TOKEN_EXPIRY_KEY = 'takagelo_drive_access_token_expiry';
export const DRIVE_REFRESH_TOKEN_KEY = 'takagelo_drive_refresh_token';
export const DRIVE_SYNC_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const GOOGLE_PROFILE_SCOPE = 'https://www.googleapis.com/auth/userinfo.email';
export const DAILY_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_GOOGLE_CLIENT_ID: string =
    (typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env['VITE_GOOGLE_CLIENT_ID'] === 'string')
        ? import.meta.env['VITE_GOOGLE_CLIENT_ID'].trim()
        : '';

export function getGoogleClientId(): string {
    try {
        const override = localStorage.getItem(GOOGLE_CLIENT_ID_STORAGE_KEY);
        if (override && override.trim()) {
            return override.trim();
        }
    } catch {
        // storage unavailable
    }

    return DEFAULT_GOOGLE_CLIENT_ID;
}

export interface DriveConnectionState {
    readonly email: string;
    readonly autoBackupEnabled: boolean;
    readonly accessToken: string;
    readonly tokenValid: boolean;
}

export async function getDriveConnectionState(): Promise<DriveConnectionState> {
    try {
        const email = (await secureSecrets.get(DRIVE_CONNECTED_EMAIL_KEY)) ?? '';
        const autoBackupRaw = await secureSecrets.get(DRIVE_AUTO_BACKUP_KEY);
        const autoBackupEnabled = autoBackupRaw === null ? true : autoBackupRaw === '1';
        const accessToken = (await secureSecrets.get(DRIVE_ACCESS_TOKEN_KEY)) ?? '';
        const expiryRaw = await secureSecrets.get(DRIVE_ACCESS_TOKEN_EXPIRY_KEY);
        const expiry = expiryRaw === null ? 0 : Number(expiryRaw);
        const tokenValid = Boolean(accessToken) && expiry > Date.now() + 60_000;

        return { email, autoBackupEnabled, accessToken, tokenValid };
    } catch {
        return { email: '', autoBackupEnabled: true, accessToken: '', tokenValid: false };
    }
}

export async function getDrivePassphrase(): Promise<string> {
    try {
        const value = await secureSecrets.get(DRIVE_PASSPHRASE_STORAGE_KEY);
        if (value !== null && value !== '') {
            return value;
        }
        const legacy = localStorage.getItem(DRIVE_PASSPHRASE_STORAGE_KEY);
        if (legacy !== null && legacy !== '') {
            // Migrate a legacy plaintext value into secure storage.
            await secureSecrets.set(DRIVE_PASSPHRASE_STORAGE_KEY, legacy);
            localStorage.removeItem(DRIVE_PASSPHRASE_STORAGE_KEY);
        }
        return legacy ?? '';
    } catch {
        return '';
    }
}

/** Returns `true` when a backup passphrase is configured in secure storage. */
export async function hasDrivePassphrase(): Promise<boolean> {
    const passphrase = await getDrivePassphrase();
    return passphrase !== '' && passphrase !== null;
}

export async function getDriveRefreshToken(): Promise<string> {
    try {
        return (await secureSecrets.get(DRIVE_REFRESH_TOKEN_KEY)) ?? '';
    } catch {
        return '';
    }
}

export async function saveDriveRefreshToken(refreshToken: string): Promise<void> {
    if (refreshToken) {
        await secureSecrets.set(DRIVE_REFRESH_TOKEN_KEY, refreshToken);
    } else {
        await secureSecrets.remove(DRIVE_REFRESH_TOKEN_KEY);
    }
}

export async function setDrivePassphrase(passphrase: string): Promise<void> {
    if (passphrase) {
        await secureSecrets.set(DRIVE_PASSPHRASE_STORAGE_KEY, passphrase);
    } else {
        await secureSecrets.remove(DRIVE_PASSPHRASE_STORAGE_KEY);
    }
}

export async function setDriveAutoBackupEnabled(enabled: boolean): Promise<void> {
    try {
        await secureSecrets.set(DRIVE_AUTO_BACKUP_KEY, enabled ? '1' : '0');
    } catch {
        // ignore storage errors
    }
}

export async function saveDriveSession(
    accessToken: string,
    email: string,
    expiresInSeconds: number = 3500,
    refreshToken?: string
): Promise<void> {
    await secureSecrets.set(DRIVE_ACCESS_TOKEN_KEY, accessToken);
    await secureSecrets.set(DRIVE_ACCESS_TOKEN_EXPIRY_KEY, String(Date.now() + expiresInSeconds * 1000));
    if (refreshToken) {
        await secureSecrets.set(DRIVE_REFRESH_TOKEN_KEY, refreshToken);
    }
    if (email) {
        await secureSecrets.set(DRIVE_CONNECTED_EMAIL_KEY, email);
    }
    if (localStorage.getItem(DRIVE_AUTO_BACKUP_KEY) === null) {
        await secureSecrets.set(DRIVE_AUTO_BACKUP_KEY, '1');
    }
}

export async function disconnectGoogleDrive(): Promise<void> {
    const keys = [
        DRIVE_CONNECTED_EMAIL_KEY,
        DRIVE_ACCESS_TOKEN_KEY,
        DRIVE_ACCESS_TOKEN_EXPIRY_KEY,
        DRIVE_REFRESH_TOKEN_KEY,
        DRIVE_PASSPHRASE_STORAGE_KEY
    ];

    for (const key of keys) {
        try {
            await secureSecrets.remove(key);
        } catch {
            // ignore storage errors
        }

        try {
            localStorage.removeItem(key);
        } catch {
            // ignore storage errors
        }
    }
}

export function shouldRunDailyBackup(lastSyncAt: number | undefined, now: number = Date.now()): boolean {
    if (!lastSyncAt) {
        return true;
    }

    return now - lastSyncAt >= DAILY_BACKUP_INTERVAL_MS;
}

declare global {
    interface Window {
        google?: {
            accounts: {
                oauth2: {
                    initTokenClient: (config: {
                        client_id: string;
                        scope: string;
                        callback: (response: { access_token?: string; expires_in?: number; error?: string }) => void;
                        error_callback?: (error: { type?: string }) => void;
                    }) => { requestAccessToken: (overrideConfig?: { prompt?: string }) => void };
                };
            };
        };
    }
}

let googleScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
    if (window.google?.accounts?.oauth2) {
        return Promise.resolve();
    }

    if (googleScriptPromise === null) {
        googleScriptPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Failed to load Google Identity Services'));
            document.head.appendChild(script);
        });
    }

    return googleScriptPromise;
}

export async function fetchGoogleUserEmail(accessToken: string): Promise<string> {
    try {
        const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: {
                Authorization: `Bearer ${accessToken}`
            }
        });

        if (!response.ok) {
            return '';
        }

        const data = await response.json() as { email?: string };
        return data.email ?? '';
    } catch {
        return '';
    }
}

export interface GoogleDriveAuthResult {
    readonly accessToken: string;
    readonly expiresIn: number;
    readonly refreshToken?: string;
}

/**
 * Ask Google for a Drive `drive.file` access token + user email.
 * On native Android this uses Credential Manager via the social-login
 * plugin; on web it uses Google Identity Services.
 */
export async function requestGoogleDriveAccessToken(clientId: string = getGoogleClientId()): Promise<string> {
    const result = await requestGoogleDriveAuth(clientId);
    return result.accessToken;
}

export async function requestGoogleDriveAuth(clientId: string = getGoogleClientId(), prompt?: string): Promise<GoogleDriveAuthResult> {
    if (!clientId) {
        throw new Error('Google Drive backup is not configured yet (missing VITE_GOOGLE_CLIENT_ID in .env)');
    }

    if (Capacitor.isNativePlatform()) {
        const { SocialLogin } = await import('@capgo/capacitor-social-login');
        await SocialLogin.initialize({
            google: {
                webClientId: clientId
            }
        });
        const response = await SocialLogin.login({
            provider: 'google',
            options: {
                scopes: [DRIVE_SYNC_SCOPE, GOOGLE_PROFILE_SCOPE]
            }
        });

        if (response.provider !== 'google' || response.result.responseType !== 'online' || !response.result.accessToken?.token) {
            throw new Error('Google sign-in did not return a Drive access token. Make sure the Android OAuth client (package + SHA-1) exists in Google Cloud Console.');
        }

        return {
            accessToken: response.result.accessToken.token,
            expiresIn: 3500
        };
    }

    await loadGoogleIdentityScript();

    return new Promise((resolve, reject) => {
        const client = window.google?.accounts.oauth2.initTokenClient({
            client_id: clientId,
            scope: `${DRIVE_SYNC_SCOPE} ${GOOGLE_PROFILE_SCOPE}`,
            callback: (response) => {
                if (response.access_token) {
                    resolve({
                        accessToken: response.access_token,
                        expiresIn: response.expires_in ?? 3500
                    });
                } else {
                    reject(new Error(response.error ?? 'Google sign-in was cancelled'));
                }
            },
            error_callback: (error) => reject(new Error(error.type ?? 'Google sign-in failed'))
        });

        if (!client) {
            reject(new Error('Google Identity Services is not available'));
            return;
        }

        client.requestAccessToken(prompt ? { prompt } : undefined);
    });
}

export interface DriveSyncFileInfo {
    readonly id: string;
    readonly modifiedTime?: string;
    readonly size?: number;
}

export interface DriveSyncFileClient {
    findSyncFile(): Promise<DriveSyncFileInfo | null>;
    downloadFile(fileId: string): Promise<string>;
    uploadSyncFile(existingFileId: string | null, content: string): Promise<void>;
}

export interface DriveBackupInfo {
    readonly exists: boolean;
    readonly modifiedAt?: number;
    readonly sizeBytes?: number;
}

function isEncryptedDrivePayload(raw: string): boolean {
    try {
        const parsed = JSON.parse(raw) as { format?: unknown };
        return !!parsed && parsed.format === 'takagelo-drive-sync';
    } catch {
        return false;
    }
}

async function parseRemoteSnapshot(raw: string, passphrase?: string): Promise<LocalSnapshot> {
    if (isEncryptedDrivePayload(raw)) {
        if (!passphrase) {
            throw new Error('This Google Drive backup is encrypted. Enter your backup passphrase in Google Drive Sync settings, then try again.');
        }

        try {
            return await decryptJson<LocalSnapshot>(raw, passphrase);
        } catch {
            throw new Error('Could not decrypt the Google Drive backup. Check your backup passphrase and try again.');
        }
    }

    return JSON.parse(raw) as LocalSnapshot;
}

function backupInfoFromFile(file: DriveSyncFileInfo | null): DriveBackupInfo {
    if (!file) {
        return { exists: false };
    }

    const modifiedAt = file.modifiedTime ? Date.parse(file.modifiedTime) : undefined;

    return {
        exists: true,
        modifiedAt: modifiedAt !== undefined && !Number.isNaN(modifiedAt) ? modifiedAt : undefined,
        sizeBytes: file.size
    };
}

export class DriveRestClient implements DriveSyncFileClient {
    private readonly accessToken: string;
    private folderId: string | null = null;

    public constructor(accessToken: string) {
        this.accessToken = accessToken;
    }

    private async authorizedFetch(url: string, init: RequestInit = {}): Promise<Response> {
        const response = await fetch(url, {
            ...init,
            headers: {
                Authorization: `Bearer ${this.accessToken}`,
                ...(init.headers ?? {})
            }
        });

        if (!response.ok) {
            throw new Error(`Google Drive request failed (${response.status}): ${await response.text()}`);
        }

        return response;
    }

    private async findOrCreateBackupFolder(): Promise<string> {
        if (this.folderId !== null) {
            return this.folderId;
        }

        const query = encodeURIComponent(
            `mimeType = 'application/vnd.google-apps.folder' and name = '${DRIVE_BACKUP_FOLDER_NAME}' and trashed = false`
        );
        const searchResponse = await this.authorizedFetch(
            `https://www.googleapis.com/drive/v3/files?spaces=drive&q=${query}&fields=files(id,name)`
        );
        const searchData = await searchResponse.json() as { files?: { id: string }[] };
        const existing = searchData.files?.[0];

        if (existing) {
            this.folderId = existing.id;
            return existing.id;
        }

        const createResponse = await this.authorizedFetch(
            'https://www.googleapis.com/drive/v3/files?fields=id',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json; charset=UTF-8'
                },
                body: JSON.stringify({
                    name: DRIVE_BACKUP_FOLDER_NAME,
                    mimeType: 'application/vnd.google-apps.folder'
                })
            }
        );
        const created = await createResponse.json() as { id: string };
        this.folderId = created.id;
        return created.id;
    }

    public async findSyncFile(): Promise<DriveSyncFileInfo | null> {
        const folderId = await this.findOrCreateBackupFolder();
        const query = encodeURIComponent(
            `name = '${DRIVE_SYNC_FILE_NAME}' and '${folderId}' in parents and trashed = false`
        );
        const response = await this.authorizedFetch(
            `https://www.googleapis.com/drive/v3/files?spaces=drive&q=${query}&fields=files(id,name,modifiedTime,size)`
        );
        const data = await response.json() as { files?: { id: string; modifiedTime?: string; size?: string | number }[] };
        const firstFile = data.files?.[0];

        if (!firstFile) {
            return null;
        }

        return {
            id: firstFile.id,
            modifiedTime: firstFile.modifiedTime,
            size: firstFile.size !== undefined ? Number(firstFile.size) : undefined
        };
    }

    public async downloadFile(fileId: string): Promise<string> {
        const response = await this.authorizedFetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
        );

        return response.text();
    }

    public async uploadSyncFile(existingFileId: string | null, content: string): Promise<void> {
        const boundary = 'takagelo-drive-sync-boundary';
        const metadata = existingFileId === null
            ? {
                name: DRIVE_SYNC_FILE_NAME,
                parents: [await this.findOrCreateBackupFolder()]
            }
            : {
                name: DRIVE_SYNC_FILE_NAME
            };
        const body = [
            `--${boundary}`,
            'Content-Type: application/json; charset=UTF-8',
            '',
            JSON.stringify(metadata),
            `--${boundary}`,
            'Content-Type: application/json; charset=UTF-8',
            '',
            content,
            `--${boundary}--`,
            ''
        ].join('\r\n');
        const url = existingFileId === null
            ? 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart'
            : `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart`;

        await this.authorizedFetch(url, {
            method: existingFileId === null ? 'POST' : 'PATCH',
            headers: {
                'Content-Type': `multipart/related; boundary=${boundary}`
            },
            body
        });
    }
}

export interface DriveSyncOptions {
    readonly accessToken: string;
    readonly passphrase?: string;
    readonly client?: DriveSyncFileClient;
}

export interface DriveSyncResult {
    readonly mergedRecords: number;
    readonly uploaded: boolean;
    readonly lastSyncAt: number;
}

/**
 * Download the remote snapshot (if any), merge it into the local store,
 * then update the same single backup file inside `TakaGelo Backup/`.
 * When `passphrase` is provided, the backup content is encrypted;
 * otherwise it is stored as plain JSON inside the user's private Drive folder.
 */
const syncInFlight = new WeakMap<LocalStore, Promise<DriveSyncResult>>();

export async function syncWithDrive(store: LocalStore, options: DriveSyncOptions): Promise<DriveSyncResult> {
    // Single-flight: overlapping calls (startup auto-backup + a manual tap)
    // must not upload competing snapshots over the same Drive file.
    const existing = syncInFlight.get(store);
    if (existing) {
        return existing;
    }
    const run = syncWithDriveUnlocked(store, options);
    syncInFlight.set(store, run);
    try {
        return await run;
    } finally {
        if (syncInFlight.get(store) === run) {
            syncInFlight.delete(store);
        }
    }
}

async function syncWithDriveUnlocked(store: LocalStore, options: DriveSyncOptions): Promise<DriveSyncResult> {
    const client = options.client ?? new DriveRestClient(options.accessToken);
    const remoteFile = await client.findSyncFile();
    let mergedRecords = 0;
    let hadRemote = false;
    let remoteIsEncrypted = false;

    if (remoteFile !== null) {
        hadRemote = true;
        const raw = await client.downloadFile(remoteFile.id);
        remoteIsEncrypted = isEncryptedDrivePayload(raw);

        // Downgrade block: an encrypted remote backup cannot be replaced with
        // plaintext. A passphrase is mandatory to sync an encrypted backup.
        if (remoteIsEncrypted && !options.passphrase) {
            throw new Error(
                'Your Google Drive backup is encrypted. A backup passphrase is required to sync. ' +
                'Enter your backup passphrase in Google Drive Sync settings, then try again.'
            );
        }

        const remoteSnapshot = await parseRemoteSnapshot(raw, options.passphrase);
        mergedRecords = await store.mergeSnapshot(remoteSnapshot);
    }

    const shouldUpload = !hadRemote || mergedRecords > 0 || store.isDirty();

    let uploadedSnapshotUpdatedAt: number | undefined;

    if (shouldUpload) {
        const snapshot = store.exportSnapshot();
        uploadedSnapshotUpdatedAt = snapshot.meta.updatedAt;

        // Warn when storing without encryption (no passphrase configured).
        if (!options.passphrase) {
            console.warn(
                'Google Drive backup is being stored without encryption (no passphrase set). ' +
                'Set a backup passphrase in Google Drive Sync settings to encrypt your backup.'
            );
        }

        const payload = options.passphrase
            ? await encryptJson(snapshot, options.passphrase)
            : JSON.stringify(snapshot);
        await client.uploadSyncFile(remoteFile?.id ?? null, payload);
    }

    // Only clear the dirty flag if nothing changed while uploading;
    // otherwise the in-flight edit would be marked synced but never sent.
    if (uploadedSnapshotUpdatedAt === undefined || store.exportSnapshot().meta.updatedAt === uploadedSnapshotUpdatedAt) {
        await store.markSynced();
    }

    return {
        mergedRecords,
        uploaded: shouldUpload,
        lastSyncAt: store.getLastSyncAt() ?? Date.now()
    };
}

/**
 * Look up the remote backup file's metadata (last backup date + size)
 * without downloading or merging anything.
 */
export async function fetchDriveBackupInfo(options: DriveSyncOptions): Promise<DriveBackupInfo> {
    const client = options.client ?? new DriveRestClient(options.accessToken);
    const remoteFile = await client.findSyncFile();

    return backupInfoFromFile(remoteFile);
}

export interface DriveBackupPreview {
    readonly exists: boolean;
    readonly isEncrypted: boolean;
    readonly transactionsCount: number;
    readonly accountsCount: number;
    readonly categoriesCount: number;
    readonly lastUpdatedAt: number;
    readonly backupInfo: DriveBackupInfo;
}

/**
 * Download and inspect the remote Drive backup without merging or modifying
 * the local store, so the UI can show a confirmation preview before restoring.
 */
export async function previewDriveBackup(options: DriveSyncOptions): Promise<DriveBackupPreview> {
    const client = options.client ?? new DriveRestClient(options.accessToken);
    const remoteFile = await client.findSyncFile();

    if (remoteFile === null) {
        return {
            exists: false,
            isEncrypted: false,
            transactionsCount: 0,
            accountsCount: 0,
            categoriesCount: 0,
            lastUpdatedAt: 0,
            backupInfo: backupInfoFromFile(null)
        };
    }

    const raw = await client.downloadFile(remoteFile.id);
    const isEncrypted = isEncryptedDrivePayload(raw);
    const remoteSnapshot = await parseRemoteSnapshot(raw, options.passphrase);
    const countActive = (col: string): number =>
        (remoteSnapshot.collections[col] ?? []).filter(r => !r['_deletedAt']).length;

    return {
        exists: true,
        isEncrypted,
        transactionsCount: countActive('transactions'),
        accountsCount: countActive('accounts'),
        categoriesCount: countActive('categories'),
        lastUpdatedAt: typeof remoteSnapshot.meta?.updatedAt === 'number' ? remoteSnapshot.meta.updatedAt : 0,
        backupInfo: backupInfoFromFile(remoteFile)
    };
}

export interface DriveRestoreResult {
    readonly restored: boolean;
    readonly mergedRecords: number;
    readonly backupInfo: DriveBackupInfo;
}

/**
 * Restore from Google Drive: download the remote snapshot (if any) and
 * per-record merge it into the local store. Unlike syncWithDrive this
 * never uploads, so a restore can never overwrite the backup with local
 * state; a following backup/sync pushes the merged result when needed.
 */
export async function restoreFromDrive(store: LocalStore, options: DriveSyncOptions): Promise<DriveRestoreResult> {
    const client = options.client ?? new DriveRestClient(options.accessToken);
    const remoteFile = await client.findSyncFile();

    if (remoteFile === null) {
        return {
            restored: false,
            mergedRecords: 0,
            backupInfo: backupInfoFromFile(null)
        };
    }

    const raw = await client.downloadFile(remoteFile.id);
    const remoteSnapshot = await parseRemoteSnapshot(raw, options.passphrase);
    const mergedRecords = await store.mergeSnapshot(remoteSnapshot);

    return {
        restored: true,
        mergedRecords,
        backupInfo: backupInfoFromFile(remoteFile)
    };
}

/**
 * Run a silent daily backup on app startup when the user is connected,
 * auto-backup is enabled, a valid token is cached, and 24 hours have passed.
 */
export async function runDailyAutoBackupIfNeeded(store: LocalStore): Promise<void> {
    try {
        await store.ready();
        const state = await getDriveConnectionState();

        if (!state.email || !state.autoBackupEnabled || !state.tokenValid) {
            return;
        }

        if (!shouldRunDailyBackup(store.getLastSyncAt())) {
            return;
        }

        const passphrase = await getDrivePassphrase();
        if (!passphrase) {
            // Silent background task: do not upload an unencrypted backup.
            // The user must set a passphrase via Google Drive Sync settings first.
            return;
        }

        await syncWithDrive(store, {
            accessToken: state.accessToken,
            passphrase
        });
    } catch {
        // Silent background task — never interrupt app startup
    }
}
