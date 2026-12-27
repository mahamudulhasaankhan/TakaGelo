<template>
    <f7-sheet swipe-to-close swipe-handler=".swipe-handler" :opened="show" @sheet:open="onOpen" @sheet:closed="onClose">
        <f7-toolbar class="toolbar-with-swipe-handler">
            <div class="swipe-handler"></div>
            <div class="left">
                <f7-link icon-f7="xmark" :aria-label="tt('Cancel')" @click="close"></f7-link>
            </div>
            <div class="center">{{ tt('speechRecognition.bengaliBD') }}</div>
            <div class="right">
                <f7-button round fill :icon-f7="micIcon" :class="{ 'disabled': !ready }" :aria-label="tt('speechRecognition.start')" @click="toggleListening"></f7-button>
            </div>
        </f7-toolbar>
        <f7-page-content class="margin-top">
            <div class="padding-horizontal padding-bottom speech-recognition-sheet-content">
                <div v-if="error" class="color-red text-align-center margin-bottom">{{ error }}</div>
                <div v-if="!ready" class="color-orange text-align-center margin-bottom">
                    Voice input is not supported in this browser (use Chrome/Edge or the Android app).
                </div>
                <f7-list strong inset class="no-margin">
                    <f7-list-input
                        type="textarea"
                        autocomplete="off"
                        clear-button
                        :placeholder="tt('speechRecognition.speakNow')"
                        :value="transcript"
                        @input="onTranscriptInput"
                        @input:clear="transcript = ''"
                    ></f7-list-input>
                </f7-list>
                <div v-if="listening" class="text-align-center margin-top">
                    <i class="icon f7-icons color-red">mic_fill</i> <span>{{ tt('speechRecognition.listening') }}</span>
                </div>
                <div class="margin-top">
                    <f7-button fill large round :disabled="!transcript.trim()" @click="confirm">
                        {{ tt('Confirm') }}
                    </f7-button>
                </div>
            </div>
        </f7-page-content>
    </f7-sheet>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { speechService, BENGALI_BD, hasSeenVoiceDisclosure, markVoiceDisclosureSeen } from '@/lib/speech.ts';
import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents } from '@/lib/ui/mobile.ts';
import logger from '@/lib/logger.ts';

const props = defineProps<{
    show: boolean;
}>();

const emit = defineEmits<{
    (e: 'update:show', value: boolean): void;
    (e: 'text:confirm', value: string): void;
}>();

const { tt } = useI18n();
const { showConfirm } = useI18nUIComponents();

const unsubscribers: Array<() => void> = [];

function unsubscribeAll(): void {
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    unsubscribers.length = 0;
}

const transcript = ref<string>('');
const error = ref<string>('');
const listening = ref<boolean>(false);
const ready = ref<boolean>(false);

const micIcon = computed<string>(() => listening.value ? 'stop_fill' : 'mic_fill');

async function toggleListening(): Promise<void> {
    error.value = '';
    if (listening.value) {
        await speechService.stop();
    } else if (!hasSeenVoiceDisclosure()) {
        showConfirm('speechRecognition.disclosure', () => {
            markVoiceDisclosureSeen();
            void startListening();
        });
    } else {
        await startListening();
    }
}

async function startListening(): Promise<void> {
    try {
        transcript.value = '';
        const granted = await speechService.requestPermissions();
        if (!granted) {
            error.value = tt('speechRecognition.permissionDenied');
            return;
        }
        await speechService.start(BENGALI_BD);
    } catch (e) {
        error.value = e instanceof Error ? e.message : String(e);
        logger.error('speech recognition start failed', e);
    }
}

function onTranscriptInput(event: Event): void {
    const target = event.target as HTMLTextAreaElement | HTMLInputElement | null;
    if (target) {
        transcript.value = target.value;
    }
}

function confirm(): void {
    const trimmed = transcript.value.trim();
    if (!trimmed) return;
    emit('text:confirm', trimmed);
    emit('update:show', false);
}

function close(): void {
    emit('update:show', false);
}

function onOpen(): void {
    transcript.value = '';
    error.value = '';
    listening.value = false;
    unsubscribeAll();
    unsubscribers.push(speechService.onResult((r) => {
        transcript.value = r.text;
        if (r.isFinal) {
            void speechService.stop();
        }
    }));
    unsubscribers.push(speechService.onState((s) => {
        listening.value = s === 'listening';
    }));
    unsubscribers.push(speechService.onError((e) => {
        error.value = e;
        listening.value = false;
    }));

    if (speechService.isSupported()) {
        ready.value = true;
    } else {
        ready.value = false;
    }
}

function onClose(): void {
    unsubscribeAll();
    void speechService.stop();
    transcript.value = '';
    error.value = '';
    listening.value = false;
    ready.value = false;
}

watch(() => props.show, (val) => {
    if (!val) {
        unsubscribeAll();
        void speechService.stop();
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