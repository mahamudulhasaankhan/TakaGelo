<template>
    <f7-page>
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Application Lock')"></f7-nav-title>
        </f7-navbar>

        <f7-list strong inset dividers class="margin-top-half">
            <f7-list-item :title="tt('Status')" :after="tt(isEnableApplicationLock ? 'Enabled' : 'Disabled')"></f7-list-item>
            <f7-list-item :title="tt('Lock Type')" :after="lockTypeDisplayName" v-if="isEnableApplicationLock"></f7-list-item>
            <f7-list-item :title="tt('Relock After')" v-if="isEnableApplicationLock">
                <template #after>
                    <f7-segmented small>
                        <f7-button small :active="settingsStore.appSettings.appLockRelockAfterMinutes === minutes"
                                   v-for="minutes in [1, 5, 15, 30]" :key="minutes"
                                   @click="settingsStore.setAppLockRelockAfterMinutes(minutes)">{{ minutes }}m</f7-button>
                    </f7-segmented>
                </template>
            </f7-list-item>
            <f7-list-item v-if="isEnableApplicationLock && isPinLockType">
                <template #after-title>
                    {{ tt('Unlock with PIN Code') }}
                </template>
                <template #after>
                    <f7-toggle checked disabled></f7-toggle>
                </template>
            </f7-list-item>
            <f7-list-item v-if="isEnableApplicationLock && isDeviceLockType && isDeviceUnlockAvailable">
                <template #after-title>
                    {{ tt('Unlock with Device Screen Lock') }}
                </template>
                <template #after>
                    <f7-toggle checked disabled></f7-toggle>
                </template>
            </f7-list-item>
            <f7-list-button v-if="isEnableApplicationLock && isPinLockType" @click="startChangePin">{{ tt('Change PIN') }}</f7-list-button>
            <f7-list-button v-if="isEnableApplicationLock" @click="disable(null)">{{ tt('Disable') }}</f7-list-button>
            <f7-list-button v-if="!isEnableApplicationLock" @click="showLockTypeSheet = true">{{ tt('Enable') }}</f7-list-button>
        </f7-list>

        <f7-block-footer v-if="!isEnableApplicationLock" class="padding-horizontal">
            {{ tt('Important: If you forget your PIN, your encrypted local data cannot be recovered unless you have a Google Drive backup with your passphrase.') }}
        </f7-block-footer>

        <f7-actions close-by-outside-click close-on-escape :opened="showLockTypeSheet" @actions:closed="showLockTypeSheet = false">
            <f7-actions-group>
                <f7-actions-button bold :disabled="!isDeviceUnlockAvailable" @click="choosePinWithDevice">{{ tt('Device Screen Lock + App PIN') }} ({{ tt('Recommended') }})</f7-actions-button>
                <f7-actions-button @click="choosePinOnly">{{ tt('App PIN') }}</f7-actions-button>
            </f7-actions-group>
            <f7-actions-group>
                <f7-actions-button bold close>{{ tt('Cancel') }}</f7-actions-button>
            </f7-actions-group>
            <f7-actions-group v-if="!isDeviceUnlockAvailable">
                <f7-actions-button disabled>{{ tt('Device Screen Lock is not available on this device') }}</f7-actions-button>
            </f7-actions-group>
        </f7-actions>

        <pin-code-input-sheet :title="tt('PIN Code')"
                              :hint="tt('Please enter a new 6-digit PIN code. The PIN code encrypts your local data. If you forget your PIN, your local data cannot be recovered unless you have a Google Drive backup with your passphrase.')"
                              v-model:show="showInputPinCodeSheetForEnable"
                              v-model="currentPinCodeForEnable"
                              @pincode:confirm="enable">
        </pin-code-input-sheet>

        <pin-code-input-sheet :title="tt('PIN Code')"
                              :hint="tt('Your current PIN code is required to disable application lock.')"
                              v-model:show="showInputPinCodeSheetForDisable"
                              v-model="currentPinCodeForDisable"
                              @pincode:confirm="disable">
        </pin-code-input-sheet>

        <pin-code-input-sheet :title="tt('Current PIN Code')"
                              :hint="tt('Enter your current PIN code to change it.')"
                              v-model:show="showInputPinCodeSheetForChangeOld"
                              v-model="currentPinCodeForChangeOld"
                              @pincode:confirm="confirmOldPinForChange">
        </pin-code-input-sheet>

        <pin-code-input-sheet :title="tt('New PIN Code')"
                              :hint="tt('Please enter a new 6-digit PIN code. The PIN code encrypts your local data. If you forget your PIN, your local data cannot be recovered unless you have a Google Drive backup with your passphrase.')"
                              v-model:show="showInputPinCodeSheetForChangeNew"
                              v-model="currentPinCodeForChangeNew"
                              @pincode:confirm="confirmNewPinForChange">
        </pin-code-input-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { useAppLockPageBase } from '@/views/base/settings/AppLockPageBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useTransactionsStore } from '@/stores/transaction.ts';

import { isDeviceApplicationLockType, isPinApplicationLockType } from '@/core/setting.ts';

