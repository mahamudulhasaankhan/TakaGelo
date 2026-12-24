<template>
    <f7-app v-bind="f7params">
        <f7-view id="main-view" main url="/"></f7-view>
    </f7-app>

    <!-- First-time setup popup — attractive modal, covers whole screen, nothing behind -->
    <f7-popup
        v-model:opened="showSetupPopup"
        backdrop
        close-on-escape="false"
        close-by-outside-click="false"
        class="setup-popup"
    >
        <div class="setup-popup-content">
            <div class="setup-popup-header">
                <img :src="APPLICATION_LOGO_PATH" alt="logo" class="setup-logo" />
                <h1 class="setup-title">{{ tt('Welcome') }}</h1>
            </div>
            <p class="setup-subtitle">{{ tt('Please enter your name to get started.') }}</p>
            <f7-list form strong inset dividers class="margin-vertical-half">
                <f7-list-input
                    type="text"
                    autocomplete="name"
                    clear-button
                    :label="tt('Name')"
                    :placeholder="tt('Your name')"
                    v-model:value="setupName"
                ></f7-list-input>
            </f7-list>
            <f7-list-item>
                <f7-button fill color="primary" @click="saveSetupName">{{ tt('Save') }}</f7-button>
            </f7-list-item>
        </div>
    </f7-popup>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';

import type { Framework7Parameters, Notification, Actions, Dialog, Popover, Popup, Sheet } from 'framework7/types';
import { f7ready } from 'framework7-vue';
import routes from './router/mobile.ts';

import { useI18n } from '@/locales/helpers.ts';

import { useRootStore } from '@/stores/index.ts';
import { useSettingsStore } from '@/stores/setting.ts';
import { useEnvironmentsStore } from '@/stores/environment.ts';
import { useUserStore } from '@/stores/user.ts';
import { useTokensStore } from '@/stores/token.ts';
import { useExchangeRatesStore } from '@/stores/exchangeRates.ts';
import { useAppUpdateStore } from '@/stores/appUpdate.ts';

import { APPLICATION_LOGO_PATH } from '@/consts/asset.ts';
import { ThemeType } from '@/core/theme.ts';

import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';

