<template>
    <f7-page>
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('About')"></f7-nav-title>
            <f7-nav-right :class="{ 'navbar-hidden-icon': clientVersionMatchServerVersion && !forceShowRefreshBrowserCacheMenu }">
                <f7-link icon-f7="" aria-hidden="true" tabindex="-1" v-if="clientVersionMatchServerVersion && !forceShowRefreshBrowserCacheMenu"/>
                <f7-link icon-f7="ellipsis" :aria-label="tt('More')" @click="showDiagnosisActionSheet = true"
                         v-else-if="!clientVersionMatchServerVersion || forceShowRefreshBrowserCacheMenu"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-block strong inset class="about-hero text-align-center">
            <div class="about-hero-title">{{ tt('global.app.title') }}</div>
            <div class="about-hero-tagline">{{ tt('global.app.tagline') }}</div>
            <div class="about-hero-version">v{{ clientVersion }} · GPL-3.0</div>
        </f7-block>

        <f7-block-title>Developer</f7-block-title>
        <f7-list strong inset dividers>
            <f7-list-item title="Name" after="Mahamudul Hassan Khan"></f7-list-item>
            <f7-list-item title="GitHub" after="@mahamudulhasaankhan" link="#"
                          @click="openExternalUrl('https://github.com/mahamudulhasaankhan')"></f7-list-item>
            <f7-list-item title="Email" after="mahamudulhassank@gmail.com" link="#"
                          @click="openExternalUrl('mailto:mahamudulhassank@gmail.com')"></f7-list-item>
        </f7-list>

        <f7-block-title>App</f7-block-title>
        <f7-list strong inset dividers>
            <f7-list-item :title="tt('Version')" :after="clientVersion" @click="showVersion"></f7-list-item>

            <!-- Single System Update-style App Update entry (native APK only; web/PWA updates via service worker) -->
            <f7-list-item :title="tt('App Update')"
                          :after="updateRowStatus"
                          link="#"
                          v-if="isNativePlatform"
                          @click="openAppUpdatePopup"></f7-list-item>

            <f7-list-item :title="tt('Build Time')" :after="clientBuildTime" v-if="clientBuildTime"></f7-list-item>
            <f7-list-item :title="tt('Official Website')" link="#" @click="openExternalUrl('https://github.com/mahamudulhasaankhan/TakaGelo')"></f7-list-item>
            <f7-list-item :title="tt('Report Issue')" link="#" @click="openExternalUrl('https://github.com/mahamudulhasaankhan/TakaGelo/issues')"></f7-list-item>
            <f7-list-item :title="tt('License')" after="GPL-3.0" link="#" popup-open=".license-popup"></f7-list-item>
        </f7-list>

        <f7-block class="about-footer text-align-center">
            © {{ currentYear }} Mahamudul Hassan Khan
        </f7-block>

        <f7-popup push swipe-to-close class="app-update-popup" v-if="isNativePlatform"
                  :opened="showAppUpdatePopup"
                  @popup:closed="showAppUpdatePopup = false">
            <f7-page>
                <f7-navbar>
                    <div class="swipe-handler"></div>
                    <f7-nav-title :title="tt('App Update')"></f7-nav-title>
                    <f7-nav-right>
                        <f7-link popup-close>{{ tt('Close') }}</f7-link>
                    </f7-nav-right>
                </f7-navbar>

                <f7-block strong inset class="app-update-hero text-align-center">
                    <f7-icon f7="arrow_down_circle_fill" size="48" color="blue" v-if="updateState.updateAvailable || updateState.downloaded"></f7-icon>
                    <f7-icon f7="checkmark_circle_fill" size="48" color="green" v-else></f7-icon>

                    <div class="app-update-title margin-top-half">{{ updateHeroTitle }}</div>
                    <div class="app-update-subtitle">{{ updateHeroSubtitle }}</div>

                    <div class="app-update-progress margin-top" v-if="updateState.downloading">
                        <f7-progressbar :progress="updateState.downloadProgress"></f7-progressbar>
                        <div class="app-update-progress-text margin-top-half">
                            {{ tt('Downloading...') }} {{ updateState.downloadProgress }}%
                        </div>
                    </div>

                    <div class="app-update-error margin-top-half" v-if="updateErrorMessage">
                        {{ updateErrorMessage }}
                    </div>

                    <f7-button fill large round class="margin-top"
                               :disabled="isUpdateActionDisabled"
                               @click="handlePrimaryUpdateAction">
                        {{ updateActionButtonText }}
                    </f7-button>
                </f7-block>

                <f7-block-title>{{ tt('Settings') }}</f7-block-title>
                <f7-list strong inset dividers>
                    <f7-list-item :title="tt('Auto Update')">
                        <template #after>
                            <f7-toggle :checked="autoUpdateEnabled" @toggle:change="setAutoUpdate"></f7-toggle>
                        </template>
                    </f7-list-item>
                </f7-list>

                <template v-if="updateState.releaseNotes && updateState.releaseNotes.trim().length > 0">
                    <f7-block-title>{{ tt('Update Logs') }} (v{{ updateState.latestVersion }})</f7-block-title>
                    <f7-block strong inset class="app-update-notes">
                        <div :key="idx" v-for="(line, idx) in updateState.releaseNotes.split('\n')">
                            {{ line || '\u00A0' }}
                        </div>
                    </f7-block>
                </template>
            </f7-page>
        </f7-popup>

        <f7-popup push swipe-to-close class="license-popup">
            <f7-page>
                <f7-navbar>
                    <div class="swipe-handler"></div>
                    <f7-nav-title class="license-title">{{ tt('License') }}</f7-nav-title>
                </f7-navbar>
                <f7-block strong outline class="license-content no-margin-top">
                    <p>
                        <span :key="num" v-for="(line, num) in licenseLines"
                              :style="{ 'display': line ? 'initial' : 'block', 'padding' : line ? '0' : '0 0 1em 0' }">
                            {{ line }}
                        </span>
                    </p>
                    <hr/>
                    <div>
                        <strong>Project Maintainer</strong>
                        <div class="margin-top-half">
                            <f7-link target="_blank" @click="openExternalUrl('https://github.com/mahamudulhasaankhan')">@mahamudulhasaankhan</f7-link>
                        </div>
                    </div>
                </f7-block>
            </f7-page>
        </f7-popup>

        <f7-actions close-by-outside-click close-on-escape :opened="showDiagnosisActionSheet" @actions:closed="showDiagnosisActionSheet = false">
            <f7-actions-group>
                <f7-actions-button @click="refreshBrowserCache">{{ tt('Refresh Browser Cache') }}</f7-actions-button>
            </f7-actions-group>
            <f7-actions-group>
                <f7-actions-button @click="showDiagnosisInformation">{{ tt('Show Diagnosis Information') }}</f7-actions-button>
            </f7-actions-group>
            <f7-actions-group>
                <f7-actions-button bold close>{{ tt('Cancel') }}</f7-actions-button>
            </f7-actions-group>
        </f7-actions>

        <information-sheet :title="tt('Diagnosis Information')"
                           :information="diagnosisInformation"
                           :row-count="15"
                           :enable-copy="true"
                           v-model:show="showDiagnosisInformationSheet"
                           @info:copied="onDiagnosisInformationCopied">
        </information-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { Capacitor } from '@capacitor/core';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, isiOSHomeScreenMode, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { useAboutPageBase } from '@/views/base/AboutPageBase.ts';
