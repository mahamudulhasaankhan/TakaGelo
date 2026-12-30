<template>
    <f7-page>
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Google Drive Sync')"></f7-nav-title>
        </f7-navbar>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-item>
                <template #title>
                    <span>{{ tt('Status') }}</span>
                </template>
                <template #after>
                    <span>{{ statusText }}</span>
                </template>
            </f7-list-item>
            <f7-list-item v-if="connectedEmail">
                <template #title>
                    <span>{{ tt('Google Account') }}</span>
                </template>
                <template #after>
                    <span>{{ connectedEmail }}</span>
                </template>
            </f7-list-item>
            <f7-list-item>
                <template #title>
                    <span>{{ tt('Backup Location') }}</span>
                </template>
                <template #after>
                    <span>{{ DRIVE_BACKUP_FOLDER_NAME }}/{{ DRIVE_SYNC_FILE_NAME }}</span>
                </template>
            </f7-list-item>
            <f7-list-item>
                <template #title>
                    <span>{{ tt('Last Synced At') }}</span>
                </template>
                <template #after>
                    <span>{{ lastSyncText }}</span>
                </template>
            </f7-list-item>
            <f7-list-item v-if="connectedEmail">
                <template #title>
                    <span>{{ tt('Last Backup') }}</span>
                </template>
                <template #after>
                    <span>{{ backupDateText }}</span>
                </template>
            </f7-list-item>
            <f7-list-item v-if="connectedEmail">
                <template #title>
                    <span>{{ tt('Backup Size') }}</span>
                </template>
                <template #after>
                    <span>{{ backupSizeText }}</span>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-item :title="tt('Daily Auto Backup')">
                <template #after>
                    <f7-toggle :checked="autoBackupEnabled" @toggle:change="onAutoBackupToggle"></f7-toggle>
                </template>
            </f7-list-item>
            <f7-list-input
                type="password"
                autocomplete="off"
                clear-button
                :label="tt('Backup Passphrase (optional)')"
                :placeholder="tt('Leave blank for a plain backup')"
                v-model:value="passphrase"
                @input="onPassphraseInput"
            ></f7-list-input>
        </f7-list>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-button v-if="!connectedEmail" :class="{ disabled: busy }" @click="connectAndBackup">
                {{ tt('Sign in with Google') }}
            </f7-list-button>
            <f7-list-button v-if="connectedEmail" :class="{ disabled: busy }" @click="backupNow">
                {{ tt('Back Up Now') }}
            </f7-list-button>
            <f7-list-button v-if="connectedEmail" :class="{ disabled: busy }" @click="restoreNow">
                {{ tt('Restore from Google Drive') }}
            </f7-list-button>
            <f7-list-button v-if="connectedEmail" color="red" :class="{ disabled: busy }" @click="disconnect">
                {{ tt('Disconnect') }}
            </f7-list-button>
        </f7-list>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-button :class="{ disabled: busy }" @click="exportLocalBackup">
                {{ tt('Export Encrypted Backup (.takagelo)') }}
            </f7-list-button>
            <f7-list-button :class="{ disabled: busy }" @click="triggerLocalBackupImport">
                {{ tt('Import Encrypted Backup (.takagelo)') }}
            </f7-list-button>
        </f7-list>

        <input
            ref="localBackupFileInput"
            type="file"
            accept=".takagelo,application/json"
            style="display: none"
            @change="onLocalBackupFileSelected"
        />

        <f7-block>
            <p>{{ tt('Connect your Gmail account to automatically back up your data into a single file inside the "TakaGelo Backup" folder in your Google Drive. Every backup updates that same file—no duplicates are created.') }}</p>
        </f7-block>
    </f7-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { getLocalStore } from '@/lib/local/adapter.ts';
import {
    DRIVE_BACKUP_FOLDER_NAME,
    DRIVE_SYNC_FILE_NAME,
    disconnectGoogleDrive,
    fetchGoogleUserEmail,
    fetchDriveBackupInfo,
    getDriveConnectionState,
    getDrivePassphrase,
    previewDriveBackup,
    requestGoogleDriveAuth,
    restoreFromDrive,
    saveDriveSession,
    setDriveAutoBackupEnabled,
    setDrivePassphrase,
    syncWithDrive,
    type DriveBackupInfo
} from '@/lib/local/drive.ts';
import {
    previewEncryptedBackupPayload,
    saveLocalEncryptedBackupFile
} from '@/lib/local/localBackup.ts';

const { tt } = useI18n();
const localBackupFileInput = ref<HTMLInputElement | null>(null);
const { showToast, showConfirm } = useI18nUIComponents();

const store = getLocalStore();