import { isFunction } from '@/lib/common.ts';
import { isProduction } from '@/lib/version.ts';
import { getTheme, isEnableSwipeBack, isEnableAnimate } from '@/lib/settings.ts';
import { initMapProvider } from '@/lib/map/index.ts';
import { isUserLogined, isUserUnlocked } from '@/lib/userstate.ts';
import { getLocalStore, isLocalModeEnabled } from '@/lib/local/adapter.ts';
import { runDailyAutoBackupIfNeeded } from '@/lib/local/drive.ts';
import { updateMapCacheExpiration, updateTransactionPictureCacheExpiration } from '@/lib/cache.ts';
import { setExpenseAndIncomeAmountColor } from '@/lib/ui/common.ts';
import { isiOSHomeScreenMode, isModalShowing, setAppFontSize, useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import logger from '@/lib/logger.ts';

const { tt, getCurrentLanguageInfo, setLanguage, initLocale } = useI18n();
const { showToast, showAlert, showConfirm } = useI18nUIComponents();

const rootStore = useRootStore();
const settingsStore = useSettingsStore();
const environmentsStore = useEnvironmentsStore();
const userStore = useUserStore();
const tokensStore = useTokensStore();
const exchangeRatesStore = useExchangeRatesStore();
const appUpdateStore = useAppUpdateStore();

const f7params = ref<Framework7Parameters>({
    name: 'TakaGelo',
    theme: 'ios',
    colors: {
        primary: '#c67e48'
    },
    routes: routes,
    darkMode: (() => {
        let darkMode: boolean | string = 'auto';

        if (getTheme() === ThemeType.Light) {
            darkMode = false;
        } else if (getTheme() === ThemeType.Dark) {
            darkMode = true;
        }

        return darkMode;
    })(),
    touch: {
        disableContextMenu: true,
        tapHold: true
    },
    // No service worker inside the native shell: the APK already ships every
    // asset, and a cached worker only risks serving stale JS after updates.
    serviceWorker: {
        path: !Capacitor.isNativePlatform() && isProduction() ? './sw.js' : undefined,
        scope: './',
    },
    actions: {
        animate: isEnableAnimate(),
        backdrop: true,
        closeOnEscape: true
    },
    dialog: {
        // @ts-expect-error there is an "animate" field in dialog parameters, but it is not declared in the type definition file
        animate: isEnableAnimate(),
        backdrop: true
    },
    popover: {
        animate: isEnableAnimate(),
        backdrop: true,
        closeOnEscape: true
    },
    popup: {
        animate: isEnableAnimate(),
        backdrop: true,
        closeOnEscape: true,
        swipeToClose: true
    },
    sheet: {
        animate: isEnableAnimate(),
        backdrop: true,
        closeOnEscape: true
    },
    smartSelect: {
        routableModals: false
    },
    view: {
        animate: isEnableAnimate(),
        browserHistory: !isiOSHomeScreenMode(),
        browserHistoryInitialMatch: true,
        browserHistoryAnimate: false,
        iosSwipeBack: isEnableSwipeBack(),
        iosSwipeBackAnimateShadow: false,
        mdSwipeBack: isEnableSwipeBack(),
        mdSwipeBackAnimateShadow: false
    }
});

const notification = ref<Notification.Notification | null>(null);

// First-time setup popup state
const showSetupPopup = ref<boolean>(false);
const setupName = ref<string>('');
const setupSaving = ref<boolean>(false);

const hasPushPopupBackdrop = ref<boolean | undefined>(undefined);
const hasBackdrop = ref<boolean | undefined>(undefined);
const currentNotificationContent = computed<string | null>(() => rootStore.currentNotification);

function setThemeColorMeta(darkMode: boolean | undefined): void {
    if (hasPushPopupBackdrop.value) {
        document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#000');
        return;
    }

    if (darkMode) {
        if (hasBackdrop.value) {
            document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#0b0b0b');
        } else {
            document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#121212');
        }
    } else {
        if (hasBackdrop.value) {
            document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#949495');
        } else {
            document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#f6f6f8');
        }
    }
}

function onBackdropChanged(element: { push?: boolean, opened?: boolean }): void {
    if (element.push) {
        hasPushPopupBackdrop.value = element.opened;
    } else {
        hasBackdrop.value = element.opened;
    }

    setThemeColorMeta(environmentsStore.framework7DarkMode);
}

function initNativeShell(): void {
    if (!Capacitor.isNativePlatform()) {
        return;
    }

    // Drop any service worker a previous web/APK build may have left behind,
    // together with its caches, so updated assets are served fresh.
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations()
            .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
            .catch(error => logger.error('failed to unregister stale service workers', error));
    }

    if ('caches' in window) {
        caches.keys()
            .then(keys => Promise.all(keys.map(key => caches.delete(key))))
            .catch(error => logger.error('failed to clear stale caches', error));
    }

    // Android hardware/gesture back: close overlays first, then navigate
    // back inside the app, and require double-back on the root page to minimize.
    let lastBackPressedAt = 0;

    void CapacitorApp.addListener('backButton', ({ canGoBack }) => {
        if (isModalShowing() > 0) {
            f7ready((f7) => {
                f7.actions.close('.actions-modal.modal-in', false);
                f7.dialog.close('.dialog.modal-in', false);
                f7.popover.close('.popover.modal-in', false);
                f7.popup.close('.popup.modal-in', false);
                f7.sheet.close('.sheet-modal.modal-in', false);
            });
            return;
        }

        f7ready((f7) => {
            const view = f7.views.main;

            if (view && view.router.history.length > 1) {
                lastBackPressedAt = 0;
                view.router.back();
                return;
            }

            if (canGoBack) {
                lastBackPressedAt = 0;
                window.history.back();
                return;
            }

            const now = Date.now();
            if (now - lastBackPressedAt < 2000) {
                lastBackPressedAt = 0;
                void CapacitorApp.minimizeApp();
            } else {
                lastBackPressedAt = now;
                f7.toast.create({
                    text: 'Press back again to exit',
                    closeTimeout: 2000,
                    position: 'bottom'
                }).open();
            }
        });
    });
}

let webAppUpdatePromptShown: boolean = false;

async function installDownloadedAppUpdate(): Promise<void> {
    try {
        const started = await appUpdateStore.installDownloaded();

        if (!started) {
            showAlert(tt('Please allow installing unknown apps for TakaGelo, then try again'));
        }
    } catch (error) {
        showAlert(`${tt('Install failed')}<br/>${error instanceof Error ? error.message : String(error)}`);
    }
}

async function initNativeAppUpdateFlow(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
        return;
    }

    await appUpdateStore.checkOnStartup();

    if (!appUpdateStore.hasUpdate || appUpdateStore.isSnoozed) {
        return;
    }

    // Let the app UI settle before prompting
    await new Promise(resolve => setTimeout(resolve, 1200));

    if (appUpdateStore.isDownloaded) {
        showConfirm(
            tt('Update downloaded. Install now?'),
            () => { void installDownloadedAppUpdate(); },
            () => appUpdateStore.snoozeCurrentUpdate()
        );
        return;
    }

    showConfirm(
        `${tt('Update Available')}: v${appUpdateStore.latestVersion}`,
        async () => {
            const downloadedOk = await appUpdateStore.downloadUpdate();

            if (downloadedOk) {
                // User already tapped Update: go straight to the system installer
                void installDownloadedAppUpdate();
            } else {
                showAlert(`${tt('Download failed')}<br/>${appUpdateStore.downloadError || ''}`);
            }
        },
        () => appUpdateStore.snoozeCurrentUpdate()
    );
}

