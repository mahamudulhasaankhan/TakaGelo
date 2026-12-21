import { ref } from 'vue';

export type CenterButtonAction = 'add' | 'mic' | 'keyboard';

export const CENTER_BUTTON_ACTION_STORAGE_KEY = 'takagelo_center_button_action';

function loadSavedAction(): CenterButtonAction {
    try {
        const saved = localStorage.getItem(CENTER_BUTTON_ACTION_STORAGE_KEY);
        if (saved === 'add' || saved === 'mic' || saved === 'keyboard') {
            return saved;
        }
    } catch {
        // storage unavailable
    }

    return 'add';
}

export const centerButtonAction = ref<CenterButtonAction>(loadSavedAction());

export function setCenterButtonAction(action: CenterButtonAction): void {
    centerButtonAction.value = action;
    try {
        localStorage.setItem(CENTER_BUTTON_ACTION_STORAGE_KEY, action);
    } catch {
        // ignore storage errors
    }
}
