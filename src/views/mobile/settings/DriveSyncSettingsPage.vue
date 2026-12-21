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
        </f7-list>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-item :title="tt('Daily Auto Backup')">
                <template #after>
                    <f7-toggle :checked="autoBackupEnabled" @toggle:change="onAutoBackupToggle"></f7-toggle>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-button v-if="!connectedEmail" :class="{ disabled: busy }" @click="connectAndBackup">
                {{ tt('Sign in with Google') }}
            </f7-list-button>
            <f7-list-button v-if="connectedEmail" :class="{ disabled: busy }" @click="backupNow">
                {{ tt('Back Up Now') }}
            </f7-list-button>
            <f7-list-button v-if="connectedEmail" color="red" :class="{ disabled: busy }" @click="disconnect">
                {{ tt('Disconnect') }}
            </f7-list-button>
        </f7-list>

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
    getDriveConnectionState,
    requestGoogleDriveAuth,
    saveDriveSession,
    setDriveAutoBackupEnabled,
    syncWithDrive
} from '@/lib/local/drive.ts';

const { tt } = useI18n();
const { showToast } = useI18nUIComponents();

const store = getLocalStore();
const initialState = getDriveConnectionState();

const connectedEmail = ref<string>(initialState.email);
const autoBackupEnabled = ref<boolean>(initialState.autoBackupEnabled);
const accessToken = ref<string>(initialState.tokenValid ? initialState.accessToken : '');
const busy = ref<boolean>(false);
const lastSyncAt = ref<number | undefined>(store.getLastSyncAt());
const dirty = ref<boolean>(store.isDirty());

const statusText = computed<string>(() => {
    if (!connectedEmail.value) {
        return tt('Not Connected');
    }

    return dirty.value ? tt('Not Synced') : tt('Synced');
});

const lastSyncText = computed<string>(() => lastSyncAt.value ? new Date(lastSyncAt.value).toLocaleString() : '-');

async function refreshStatus(): Promise<void> {
    await store.ready();
    dirty.value = store.isDirty();
    lastSyncAt.value = store.getLastSyncAt();
}

function onAutoBackupToggle(checked: boolean): void {
    autoBackupEnabled.value = checked;
    setDriveAutoBackupEnabled(checked);
}

async function ensureToken(forcePrompt: boolean = false): Promise<string> {
    if (!forcePrompt) {
        const state = getDriveConnectionState();
        if (state.tokenValid) {
            accessToken.value = state.accessToken;
            return state.accessToken;
        }
    }

    const auth = await requestGoogleDriveAuth(undefined, forcePrompt ? 'select_account' : undefined);
    const email = await fetchGoogleUserEmail(auth.accessToken) || connectedEmail.value || 'Google Account';
    saveDriveSession(auth.accessToken, email, auth.expiresIn);
    accessToken.value = auth.accessToken;
    connectedEmail.value = email;
    return auth.accessToken;
}

async function performBackup(forceAccountPrompt: boolean): Promise<void> {
    busy.value = true;
    showLoading(() => busy.value);

    try {
        const token = await ensureToken(forceAccountPrompt);
        const result = await syncWithDrive(store, {
            accessToken: token
        });
        lastSyncAt.value = result.lastSyncAt;
        dirty.value = false;
        showToast(result.uploaded ? 'Backup completed to Google Drive' : 'Already up to date');

        if (result.mergedRecords > 0) {
            setTimeout(() => location.reload(), 800);
        }
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        busy.value = false;
        hideLoading();
        await refreshStatus();
    }
}

async function connectAndBackup(): Promise<void> {
    await performBackup(true);
}

async function backupNow(): Promise<void> {
    await performBackup(false);
}

function disconnect(): void {
    disconnectGoogleDrive();
    connectedEmail.value = '';
    accessToken.value = '';
    showToast('Google Drive disconnected');
}

void refreshStatus();
</script>