function initWebAppUpdatePrompt(): void {
    if (Capacitor.isNativePlatform() || !('serviceWorker' in navigator)) {
        return;
    }

    // The service worker calls skipWaiting(), so a waiting-worker prompt never
    // fires; controllerchange is the signal that new assets are in place.
    const hadController = !!navigator.serviceWorker.controller;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || webAppUpdatePromptShown) {
            return;
        }

        webAppUpdatePromptShown = true;
        showConfirm(
            tt('A new version is available. Reload the app to update?'),
            () => location.reload(),
            () => { webAppUpdatePromptShown = false; }
        );
    });
}

onMounted(() => {
    initNativeShell();
    void initNativeAppUpdateFlow();
    initWebAppUpdatePrompt();
    setAppFontSize(settingsStore.appSettings.fontSize);
    void runDailyAutoBackupIfNeeded(getLocalStore());

    f7ready((f7) => {
        environmentsStore.framework7DarkMode = f7.darkMode;
        setThemeColorMeta(f7.darkMode);

        f7.on('actionsOpen', (actions: Actions.Actions) => onBackdropChanged(actions));
        f7.on('actionsClose', (actions: Actions.Actions) => onBackdropChanged(actions));
        f7.on('dialogOpen', (dialog: Dialog.Dialog) => onBackdropChanged(dialog));
        f7.on('dialogClose', (dialog: Dialog.Dialog) => onBackdropChanged(dialog));
        f7.on('popoverOpen', (popover: Popover.Popover) => onBackdropChanged(popover));
        f7.on('popoverClose', (popover: Popover.Popover) => onBackdropChanged(popover));
        f7.on('popupOpen', (popup: Popup.Popup) => onBackdropChanged(popup));
        f7.on('popupClose', (popup: Popup.Popup) => onBackdropChanged(popup));
        f7.on('sheetOpen', (sheet: Sheet.Sheet) => onBackdropChanged(sheet));
        f7.on('sheetClose', (sheet: Sheet.Sheet) => onBackdropChanged(sheet));

        f7.on('pageBeforeOut', () => {
            if (isModalShowing()) {
                f7.actions.close('.actions-modal.modal-in', false);
                f7.dialog.close('.dialog.modal-in', false);
                f7.popover.close('.popover.modal-in', false);
                f7.popup.close('.popup.modal-in', false);
                f7.sheet.close('.sheet-modal.modal-in', false);
            }
        });

        f7.on('darkModeChange', (darkMode) => {
            environmentsStore.framework7DarkMode = darkMode;
            setThemeColorMeta(darkMode);
        });
    });

    document.addEventListener('DOMContentLoaded', () => {
        const languageInfo = getCurrentLanguageInfo();
        initMapProvider(languageInfo?.alternativeLanguageTag);
    });

    document.addEventListener('dragstart', (e) => {
        if (!e.target || !('closest' in e.target) || !isFunction(e.target.closest) || !e.target.closest('.dragenabled')) {
            e.preventDefault();
        }
    }, true);
});

watch(currentNotificationContent, (newValue) => {
    if (notification.value) {
        notification.value.close();
        // @ts-expect-error there is an "destroy" function in the Notification component, but it is not defined in the type definition file
        // see https://framework7.io/docs/notification
        notification.value.destroy();
        notification.value = null;
    }

    if (newValue) {
        f7ready((f7) => {
            notification.value = f7.notification.create({
                icon: `<img alt="logo" src="${APPLICATION_LOGO_PATH}" />`,
                title: tt('global.app.title'),
                text: newValue,
                closeOnClick: true,
                on: {
                    close() {
                        rootStore.setNotificationContent(null);
                    }
                }
            }).open();
        });
    }
});

function saveSetupName(): void {
    const name = (setupName.value || '').trim();

    if (!name) {
        showToast(tt('Name cannot be blank'));
        return;
    }

    setupSaving.value = true;
    showLoading(() => setupSaving.value);

    rootStore.updateUserProfile({
        nickname: name,
        username: name || 'user'
    }).then(response => {
        showToast('Name saved successfully');
        showSetupPopup.value = false;
        setupName.value = '';
        localStorage.setItem('takagelo_onboarding_step', '1');
        f7ready((f7) => {
            f7.views.main.router.navigate('/setup/account', {
                clearPreviousHistory: true,
                browserHistory: false,
            });
        });
    }).catch(error => {
        setupSaving.value = false;
        hideLoading();

        if (!error.processed) {
            showToast(error.message || error);
        }
    }).finally(() => {
        setupSaving.value = false;
        hideLoading();
    });
}

