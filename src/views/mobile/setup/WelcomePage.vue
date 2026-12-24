<template>
    <f7-page :page-content="true" no-navbar>
        <div class="welcome-container">
            <div class="welcome-content">
                <img :src="APPLICATION_LOGO_PATH" alt="logo" class="welcome-logo" />
                <p class="welcome-label">{{ tt('Welcome') }}</p>
                <h1 class="welcome-name">{{ userName }}</h1>
                <p class="welcome-subtitle">
                    {{ tt('Your account is ready. Start tracking your expenses and income.') }}
                </p>
                <div class="welcome-action">
                    <f7-button fill large color="primary" @click="finish()">
                        {{ tt('Get Started') }}
                    </f7-button>
                </div>
            </div>
        </div>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';

import { APPLICATION_LOGO_PATH } from '@/consts/asset.ts';
import { useUserStore } from '@/stores/user.ts';

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt } = useI18n();
const userStore = useUserStore();

const userName = ref<string>('User');
let autoRedirectTimer: ReturnType<typeof setTimeout> | null = null;
let finished = false;

onMounted(() => {
    const profile = userStore.currentUserBasicInfo;
    const rawName = profile?.nickname || profile?.username || 'User';
    userName.value = rawName.trim() || 'User';

    autoRedirectTimer = setTimeout(() => {
        finish();
    }, 2800);
});

onBeforeUnmount(() => {
    if (autoRedirectTimer) {
        clearTimeout(autoRedirectTimer);
        autoRedirectTimer = null;
    }
});

function finish(): void {
    if (finished) {
        return;
    }
    finished = true;

    if (autoRedirectTimer) {
        clearTimeout(autoRedirectTimer);
        autoRedirectTimer = null;
    }

    localStorage.setItem('takagelo_onboarding_completed', 'true');
    localStorage.removeItem('takagelo_onboarding_step');

    props.f7router.navigate('/', {
        clearPreviousHistory: true,
        browserHistory: false,
    });
}
</script>

<style scoped>
.welcome-container {
    min-height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 32px 24px;
    box-sizing: border-box;
}

.welcome-content {
    width: 100%;
    max-width: 360px;
    text-align: center;
    animation: welcomeFadeUp 0.6s ease-out both;
}

.welcome-logo {
    width: 88px;
    height: 88px;
    border-radius: 22px;
    margin: 0 auto 24px;
    display: block;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
    animation: welcomePop 0.5s ease-out both;
}

.welcome-label {
    font-size: 20px;
    font-weight: 500;
    color: var(--f7-list-item-subtitle-text-color);
    margin: 0 0 8px;
    letter-spacing: 0.4px;
}

.welcome-name {
    font-size: 40px;
    font-weight: 800;
    color: var(--f7-theme-color);
    margin: 0 0 16px;
    line-height: 1.15;
    word-break: break-word;
    letter-spacing: -0.5px;
    animation: welcomePop 0.7s ease-out both;
}

.welcome-subtitle {
    font-size: 15px;
    color: var(--f7-list-item-subtitle-text-color);
    margin: 0 0 36px;
    line-height: 1.5;
}

.welcome-action {
    width: 100%;
}

@keyframes welcomeFadeUp {
    from {
        opacity: 0;
        transform: translateY(18px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}

@keyframes welcomePop {
    from {
        opacity: 0;
        transform: scale(0.88);
    }
    to {
        opacity: 1;
        transform: scale(1);
    }
}
</style>