import { registerWebAuthnCredential, verifyWebAuthnCredential } from '@/lib/webauthn.ts';
import { encryptSecretWithDeviceLock, decryptSecretWithDeviceLock, deleteDeviceLockKey } from '@/lib/deviceLock.ts';
import {
    getUserAppLockState,
    encryptToken,
    encryptTokenWithSecret,
    rewrapTokenWithPin,
    generateAppLockSecret,
    decryptToken,
    isCorrectPinCode,
    saveWebAuthnConfig,
    clearWebAuthnConfig,
    getWebAuthnCredentialId,
    hasWebAuthnConfig,
    saveDeviceLockConfig,
    getDeviceLockConfig,
    clearDeviceLockConfig
} from '@/lib/userstate.ts';
import { enableAtRestEncryption, disableAtRestEncryption, rewrapAtRestEncryption } from '@/lib/local/storeLockBridge.ts';
import logger from '@/lib/logger.ts';

const { tt } = useI18n();
const { showToast, showConfirm } = useI18nUIComponents();
const { isEnableApplicationLock, applicationLockType, isDeviceUnlockAvailable, isNativePlatform } = useAppLockPageBase();

const settingsStore = useSettingsStore();
const userStore = useUserStore();
const transactionsStore = useTransactionsStore();

const currentPinCodeForEnable = ref<string>('');
const currentPinCodeForDisable = ref<string>('');
const currentPinCodeForChangeOld = ref<string>('');
const currentPinCodeForChangeNew = ref<string>('');
const showInputPinCodeSheetForEnable = ref<boolean>(false);
const showInputPinCodeSheetForDisable = ref<boolean>(false);
const showInputPinCodeSheetForChangeOld = ref<boolean>(false);
const showInputPinCodeSheetForChangeNew = ref<boolean>(false);
const showLockTypeSheet = ref<boolean>(false);
const pendingLockType = ref<string>('pin');

const isPinLockType = computed<boolean>(() => isPinApplicationLockType(applicationLockType.value));
const isDeviceLockType = computed<boolean>(() => isDeviceApplicationLockType(applicationLockType.value));

const lockTypeDisplayName = computed<string>(() => {
    switch (applicationLockType.value) {
        case 'device':
            return tt('Device Screen Lock');
        case 'pin':
            return tt('App PIN');
        case 'device+pin':
            return `${tt('Device Screen Lock')} + ${tt('App PIN')}`;
        default:
            return tt('Disabled');
    }
});

function clearDeviceUnlock(): void {
    clearDeviceLockConfig();
    clearWebAuthnConfig();
    settingsStore.setEnableApplicationLockWebAuthn(false);
    void deleteDeviceLockKey();
}

async function setupDeviceUnlock(): Promise<boolean> {
    const userAppLockState = getUserAppLockState();
    const user = userStore.currentUserBasicInfo;

    if (!userAppLockState) {
        return false;
    }

    if (!isNativePlatform && !user) {
        return false;
    }

    showLoading();

    try {
        if (isNativePlatform) {
            const encryptedSecret = await encryptSecretWithDeviceLock(userAppLockState.secret);
            saveDeviceLockConfig(encryptedSecret.ciphertext, encryptedSecret.iv);
            settingsStore.setEnableApplicationLockWebAuthn(false);
        } else {
            const { id } = await registerWebAuthnCredential(userAppLockState, user!);
            saveWebAuthnConfig(id);
            settingsStore.setEnableApplicationLockWebAuthn(true);
        }

        hideLoading();
        return true;
    } catch (error) {
        hideLoading();
        logger.error('failed to set up device unlock', error);
        const detail = error instanceof Error ? error.message : String(error || '');
        if (detail) {
            showToast(detail);
        }
        return false;
    }
}

async function applyLockType(type: string, pinCode: string | null): Promise<void> {
    const username = userStore.currentUserBasicInfo?.username || 'user';

    if (type === 'device') {
        encryptTokenWithSecret(username, generateAppLockSecret());
    } else {
        encryptToken(username, pinCode as string);
    }

    const activeSecret = getUserAppLockState()?.secret;
    if (activeSecret) {
        try {
            await enableAtRestEncryption(activeSecret);
        } catch (error) {
            logger.error('failed to enable at-rest encryption', error);
            showToast('Failed to encrypt local data');
        }
    }

    settingsStore.setApplicationLockType(type);
    transactionsStore.saveTransactionDraft();

    if (isDeviceApplicationLockType(type)) {
        const deviceUnlockOk = await setupDeviceUnlock();

        if (!deviceUnlockOk) {
            hideLoading();

            if (type === 'device+pin') {
                // Ask the user before silently falling back to App PIN only
                showConfirm(
                    tt('Device Screen Lock could not be set up. Enable App PIN only instead?'),
                    () => {
                        settingsStore.setApplicationLockType('pin');
                        clearDeviceUnlock();
                        showToast('App PIN has been enabled');
                    },
                    () => {
                        // User declined — disable the lock entirely
                        decryptToken();
                        void disableAtRestEncryption();
                        settingsStore.setApplicationLockType('none');
                        settingsStore.setEnableApplicationLock(false);
                        clearDeviceUnlock();
                        showToast('Application lock is disabled');
                    }
                );
            } else {
                decryptToken();
                void disableAtRestEncryption();
                settingsStore.setApplicationLockType('none');
                showToast('Failed to enable Device Screen Lock. Make sure biometric or screen lock is set up on your device.');
            }

            return;
        }

        showToast('Device Screen Lock has been enabled');
    } else {
        clearDeviceUnlock();
        showToast('Application lock has been enabled');
    }

    showInputPinCodeSheetForEnable.value = false;
}

