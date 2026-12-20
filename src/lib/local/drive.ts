// Google Drive sync for the local store.
//
// The whole encrypted snapshot lives in the Drive `appDataFolder` of the
// signed-in user (scope `drive.appdata`, ~1GB free, invisible in Drive UI).
// Sync = download (if any) -> per-record merge -> upload merged snapshot.
// This is intentionally simple because the target is a single user.

import { Capacitor } from '@capacitor/core';

import { decryptJson, encryptJson } from './crypto.ts';
import type { LocalSnapshot, LocalStore } from './store.ts';

export const DRIVE_SYNC_FILE_NAME = 'takagelo-sync.json.enc';
export const GOOGLE_CLIENT_ID_STORAGE_KEY = 'takagelo_google_client_id';
export const DRIVE_SYNC_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

declare global {
    interface Window {
        google?: {
            accounts: {
                oauth2: {
                    initTokenClient: (config: {
                        client_id: string;
                        scope: string;
                        callback: (response: { access_token?: string; error?: string }) => void;
                        error_callback?: (error: { type?: string }) => void;
                    }) => { requestAccessToken: () => void };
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

/**
 * Ask Google for a Drive `appDataFolder` access token.
 * On native Android this uses Credential Manager via the social-login
 * plugin (GIS popups are blocked inside WebViews); on web it falls back
 * to the Google Identity Services token flow.
 */
export async function requestGoogleDriveAccessToken(clientId: string): Promise<string> {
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
                scopes: [DRIVE_SYNC_SCOPE]
            }
        });

        if (response.provider !== 'google' || response.result.responseType !== 'online' || !response.result.accessToken?.token) {
            throw new Error('Google sign-in did not return a Drive access token. Make sure the Android OAuth client (package + SHA-1) exists in Google Cloud Console.');
        }

        return response.result.accessToken.token;
    }

    await loadGoogleIdentityScript();

    return new Promise((resolve, reject) => {
        const client = window.google?.accounts.oauth2.initTokenClient({
            client_id: clientId,
            scope: DRIVE_SYNC_SCOPE,
            callback: (response) => {
                if (response.access_token) {
                    resolve(response.access_token);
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

        client.requestAccessToken();
    });
}

export interface DriveSyncFileClient {
    findSyncFile(): Promise<{ readonly id: string } | null>;
    downloadFile(fileId: string): Promise<string>;
    uploadSyncFile(existingFileId: string | null, content: string): Promise<void>;
}

export class DriveRestClient implements DriveSyncFileClient {
    private readonly accessToken: string;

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

    public async findSyncFile(): Promise<{ readonly id: string } | null> {
        const query = encodeURIComponent(
            `name = '${DRIVE_SYNC_FILE_NAME}' and trashed = false`
        );
        const response = await this.authorizedFetch(
            `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)`
        );
        const data = await response.json() as { files?: { id: string }[] };

        const firstFile = data.files?.[0];

        if (!firstFile) {
            return null;
        }

        return { id: firstFile.id };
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
                parents: ['appDataFolder']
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
            'Content-Type: text/plain; charset=UTF-8',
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
    readonly passphrase: string;
    readonly client?: DriveSyncFileClient;
}

export interface DriveSyncResult {
    readonly mergedRecords: number;
    readonly uploaded: boolean;
    readonly lastSyncAt: number;
}

/**
 * Download the remote snapshot (if any), merge it into the local store,
 * then upload the merged result when anything changed on either side.
 */
export async function syncWithDrive(store: LocalStore, options: DriveSyncOptions): Promise<DriveSyncResult> {
    if (!options.passphrase) {
        throw new Error('A sync passphrase is required');
    }

    const client = options.client ?? new DriveRestClient(options.accessToken);
    const remoteFile = await client.findSyncFile();
    let mergedRecords = 0;
    let hadRemote = false;

    if (remoteFile !== null) {
        hadRemote = true;
        const encrypted = await client.downloadFile(remoteFile.id);
        const remoteSnapshot = await decryptJson<LocalSnapshot>(encrypted, options.passphrase);
        mergedRecords = await store.mergeSnapshot(remoteSnapshot);
    }

    const shouldUpload = !hadRemote || mergedRecords > 0 || store.isDirty();

    if (shouldUpload) {
        const encrypted = await encryptJson(store.exportSnapshot(), options.passphrase);
        await client.uploadSyncFile(remoteFile?.id ?? null, encrypted);
    }

    await store.markSynced();

    return {
        mergedRecords,
        uploaded: shouldUpload,
        lastSyncAt: store.getLastSyncAt() ?? Date.now()
    };
}