import { useSettingsStore } from '@/stores/setting.ts';
import { useAppUpdateStore } from '@/stores/appUpdate.ts';

import { isWebAuthnCompletelySupported } from '@/lib/webauthn.ts';
import { getStringifiedServerSetting } from '@/lib/server_settings.ts';
import { checkForUpdateCached, downloadAPK, installAPK, checkInstallPermission, openInstallPermissionSettings, restartApp, getDefaultUpdateState, type UpdateState } from '@/lib/appUpdate.ts';

const { tt } = useI18n();
const { showAlert, showToast, openExternalUrl } = useI18nUIComponents();
const settingsStore = useSettingsStore();
const {
    clientVersion,
    clientVersionMatchServerVersion,
    serverDisplayVersion,
    clientBuildTime,
    licenseLines,
    refreshBrowserCache,
    init
} = useAboutPageBase();

const currentYear = new Date().getFullYear();

const showDiagnosisActionSheet = ref<boolean>(false);
const versionClickCount = ref<number>(0);
const diagnosisInformation = ref<string>('');
const showDiagnosisInformationSheet = ref<boolean>(false);

const forceShowRefreshBrowserCacheMenu = computed<boolean>(() => versionClickCount.value >= 5);

const autoUpdateEnabled = computed<boolean>({
    get: () => settingsStore.appSettings.autoUpdateApp,
    set: (value) => settingsStore.setAutoUpdateApp(value),
});

