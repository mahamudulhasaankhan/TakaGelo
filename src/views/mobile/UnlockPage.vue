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

            <!-- Device unlock (fingerprint / phone PIN / pattern / password) — shown first for device & device+pin -->
            <f7-list-button class="login-page-secondary-action margin-top margin-horizontal" :class="{ 'disabled': unlocking }" v-if="showDeviceUnlock"
                            :text="deviceUnlockButtonText" @click="unlockByDevice"></f7-list-button>
            <f7-list-button class="login-page-secondary-action margin-horizontal" :class="{ 'disabled': unlocking }" v-if="effectiveLockType === 'device+pin' && showDeviceUnlock && !deviceUnlockFailed"
                            :text="tt('Unlock with PIN Code')" @click="deviceUnlockFailed = true"></f7-list-button>

            <!-- PIN lockout message — shown when too many failed attempts -->
            <f7-list-item v-if="pinLockout">
                <template #inner>
                    <div class="display-flex justify-content-center width-100 text-align-center color-red">
                        {{ pinLockoutMessage }}
                    </div>
                </template>
            </f7-list-item>

            <!-- App PIN input — shown for pin-only, or device+pin after device unlock fails -->
            <f7-list-item class="list-item-pincode-input margin-horizontal margin-bottom" v-if="showPinUnlock && !pinLockout">
                <pin-code-input :disabled="unlocking || pinLockout" :secure="true" :length="6" :auto-confirm="true" v-model="pinCode" @pincode:confirm="unlockByPin" />
            </f7-list-item>

            <f7-list-button class="login-page-primary-action margin-horizontal" :class="{ 'disabled': unlocking || !isPinCodeValid(pinCode) }" v-if="showPinUnlock"
                            :text="tt('Unlock with PIN Code')" @click="unlockByPin"></f7-list-button>

            <f7-list-button class="login-page-secondary-action margin-top margin-horizontal" :class="{ 'disabled': unlocking }" v-if="showReloginEscape"
                            :text="tt('Device unlock is no longer available. Log in again')" @click="resetAndRelogin"></f7-list-button>

            <!-- No lock type configured — safe fallback instead of blank screen -->
            <f7-list-item v-if="effectiveLockType === 'none'">
                <template #inner>
                    <div class="display-flex justify-content-center width-100 text-align-center color-gray">
                        {{ tt('No lock type configured. Please enable App Lock in Settings.') }}
                    </div>
                </template>
            </f7-list-item>
            <f7-list-button class="login-page-primary-action margin-horizontal" v-if="effectiveLockType === 'none'"
                            :text="tt('Continue')" @click="props.f7router.back()"></f7-list-button>

            <!-- Device lock type set but device lock config is missing — prompt to re-enable -->
            <f7-list-item v-if="deviceLockConfigMissing">
                <template #inner>
                    <div class="display-flex justify-content-center width-100 text-align-center color-red">
                        {{ tt('Device Screen Lock is not set up. Please enable it again in Settings.') }}
                    </div>
                </template>
            </f7-list-item>
            <f7-list-button class="login-page-primary-action margin-horizontal" v-if="deviceLockConfigMissing"
                            :text="tt('Open Settings')" @click="openSettings"></f7-list-button>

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
import { isDeviceApplicationLockType } from '@/core/setting.ts';
import {
    unlockTokenByWebAuthn,
    unlockTokenByPinCode,
    unlockTokenBySecret,
    getUserAppLockState,
    hasWebAuthnConfig,
    getWebAuthnCredentialId,
    getDeviceLockConfig,
    hasDeviceLockConfig,
    clearLockedTokenForRelogin,
    isPinLockedOut,
    getPinLockoutRemainingSeconds,
    getPinFailedAttempts,
    recordPinFailedAttempt,
    resetPinFailedAttempts,
    MAX_PIN_FAILED_ATTEMPTS
} from '@/lib/userstate.ts';
import { isModalShowing } from '@/lib/ui/mobile.ts';
import { unlockAtRestEncryption } from '@/lib/local/storeLockBridge.ts';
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
const pinLockout = ref<boolean>(false);
const pinLockoutRemaining = ref<number>(0);
const pinFailedAttempts = ref<number>(0);

const isNativePlatform: boolean = Capacitor.isNativePlatform();
const effectiveUsername = computed<string>(() => userStore.currentUserBasicInfo?.username || 'user');

// Legacy installs (lock enabled before lock types existed) fall back to PIN
const effectiveLockType = computed<string>(() => {
    const type = settingsStore.appSettings.applicationLockType;
    return (!type || type === 'none') ? 'none' : type;
});

// Track whether device unlock was attempted and failed (for device+pin fallback)
const deviceUnlockFailed = ref<boolean>(false);

const showPinUnlock = computed<boolean>(() => {
    const type = effectiveLockType.value;
    if (type === 'pin') return true;
    if (type === 'device+pin') return deviceUnlockFailed.value;
    return false;
});

