<template>
    <f7-page>
        <f7-navbar>
            <f7-nav-title>{{ tt('Welcome') }}</f7-nav-title>
        </f7-navbar>

        <f7-block-title class="text-align-center margin-top">{{ tt('Hello') }}, {{ userName }}!</f7-block-title>
        <f7-block class="text-align-center">
            <img :src="APPLICATION_LOGO_PATH" alt="logo" class="welcome-logo" />
        </f7-block>

        <f7-block class="text-align-center">
            {{ tt('Your account is ready. Start tracking your expenses and income.') }}
        </f7-block>

        <f7-list-item class="margin-top">
            <f7-button fill color="primary" @click="finish()">{{ tt('Get Started') }}</f7-button>
        </f7-list-item>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';

import { APPLICATION_LOGO_PATH } from '@/consts/asset.ts';
import { useUserStore } from '@/stores/user.ts';

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt } = useI18n();

const userStore = useUserStore();

const userName = ref<string>('');

onMounted(() => {
    const profile = userStore.currentUserBasicInfo;
    userName.value = profile?.nickname || profile?.username || 'User';
});

function finish(): void {
    localStorage.setItem('takagelo_onboarding_completed', 'true');
    localStorage.removeItem('takagelo_onboarding_step');
    props.f7router.navigate('/', {
        clearPreviousHistory: true,
        browserHistory: false,
    });
}
</script>

<style scoped>
.welcome-logo {
    width: 80px;
    height: 80px;
    border-radius: 20px;
    margin: 20px auto;
    display: block;
}
</style>