initLocale(userStore.currentUserLanguage, settingsStore.appSettings.timeZone).then(localeDefaultSettings => {
    settingsStore.updateLocalizedDefaultSettings(localeDefaultSettings);
}).catch(error => {
    logger.error('failed to initialize locale', error);

    if (!error.processed) {
        showToast(error.message || error);
    }
});

setExpenseAndIncomeAmountColor(userStore.currentUserExpenseAmountColor, userStore.currentUserIncomeAmountColor);

if (isUserLogined()) {
    if (!settingsStore.appSettings.applicationLock || isUserUnlocked()) {
        // refresh token if user is logined
        tokensStore.refreshTokenAndRevokeOldToken().then(response => {
            const user = response.user;
            const languageSettings = user ? setLanguage(user.language).catch(error => {
                if (!error.processed) {
                    showToast(error.message || error);
                }

                return Promise.reject(error);
            }) : Promise.reject();

            languageSettings.then(localeDefaultSettings => {
                settingsStore.updateLocalizedDefaultSettings(localeDefaultSettings);
            }).finally(() => {
                if (user) {
                    setExpenseAndIncomeAmountColor(user.expenseAmountColor, user.incomeAmountColor);

                    // First-time onboarding flow
                    const onboardingCompleted = localStorage.getItem('takagelo_onboarding_completed') === 'true';

                    if (!user.nickname || !user.nickname.trim()) {
                        // No name yet — show name popup
                        showSetupPopup.value = true;
                    } else if (!onboardingCompleted) {
                        // Has name but onboarding not completed — go to setup step
                        const step = localStorage.getItem('takagelo_onboarding_step');
                        if (step === '1' || step === '2') {
                            f7ready((f7) => {
                                f7.views.main.router.navigate('/setup/category', {
                                    clearPreviousHistory: true,
                                    browserHistory: false,
                                });
                            });
                        } else {
                            f7ready((f7) => {
                                f7.views.main.router.navigate('/setup/account', {
                                    clearPreviousHistory: true,
                                    browserHistory: false,
                                });
                            });
                        }
                    }

                    if (response.notificationContent) {
                        rootStore.setNotificationContent(response.notificationContent);
                    }
                }

                updateMapCacheExpiration(settingsStore.appSettings.mapCacheExpiration);
                updateTransactionPictureCacheExpiration(settingsStore.appSettings.transactionPictureCacheExpiration);
                exchangeRatesStore.removeExpiredExchangeRates(true);
                exchangeRatesStore.autoUpdateExchangeRatesData();
            });
        }).catch(error => {
            logger.error('failed to refresh token', error);
        });
    }
} else if (isLocalModeEnabled()) {
    // Offline app with no login screen: create the local profile automatically
    // on first launch (the local adapter answers authorize.json on-device).
    rootStore.authorize({ loginName: 'user', password: '' }).then(authResponse => {
        if (authResponse.user) {
            setExpenseAndIncomeAmountColor(authResponse.user.expenseAmountColor, authResponse.user.incomeAmountColor);

            const onboardingCompleted = localStorage.getItem('takagelo_onboarding_completed') === 'true';

            if (!authResponse.user.nickname || !authResponse.user.nickname.trim()) {
                // No name yet — show name popup
                showSetupPopup.value = true;
            } else if (!onboardingCompleted) {
                // Has name but onboarding not completed — go to setup step
                const step = localStorage.getItem('takagelo_onboarding_step');
                if (step === '2' || step === '3') {
                    f7ready((f7) => {
                        f7.views.main.router.navigate('/setup/category', {
                            clearPreviousHistory: true,
                            browserHistory: false,
                        });
                    });
                } else {
                    f7ready((f7) => {
                        f7.views.main.router.navigate('/setup/account', {
                            clearPreviousHistory: true,
                            browserHistory: false,
                        });
                    });
                }
            }
        }
    }).catch(error => {
        logger.error('failed to create local profile', error);
    });
}
</script>

<style scoped>
.setup-popup {
    --f7-popup-bg-color: #ffffff;
}

.setup-popup-content {
    text-align: center;
    padding: 32px 24px;
    max-width: 400px;
    margin: 0 auto;
}

.setup-popup-header {
    margin-bottom: 24px;
}

.setup-logo {
    width: 80px;
    height: 80px;
    border-radius: 20px;
    margin-bottom: 16px;
    display: block;
    margin-left: auto;
    margin-right: auto;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.setup-title {
    font-size: 28px;
    font-weight: 700;
    color: #1a1a1a;
    margin: 0 0 8px 0;
    letter-spacing: -0.5px;
}

.setup-subtitle {
    font-size: 16px;
    color: #666666;
    margin: 0 0 24px 0;
    line-height: 1.5;
}

.setup-popup-content .list-input {
    margin-bottom: 8px;
}

.setup-popup-content .button {
    width: 100%;
    font-size: 16px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}
</style>
