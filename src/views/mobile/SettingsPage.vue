<template>
    <f7-page>
        <f7-navbar :title="tt('Settings')" :back-link="tt('Back')"></f7-navbar>

        <f7-block-title class="slim-section-title">{{ currentNickName }}</f7-block-title>
        <f7-list strong inset dividers class="slim-list">
            <f7-list-item :title="tt('User Profile and Preferences')" link="/user/profile"></f7-list-item>
            <f7-list-item :title="tt('Transaction Categories')" link="/category/all"></f7-list-item>
            <f7-list-item :title="tt('Transaction Tags')" link="/tag/list"></f7-list-item>
            <f7-list-item :title="tt('Friends & Splits')" link="/friend/list"></f7-list-item>
            <f7-list-item :title="tt('Transaction Templates')" link="/template/list"></f7-list-item>
            <f7-list-item :title="tt('Scheduled Transactions')" link="/schedule/list" v-if="isUserScheduledTransactionEnabled()"></f7-list-item>
            <f7-list-item :title="tt('Data Management')" link="/user/data/management"></f7-list-item>
        </f7-list>

        <f7-block-title class="slim-section-title">{{ tt('Application') }}</f7-block-title>
        <f7-list strong inset dividers class="settings-list slim-list">
            <f7-list-item
                link="#"
                :title="tt('Theme')"
                :after="findNameByValue(allThemes, currentTheme)"
                @click="showThemePopup = true"
            >
                <list-item-selection-popup value-type="item"
                                           key-field="value" value-field="value"
                                           title-field="name"
                                           :title="tt('Theme')"
                                           :enable-filter="true"
                                           :filter-placeholder="tt('Theme')"
                                           :filter-no-items-text="tt('No results')"
                                           :items="allThemes"
                                           v-model:show="showThemePopup"
                                           v-model="currentTheme">
                </list-item-selection-popup>
            </f7-list-item>

            <f7-list-item :title="tt('Text Size')" link="/settings/textsize"></f7-list-item>
            <f7-list-item :title="tt('Monthly Budget')" link="/settings/budget"></f7-list-item>

            <f7-list-item :title="tt('Application Lock')" :after="isEnableApplicationLock ? tt('Enabled') : tt('Disabled')" link="/app_lock"></f7-list-item>

            <f7-list-item :title="tt('Exchange Rates Data')" :after="exchangeRatesLastUpdateDate" link="/exchange_rates"></f7-list-item>

            <f7-list-item :title="tt('Preferences')" link="/settings/preferences"></f7-list-item>
            <f7-list-item
                link="#"
                :title="tt('Center Button')"
                :after="findNameByValue(allCenterButtonActions, currentCenterButtonAction)"
                @click="showCenterButtonPopup = true"
            >
                <list-item-selection-popup value-type="item"
                                           key-field="value" value-field="value"
                                           title-field="name"
                                           :title="tt('Center Button')"
                                           :items="allCenterButtonActions"
                                           v-model:show="showCenterButtonPopup"
                                           v-model="currentCenterButtonAction">
                </list-item-selection-popup>
                <template #footer>
                    <span>{{ tt('Center Voice opens a full-sentence entry form; the amount pad mic fills the current form in place.') }}</span>
                </template>
            </f7-list-item>
            <f7-list-item :title="tt('Statistics Settings')" link="/statistic/settings"></f7-list-item>
            <f7-list-item :title="tt('Settings Sync')" link="/settings/sync"></f7-list-item>
            <f7-list-item :title="tt('Google Drive Sync')" link="/settings/drive_sync"></f7-list-item>

            <f7-list-item>
                <template #after-title>
                    {{ tt('Enable Swipe Back') }}
                </template>
                <template #after>
                    <f7-toggle :checked="isEnableSwipeBack" @toggle:change="isEnableSwipeBack = $event"></f7-toggle>
                </template>
            </f7-list-item>

            <f7-list-item>
                <template #after-title>
                    {{ tt('Enable Animation') }}
                </template>
                <template #after>
                    <f7-toggle :checked="isEnableAnimate" @toggle:change="isEnableAnimate = $event"></f7-toggle>
                </template>
            </f7-list-item>

            <f7-list-item :title="tt('Browser Cache Management')" link="/settings/browser_caches"></f7-list-item>

            <f7-list-item :title="tt('About')" link="/about">
                <template #after>
                    <span v-if="appUpdateStore.showBadge" class="app-update-badge"></span>{{ version }}
                </template>
            </f7-list-item>
        </f7-list>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useAppSettingPageBase } from '@/views/base/settings/AppSettingsPageBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useExchangeRatesStore } from '@/stores/exchangeRates.ts';
import { useAppUpdateStore } from '@/stores/appUpdate.ts';

import { findNameByValue } from '@/lib/common.ts';
import { parseDateTimeFromUnixTime } from '@/lib/datetime.ts';
import { getClientDisplayVersion } from '@/lib/version.ts';
import { isUserScheduledTransactionEnabled } from '@/lib/server_settings.ts';
import { centerButtonAction, setCenterButtonAction, type CenterButtonAction } from '@/lib/quick_action.ts';

defineProps<{
    f7router: Router.Router;
}>();

const { tt, formatDateTimeToLongDate } = useI18n();
const { allThemes } = useAppSettingPageBase();

const settingsStore = useSettingsStore();
const userStore = useUserStore();
const exchangeRatesStore = useExchangeRatesStore();
const appUpdateStore = useAppUpdateStore();

const version = `${getClientDisplayVersion()}`;

const showThemePopup = ref<boolean>(false);
const showCenterButtonPopup = ref<boolean>(false);

const allCenterButtonActions = computed<{ name: string; value: CenterButtonAction }[]>(() => [
    { name: tt('Center: Add Transaction (+)'), value: 'add' },
    { name: tt('Center: Voice Full Entry (Mic)'), value: 'mic' },
    { name: tt('Center: Quick Text Entry'), value: 'keyboard' }
]);

const currentCenterButtonAction = computed<CenterButtonAction>({
    get: () => centerButtonAction.value,
    set: (value: CenterButtonAction) => setCenterButtonAction(value)
});

const currentNickName = computed<string>(() => userStore.currentUserNickname || tt('User'));

const currentTheme = computed<string>({
    get: () => settingsStore.appSettings.theme,
    set: value => {
        if (value !== settingsStore.appSettings.theme) {
            settingsStore.setTheme(value);
            location.reload();
        }
    }
});

const isEnableSwipeBack = computed<boolean>({
    get: () => settingsStore.appSettings.swipeBack,
    set: value => {
        if (value !== settingsStore.appSettings.swipeBack) {
            settingsStore.setEnableSwipeBack(value);
            location.reload();
        }
    }
});

const isEnableAnimate = computed<boolean>({
    get: () => settingsStore.appSettings.animate,
    set: value => {
        if (value !== settingsStore.appSettings.animate) {
            settingsStore.setEnableAnimate(value);
            location.reload();
        }
    }
});

const isEnableApplicationLock = computed<boolean>(() => settingsStore.appSettings.applicationLock);

const exchangeRatesLastUpdateDate = computed<string>(() => {
    if (!exchangeRatesStore.exchangeRatesLastUpdateTime) {
        return '';
    }

    const exchangeRatesLastUpdateTime = parseDateTimeFromUnixTime(exchangeRatesStore.exchangeRatesLastUpdateTime);
    return formatDateTimeToLongDate(exchangeRatesLastUpdateTime);
});
</script>

<style>
.app-update-badge {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #e53935;
    margin-inline-end: 6px;
    vertical-align: middle;
}
</style>
