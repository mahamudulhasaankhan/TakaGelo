import { type Ref, watch } from 'vue';
import { f7, f7ready } from 'framework7-vue';
import type { Dialog, ColorPicker, Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';

import type { ColorValue } from '@/core/color.ts';
import { TextDirection } from '@/core/text.ts';
import { FontSize, FONT_SIZE_PREVIEW_CLASSNAME_PREFIX } from '@/core/font.ts';

import { isEnableAnimate } from '../settings.ts';

export interface Framework7Dom {
    length: number;
    [index: number]: Element;
    find: (selector?: string) => Framework7Dom;
    offset(): { top: number; left: number };
    scrollTop(position: number, duration?: number, callback?: () => void): Framework7Dom;
    outerHeight(includeMargin?: boolean): number;
    css(property: string): string | number;
}

export function isiOS(): boolean {
    return ((/iphone|ipod|ipad/gi).test(navigator.platform) && (/Safari/i).test(navigator.appVersion));
}

export function isiOSHomeScreenMode(): boolean {
    return isiOS() && !!window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
}

export function showLoading(delayConditionFunc?: () => boolean, delayMills?: number): void {
    if (!delayConditionFunc) {
        f7ready((f7) => {
            return f7.preloader.show();
        });
        return;
    }

    f7ready((f7) => {
        setTimeout(() => {
            if (delayConditionFunc()) {
                f7.preloader.show();
            }
        }, delayMills || 200);
    });
}

export function hideLoading(): void {
    f7ready((f7) => {
        return f7.preloader.hide();
    });
}

export function openPopover(selector: string, targetEl: HTMLElement): void {
    f7ready((f7) => {
        f7.popover.open(selector, targetEl);
    });
}

export function closePopover(selector: string): void {
    f7ready((f7) => {
        const popover = f7.popover.get(selector);

        if (popover) {
            popover.close();
        }
    });
}

export function closeAllDialog(): void {
    f7ready((f7) => {
        return f7.dialog.close();
    });
}

export function createInlineColorPicker(containerEl: HTMLElement, value: ColorValue, onChange: (value: ColorValue) => void): ColorPicker.ColorPicker {
    return f7.colorPicker.create({
        containerEl: containerEl,
        value: { hex: `#${value}` },
        modules: ['sb-spectrum', 'hue-slider', 'hex'],
        hexValueEditable: true,
        on: {
            // @ts-expect-error there is an "change" event in the ColorPicker module, but it is not declared in the type definition file
            change: (picker: ColorPicker.ColorPicker, color: ColorPicker.ColorPickerValue) => {
                if (color && color.hex) {
                    onChange(color.hex.replace(/^#/, '').substring(0, 6).toLowerCase());
                }
            }
        }
    });
}

export function isModalShowing(): number {
    // Count only real modals. Toasts/notifications also carry Framework7's
    // `.modal-in` class, and treating them as modals caused the
    // pageBeforeOut handler to force-close (non-existent) modals while a
    // toast was visible — leaving an invisible backdrop stuck over the
    // page so no button responded until the app was killed.
    return f7.$('.actions-modal.modal-in, .dialog.modal-in, .popover.modal-in, .popup.modal-in, .sheet-modal.modal-in').length;
}

export function onSwipeoutDeleted(domId: string, callback: () => void): void {
    f7.swipeout.delete(f7.$('#' + domId), callback);
}

export function autoChangeTextareaSize(el: HTMLElement): void {
    f7.$(el).find('textarea').each((child: HTMLElement) => {
        child.scrollTop = 0;
        child.style.height = '';
        child.style.height = child.scrollHeight + 'px';
    });
}

export function setAppFontSize(type: number): void {
    const htmlElement = f7.$('html');
    const allFontSizes = FontSize.values();

    for (const fontSizeType of allFontSizes) {
        if (fontSizeType.type === type) {
            if (!htmlElement.hasClass(fontSizeType.className)) {
                htmlElement.addClass(fontSizeType.className);
            }
        } else {
            htmlElement.removeClass(fontSizeType.className);
        }
    }
}

export function getFontSizePreviewClassName(type: number): string {
    const allFontSizes = FontSize.values();

    for (const fontSizeType of allFontSizes) {
        if (fontSizeType.type === type) {
            return FONT_SIZE_PREVIEW_CLASSNAME_PREFIX + fontSizeType.className;
        }
    }

    return FONT_SIZE_PREVIEW_CLASSNAME_PREFIX + FontSize.Default.className;
}

export function getElementActualHeights(selector: string): Record<string, number> {
    const elements = f7.$(selector);
    const heights: Record<string, number> = {};

    if (!elements || !elements.length) {
        return heights;
    }

    for (const el of elements) {
        const rect = el.getBoundingClientRect();
        heights[el.id] = rect.height;
    }

    return heights;
}

export function getElementBoundingRect(selector: string): DOMRect | null {
    const elements = f7.$(selector);

    if (!elements || !elements.length) {
        return null;
    }

    const el = elements[0];
    return el.getBoundingClientRect();
}

export function scrollSheetToTop(sheetElement: HTMLElement | undefined, windowNormalInnerHeight: number): void {
    if (!sheetElement) {
        return;
    }

    const sheetHeight = sheetElement.offsetHeight;

    if (sheetHeight < windowNormalInnerHeight) {
        setTimeout(() => {
            const windowNewInnerHeight = window.innerHeight;

            if (windowNewInnerHeight < windowNormalInnerHeight && sheetHeight < windowNewInnerHeight) {
                window.scrollTo({ top: windowNormalInnerHeight - sheetHeight - 24, behavior: "smooth" });
            }
        }, 300);
    }
}

export function onInfiniteScrolling(callback: (e: Event) => void): () => void {
    const handler = (e: Event): void => {
        callback(e);
    };

    f7.$('.infinite-scroll-content').on('scroll', handler, {
        passive: true
    });

    // Return a cleanup function so pages can detach the handler on unmount
    // instead of leaking one scroll listener per mount.
    return (): void => {
        f7.$('.infinite-scroll-content').off('scroll', handler);
    };
}

// Track which error refs are currently watching so we never stack new
// `routeBackOnError` watchers for the same page.
const routeWatcherRefs = new WeakSet<object>();

export function useI18nUIComponents() {
    const { tt, te, getCurrentLanguageTextDirection } = useI18n();

    function routeBackOnError<T>(f7router: Router.Router, errorRef: Ref<T>): void {
        // Skip re-registering a watcher that is already attached to this error ref.
        if (routeWatcherRefs.has(errorRef)) {
            return;
        }
        routeWatcherRefs.add(errorRef);

        const unwatch = watch(errorRef, (newValue) => {
            if (newValue) {
                setTimeout(() => {
                    if (unwatch) {
                        unwatch();
                    }
                    routeWatcherRefs.delete(errorRef);
                    f7router.back();
                }, 200);
            }
        }, {
            immediate: true
        });
    }

    function showAlert(message: string, confirmCallback?: (dialog: Dialog.Dialog, e: Event) => void): void {
        f7ready((f7) => {
            f7.dialog.create({
                title: tt('global.app.title'),
                text: te(message),
                animate: isEnableAnimate(),
                buttons: [
                    {
                        text: tt('OK'),
                        onClick: confirmCallback
                    }
                ]
            }).open();
        });
    }

    function showConfirm(message: string, confirmCallback?: (dialog: Dialog.Dialog, e: Event) => void, cancelCallback?: (dialog: Dialog.Dialog, e: Event) => void): void {
        const textDirection = getCurrentLanguageTextDirection();

        const cancelButton: Dialog.DialogButton = {
            text: tt('Cancel'),
            onClick: cancelCallback
        };

        const confirmButton: Dialog.DialogButton = {
            text: tt('OK'),
            strong: true,
            onClick: confirmCallback
        };

        f7ready((f7) => {
            f7.dialog.create({
                title: tt('global.app.title'),
                text: tt(message),
                animate: isEnableAnimate(),
                buttons: textDirection == TextDirection.RTL ? [confirmButton, cancelButton] : [cancelButton, confirmButton]
            }).open();
        });
    }

    function showPrompt(message: string, currentValue?: string, confirmCallback?: (value: string, dialog: Dialog.Dialog, e: Event) => void, cancelCallback?: (value: string, dialog: Dialog.Dialog, e: Event) => void): void {
        const textDirection = getCurrentLanguageTextDirection();

        // Escape HTML entities so user-controlled text cannot break out of the
        // input attribute (prevents attribute breakout / self-XSS). The value
        // is set via DOM after creation rather than string interpolation.
        const safeCurrentValue = currentValue
            ? currentValue.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
            : '';

        const cancelButton: Dialog.DialogButton = {
            text: tt('Cancel'),
            onClick: (dialog, event) => {
                if (cancelCallback) {
                    const inputValue = dialog.$el.find('.dialog-input').val();
                    cancelCallback(inputValue, dialog, event);
                }
            }
        };

        const confirmButton: Dialog.DialogButton = {
            text: tt('OK'),
            strong: true,
            onClick: (dialog, event) => {
                if (confirmCallback) {
                    const inputValue = dialog.$el.find('.dialog-input').val();
                    confirmCallback(inputValue, dialog, event);
                }
            }
        };

        f7ready((f7) => {
            f7.dialog.create({
                title: tt('global.app.title'),
                text: tt(message),
                content: `<div class="dialog-input-field input"><input type="text" class="dialog-input" value="${safeCurrentValue}" placeholder="${tt(message)}"></div>`,
                animate: isEnableAnimate(),
                buttons: textDirection == TextDirection.RTL ? [confirmButton, cancelButton] : [cancelButton, confirmButton]
            }).open();
        });
    }

    function showCancelableLoading(title: string, message: string, cancelButtonText?: string, cancelCallback?: (dialog: Dialog.Dialog, e: Event) => void): void {
        const cancelButton: Dialog.DialogButton = {
            text: cancelButtonText ? tt(cancelButtonText) : '',
            onClick: (dialog, event) => {
                if (cancelCallback) {
                    cancelCallback(dialog, event);
                }
            }
        };

        f7ready((f7) => {
            f7.dialog.create({
                title: tt(title),
                content: `<div class="preloader"><span class="preloader-inner">${[0, 1, 2, 3, 4, 5, 6, 7].map(() => '<span class="preloader-inner-line"></span>').join('')}</span></div>` + (message ? `<br/><div class="margin-top">${tt(message)}</div>` : ''),
                cssClass: 'dialog-preloader',
                animate: isEnableAnimate(),
                buttons: cancelButtonText ? [cancelButton] : []
            }).open();
        });
    }

    function showToast(message: string, timeout?: number): void {
        f7ready((f7) => {
            // Close any toast already showing instead of stacking a new one
            // on top (repeated pull-to-refresh used to pile up toasts).
            for (let i = 0; i < 5 && f7.$('.toast.modal-in').length > 0; i++) {
                f7.toast.close('.toast.modal-in');
            }
            f7.toast.create({
                text: te(message),
                position: 'center',
                closeTimeout: timeout || 1500
            }).open();
        });
    }

    function openExternalUrl(url: string): void {
        const textDirection = getCurrentLanguageTextDirection();

        const cancelButton: Dialog.DialogButton = {
            text: tt('Cancel')
        };

        const confirmButton: Dialog.DialogButton = {
            text: tt('OK'),
            strong: true,
            onClick: () => {
                window.open(url, '_blank');
            }
        };

        f7ready((f7) => {
            f7.dialog.create({
                title: tt('global.app.title'),
                text: tt('Are you sure you want to open this link?'),
                content: `<div style="word-break: break-all">${url}</div>`,
                animate: isEnableAnimate(),
                buttons: textDirection == TextDirection.RTL ? [confirmButton, cancelButton] : [cancelButton, confirmButton]
            }).open();
        });
    }

    return {
        showAlert: showAlert,
        showConfirm: showConfirm,
        showPrompt: showPrompt,
        showCancelableLoading: showCancelableLoading,
        showToast: showToast,
        openExternalUrl,
        routeBackOnError
    }
}