const appUpdateStore = useAppUpdateStore();
const isNativePlatform: boolean = Capacitor.isNativePlatform();

const updateState = ref<UpdateState>(getDefaultUpdateState());
const downloadedFilePath = ref<string>('');
const showAppUpdatePopup = ref<boolean>(false);

function seedUpdateStateFromStore(): void {
    const info = appUpdateStore.updateInfo;

    if (!info) {
        return;
    }

    updateState.value = {
        ...updateState.value,
        updateAvailable: info.available,
        latestVersion: info.latestVersion,
        currentVersion: info.currentVersion,
        downloadUrl: info.downloadUrl,
        releaseNotes: info.releaseNotes,
        downloaded: appUpdateStore.isDownloaded,
        downloading: appUpdateStore.downloading,
        downloadProgress: appUpdateStore.downloadProgress
    };

    if (appUpdateStore.isDownloaded && appUpdateStore.downloaded) {
        downloadedFilePath.value = appUpdateStore.downloaded.filePath;
    }
}

seedUpdateStateFromStore();

watch(() => appUpdateStore.updateInfo, () => seedUpdateStateFromStore());

const updateRowStatus = computed<string>(() => {
    if (updateState.value.checking) return tt('Checking...');
    if (updateState.value.downloading) return `${updateState.value.downloadProgress}%`;
    if (updateState.value.installing) return tt('Installing...');
    if (updateState.value.installed) return tt('Restart App');
    if (updateState.value.downloaded) return tt('Install Now');
    if (updateState.value.updateAvailable) return `v${updateState.value.latestVersion}`;
    return clientVersion;
});

const updateHeroTitle = computed<string>(() => {
    if (updateState.value.checking) return tt('Checking...');
    if (updateState.value.installed) return tt('Restart App');
    if (updateState.value.installing) return tt('Installing...');
    if (updateState.value.downloaded) return tt('Ready to install');
    if (updateState.value.downloading) return tt('Downloading...');
    if (updateState.value.updateAvailable) return `${tt('Update Available')}: v${updateState.value.latestVersion}`;
    if (updateState.value.currentVersion) return tt('No updates available');
    return tt('App Update');
});

const updateHeroSubtitle = computed<string>(() => {
    return `${tt('Current Version')}: ${clientVersion}`;
});

const updateActionButtonText = computed<string>(() => {
    if (updateState.value.checking) return tt('Checking...');
    if (updateState.value.downloading) return `${tt('Downloading...')} ${updateState.value.downloadProgress}%`;
    if (updateState.value.installing) return tt('Installing...');
    if (updateState.value.installed) return tt('Restart App');
    if (updateState.value.downloaded) return tt('Install Now');
    if (updateState.value.updateAvailable) return tt('Download Update');
    return tt('Check for Update');
});

const isUpdateActionDisabled = computed<boolean>(() => {
    return updateState.value.checking || updateState.value.downloading || updateState.value.installing;
});

const updateErrorMessage = computed<string | null>(() => {
    return updateState.value.installError || updateState.value.downloadError || updateState.value.checkingError || null;
});

