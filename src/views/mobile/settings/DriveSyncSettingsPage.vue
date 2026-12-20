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
            <f7-list-input
                :label="tt('Google Client ID')"
                type="text"
                placeholder="xxxx.apps.googleusercontent.com"
                :value="clientId"
                @input="clientId = $event.target.value"
                clear-button>
            </f7-list-input>
            <f7-list-input
                :label="tt('Sync Passphrase')"
                type="password"
                :placeholder="tt('Passphrase used to encrypt the Drive file')"
                :value="passphrase"
                @input="passphrase = $event.target.value"
                clear-button>
            </f7-list-input>
        </f7-list>

        <f7-list strong inset dividers class="margin-vertical-half">
            <f7-list-button :class="{ disabled: busy || !clientId }" @click="signInWithGoogle">
                {{ tt('Sign in with Google') }}
            </f7-list-button>
            <f7-list-button :class="{ disabled: busy || !accessToken || !passphrase }" @click="syncNow">
                {{ tt('Sync Now') }}
            </f7-list-button>
        </f7-list>

        <f7-block>
            <p>{{ tt('Your data is stored on this device first and encrypted before it is uploaded to the app folder of your Google Drive. The passphrase is kept in memory only and is never uploaded.') }}</p>
            <p>{{ tt('Create the Client ID in Google Cloud Console: enable the Drive API, create a Web application OAuth client (paste its ID above) and an Android OAuth client with this app\'s package name and signing SHA-1 fingerprint, and add your Google account as a test user.') }}</p>
        </f7-block>
    </f7-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { getLocalStore } from '@/lib/local/adapter.ts';
import {
    GOOGLE_CLIENT_ID_STORAGE_KEY,
    requestGoogleDriveAccessToken,
    syncWithDrive
} from '@/lib/local/drive.ts';

const { tt } = useI18n();
const { showToast } = useI18nUIComponents();

const store = getLocalStore();
const clientId = ref<string>(localStorage.getItem(GOOGLE_CLIENT_ID_STORAGE_KEY) ?? '');
const passphrase = ref<string>('');
const accessToken = ref<string>('');
const busy = ref<boolean>(false);
const lastSyncAt = ref<number | undefined>(store.getLastSyncAt());
const dirty = ref<boolean>(store.isDirty());

const statusText = computed<string>(() => accessToken.value ? (dirty.value ? tt('Not Synced') : tt('Synced')) : tt('Not Signed In'));
const lastSyncText = computed<string>(() => lastSyncAt.value ? new Date(lastSyncAt.value).toLocaleString() : '-');

async function refreshStatus(): Promise<void> {
    await store.ready();
    dirty.value = store.isDirty();
    lastSyncAt.value = store.getLastSyncAt();
}

async function signInWithGoogle(): Promise<void> {
    if (!clientId.value) {
        showToast('Google Client ID is required');
        return;
    }

    localStorage.setItem(GOOGLE_CLIENT_ID_STORAGE_KEY, clientId.value);
    busy.value = true;
    showLoading(() => busy.value);

    try {
        accessToken.value = await requestGoogleDriveAccessToken(clientId.value);
        showToast('Signed in with Google');
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        busy.value = false;
        hideLoading();
        await refreshStatus();
    }
}

async function syncNow(): Promise<void> {
    if (!accessToken.value || !passphrase.value) {
        showToast('Sign in with Google and enter the sync passphrase first');
        return;
    }

    busy.value = true;
    showLoading(() => busy.value);

    try {
        const result = await syncWithDrive(store, {
            accessToken: accessToken.value,
            passphrase: passphrase.value
        });
        lastSyncAt.value = result.lastSyncAt;
        dirty.value = false;
        showToast(result.uploaded ? 'Sync completed' : 'Already up to date');

        // Stores hold in-memory copies; reload so merged remote data is shown.
        setTimeout(() => location.reload(), 800);
    } catch (error) {
        showToast(error instanceof Error ? error.message : String(error));
    } finally {
        busy.value = false;
        hideLoading();
        await refreshStatus();
    }
}

void refreshStatus();
</script>
