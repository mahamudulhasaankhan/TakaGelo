<template>
    <f7-sheet style="height: auto" swipe-to-close swipe-handler=".swipe-handler" :opened="show" @sheet:closed="onClosed">
        <div class="swipe-handler"></div>
        <f7-page-content class="margin-top no-padding-top">
            <div class="display-flex padding justify-content-space-between align-items-center">
                <div class="sheet-action">
                    <f7-link @click="cancel">{{ tt('Cancel') }}</f7-link>
                </div>
                <div class="sheet-title">{{ tt('New Friend') }}</div>
                <div class="sheet-action text-align-right">
                    <f7-link strong :class="{ disabled: !name.trim() }" @click="save">{{ tt('Save') }}</f7-link>
                </div>
            </div>
            <div class="padding-horizontal padding-bottom">
                <f7-list class="no-margin">
                    <f7-list-input :label="tt('Name')" :placeholder="tt('Friend Name')" v-model:value="name" clear-button></f7-list-input>
                    <f7-list-input :label="tt('Phone / bKash No')" :placeholder="tt('Optional')" v-model:value="phone" clear-button></f7-list-input>
                    <f7-list-input :label="tt('Note')" :placeholder="tt('Optional')" v-model:value="note" clear-button></f7-list-input>
                </f7-list>
            </div>
        </f7-page-content>
    </f7-sheet>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useFriendsStore } from '@/stores/friend.ts';
import type { FriendRecord } from '@/lib/friends.ts';

const props = defineProps<{
    show: boolean;
}>();

const emit = defineEmits<{
    (e: 'update:show', value: boolean): void;
    (e: 'saved', friend: FriendRecord): void;
}>();

const { tt } = useI18n();
const friendsStore = useFriendsStore();

const name = ref<string>('');
const phone = ref<string>('');
const note = ref<string>('');

watch(() => props.show, value => {
    if (value) {
        name.value = '';
        phone.value = '';
        note.value = '';
    }
});

function onClosed(): void {
    emit('update:show', false);
}

function cancel(): void {
    emit('update:show', false);
}

async function save(): Promise<void> {
    if (!name.value.trim()) {
        return;
    }
    const friend = await friendsStore.addFriend({ name: name.value, phone: phone.value, note: note.value });
    emit('saved', friend);
    emit('update:show', false);
}
</script>

<style scoped>
.sheet-action {
    flex: 0 0 72px;
}
.sheet-action .link {
    padding-top: 10px;
    padding-bottom: 10px;
}
.sheet-title {
    flex: 1;
    min-width: 0;
    text-align: center;
    font-size: 15px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
