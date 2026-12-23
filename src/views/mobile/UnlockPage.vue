<template>
    <f7-page no-navbar no-swipeback login-screen hide-toolbar-on-scroll class="login-page unlock-page">
        <f7-login-screen-title>
            <img alt="logo" class="login-page-logo" :src="APPLICATION_LOGO_PATH" />
            <f7-block class="login-page-tile margin-vertical-half">{{ tt('global.app.title') }}</f7-block>
            <f7-block class="login-page-tagline">{{ tt('global.app.tagline') }}</f7-block>
        </f7-login-screen-title>

        <f7-list form class="login-page-form">
            <f7-list-item class="no-padding margin-top-half">
                <template #inner>
                    <div class="display-flex justify-content-center width-100">{{ tt('Unlock Application') }}</div>
                </template>
            </f7-list-item>

            <f7-list-item class="list-item-pincode-input margin-horizontal margin-bottom" v-if="showPinUnlock">
                <pin-code-input :disabled="unlocking" :secure="true" :length="6" :auto-confirm="true" v-model="pinCode" @pincode:confirm="unlockByPin" />
            </f7-list-item>

            <f7-list-button class="login-page-primary-action margin-horizontal" :class="{ 'disabled': unlocking || !isPinCodeValid(pinCode) }" v-if="showPinUnlock"
                            :text="tt('Unlock with PIN Code')" @click="unlockByPin"></f7-list-button>
            <f7-list-button class="login-page-secondary-action margin-top margin-horizontal" :class="{ 'disabled': unlocking }" v-else-if="showDeviceUnlock"
                            :text="deviceUnlockButtonText" @click="unlockByDevice"></f7-list-button>
            <f7-list-button class="login-page-secondary-action margin-top margin-horizontal" :class="{ 'disabled': unlocking }" v-if="showDeviceUnlock && showPinUnlock"
                            :text="deviceUnlockButtonText" @click="unlockByDevice"></f7-list-button>
            <f7-list-button class="login-page-secondary-action margin-top margin-horizontal" :class="{ 'disabled': unlocking }" v-if="showReloginEscape"
                            :text="tt('Device unlock is no longer available. Log in again')" @click="resetAndRelogin"></f7-list-button>

            <f7-block-footer class="padding-bottom">
            </f7-block-footer>
        </f7-list>

        <f7-list class="login-page-bottom">
            <f7-block-footer>
                <language-select-button :disabled="unlocking" @error="showToast" />

                <div class="login-page-powered-by margin-top-half">
                    <span>Powered by</span>
                    <f7-link @click="openExternalUrl('https://github.com/mahamudulhasaankhan/TakaGelo')" target="_blank">TakaGelo</f7-link>
                    <span>{{ version }}</span>
                </div>
            </f7-block-footer>
        </f7-list>

        <f7-toolbar class="login-page-fixed-bottom" tabbar bottom :outline="false">
            <language-select-button :disabled="unlocking" @error="showToast" />

            <div class="login-page-powered-by margin-top-half">
                <span>Powered by</span>
                <f7-link @click="openExternalUrl('https://github.com/mahamudulhasaankhan/TakaGelo')" target="_blank">TakaGelo</f7-link>
                <span>{{ version }}</span>
            </div>
        </f7-toolbar>
    </f7-page>
</template>

<script setup lang="ts">
import type { Router } from 'framework7/types';
import { ref, computed, onMounted } from 'vue';
import { Capacitor } from '@capacitor/core';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { useUnlockPageBase } from '@/views/base/UnlockPageBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';

import { APPLICATION_LOGO_PATH } from '@/consts/asset.ts';
import {
    isWebAuthnSupported,
    verifyWebAuthnCredential
} from '@/lib/webauthn.ts';
import { decryptSecretWithDeviceLock } from '@/lib/deviceLock.ts';
import { isDeviceApplicationLockType, isPinApplicationLockType } from '@/core/setting.ts';
import {
    unlockTokenByWebAuthn,
    unlockTokenByPinCode,
    unlockTokenBySecret,
    hasWebAuthnConfig,
    getWebAuthnCredentialId,
    getDeviceLockConfig,
    hasDeviceLockConfig,
    clearLockedTokenForRelogin
} from '@/lib/userstate.ts';
import { isModalShowing } from '@/lib/ui/mobile.ts';
import logger from '@/lib/logger.ts';

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt } = useI18n();
const { showToast, openExternalUrl } = useI18nUIComponents();
const { version, pinCode, isWebAuthnAvailable, isPinCodeValid, doAfterUnlocked } = useUnlockPageBase();

const settingsStore = useSettingsStore();
const userStore = useUserStore();

const unlocking = ref<boolean>(false);
const showReloginEscape = ref<boolean>(false);

const isNativePlatform: boolean = Capacitor.isNativePlatform();

// Legacy installs (lock enabled before lock types existed) fall back to PIN
const effectiveLockType = computed<string>(() => {
    const type = settingsStore.appSettings.applicationLockType;
    return (!type || type === 'none') ? 'pin' : type;
});
const showPinUnlock = computed<boolean>(() => isPinApplicationLockType(effectiveLockType.value));
const showDeviceUnlock = computed<boolean>(() => isDeviceApplicationLockType(effectiveLockType.value) && (isNativePlatform ? hasDeviceLockConfig() : isWebAuthnAvailable.value));
const deviceUnlockButtonText = computed<string>(() => tt(isNativePlatform ? 'Unlock with Device Screen Lock' : 'Unlock with WebAuthn'));

