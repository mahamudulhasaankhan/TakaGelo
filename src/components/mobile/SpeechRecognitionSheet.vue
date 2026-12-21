<template>
    <f7-sheet swipe-to-close swipe-handler=".swipe-handler" :opened="show" @sheet:open="onOpen" @sheet:closed="onClose">
        <f7-toolbar class="toolbar-with-swipe-handler">
            <div class="swipe-handler"></div>
            <div class="left">
                <f7-link icon-f7="xmark" :aria-label="tt('Cancel')" @click="close"></f7-link>
            </div>
            <div class="center">{{ tt('speechRecognition.bengaliBD') }}</div>
            <div class="right">
                <f7-button round fill :icon-f7="micIcon" :class="{ 'disabled': !ready || listening }" :aria-label="tt('speechRecognition.start')" @click="toggleListening"></f7-button>
            </div>
        </f7-toolbar>
        <f7-page-content class="margin-top">
            <div class="padding-horizontal padding-bottom speech-recognition-sheet-content">
                <div v-if="error" class="color-red text-align-center margin-bottom">{{ error }}</div>
                <f7-list strong inset class="no-margin">
                    <f7-list-item>
                        <div class="transcript-text" v-if="transcript">{{ transcript }}</div>
                        <div v-else class="color-gray text-align-center">{{ tt('speechRecognition.speakNow') }}</div>
                    </f7-list-item>
                </f7-list>
                <div v-if="listening" class="text-align-center margin-top">
                    <i class="icon f7-icons color-red">mic_fill</i> <span>{{ tt('speechRecognition.listening') }}</span>
                </div>
            </div>
        </f7-page-content>
        <f7-toolbar class="toolbar-with-swipe-handler">
            <div class="left"></div>
            <div class="right">
                <f7-button round fill :class="{ disabled: !transcript }" :aria-label="tt('Confirm')" @click="confirm">{{ tt('Confirm') }}</f7-button>
            </div>
        </f7-toolbar>
    </f7-sheet>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { speechService, BENGALI_BD } from '@/lib/speech.ts';
import { useI18n } from '@/locales/helpers.ts';
import logger from '@/lib/logger.ts';

const props = defineProps<{
    show: boolean;
}>();

const emit = defineEmits<{
    (e: 'update:show', value: boolean): void;
    (e: 'text:confirm', value: string): void;
}>();

const { tt } = useI18n();

const transcript = ref<string>('');
const error = ref<string>('');
const listening = ref<boolean>(false);
const ready = ref<boolean>(false);

const micIcon = computed<string>(() => listening.value ? 'stop_fill' : 'mic_fill');

async function toggleListening(): Promise<void> {
    error.value = '';
    if (listening.value) {
        await speechService.stop();
    } else {
        try {
            transcript.value = '';
            const granted = await speechService.requestPermissions();
            if (!granted) {
                error.value = tt('speechRecognition.permissionDenied');
                return;
            }
            await speechService.start(BENGALI_BD);
        } catch (e: any) {
            error.value = e.message || tt('speechRecognition.startFailed');
            logger.error('speech recognition start failed', e);
        }
    }
}

function confirm(): void {
    if (!transcript.value) return;
    emit('text:confirm', transcript.value);
    emit('update:show', false);
}

function close(): void {
    emit('update:show', false);
}

function onOpen(): void {
    transcript.value = '';
    error.value = '';
    listening.value = false;
    speechService.isSupported() ? (ready.value = true) : (ready.value = false);
    speechService.onResult((r) => {
        transcript.value = r.text;
        if (r.isFinal) {
            void speechService.stop();
        }
    });
    speechService.onState((s) => {
        listening.value = s === 'listening';
    });
    speechService.onError((e) => {
        error.value = e;
        listening.value = false;
    });
}

function onClose(): void {
    void speechService.stop();
    void speechService.removeAll();
    transcript.value = '';
    error.value = '';
    listening.value = false;
    ready.value = false;
}

watch(() => props.show, (val) => {
    if (!val) {
        void speechService.stop();
        void speechService.removeAll();
    }
});
</script>

<style>
.speech-recognition-sheet-content {
    font-size: var(--f7-input-font-size);
    .transcript-text {
        font-size: 1.25rem;
        line-height: 1.5;
        min-height: 120px;
    }
}
</style>