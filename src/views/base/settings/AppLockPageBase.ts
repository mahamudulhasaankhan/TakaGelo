import { ref, computed } from 'vue';

import { Capacitor } from '@capacitor/core';

import { useSettingsStore } from '@/stores/setting.ts';

import { isWebAuthnCompletelySupported } from '@/lib/webauthn.ts';
import { isDeviceLockAvailable } from '@/lib/deviceLock.ts';

export function useAppLockPageBase() {
    const settingsStore = useSettingsStore();

    const isSupportedWebAuthn = ref<boolean>(false);
    const isNativeDeviceLockAvailable = ref<boolean>(false);
    const isNativePlatform: boolean = Capacitor.isNativePlatform();

    const isEnableApplicationLock = computed<boolean>({
        get: () => settingsStore.appSettings.applicationLock,
        set: (value) => settingsStore.setEnableApplicationLock(value)
    });

    const isEnableApplicationLockWebAuthn = computed<boolean>({
        get: () => settingsStore.appSettings.applicationLockWebAuthn,
        set: (value) => settingsStore.setEnableApplicationLockWebAuthn(value)
    });

    const applicationLockType = computed<string>({
        get: () => settingsStore.appSettings.applicationLockType,
        set: (value) => settingsStore.setApplicationLockType(value)
    });

    // Device unlock = native biometric/device-credential prompt on Android,
    // WebAuthn (fingerprint / Windows Hello / platform authenticator) on web.
    const isDeviceUnlockAvailable = computed<boolean>(() => isNativePlatform ? isNativeDeviceLockAvailable.value : isSupportedWebAuthn.value);

    isWebAuthnCompletelySupported().then(result => {
        isSupportedWebAuthn.value = result;
    });

    if (isNativePlatform) {
        isDeviceLockAvailable().then(result => {
            isNativeDeviceLockAvailable.value = result;
        });
    }

    return {
        // states
        isSupportedWebAuthn,
        isNativePlatform,
        // computed states
        isEnableApplicationLock,
        isEnableApplicationLockWebAuthn,
        applicationLockType,
        isDeviceUnlockAvailable
    };
}