function updateDiagnosisInformation(supportsWebAuthn: boolean, hasClipboardPermission: boolean, hasGeolocationPermission: boolean): void {
    diagnosisInformation.value =
        `TakaGelo Frontend Version: ${clientVersion}\n` +
        `TakaGelo Backend Version: ${serverDisplayVersion.value}\n` +
        `User Agent: ${navigator.userAgent}\n` +
        `Security Context: ${window.isSecureContext}\n` +
        `Standalone: ${isiOSHomeScreenMode()}\n` +
        `Service Worker Supported: ${!!navigator.serviceWorker}\n` +
        `Service Worker Active: ${!!navigator.serviceWorker && !!navigator.serviceWorker.controller ? 'Yes' : 'No'}\n` +
        `Service Worker State: ${!!navigator.serviceWorker && !!navigator.serviceWorker.controller ? navigator.serviceWorker.controller.state : 'N/A'}\n` +
        `Storage API Supported: ${!!navigator.storage}\n` +
        `WebAuthn API Supported: ${supportsWebAuthn}\n` +
        `Clipboard API Supported: ${!!navigator.clipboard}\n` +
        `Clipboard Permission Granted: ${hasClipboardPermission}\n` +
        `Geolocation API Supported: ${!!navigator.geolocation}\n` +
        `Geolocation Permission Granted: ${hasGeolocationPermission}\n` +
        `TakaGelo Server Settings:\n${getStringifiedServerSetting()}`;
}

function showDiagnosisInformation(): void {
    let loading: boolean = false;
    let supportsWebAuthn: boolean = false;
    let hasClipboardPermission: boolean = false;
    let hasGeolocationPermission: boolean = false;

    const promises: Promise<void>[] = [];

    promises.push(isWebAuthnCompletelySupported().then(() => {
        supportsWebAuthn = true;
    }).catch(() => {
        supportsWebAuthn = false;
    }));

    if (navigator.permissions && navigator.permissions.query) {
        loading = true;
        showLoading(() => loading);

        promises.push(navigator.permissions.query({ name: 'clipboard-read' as PermissionName }).then(result => {
            hasClipboardPermission = result.state === 'granted';
        }).catch(() => {
            hasClipboardPermission = false;
        }));

        promises.push(navigator.permissions.query({ name: 'geolocation' as PermissionName }).then(result => {
            hasGeolocationPermission = result.state === 'granted';
        }).catch(() => {
            hasGeolocationPermission = false;
        }));
    }

    if (promises.length > 0) {
        Promise.all(promises).finally(() => {
            loading = false;
            hideLoading();
            updateDiagnosisInformation(supportsWebAuthn, hasClipboardPermission, hasGeolocationPermission);
            showDiagnosisInformationSheet.value = true;
        });
    } else {
        updateDiagnosisInformation(supportsWebAuthn, hasClipboardPermission, hasGeolocationPermission);
        showDiagnosisInformationSheet.value = true;
    }
}

function showVersion(): void {
    versionClickCount.value++;

    if (!clientVersionMatchServerVersion.value && serverDisplayVersion.value && serverDisplayVersion.value !== 'unknown') {
        showAlert(`${tt('Frontend Version')}: ${clientVersion}<br/>` +
                  `${tt('Backend Version')}: ${serverDisplayVersion.value}`);
    }
}

function openAppUpdatePopup(): void {
    showAppUpdatePopup.value = true;
}

function setAutoUpdate(value: boolean): void {
    autoUpdateEnabled.value = value;
    showToast(value ? tt('Auto Update On') : tt('Auto Update Off'));

    // Turning Auto Update on with a pending update downloads it right away (install still needs confirmation)
    if (value && appUpdateStore.hasUpdate && !appUpdateStore.isDownloaded) {
        void appUpdateStore.downloadUpdate().then((downloadedOk) => {
            if (downloadedOk) {
                seedUpdateStateFromStore();
            }
        });
    }
}

async function handlePrimaryUpdateAction(): Promise<void> {
    if (updateState.value.installed) {
        await handleRestartApp();
    } else if (updateState.value.downloaded) {
        await handleInstallUpdate();
    } else if (updateState.value.updateAvailable) {
        await handleDownloadAPK();
    } else {
        await handleCheckForUpdate();
    }
}

async function handleCheckForUpdate(): Promise<void> {
    updateState.value = {
        ...updateState.value,
        checking: true,
        checkingError: null,
        downloadError: null,
        installError: null,
    };

    const info = await checkForUpdateCached(true);
    appUpdateStore.setUpdateInfo(info);

    updateState.value = {
        ...updateState.value,
        checking: false,
        updateAvailable: info.available,
        latestVersion: info.latestVersion,
        currentVersion: info.currentVersion,
        downloadUrl: info.downloadUrl,
        releaseNotes: info.releaseNotes,
        downloaded: appUpdateStore.isDownloaded,
        checkingError: info.error,
    };

    if (!info.error && !info.available) {
        showToast(tt('No updates available'));
    }
}

