import { TypeAndNameRegistry, type TypeAndName } from './base.ts';

export enum ScheduledTransactionStatus {
    Active = 1,
    Disabled = 2,
    Expired = 3
}

export class TemplateType implements TypeAndName {
    private static readonly registry = new TypeAndNameRegistry<TemplateType>();

    public static readonly Normal = new TemplateType(1, 'Normal');
    public static readonly Schedule = new TemplateType(2, 'Schedule');

    public readonly type: number;
    public readonly name: string;

    private constructor(type: number, name: string) {
        this.type = type;
        this.name = name;

        TemplateType.registry.register(this);
    }

    public static values(): TemplateType[] {
        return TemplateType.registry.values();
    }

    public static valueOf(type: number): TemplateType | undefined {
        return TemplateType.registry.valueOf(type);
    }
}

export class ScheduledTemplateFrequencyType implements TypeAndName {
    private static readonly registry = new TypeAndNameRegistry<ScheduledTemplateFrequencyType>();

    public static readonly Disabled = new ScheduledTemplateFrequencyType(0, 'Disabled');
    public static readonly Daily = new ScheduledTemplateFrequencyType(3, 'Daily');
    public static readonly EveryNDays = new ScheduledTemplateFrequencyType(5, 'Every N Days');
    public static readonly Weekly = new ScheduledTemplateFrequencyType(1, 'Weekly');
    public static readonly Monthly = new ScheduledTemplateFrequencyType(2, 'Monthly');
    public static readonly Yearly = new ScheduledTemplateFrequencyType(4, 'Yearly');

    public readonly type: number;
    public readonly name: string;

    private constructor(type: number, name: string) {
        this.type = type;
        this.name = name;

        ScheduledTemplateFrequencyType.registry.register(this);
    }

    public static values(): ScheduledTemplateFrequencyType[] {
        return ScheduledTemplateFrequencyType.registry.values();
    }

    public static valueOf(type: number): ScheduledTemplateFrequencyType | undefined {
        return ScheduledTemplateFrequencyType.registry.valueOf(type);
    }
}