function handleUnlocked(): void {
    unlocking.value = true;
    showLoading(() => unlocking.value);

    doAfterUnlocked().then(unlockHint => {
        if (unlockHint) {
            showToast(unlockHint);
        }

        props.f7router.refreshPage();
    }).catch(error => {
        logger.error('failed to set language after unlocking', error);

        if (!error.processed) {
            showToast(error.message || error);
        }
    }).finally(() => {
        unlocking.value = false;
        hideLoading();
    });
}

function unlockByDevice(): void {
    if (unlocking.value) {
        return;
    }

    if (!isNativePlatform) {
        unlockByWebAuthn();
        return;
    }

    const user = userStore.currentUserBasicInfo;
    const config = getDeviceLockConfig();

    if (!user?.username || !config) {
        showToast('Device Screen Lock is not set up on this device');
        return;
    }

    unlocking.value = true;

    decryptSecretWithDeviceLock(config).then(secret => {
        if (unlockTokenBySecret(user.username as string, secret)) {
            handleUnlocked();
        } else {
            unlocking.value = false;
            showToast('Failed to unlock with device screen lock');
        }
    }).catch(error => {
        unlocking.value = false;
        logger.error('failed to unlock with device screen lock', error);
        showToast('Failed to authenticate with device screen lock');

        // Device-only lock has no PIN fallback; offer the re-login escape hatch
        if (effectiveLockType.value === 'device') {
            showReloginEscape.value = true;
        }
    });
}

function resetAndRelogin(): void {
    clearLockedTokenForRelogin();
    settingsStore.setApplicationLockType('none');
    settingsStore.setEnableApplicationLockWebAuthn(false);
    location.reload();
}

onMounted(() => {
    // Native: present the device prompt immediately; web needs a user gesture
    if (isNativePlatform && isDeviceApplicationLockType(effectiveLockType.value) && hasDeviceLockConfig()) {
        unlockByDevice();
    }
});

function unlockByWebAuthn(): void {
    if (unlocking.value) {
        return;
    }

    const router = props.f7router;
    const webAuthnCredentialId = getWebAuthnCredentialId();

    if (!userStore.currentUserBasicInfo || !webAuthnCredentialId) {
        showToast('An error occurred');
        return;
    }

    if (!settingsStore.appSettings.applicationLockWebAuthn || !hasWebAuthnConfig()) {
        showToast('WebAuthn is not enabled');
        return;
    }

    if (!isWebAuthnSupported()) {
        showToast('WebAuth is not supported on this device');
        return;
    }

    showLoading();

    verifyWebAuthnCredential(
        userStore.currentUserBasicInfo,
        webAuthnCredentialId
    ).then(({ id, userName, userSecret }) => {
        if (unlockTokenByWebAuthn(id, userName, userSecret)) {
            unlocking.value = true;

            doAfterUnlocked().then(unlockHint => {
                if (unlockHint) {
                    showToast(unlockHint);
                }

                router.refreshPage();
            }).catch(error => {
                logger.error('failed to set language after unlocking', error);

                if (!error.processed) {
                    showToast(error.message || error);
                }
            }).finally(() => {
                unlocking.value = false;
                hideLoading();
            });
        } else {
            hideLoading();
            logger.error('failed to unlock with webauthn');
            showToast('Failed to authenticate with WebAuthn');
        }
    }).catch(error => {
        hideLoading();
        logger.error('failed to use webauthn to verify', error);

        if (error.notSupported) {
            showToast('WebAuth is not supported on this device');
        } else if (error.name === 'NotAllowedError') {
            showToast('User has canceled authentication');
        } else if (error.invalid) {
            showToast('Failed to authenticate with WebAuthn');
        } else {
            showToast('User has canceled or this device does not support WebAuthn');
        }
    });
}

function unlockByPin(pinCode: string): void {
    if (unlocking.value || !isPinCodeValid(pinCode)) {
        return;
    }

    if (isModalShowing()) {
        return;
    }

    const router = props.f7router;
    const user = userStore.currentUserBasicInfo;

    if (!user || !user.username) {
        showToast('An error occurred');
        return;
    }

    try {
        if (unlockTokenByPinCode(user.username, pinCode)) {
            unlocking.value = true;
            showLoading(() => unlocking.value);

            doAfterUnlocked().then(unlockHint => {
                if (unlockHint) {
                    showToast(unlockHint);
                }

                router.refreshPage();
            }).catch(error => {
                logger.error('failed to set language after unlocking', error);

                if (!error.processed) {
                    showToast(error.message || error);
                }
            }).finally(() => {
                unlocking.value = false;
                hideLoading();
            });
        } else {
            logger.error('failed to unlock with pin code');
            showToast('Incorrect PIN code');
        }
    } catch (ex) {
        logger.error('failed to unlock with pin code', ex);
        showToast('Incorrect PIN code');
    }
}
</script>
