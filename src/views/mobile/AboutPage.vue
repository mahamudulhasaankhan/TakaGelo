<template>
    <f7-page>
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('About')"></f7-nav-title>
            <f7-nav-right :class="{ 'navbar-hidden-icon': clientVersionMatchServerVersion && !forceShowRefreshBrowserCacheMenu }">
                <f7-link icon-f7="" v-if="clientVersionMatchServerVersion && !forceShowRefreshBrowserCacheMenu"/>
                <f7-link icon-f7="ellipsis" :aria-label="tt('More')" @click="showDiagnosisActionSheet = true"
                         v-else-if="!clientVersionMatchServerVersion || forceShowRefreshBrowserCacheMenu"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-block-title class="margin-top">{{ tt('global.app.title') }}</f7-block-title>
        <f7-block class="about-page-tagline">{{ tt('global.app.tagline') }}</f7-block>
        <f7-list strong inset dividers>
            <!-- Auto Update On / Off toggle at the top -->
            <f7-list-item :title="tt('Auto Update')" link="#" @click="toggleAutoUpdate">
                <template #after>
                    <f7-toggle :checked="autoUpdateEnabled" @toggle:change="toggleAutoUpdate"></f7-toggle>
                </template>
            </f7-list-item>

            <f7-list-item :title="tt('Version')" :after="clientVersion" @click="showVersion"></f7-list-item>

            <!-- Check for Update -->
            <f7-list-item :title="tt('App Update')"
                          :after="updateState.checking ? tt('Checking...') : (updateState.updateAvailable ? tt('Update Available') : tt('Check for Update'))"
                          link="#"
                          @click="handleCheckForUpdate"></f7-list-item>

            <!-- Download APK (shown when an update is available and not yet downloaded) -->
            <f7-list-item v-if="updateState.updateAvailable && !updateState.downloaded"
                          :title="tt('Download APK')"
                          :after="updateState.latestVersion"
                          link="#"
                          @click="handleDownloadAPK"></f7-list-item>

            <!-- Download progress (shown while downloading) -->
            <f7-list-item v-if="updateState.downloading">
                <template #title>
                    <div class="download-progress-row">
                        <span>{{ tt('Downloading...') }}</span>
                        <span class="download-progress-percent">{{ updateState.downloadProgress }}%</span>
                    </div>
                </template>
                <template #after>
                    <f7-progressbar :progress="updateState.downloadProgress"></f7-progressbar>
                </template>
            </f7-list-item>

            <!-- Install Update (shown after download completed) -->
            <f7-list-item v-if="updateState.downloaded && !updateState.installed"
                          :title="tt('Install Update')"
                          :after="updateState.latestVersion"
                          link="#"
                          @click="handleInstallUpdate"></f7-list-item>

            <!-- Restart App (shown after install completed) -->
            <f7-list-item v-if="updateState.installed"
                          :title="tt('Restart App')"
                          link="#"
                          @click="handleRestartApp"></f7-list-item>

            <f7-list-item :title="tt('Update Logs')" link="#" @click="showUpdateLog"></f7-list-item>
            <f7-list-item :title="tt('Build Time')" :after="clientBuildTime" v-if="clientBuildTime"></f7-list-item>
            <f7-list-item :title="tt('Official Website')" link="#" @click="openExternalUrl('https://github.com/mahamudulhasaankhan/TakaGelo')"></f7-list-item>
            <f7-list-item :title="tt('Report Issue')" link="#" @click="openExternalUrl('https://github.com/mahamudulhasaankhan/TakaGelo/issues')"></f7-list-item>
            <f7-list-item :title="tt('License')" link="#" popup-open=".license-popup"></f7-list-item>
        </f7-list>

        <f7-block-title class="margin-top" v-if="exchangeRatesData && !isUserCustomExchangeRates">{{ tt('Exchange Rates Data') }}</f7-block-title>
        <f7-list strong inset dividers v-if="exchangeRatesData && !isUserCustomExchangeRates">
            <f7-list-item :title="tt('Provider')" :after="exchangeRatesData.dataSource" link="#"
                          @click="openExternalUrl(exchangeRatesData.referenceUrl)" v-if="exchangeRatesData.referenceUrl"></f7-list-item>
            <f7-list-item :title="tt('Provider')" :after="exchangeRatesData.dataSource" v-if="!exchangeRatesData.referenceUrl"></f7-list-item>
        </f7-list>

        <f7-block-title class="margin-top" v-if="mapProviderName">{{ tt('Map') }}</f7-block-title>
        <f7-list strong inset dividers v-if="mapProviderName">
            <f7-list-item :title="tt('Provider')" :after="mapProviderName" link="#"
                          @click="openExternalUrl(mapProviderWebsite)" v-if="mapProviderWebsite"></f7-list-item>
            <f7-list-item :title="tt('Provider')" :after="mapProviderName" v-if="!mapProviderWebsite"></f7-list-item>
        </f7-list>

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
                    <p class="margin-top margin-bottom">
                        <span>TakaGelo also contains additional third party software and illustration.</span><br/>
                        <span>All the third party software / illustration included or linked is redistributed under the terms and conditions of their original licenses.</span>
                    </p>
                    <p :key="licenseInfo.name" v-for="licenseInfo in thirdPartyLicenses">
                        <strong>{{ licenseInfo.name }}</strong>
                        <br v-if="licenseInfo.copyright"/><span v-if="licenseInfo.copyright">{{ licenseInfo.copyright }}</span>
                        <br v-if="licenseInfo.licenseUrl"/><span class="work-break-all" v-if="licenseInfo.licenseUrl">{{ licenseInfo.license || 'License' }}: {{ licenseInfo.licenseUrl }}</span>
                        <br v-if="licenseInfo.url"/><span class="work-break-all" v-if="licenseInfo.url">{{ licenseInfo.url }}</span>
                    </p>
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
import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, isiOSHomeScreenMode, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { useAboutPageBase } from '@/views/base/AboutPageBase.ts';
import { useSettingsStore } from '@/stores/setting.ts';