const connectedEmail = ref<string>('');
const autoBackupEnabled = ref<boolean>(true);
const accessToken = ref<string>('');
const busy = ref<boolean>(false);
const lastSyncAt = ref<number | undefined>(store.getLastSyncAt());
const dirty = ref<boolean>(store.isDirty());
const backupInfo = ref<DriveBackupInfo>({ exists: false });
const passphrase = ref<string>('');

async function init(): Promise<void> {
    const state = await getDriveConnectionState();
    connectedEmail.value = state.email;
    autoBackupEnabled.value = state.autoBackupEnabled;
    accessToken.value = state.tokenValid ? state.accessToken : '';
    passphrase.value = await getDrivePassphrase();
}

void init();

const statusText = computed<string>(() => {
    if (!connectedEmail.value) {
        return tt('Not Connected');
    }

    return dirty.value ? tt('Not Synced') : tt('Synced');
});

const lastSyncText = computed<string>(() => lastSyncAt.value ? new Date(lastSyncAt.value).toLocaleString() : '-');

const backupDateText = computed<string>(() => backupInfo.value.modifiedAt ? new Date(backupInfo.value.modifiedAt).toLocaleString() : '-');

const backupSizeText = computed<string>(() => backupInfo.value.sizeBytes !== undefined ? formatBytes(backupInfo.value.sizeBytes) : '-');

function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes < 0) {
        return '-';
    } else if (bytes < 1024) {
        return `${bytes} B`;
    } else if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    } else {
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
}

async function refreshStatus(): Promise<void> {
    await store.ready();
    dirty.value = store.isDirty();
    lastSyncAt.value = store.getLastSyncAt();
}

function onAutoBackupToggle(checked: boolean): Promise<void> {
    autoBackupEnabled.value = checked;
    return setDriveAutoBackupEnabled(checked);
}

function onPassphraseInput(): Promise<void> {
    return setDrivePassphrase(passphrase.value);
}

function currentPassphrase(): string | undefined {
    return passphrase.value ? passphrase.value : undefined;
}

async function ensureToken(forcePrompt: boolean = false): Promise<string> {
    if (!forcePrompt) {
        const state = await getDriveConnectionState();
        if (state.tokenValid) {
            accessToken.value = state.accessToken;
            return state.accessToken;
        }
    }

    const auth = await requestGoogleDriveAuth(undefined, forcePrompt ? 'select_account' : undefined);
    const email = await fetchGoogleUserEmail(auth.accessToken) || connectedEmail.value || 'Google Account';
    await saveDriveSession(auth.accessToken, email, auth.expiresIn);
    accessToken.value = auth.accessToken;
    connectedEmail.value = email;
    return auth.accessToken;
}

async function refreshBackupInfo(token?: string): Promise<void> {
    const accessToken = token || (await getDriveConnectionState()).accessToken;

    if (!accessToken) {
        return;
    }

    try {
        backupInfo.value = await fetchDriveBackupInfo({ accessToken });
    } catch {
        // Backup info is best-effort; keep showing '-'
    }
}

async function isLocalStoreEmpty(): Promise<boolean> {
    await store.ready();
    const snapshot = store.exportSnapshot();

    return Object.values(snapshot.collections).every(records => records.length === 0);
}

async function doSync(token: string): Promise<void> {
    const result = await syncWithDrive(store, {
        accessToken: token,
        passphrase: currentPassphrase()
    });
    lastSyncAt.value = result.lastSyncAt;
    dirty.value = false;
    showToast(result.uploaded ? 'Backup completed to Google Drive' : 'Already up to date');

    if (result.mergedRecords > 0) {
        setTimeout(() => location.reload(), 800);
    }

    await refreshBackupInfo(token);
}

async function doRestore(token: string): Promise<void> {
    const result = await restoreFromDrive(store, {
        accessToken: token,
        passphrase: currentPassphrase()
    });
    backupInfo.value = result.backupInfo;

    if (!result.restored) {
        showToast('No backup found in Google Drive');
        return;
    }

    showToast(result.mergedRecords > 0 ? 'Restore completed from Google Drive' : 'Already up to date');

    if (result.mergedRecords > 0) {
        setTimeout(() => location.reload(), 800);
    }

    await refreshStatus();
}

async function performBackup(forceAccountPrompt: boolean): Promise<void> {
    busy.value = true;
    showLoading(() => busy.value);

    try {
        const token = await ensureToken(forceAccountPrompt);
        await doSync(token);
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        busy.value = false;
        hideLoading();
        await refreshStatus();
    }
}