function enable(pinCode: string | null): void {
    if (settingsStore.appSettings.applicationLock) {
        showToast('Application lock has been enabled');
        return;
    }

    if (!pinCode) {
        currentPinCodeForEnable.value = '';
        showInputPinCodeSheetForEnable.value = true;
        return;
    }

    if (!currentPinCodeForEnable.value || currentPinCodeForEnable.value.length !== 6) {
        showToast('Invalid PIN code');
        return;
    }

    void applyLockType(pendingLockType.value, pinCode);
}

function choosePinOnly(): void {
    pendingLockType.value = 'pin';
    enable(null);
}

function choosePinWithDevice(): void {
    pendingLockType.value = 'device+pin';
    enable(null);
}

function startChangePin(): void {
    currentPinCodeForChangeOld.value = '';
    currentPinCodeForChangeNew.value = '';
    showInputPinCodeSheetForChangeOld.value = true;
}

function confirmOldPinForChange(oldPin: string): void {
    if (!isCorrectPinCode(oldPin)) {
        currentPinCodeForChangeOld.value = '';
        showToast('Incorrect PIN code');
        return;
    }

    showInputPinCodeSheetForChangeOld.value = false;
    currentPinCodeForChangeNew.value = '';
    showInputPinCodeSheetForChangeNew.value = true;
}

async function confirmNewPinForChange(newPin: string): Promise<void> {
    if (!newPin || newPin.length !== 6) {
        showToast('Invalid PIN code');
        return;
    }

    const oldSecret = getUserAppLockState()?.secret;
    const username = userStore.currentUserBasicInfo?.username || 'user';

    if (!oldSecret) {
        showToast('Application lock is not enabled');
        return;
    }

    showLoading();
    try {
        // Re-encrypt the token (from plaintext session token) and re-wrap only the 32-byte DEK.
        rewrapTokenWithPin(username, newPin);
        const newSecret = getUserAppLockState()?.secret;

        if (newSecret) {
            await rewrapAtRestEncryption(oldSecret, newSecret);
        }

        transactionsStore.saveTransactionDraft();

        if (isDeviceApplicationLockType(applicationLockType.value)) {
            await setupDeviceUnlock();
        }

        showInputPinCodeSheetForChangeNew.value = false;
        showToast('PIN code has been changed');
    } catch (error) {
        logger.error('failed to change PIN code', error);
        showToast('Failed to change PIN code');
    } finally {
        hideLoading();
    }
}

function teardownApplicationLock(): void {
    decryptToken();
    void disableAtRestEncryption();
    settingsStore.setApplicationLockType('none');
    clearDeviceUnlock();
    transactionsStore.saveTransactionDraft();
}

function disable(pinCode: string | null): void {
    if (!settingsStore.appSettings.applicationLock) {
        showToast('Application lock is not enabled');
        return;
    }

    if (isPinLockType.value) {
        if (!pinCode) {
            currentPinCodeForDisable.value = '';
            showInputPinCodeSheetForDisable.value = true;
            return;
        }

        if (!isCorrectPinCode(pinCode)) {
            currentPinCodeForDisable.value = '';
            showToast('Incorrect PIN code');
            return;
        }

        teardownApplicationLock();
        showInputPinCodeSheetForDisable.value = false;
        return;
    }

    // Device-only lock: prove device authentication before disabling
    if (isNativePlatform) {
        const config = getDeviceLockConfig();

        if (!config) {
            showToast('Device Screen Lock is not set up on this device');
            return;
        }

        showLoading();
        decryptSecretWithDeviceLock(config).then(() => {
            hideLoading();
            teardownApplicationLock();
        }).catch(error => {
            hideLoading();
            logger.error('failed to verify device lock before disabling', error);
            showToast('Failed to authenticate with device screen lock');
        });
        return;
    }

    const user = userStore.currentUserBasicInfo;
    const credentialId = getWebAuthnCredentialId();

    if (!user || !credentialId || !hasWebAuthnConfig()) {
        showToast('Device Screen Lock is not set up on this device');
        return;
    }

    showLoading();
    verifyWebAuthnCredential(user, credentialId).then(() => {
        hideLoading();
        teardownApplicationLock();
    }).catch(error => {
        hideLoading();
        logger.error('failed to verify device lock before disabling', error);
        showToast('Failed to authenticate with device screen lock');
    });
}
</script>
