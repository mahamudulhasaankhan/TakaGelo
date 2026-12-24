<template>
    <f7-page @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-title :title="tt('Personal Information')"></f7-nav-title>
            <f7-nav-right :class="{ 'navbar-compact-icons': true, 'disabled': loading }">
                <f7-link icon-f7="checkmark_alt" :class="{ 'disabled': personalInfoInputIsInvalid || saving }" :aria-label="tt('Save')" @click="save()"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-block-title class="margin-top">{{ tt('Welcome') }}</f7-block-title>
        <f7-block>{{ tt('Please enter your personal information to get started.') }}</f7-block>

        <f7-list strong inset dividers class="margin-vertical-half skeleton-text" v-if="loading">
            <f7-list-input label="Name" placeholder="Your full name"></f7-list-input>
            <f7-list-input label="Username" placeholder="Your username"></f7-list-input>
            <f7-list-input label="E-mail" placeholder="Your email address"></f7-list-input>
        </f7-list>

        <f7-list form strong inset dividers class="margin-vertical-half" v-if="!loading">
            <f7-list-input
                type="text"
                autocomplete="name"
                clear-button
                :label="tt('Name')"
                :placeholder="tt('Your name')"
                v-model:value="newProfile.nickname"
            ></f7-list-input>

            <f7-list-input
                type="text"
                autocomplete="username"
                clear-button
                :label="tt('Username')"
                :placeholder="tt('Username')"
                v-model:value="newProfile.username"
                @input="usernameManuallyEdited = true"
            ></f7-list-input>

            <f7-list-input
                type="email"
                autocomplete="email"
                clear-button
                :label="tt('E-mail')"
                :placeholder="tt('Your email address')"
                v-model:value="newProfile.email"
            ></f7-list-input>

            <f7-list-item class="ebk-list-item-error-info" v-if="personalInfoInputIsInvalid" :footer="tt(personalInfoInputInvalidProblemMessage || '')"></f7-list-item>
        </f7-list>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { useUserProfilePageBase } from '@/views/base/users/UserProfilePageBase.ts';

import { useRootStore } from '@/stores/index.ts';
import { useUserStore } from '@/stores/user.ts';

import type { UserProfileResponse } from '@/models/user.ts';

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt } = useI18n();

const { showAlert, showToast, routeBackOnError } = useI18nUIComponents();

const {
    newProfile,
    loading,
    saving,
    personalInfoInputInvalidProblemMessage,
    personalInfoInputIsInvalid,
    setCurrentUserProfile,
    doAfterProfileUpdate
} = useUserProfilePageBase();

const rootStore = useRootStore();
const userStore = useUserStore();

const loadingError = ref<unknown | null>(null);
const usernameManuallyEdited = ref<boolean>(false);

function deriveUsername(name: string): string {
    const firstWord = name.trim().toLowerCase().split(/\s+/)[0] ?? '';
    return firstWord.replace(/[^a-z0-9]/g, '');
}

watch(() => newProfile.value.nickname, (name) => {
    if (!usernameManuallyEdited.value) {
        newProfile.value.username = deriveUsername(name || '');
    }
});

function init(): void {
    loading.value = true;

    userStore.getCurrentUserProfile().then(profile => {
        const userProfile = profile as UserProfileResponse;
        setCurrentUserProfile(userProfile);

        // Start clean on first-install setup if username is still the default placeholder
        if (!userProfile.nickname && userProfile.username === 'user') {
            newProfile.value.username = '';
        }

        loading.value = false;

        if (userProfile.nickname && userProfile.nickname.trim()) {
            props.f7router.navigate('/', {
                clearPreviousHistory: true,
                browserHistory: false
            });
        }
    }).catch(error => {
        if (error.processed) {
            loading.value = false;
        } else {
            loadingError.value = error;
            showToast(error.message || error);
        }
    });
}

function save(): void {
    const router = props.f7router;

    if (personalInfoInputInvalidProblemMessage.value) {
        showAlert(personalInfoInputInvalidProblemMessage.value);
        return;
    }

    const cleanedName = (newProfile.value.nickname || '').trim();
    const cleanedUsername = (newProfile.value.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '')
        || deriveUsername(cleanedName)
        || 'user';

    newProfile.value.nickname = cleanedName;
    newProfile.value.username = cleanedUsername;

    saving.value = true;
    showLoading(() => saving.value);

    rootStore.updateUserProfile({
        ...newProfile.value.toProfileUpdateRequest(''),
        nickname: cleanedName,
        username: cleanedUsername
    }).then(response => {
        doAfterProfileUpdate(response.user).then(() => {
            showToast('Your profile has been successfully updated');
        }).catch(() => {
            showToast('Your profile has been successfully updated, but the language resources could not be loaded.');
        }).finally(() => {
            saving.value = false;
            hideLoading();

            router.navigate('/', {
                clearPreviousHistory: true,
                browserHistory: false
            });
        });
    }).catch(error => {
        saving.value = false;
        hideLoading();

        if (!error.processed) {
            showToast(error.message || error);
        }
    });
}

function onPageAfterIn(): void {
    routeBackOnError(props.f7router, loadingError);
}

init();
</script>