async function connectAndBackup(): Promise<void> {
    busy.value = true;
    showLoading(() => busy.value);

    try {
        const token = await ensureToken(true);
        const info = await fetchDriveBackupInfo({ accessToken: token });
        backupInfo.value = info;

        if (info.exists && await isLocalStoreEmpty()) {
            busy.value = false;
            hideLoading();

            showConfirm(
                `${tt('Backup found, restore now?')}\n${tt('Last Backup')}: ${backupDateText.value}\n${tt('Backup Size')}: ${backupSizeText.value}`,
                () => {
                    void (async (): Promise<void> => {
                        busy.value = true;
                        showLoading(() => busy.value);

                        try {
                            await doRestore(token);
                        } catch (error) {
                            showToast(error instanceof Error ? error.message : String(error));
                        } finally {
                            busy.value = false;
                            hideLoading();
                            await refreshStatus();
                        }
                    })();
                },
                () => {
                    showToast('Google Drive connected');
                }
            );
            return;
        }

        await doSync(token);
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        busy.value = false;
        hideLoading();
        await refreshStatus();
    }
}

async function backupNow(): Promise<void> {
    await performBackup(false);
}

async function restoreNow(): Promise<void> {
    busy.value = true;
    showLoading(() => busy.value);

    try {
        const token = await ensureToken(false);
        const currentPassphrase = (await getDrivePassphrase()) || undefined;
        const preview = await previewDriveBackup({ accessToken: token, passphrase: currentPassphrase });

        if (!preview.exists) {
            showToast('No backup found on Google Drive');
            return;
        }

        const updatedText = preview.lastUpdatedAt > 0
            ? new Date(preview.lastUpdatedAt).toLocaleString()
            : tt('Unknown');

        busy.value = false;
        hideLoading();

        showConfirm(
            `${tt('Restore from Google Drive?')}\n${preview.transactionsCount} transactions, ${preview.accountsCount} accounts, ${preview.categoriesCount} categories\n${tt('Last Updated')}: ${updatedText}`,
            () => {
                void (async (): Promise<void> => {
                    busy.value = true;
                    showLoading(() => busy.value);

                    try {
                        await doRestore(token);
                    } catch (error) {
                        showToast(error instanceof Error ? error.message : String(error));
                    } finally {
                        busy.value = false;
                        hideLoading();
                        await refreshStatus();
                    }
                })();
            }
        );
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        busy.value = false;
        hideLoading();
        await refreshStatus();
    }
}

async function exportLocalBackup(): Promise<void> {
    const pw = passphrase.value.trim();
    if (pw.length < 4) {
        showToast(tt('Enter a backup passphrase (at least 4 characters) first.'));
        return;
    }

    busy.value = true;
    showLoading(() => busy.value);

    try {
        const result = await saveLocalEncryptedBackupFile(getLocalStore(), pw);
        showToast(`${tt('Encrypted backup saved')}: ${result.path}`);
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        busy.value = false;
        hideLoading();
    }
}

function triggerLocalBackupImport(): void {
    const pw = passphrase.value.trim();
    if (!pw) {
        showToast(tt('Enter the backup passphrase used for this file first.'));
        return;
    }

    localBackupFileInput.value?.click();
}

async function onLocalBackupFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';

    if (!file) {
        return;
    }

    const pw = passphrase.value.trim();
    busy.value = true;
    showLoading(() => busy.value);

    try {
        const raw = await file.text();
        const preview = await previewEncryptedBackupPayload(raw, pw);
        const updatedText = preview.lastUpdatedAt > 0
            ? new Date(preview.lastUpdatedAt).toLocaleString()
            : tt('Unknown');

        busy.value = false;
        hideLoading();

        showConfirm(
            `${tt('Import encrypted backup?')}\n${preview.transactionsCount} transactions, ${preview.accountsCount} accounts, ${preview.categoriesCount} categories\n${tt('Last Updated')}: ${updatedText}`,
            () => {
                void (async (): Promise<void> => {
                    busy.value = true;
                    showLoading(() => busy.value);

                    try {
                        const store = getLocalStore();
                        await store.ready();
                        const merged = await store.mergeSnapshot(preview.snapshot);
                        showToast(`${tt('Backup imported')}: ${merged} records updated`);
                    } catch (error) {
                        showToast(error instanceof Error ? error.message : String(error));
                    } finally {
                        busy.value = false;
                        hideLoading();
                        await refreshStatus();
                    }
                })();
            }
        );
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        busy.value = false;
        hideLoading();
    }
}

async function disconnect(): Promise<void> {
    await disconnectGoogleDrive();
    connectedEmail.value = '';
    accessToken.value = '';
    passphrase.value = '';
    backupInfo.value = { exists: false };
    showToast('Google Drive disconnected');
}

void refreshStatus();
void refreshBackupInfo();
</script>