const showDeviceUnlock = computed<boolean>(() => {
    const type = effectiveLockType.value;
    if (type === 'device' || type === 'device+pin') {
        return isNativePlatform ? hasDeviceLockConfig() : isWebAuthnAvailable.value;
    }
    return false;
});
const deviceUnlockButtonText = computed<string>(() => tt(isNativePlatform ? 'Unlock with Device Screen Lock' : 'Unlock with WebAuthn'));

// Device lock type is set (device or device+pin) but device lock config is missing
// — user needs to re-enable Device Screen Lock in Settings
const deviceLockConfigMissing = computed<boolean>(() => {
    const type = effectiveLockType.value;
    if (type !== 'device' && type !== 'device+pin') {
        return false;
    }
    return !hasDeviceLockConfig();
});

function openSettings(): void {
    props.f7router.navigate('/app_lock', {
        clearPreviousHistory: true,
        browserHistory: false
    });
}

const pinLockoutMessage = computed<string>(() => {
    return tt('Too many failed attempts. Try again in {{remaining}} second(s).', { remaining: pinLockoutRemaining.value });
});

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

    const username = effectiveUsername.value;
    const config = getDeviceLockConfig();

    if (!config) {
        showToast('Device Screen Lock is not set up on this device');
        return;
    }

    unlocking.value = true;

    decryptSecretWithDeviceLock(config).then(async secret => {
        if (unlockTokenBySecret(username, secret)) {
            await unlockAtRestEncryption(secret);
            handleUnlocked();
        } else {
            unlocking.value = false;
            showToast('Failed to unlock with device screen lock');
        }
    }).catch(error => {
        unlocking.value = false;
        logger.error('failed to unlock with device screen lock', error);
        const detail = error instanceof Error ? error.message : String(error || '');
        showToast(detail ? `${tt('Failed to authenticate with device screen lock')}: ${detail}` : tt('Failed to authenticate with device screen lock'));

        // For device+pin, fall back to App PIN input (keep device unlock button visible to retry)
        if (effectiveLockType.value === 'device+pin') {
            deviceUnlockFailed.value = true;
        }
        // Device-only lock has no PIN fallback; offer the re-login escape hatch
        else if (effectiveLockType.value === 'device') {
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
    // Initialize lockout state
    pinLockout.value = isPinLockedOut();
    pinLockoutRemaining.value = getPinLockoutRemainingSeconds();
    pinFailedAttempts.value = getPinFailedAttempts();

    // Native: wait briefly so FragmentActivity is fully resumed before showing BiometricPrompt
    if (isNativePlatform && isDeviceApplicationLockType(effectiveLockType.value) && hasDeviceLockConfig() && !pinLockout.value) {
        setTimeout(() => {
            if (!unlocking.value) {
                unlockByDevice();
            }
        }, 250);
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
    ).then(async ({ id, userName, userSecret }) => {
        if (unlockTokenByWebAuthn(id, userName, userSecret)) {
            const unlockedSecret = getUserAppLockState()?.secret;
            if (unlockedSecret) {
                await unlockAtRestEncryption(unlockedSecret);
            }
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

    // Block if currently locked out
    if (pinLockout.value) {
        showToast(`Too many failed attempts. Try again in ${pinLockoutRemaining.value} second(s).`);
        return;
    }

    const router = props.f7router;
    const username = effectiveUsername.value;

    try {
        if (unlockTokenByPinCode(username, pinCode)) {
            // Successful unlock — reset failed attempts
            resetPinFailedAttempts();
            pinLockout.value = false;
            pinLockoutRemaining.value = 0;
            pinFailedAttempts.value = 0;

            unlocking.value = true;
            showLoading(() => unlocking.value);

            const unlockedSecret = getUserAppLockState()?.secret;
            const unlockPromise = unlockedSecret ? unlockAtRestEncryption(unlockedSecret) : Promise.resolve();

            unlockPromise.then(() => doAfterUnlocked()).then(unlockHint => {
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
            // Failed attempt — record and check lockout
            const isLockedOut = recordPinFailedAttempt();
            pinFailedAttempts.value = getPinFailedAttempts();

            if (isLockedOut) {
                pinLockout.value = true;
                pinLockoutRemaining.value = getPinLockoutRemainingSeconds();
                showToast(`Incorrect PIN code. Too many failed attempts. Try again in ${pinLockoutRemaining.value} second(s).`);
            } else {
                const remaining = MAX_PIN_FAILED_ATTEMPTS - pinFailedAttempts.value;
                logger.error('failed to unlock with pin code');
                showToast(`Incorrect PIN code. ${remaining} attempt(s) remaining before lockout.`);
            }
        }
    } catch (ex) {
        logger.error('failed to unlock with pin code', ex);
        showToast('Incorrect PIN code');
    }
}
</script>
