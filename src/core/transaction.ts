import { TypeAndNameRegistry, type TypeAndName } from './base.ts';

export enum TransactionType {
    ModifyBalance = 1,
    Income = 2,
    Expense = 3,
    Transfer = 4
}

export enum TransactionAmountType {
    InflowsAndOutflows = 0,
    IncomeAndExpense = 1
}

export enum TransactionRelatedAccountType {
    TransferFrom = 1,
    TransferTo = 2
}

export class TransactionEditScopeType implements TypeAndName {
    private static readonly registry = new TypeAndNameRegistry<TransactionEditScopeType>();

    public static readonly None = new TransactionEditScopeType(0, 'None', false);
    public static readonly All = new TransactionEditScopeType(1, 'All', false);
    public static readonly TodayOrLater = new TransactionEditScopeType(2, 'Today or later', false);
    public static readonly Recent24HoursOrLater = new TransactionEditScopeType(3, 'Recent 24 hours or later', false);
    public static readonly ThisWeekOrLater = new TransactionEditScopeType(4, 'This week or later', false);
    public static readonly ThisMonthOrLater = new TransactionEditScopeType(5, 'This month or later', false);
    public static readonly ThisYearOrLater = new TransactionEditScopeType(6, 'This year or later', false);
    public static readonly LastReconciledTimeOrlater = new TransactionEditScopeType(7, 'Last reconciled time or later', true);

    public readonly type: number;
    public readonly name: string;
    public readonly needLastReconciledTime: boolean;

    private constructor(type: number, name: string, needLastReconciledTime: boolean) {
        this.type = type;
        this.name = name;
        this.needLastReconciledTime = needLastReconciledTime;

        TransactionEditScopeType.registry.register(this);

    }

    public static values(useLastReconciledTime: boolean): TransactionEditScopeType[] {
        if (useLastReconciledTime) {
            return TransactionEditScopeType.registry.values();
        } else {
            return TransactionEditScopeType.registry.valuesWhere(instance => !instance.needLastReconciledTime);
        }
    }

    public static valueOf(type: number): TransactionEditScopeType | undefined {
        return TransactionEditScopeType.registry.valueOf(type);
    }
}

export class TransactionTagFilterType implements TypeAndName {
    private static readonly registry = new TypeAndNameRegistry<TransactionTagFilterType>();

    public static readonly HasAny = new TransactionTagFilterType(0, 'Include Any Selected Tags');
    public static readonly HasAll = new TransactionTagFilterType(1, 'Include All Selected Tags');
    public static readonly NotHasAny = new TransactionTagFilterType(2, 'Exclude Any Selected Tags');
    public static readonly NotHasAll = new TransactionTagFilterType(3, 'Exclude All Selected Tags');

    public readonly type: number;
    public readonly name: string;

    private constructor(type: number, name: string) {
        this.type = type;
        this.name = name;

        TransactionTagFilterType.registry.register(this);
    }

    public static values(): TransactionTagFilterType[] {
        return TransactionTagFilterType.registry.values();
    }

    public static parse(type: number): TransactionTagFilterType | undefined {
        return TransactionTagFilterType.registry.valueOf(type);
    }
}

export class TransactionQuickSaveButtonStyle implements TypeAndName {
    private static readonly registry = new TypeAndNameRegistry<TransactionQuickSaveButtonStyle>();

    public static readonly Disabled = new TransactionQuickSaveButtonStyle(0, 'Disabled');
    public static readonly BottomFixed = new TransactionQuickSaveButtonStyle(1, 'Bottom Fixed');
    public static readonly BottomLeftFloating = new TransactionQuickSaveButtonStyle(2, 'Bottom Left Floating');
    public static readonly BottomCenterFloating = new TransactionQuickSaveButtonStyle(3, 'Bottom Center Floating');
    public static readonly BottomRightFloating = new TransactionQuickSaveButtonStyle(4, 'Bottom Right Floating');

    public static readonly Default = TransactionQuickSaveButtonStyle.BottomRightFloating;

    public readonly type: number;
    public readonly name: string;

    private constructor(type: number, name: string) {
        this.type = type;
        this.name = name;

        TransactionQuickSaveButtonStyle.registry.register(this);
    }

    public static values(): TransactionQuickSaveButtonStyle[] {
        return TransactionQuickSaveButtonStyle.registry.values();
    }

    public static valueOf(type: number): TransactionQuickSaveButtonStyle | undefined {
        return TransactionQuickSaveButtonStyle.registry.valueOf(type);
    }
}

export class TransactionQuickAddButtonActionType implements TypeAndName {
    private static readonly registry = new TypeAndNameRegistry<TransactionQuickAddButtonActionType>();

    public static readonly SaveAndGoBack = new TransactionQuickAddButtonActionType(0, 'Save');
    public static readonly OpenMenu = new TransactionQuickAddButtonActionType(1, 'Open Menu');
    public static readonly SaveAndAddNewTransaction = new TransactionQuickAddButtonActionType(2, 'Save & New');
    public static readonly SaveAndKeepCurrentData = new TransactionQuickAddButtonActionType(3, 'Save & Duplicate');

    public static readonly Default = TransactionQuickAddButtonActionType.SaveAndGoBack;

    public readonly type: number;
    public readonly name: string;

    private constructor(type: number, name: string) {
        this.type = type;
        this.name = name;

        TransactionQuickAddButtonActionType.registry.register(this);
    }

    public static values(): TransactionQuickAddButtonActionType[] {
        return TransactionQuickAddButtonActionType.registry.values();
    }

    public static valueOf(type: number): TransactionQuickAddButtonActionType | undefined {
        return TransactionQuickAddButtonActionType.registry.valueOf(type);
    }
}