import { isWebAuthnCompletelySupported } from '@/lib/webauthn.ts';
import { getStringifiedServerSetting } from '@/lib/server_settings.ts';
import { checkForUpdate as checkAppUpdate, downloadAPK, installAPK, checkInstallPermission, openInstallPermissionSettings, restartApp, getDefaultUpdateState, type UpdateState } from '@/lib/appUpdate.ts';

const { tt } = useI18n();
const { showAlert, showToast, openExternalUrl } = useI18nUIComponents();
const settingsStore = useSettingsStore();
const {
    clientVersion,
    clientVersionMatchServerVersion,
    serverDisplayVersion,
    clientBuildTime,
    exchangeRatesData,
    isUserCustomExchangeRates,
    mapProviderName,
    mapProviderWebsite,
    licenseLines,
    thirdPartyLicenses,
    refreshBrowserCache,
    init
} = useAboutPageBase();

const showDiagnosisActionSheet = ref<boolean>(false);
const versionClickCount = ref<number>(0);
const diagnosisInformation = ref<string>('');
const showDiagnosisInformationSheet = ref<boolean>(false);

const forceShowRefreshBrowserCacheMenu = computed<boolean>(() => versionClickCount.value >= 5);

const autoUpdateEnabled = computed<boolean>({
    get: () => settingsStore.appSettings.autoUpdateApp,
    set: (value) => settingsStore.setAutoUpdateApp(value),
});

const updateState = ref<UpdateState>(getDefaultUpdateState());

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
    let versionMessage = `${tt('Frontend Version')}: ${clientVersion}`;

    if (serverDisplayVersion.value) {
        versionMessage += `<br/>${tt('Backend Version')}: ${serverDisplayVersion.value}`;
    }

    versionClickCount.value++;

    if (serverDisplayVersion.value && serverDisplayVersion.value !== 'unknown' && serverDisplayVersion.value !== clientVersion) {
        showAlert(versionMessage);
    }
}

async function toggleAutoUpdate(): Promise<void> {
    autoUpdateEnabled.value = !autoUpdateEnabled.value;
    settingsStore.setAutoUpdateApp(autoUpdateEnabled.value);
    showToast(autoUpdateEnabled.value ? tt('Auto Update On') : tt('Auto Update Off'));
}

async function handleCheckForUpdate(): Promise<void> {
    updateState.value = { ...updateState.value, checking: true, checkingError: null };

    const info = await checkAppUpdate();

    updateState.value = {
        ...updateState.value,
        checking: false,
        updateAvailable: info.available,
        latestVersion: info.latestVersion,
        currentVersion: info.currentVersion,
        downloadUrl: info.downloadUrl,
        releaseNotes: info.releaseNotes,
        checkingError: info.error,
    };

    if (info.error) {
        showAlert(`${tt('Update check skipped')}<br/>${info.error}`);
    } else if (info.available) {
        showAlert(`${tt('Update Available')}: ${info.latestVersion}<br/><br/>` +
                  `${tt('Tap Download APK to install it')}`);
    } else {
        showAlert(`${tt('No updates available')}<br/>` +
                  `${tt('Current Version')}: ${info.currentVersion}`);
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
        await downloadAPK(downloadUrl, (percent) => {
            updateState.value = { ...updateState.value, downloadProgress: percent };
        });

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
        await installAPK('TakaGelo.apk');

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

function showUpdateLog(): void {
    const notes = updateState.value.releaseNotes;

    if (notes && notes.trim().length > 0) {
        showAlert(`${tt('Update Logs')} (v${updateState.value.latestVersion})<br/><br/>` +
                  notes.replace(/\n/g, '<br/>'));
    } else {
        showAlert(`${tt('Update Logs')}<br/><br/>` +
                  `${tt('No release notes available')}`);
    }
}

function onDiagnosisInformationCopied(): void {
    showToast('Data copied');
}

init();
</script>

<style>
.about-page-tagline {
    margin: 0 16px 8px;
    padding: 0;
    color: var(--f7-block-footer-text-color);
}

.download-progress-row {
    display: flex;
    justify-content: space-between;
    width: 100%;
}

.download-progress-percent {
    font-size: 12px;
    font-weight: 600;
    color: var(--f7-theme-dark-color);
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