async function handleDownloadAPK(): Promise<void> {
    const downloadUrl = updateState.value.downloadUrl;

    if (!downloadUrl) {
        showAlert(`${tt('No download URL available')}`);
        return;
    }

    // Check install permission first (Android O+)
    const canInstall = await checkInstallPermission();
    updateState.value = { ...updateState.value, canInstallUnknownApps: canInstall };

    if (!canInstall) {
        await openInstallPermissionSettings();
        showAlert(`${tt('Please allow installing unknown apps for TakaGelo, then try again')}`);
        return;
    }

    updateState.value = {
        ...updateState.value,
        downloading: true,
        downloadProgress: 0,
        downloadError: null,
    };

    try {
        const result = await downloadAPK(downloadUrl, (percent) => {
            updateState.value = { ...updateState.value, downloadProgress: percent };
        });

        downloadedFilePath.value = result.path;
        appUpdateStore.markDownloaded(updateState.value.latestVersion, result.path);

        updateState.value = {
            ...updateState.value,
            downloading: false,
            downloaded: true,
        };

        showToast(tt('Download completed'));
    } catch (error) {
        updateState.value = {
            ...updateState.value,
            downloading: false,
            downloadError: error instanceof Error ? error.message : String(error),
        };
        showAlert(`${tt('Download failed')}<br/>${updateState.value.downloadError}`);
    }
}

async function handleInstallUpdate(): Promise<void> {
    updateState.value = {
        ...updateState.value,
        installing: true,
        installError: null,
    };

    try {
        await installAPK(downloadedFilePath.value || 'TakaGelo.apk');
        // Record and APK file are cleaned up on the next launch's update
        // check, once the installed version proves the update is in place.

        updateState.value = {
            ...updateState.value,
            installing: false,
            installed: true,
        };

        showToast(tt('APK installed'));
    } catch (error) {
        updateState.value = {
            ...updateState.value,
            installing: false,
            installError: error instanceof Error ? error.message : String(error),
        };
        showAlert(`${tt('Install failed')}<br/>${updateState.value.installError}`);
    }
}

async function handleRestartApp(): Promise<void> {
    await restartApp();
}

function onDiagnosisInformationCopied(): void {
    showToast('Data copied');
}

init();
</script>

<style>
.about-hero {
    margin-top: 16px;
    padding: 24px 16px;

    .about-hero-title {
        font-size: 24px;
        font-weight: 700;
        line-height: 1.2;
    }

    .about-hero-tagline {
        margin-top: 6px;
        font-size: 14px;
        color: var(--f7-block-footer-text-color);
    }

    .about-hero-version {
        display: inline-block;
        margin-top: 12px;
        padding: 4px 12px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        background: var(--f7-list-strong-bg-color, rgba(0, 0, 0, 0.06));
        color: var(--f7-theme-color);
        border: 1px solid var(--f7-list-item-border-color, rgba(128, 128, 128, 0.2));
    }
}

.about-footer {
    margin-top: 8px;
    margin-bottom: 24px;
    font-size: 12px;
    color: var(--f7-block-footer-text-color);
}

.app-update-popup {
    --f7-navbar-height: 60px;

    .app-update-hero {
        padding-top: 24px;
        padding-bottom: 24px;
    }

    .app-update-title {
        font-size: 20px;
        font-weight: 600;
    }

    .app-update-subtitle {
        margin-top: 4px;
        font-size: 14px;
        color: var(--f7-block-footer-text-color);
    }

    .app-update-progress-text {
        font-size: 13px;
        color: var(--f7-block-footer-text-color);
    }

    .app-update-error {
        font-size: 13px;
        color: var(--f7-color-red);
    }

    .app-update-notes {
        font-size: 14px;
        line-height: 1.5;
        word-break: break-word;
    }
}

.license-popup {
    --f7-navbar-height: 60px;

    .license-title {
        margin-top: 18px;
        font-size: var(--ebk-license-popup-title-font-size);
    }

    .license-content {
        font-size: var(--ebk-license-content-font-size);
    }
}

</style>
