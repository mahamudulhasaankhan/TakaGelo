import { describe, expect, it } from 'vitest';

import { TypeAndNameRegistry } from '@/core/base.ts';
import { PresetAmountColor } from '@/core/color.ts';
import { ImageUploadQualityType } from '@/core/image.ts';
import { ScheduledTemplateFrequencyType, TemplateType } from '@/core/template.ts';
import {
    TransactionEditScopeType,
    TransactionQuickAddButtonActionType,
    TransactionQuickSaveButtonStyle,
    TransactionTagFilterType
} from '@/core/transaction.ts';

describe('TypeAndNameRegistry', () => {
    it('registers instances and looks them up by type', () => {
        const registry = new TypeAndNameRegistry<{ type: number, name: string }>();
        const a = registry.register({ type: 1, name: 'A' });
        const b = registry.register({ type: 2, name: 'B' });

        expect(registry.values()).toEqual([a, b]);
        expect(registry.valueOf(2)).toBe(b);
        expect(registry.valueOf(99)).toBeUndefined();
        expect(registry.valuesWhere(instance => instance.type > 1)).toEqual([b]);
    });
});

describe('refactored TypeAndName classes', () => {
    it('TransactionEditScopeType filters out the reconciled-time scope by default', () => {
        expect(TransactionEditScopeType.values(false).map(instance => instance.type)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        expect(TransactionEditScopeType.values(true)).toHaveLength(8);
        expect(TransactionEditScopeType.valueOf(7)).toBe(TransactionEditScopeType.LastReconciledTimeOrlater);
        expect(TransactionEditScopeType.valueOf(99)).toBeUndefined();
    });

    it('TransactionTagFilterType uses parse()', () => {
        expect(TransactionTagFilterType.parse(0)).toBe(TransactionTagFilterType.HasAny);
        expect(TransactionTagFilterType.parse(99)).toBeUndefined();
        expect(TransactionTagFilterType.values()).toHaveLength(4);
    });

    it('quick save/add defaults are registered', () => {
        expect(TransactionQuickSaveButtonStyle.valueOf(TransactionQuickSaveButtonStyle.Default.type))
            .toBe(TransactionQuickSaveButtonStyle.Default);
        expect(TransactionQuickAddButtonActionType.values()).toHaveLength(4);
    });

    it('TemplateType and ScheduledTemplateFrequencyType resolve by type', () => {
        expect(TemplateType.valueOf(2)).toBe(TemplateType.Schedule);
        expect(ScheduledTemplateFrequencyType.valueOf(3)).toBe(ScheduledTemplateFrequencyType.Daily);
        expect(ScheduledTemplateFrequencyType.values()).toHaveLength(6);
    });

    it('PresetAmountColor and ImageUploadQualityType resolve by type', () => {
        expect(PresetAmountColor.valueOf(5)).toBe(PresetAmountColor.Blue);
        expect(ImageUploadQualityType.valueOf(3)).toBe(ImageUploadQualityType.FHD1080P);
        expect(ImageUploadQualityType.Default).toBe(ImageUploadQualityType.Original);
    });
});
