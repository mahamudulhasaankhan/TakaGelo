import { useSettingsStore } from './setting.ts';
import { useUserStore } from './user.ts';
import { useAccountsStore } from './account.ts';
import { useExchangeRatesStore } from './exchangeRates.ts';
import { keys } from '@/core/base.ts';
import { NormalizedText } from '@/core/text.ts';
import { type BigDecimal, NumeralSystem } from '@/core/numeral.ts';
import { type DateTime } from '@/core/datetime.ts';
import { TimezoneTypeForStatistics } from '@/core/timezone.ts';
import { AccountCategory } from '@/core/account.ts';
import { TransactionType } from '@/core/transaction.ts';
import { TransactionExplorerDataDimension, TransactionExplorerValueMetric } from '@/core/explorer.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';
import { ALL_CURRENCIES } from '@/consts/currency.ts';
import { type TransactionInsightDataItem } from '@/models/transaction.ts';
import { type InsightsExplorerMatchContext, InsightsExplorer } from '@/models/explorer.ts';
import { isDefined, isNumber } from '@/lib/common.ts';
import { BIG_DECIMAL_ZERO, BIG_DECIMAL_POSITIVE_INFINITY, parseBigDecimal } from '@/lib/numeral.ts';
import { min, max, mean, varianceAndStandardDeviation } from '@/lib/math.ts';
import { getUtcOffsetByUtcOffsetMinutes, parseDateTimeFromUnixTime, parseDateTimeFromUnixTimeWithTimezoneOffset, getFiscalYearFromUnixTime } from '@/lib/datetime.ts';
import type { CategoriedInfo, CategoriedTransactions, AmountRanges, TransactionInsightDataItemInQuery } from './explorerTypes.ts';
import { TransactionExplorerDimensionType } from './explorerTypes.ts';

export interface ExplorerHelpersDeps {
    readonly settingsStore: ReturnType<typeof useSettingsStore>;
    readonly userStore: ReturnType<typeof useUserStore>;
    readonly accountsStore: ReturnType<typeof useAccountsStore>;
    readonly exchangeRatesStore: ReturnType<typeof useExchangeRatesStore>;
    readonly currentExploration: InsightsExplorer;
}

export const currencyDisplayOrders: Record<string, number> = (() => {
    const result: Record<string, number> = {};
    let index: number = 0;

    for (const currency of keys(ALL_CURRENCIES)) {
        result[currency] = ++index;
    }

    return result;
})();

export function buildInsightsExplorerMatchContext(exploration: InsightsExplorer, transaction: TransactionInsightDataItem): InsightsExplorerMatchContext {
    let cachedTransactionDateTime: DateTime | undefined = undefined;
    let cachedNormalizedDescription: NormalizedText | undefined = undefined;

    return {
        getTransactionDateTime(): DateTime {
            if (!cachedTransactionDateTime) {
                let transactionTimeUtfOffset: number | undefined = undefined;

                if (exploration.timezoneUsedForDateRange === TimezoneTypeForStatistics.TransactionTimezone.type) {
                    transactionTimeUtfOffset = transaction.utcOffset;
                }

                cachedTransactionDateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);
            }

            return cachedTransactionDateTime;
        },
        getNormalizedDescription(): NormalizedText {
            if (!cachedNormalizedDescription) {
                cachedNormalizedDescription = NormalizedText.of(transaction.comment ? transaction.comment : '');
            }

            return cachedNormalizedDescription;
        }
    };
}

export function calculateAmountRanges(sortedAmounts: BigDecimal[], dimension: TransactionExplorerDataDimension, rangeCount: number): BigDecimal[] {
    const result: BigDecimal[] = [];

    if (sortedAmounts.length < 1 || rangeCount <= 0) {
        return result;
    }

    const minAmount = sortedAmounts[0] as BigDecimal;
    const maxAmount = sortedAmounts[sortedAmounts.length - 1] as BigDecimal;
    rangeCount = Math.min(rangeCount, sortedAmounts.length);

    // [min1, max1), [min2, max2), ..., [minN, maxN]
    if (dimension === TransactionExplorerDataDimension.SourceAmountRangeEqualFrequency
        || dimension === TransactionExplorerDataDimension.DestinationAmountRangeEqualFrequency) {
        for (let i = 0; i < rangeCount; i++) {
            result.push(sortedAmounts[Math.floor(i * (sortedAmounts.length - 1) / rangeCount)] as BigDecimal);
        }
        result.push(maxAmount);
    } else if (dimension === TransactionExplorerDataDimension.SourceAmountRangeEqualWidth
        || dimension === TransactionExplorerDataDimension.DestinationAmountRangeEqualWidth) {
        if (minAmount.equals(maxAmount)) {
            return [minAmount, maxAmount];
        }

        const width: BigDecimal = maxAmount.subtract(minAmount).divide(rangeCount); // (maxAmount - minAmount) / rangeCount

        for (let i = 0; i < rangeCount; i++) {
            result.push(minAmount.add(width.multiply(i))); // minAmount + i * width
        }
        result.push(maxAmount);
    } else if (dimension === TransactionExplorerDataDimension.SourceAmountRangeLogScale
        || dimension === TransactionExplorerDataDimension.DestinationAmountRangeLogScale) {
        const epsilon: number = 1e-9;

        const transform = (x: BigDecimal): BigDecimal => {
            if (x.isZero()) {
                return x;
            }

            return x.sign().multiply(x.abs().add(epsilon).log()); // sign(x) * log(abs(x) + epsilon)
        };

        const inverse = (y: BigDecimal): BigDecimal => {
            if (y.isZero()) {
                return y;
            }

            return y.sign().multiply(y.abs().exp().subtract(epsilon)); // sign(y) * (exp(abs(y)) - epsilon)
        };

        const transformed: BigDecimal[] = sortedAmounts.map(transform).sort((a, b) => a.compareTo(b));

        const tMin: BigDecimal = transformed[0] as BigDecimal;
        const tMax: BigDecimal = transformed[transformed.length - 1] as BigDecimal;

        if (tMin.equals(tMax)) {
            return [minAmount, maxAmount];
        }

        const width: BigDecimal = tMax.subtract(tMin).divide(rangeCount); // (tMax - tMin) / rangeCount

        result.push(minAmount);
        for (let i = 1; i < rangeCount; i++) {
            result.push(inverse(tMin.add(width.multiply(i)))); // inverse(tMin + i * width)
        }
        result.push(maxAmount);
    } else if (dimension === TransactionExplorerDataDimension.SourceAmountRangeStandardDeviation
        || dimension === TransactionExplorerDataDimension.DestinationAmountRangeStandardDeviation) {
        if (minAmount.equals(maxAmount)) {
            return [minAmount, maxAmount];
        }

        const averageAmountForVarianceCalculation: BigDecimal = mean(sortedAmounts, item => item).divide(AMOUNT_FACTOR);
        const { standardDeviation } = varianceAndStandardDeviation(sortedAmounts, averageAmountForVarianceCalculation, item => item.divide(AMOUNT_FACTOR));

        if (standardDeviation.isZero()) {
            return [minAmount, maxAmount];
        }

        const rawBreaks: BigDecimal[] = [];
        const halfCount = Math.floor(rangeCount / 2);

        if (rangeCount % 2 === 1) {
            for (let i = -halfCount; i <= halfCount; i++) {
                rawBreaks.push(averageAmountForVarianceCalculation.add(standardDeviation.multiply(i)).multiply(AMOUNT_FACTOR));
            }
        } else {
            for (let i = -halfCount; i <= halfCount; i++) {
                if (i === 0) {
                    continue;
                }
                rawBreaks.push(averageAmountForVarianceCalculation.add(standardDeviation.multiply(i - 0.5)).multiply(AMOUNT_FACTOR));
            }
            rawBreaks.sort((a, b) => a.compareTo(b));
        }

        const clipped = rawBreaks.map((v) => max(minAmount, min(maxAmount, v)))
            .filter((v, i, arr) => i === 0 || v.notEquals(arr[i - 1]));

        clipped[0] = minAmount;

        if (clipped[clipped.length - 1]?.notEquals(maxAmount)) {
            clipped.push(maxAmount);
        }

        return clipped;
    } else if (dimension === TransactionExplorerDataDimension.SourceAmountRangeNaturalBreaks
        || dimension === TransactionExplorerDataDimension.DestinationAmountRangeNaturalBreaks) {
        if (minAmount.equals(maxAmount)) {
            return [minAmount, maxAmount];
        }

        const n = sortedAmounts.length;
        const k = Math.min(rangeCount, n);

        const lowerClassLimits: number[][] = Array.from({ length: n + 1 }, () => new Array(k + 1).fill(0));
        const varianceCombinations: BigDecimal[][] = Array.from({ length: n + 1 }, () => new Array(k + 1).fill(BIG_DECIMAL_POSITIVE_INFINITY));

        for (let i = 1; i <= k; i++) {
            lowerClassLimits[1]![i] = 1;
            varianceCombinations[1]![i] = BIG_DECIMAL_ZERO;
        }

        for (let l = 2; l <= n; l++) {
            let sumZ: BigDecimal = BIG_DECIMAL_ZERO;
            let sumZ2: BigDecimal = BIG_DECIMAL_ZERO;

            for (let m = 1; m <= l; m++) {
                const val = sortedAmounts[l - m] as BigDecimal;
                sumZ = sumZ.add(val);
                sumZ2 = sumZ2.add(val.pow(2));

                const variance = sumZ2.subtract(sumZ.pow(2).divide(m));


                if (m === l) {
                    for (let j = 1; j <= k; j++) {
                        if (variance.lessThan(varianceCombinations[l]![j]!)) {
                            lowerClassLimits[l]![j] = 1;
                            varianceCombinations[l]![j] = variance;
                        }
                    }
                } else {
                    for (let j = 2; j <= k; j++) {
                        const combined = varianceCombinations[l - m]![j - 1]!.add(variance);
                        if (combined.lessThan(varianceCombinations[l]![j]!)) {
                            lowerClassLimits[l]![j] = l - m + 1;
                            varianceCombinations[l]![j] = combined;
                        }
                    }
                }
            }
        }

        const breaks: BigDecimal[] = new Array(k + 1);
        breaks[k] = maxAmount;

        let currentK = k;
        let currentIdx = n;

        while (currentK >= 2) {
            const lowerIdx = lowerClassLimits[currentIdx]![currentK]!;
            breaks[currentK - 1] = sortedAmounts[lowerIdx - 1] as BigDecimal;
            currentIdx = lowerIdx - 1;
            currentK--;
        }

        breaks[0] = minAmount;
        return breaks;
    }

    return result;
}

export function getDataCategoryInfo(timezoneUsedForDateRange: number, dimension: TransactionExplorerDataDimension, sourceAmountRanges: BigDecimal[] | undefined, destinationAmountRanges: BigDecimal[] | undefined, queryName: string, queryIndex: number, transaction: TransactionInsightDataItem, deps: ExplorerHelpersDeps): CategoriedInfo {
    const defaultCurrency = deps.userStore.currentUserDefaultCurrency;
    let transactionTimeUtfOffset: number | undefined = undefined;

    if (timezoneUsedForDateRange === TimezoneTypeForStatistics.TransactionTimezone.type) {
        transactionTimeUtfOffset = transaction.utcOffset;
    }

    if (dimension === TransactionExplorerDataDimension.None) {
        const valueMetric = TransactionExplorerValueMetric.valueOf(deps.currentExploration.valueMetric);
        return {
            categoryName: valueMetric?.name ?? 'Unknown',
            categoryNameNeedI18n: true,
            categoryId: 'none',
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: [1]
        };
    } else if (dimension === TransactionExplorerDataDimension.Query) {
        if (queryName) {
            return {
                categoryName: queryName,
                categoryId: (queryIndex + 1).toString(10),
                categoryIdType: TransactionExplorerDimensionType.Other,
                categoryDisplayOrders: [queryIndex + 1]
            };
        } else {
            return {
                categoryName: `format.misc.queryIndex`,
                categoryNameNeedI18n: true,
                categoryNameI18nParameters: {
                    index: queryIndex + 1
                },
                categoryId: (queryIndex + 1).toString(10),
                categoryIdType: TransactionExplorerDimensionType.Other,
                categoryDisplayOrders: [queryIndex + 1]
            };
        }
    } else if (dimension === TransactionExplorerDataDimension.DateTime) {
        const dateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);
        const textualDateTime = `${dateTime.getGregorianCalendarYearDashMonthDashDay()} ${dateTime.getHour().toString(10).padStart(2, NumeralSystem.WesternArabicNumerals.digitZero)}:${dateTime.getMinute().toString(10).padStart(2, NumeralSystem.WesternArabicNumerals.digitZero)}:${dateTime.getSecond().toString(10).padStart(2, NumeralSystem.WesternArabicNumerals.digitZero)}`;

        return {
            categoryName: textualDateTime,
            categoryId: textualDateTime,
            categoryIdType: TransactionExplorerDimensionType.DateTime,
            categoryDisplayOrders: [dateTime.getUnixTime()]
        };
    } else if (dimension === TransactionExplorerDataDimension.DateTimeByYearMonthDay) {
        const dateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);
        const yearMonthDay = dateTime.getGregorianCalendarYearDashMonthDashDay();

        return {
            categoryName: yearMonthDay,
            categoryId: yearMonthDay,
            categoryIdType: TransactionExplorerDimensionType.YearMonthDay,
            categoryDisplayOrders: [dateTime.getUnixTime()]
        };
    } else if (dimension === TransactionExplorerDataDimension.DateTimeByYearMonth) {
        const dateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);
        const yearMonth = dateTime.getGregorianCalendarYearDashMonth();

        return {
            categoryName: yearMonth,
            categoryId: yearMonth,
            categoryIdType: TransactionExplorerDimensionType.YearMonth,
            categoryDisplayOrders: [dateTime.getUnixTime()]
        };
    } else if (dimension === TransactionExplorerDataDimension.DateTimeByYearQuarter) {
        const dateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);
        const yearQuarter = `${dateTime.getGregorianCalendarYear().toString(10)}-${dateTime.getGregorianCalendarQuarter().toString(10)}`;

        return {
            categoryName: yearQuarter,
            categoryId: yearQuarter,
            categoryIdType: TransactionExplorerDimensionType.YearQuarter,
            categoryDisplayOrders: [dateTime.getUnixTime()]
        };
    } else if (dimension === TransactionExplorerDataDimension.DateTimeByYear) {
        const dateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);

        return {
            categoryName: dateTime.getGregorianCalendarYear().toString(10),
            categoryId: dateTime.getGregorianCalendarYear().toString(10),
            categoryIdType: TransactionExplorerDimensionType.Year,
            categoryDisplayOrders: [dateTime.getUnixTime()]
        };
    } else if (dimension === TransactionExplorerDataDimension.DateTimeByFiscalYear) {
        const fiscalYear = getFiscalYearFromUnixTime(transaction.time, deps.userStore.currentUserFiscalYearStart, transactionTimeUtfOffset).toString(10);

        return {
            categoryName: fiscalYear,
            categoryId: fiscalYear,
            categoryIdType: TransactionExplorerDimensionType.Year,
            categoryDisplayOrders: [parseInt(fiscalYear)]
        };
    } else if (dimension === TransactionExplorerDataDimension.DateTimeByDayOfWeek) {
        const dateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);

        return {
            categoryName: dateTime.getWeekDay().name,
            categoryId: dateTime.getWeekDay().type.toString(10),
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: [dateTime.getWeekDay().getDisplayOrder(deps.userStore.currentUserFirstDayOfWeek)]
        };
    } else if (dimension === TransactionExplorerDataDimension.DateTimeByDayOfMonth) {
        const dateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);

        return {
            categoryName: dateTime.getGregorianCalendarDay().toString(10),
            categoryId: dateTime.getGregorianCalendarDay().toString(10),
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: [dateTime.getGregorianCalendarDay()]
        };
    } else if (dimension === TransactionExplorerDataDimension.DateTimeByMonthOfYear) {
        const dateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);

        return {
            categoryName: dateTime.getGregorianCalendarMonth().toString(10),
            categoryId: dateTime.getGregorianCalendarMonth().toString(10),
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: [dateTime.getGregorianCalendarMonth()]
        };
    } else if (dimension === TransactionExplorerDataDimension.DateTimeByQuarterOfYear) {
        const dateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);

        return {
            categoryName: dateTime.getGregorianCalendarQuarter().toString(10),
            categoryId: dateTime.getGregorianCalendarQuarter().toString(10),
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: [dateTime.getGregorianCalendarQuarter()]
        };
    } else if (dimension === TransactionExplorerDataDimension.DateTimeByHourOfDay) {
        const dateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);

        return {
            categoryName: dateTime.getHour().toString(10),
            categoryId: dateTime.getHour().toString(10),
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: [dateTime.getHour()]
        };
    } else if (dimension === TransactionExplorerDataDimension.TimezoneOffset) {
        return {
            categoryName: getUtcOffsetByUtcOffsetMinutes(transaction.utcOffset),
            categoryId: transaction.utcOffset.toString(10),
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: [transaction.utcOffset]
        };
    } else if (dimension === TransactionExplorerDataDimension.TransactionType) {
        let transactionTypeName = 'Unknown';

        if (transaction.type === TransactionType.ModifyBalance) {
            transactionTypeName = 'Modify Balance';
        } else if (transaction.type === TransactionType.Income) {
            transactionTypeName = 'Income';
        } else if (transaction.type === TransactionType.Expense) {
            transactionTypeName = 'Expense';
        } else if (transaction.type === TransactionType.Transfer) {
            transactionTypeName = 'Transfer';
        }

        return {
            categoryName: transactionTypeName,
            categoryNameNeedI18n: true,
            categoryId: transaction.type.toString(10),
            categoryIdType: TransactionExplorerDimensionType.TransactionType,
            categoryDisplayOrders: [transaction.type]
        };
    } else if (dimension === TransactionExplorerDataDimension.SourceAccount) {
        const primaryAccount = deps.accountsStore.allAccountsMap[transaction.sourceAccount.parentId] ?? transaction.sourceAccount;
        const primaryAccountCategoryDisplayOrder: number = deps.settingsStore.accountCategoryDisplayOrders[primaryAccount.category] || Number.MAX_SAFE_INTEGER;

        return {
            categoryName: transaction.sourceAccountName || 'Unknown',
            categoryNameNeedI18n: !transaction.sourceAccountName,
            categoryId: transaction.sourceAccountId || 'unknown',
            categoryIdType: TransactionExplorerDimensionType.Account,
            categoryDisplayOrders: [primaryAccountCategoryDisplayOrder, primaryAccount.displayOrder, transaction.sourceAccount.displayOrder]
        };
    } else if (dimension === TransactionExplorerDataDimension.SourceAccountCategory) {
        const accountCategory = AccountCategory.valueOf(transaction.sourceAccount.category);
        const accountCategoryDisplayOrder: number = deps.settingsStore.accountCategoryDisplayOrders[accountCategory?.type ?? 0] || Number.MAX_SAFE_INTEGER;

        return {
            categoryName: accountCategory?.name || 'Unknown',
            categoryNameNeedI18n: true,
            categoryId: accountCategory?.type.toString(10) || 'unknown',
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: [accountCategoryDisplayOrder]
        };
    } else if (dimension === TransactionExplorerDataDimension.SourceAccountCurrency) {
        return {
            categoryName: transaction.sourceAccount.currency || 'Unknown',
            categoryNameNeedI18n: !transaction.sourceAccount.currency,
            categoryId: transaction.sourceAccount.currency || 'unknown',
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: [currencyDisplayOrders[transaction.sourceAccount.currency] || Number.MAX_SAFE_INTEGER]
        };
    }  else if (dimension === TransactionExplorerDataDimension.DestinationAccount) {
        const primaryAccount = deps.accountsStore.allAccountsMap[transaction.destinationAccount?.parentId ?? ''] ?? transaction.destinationAccount;
        const primaryAccountCategoryDisplayOrder: number = deps.settingsStore.accountCategoryDisplayOrders[primaryAccount?.category || 0] || Number.MAX_SAFE_INTEGER;

        return {
            categoryName: transaction.type === TransactionType.Transfer ? (transaction.destinationAccountName || 'Unknown') : 'None',
            categoryNameNeedI18n: transaction.type !== TransactionType.Transfer || !transaction.destinationAccountName,
            categoryId: transaction.type === TransactionType.Transfer ? (transaction.destinationAccountId || 'unknown') : 'none',
            categoryIdType: TransactionExplorerDimensionType.Account,
            categoryDisplayOrders: transaction.type === TransactionType.Transfer && primaryAccount && transaction.destinationAccount ? [primaryAccountCategoryDisplayOrder, primaryAccount.displayOrder, transaction.destinationAccount.displayOrder] : [0]
        };
    } else if (dimension === TransactionExplorerDataDimension.DestinationAccountCategory) {
        const accountCategory = transaction.type === TransactionType.Transfer && transaction.destinationAccount ? AccountCategory.valueOf(transaction.destinationAccount.category) : undefined;
        const accountCategoryDisplayOrder: number = deps.settingsStore.accountCategoryDisplayOrders[accountCategory?.type ?? 0] || Number.MAX_SAFE_INTEGER;

        return {
            categoryName: transaction.type === TransactionType.Transfer ? (accountCategory?.name || 'Unknown') : 'None',
            categoryNameNeedI18n: true,
            categoryId: transaction.type === TransactionType.Transfer ? (accountCategory?.name || 'unknown') : 'none',
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: transaction.type === TransactionType.Transfer ? [accountCategoryDisplayOrder] : [Number.MAX_SAFE_INTEGER]
        };
    } else if (dimension === TransactionExplorerDataDimension.DestinationAccountCurrency) {
        return {
            categoryName: transaction.type === TransactionType.Transfer ? (transaction.destinationAccount?.currency || 'Unknown') : 'None',
            categoryNameNeedI18n: transaction.type !== TransactionType.Transfer || !transaction.destinationAccount?.currency,
            categoryId: transaction.type === TransactionType.Transfer ? (transaction.destinationAccount?.currency || 'unknown') : 'none',
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: transaction.type === TransactionType.Transfer ? [currencyDisplayOrders[transaction.destinationAccount?.currency ?? ''] || Number.MAX_SAFE_INTEGER] : [Number.MAX_SAFE_INTEGER]
        };
    } else if (dimension === TransactionExplorerDataDimension.PrimaryCategory) {
        return {
            categoryName: transaction.primaryCategory.name,
            categoryId: transaction.primaryCategory.id,
            categoryIdType: TransactionExplorerDimensionType.Category,
            categoryDisplayOrders: [transaction.primaryCategory.type, transaction.primaryCategory.displayOrder]
        };
    } else if (dimension === TransactionExplorerDataDimension.SecondaryCategory) {
        return {
            categoryName: transaction.secondaryCategory.name,
            categoryId: transaction.categoryId,
            categoryIdType: TransactionExplorerDimensionType.Category,
            categoryDisplayOrders: [transaction.primaryCategory.type, transaction.primaryCategory.displayOrder, transaction.secondaryCategory.displayOrder]
        };
    } else if (dimension === TransactionExplorerDataDimension.SourceAmount || dimension === TransactionExplorerDataDimension.DestinationAmount) {
        if (dimension === TransactionExplorerDataDimension.DestinationAmount && transaction.type !== TransactionType.Transfer) {
            return {
                categoryName: 'None',
                categoryNameNeedI18n: true,
                categoryId: 'none',
                categoryIdType: TransactionExplorerDimensionType.Other,
                categoryDisplayOrders: [Number.MAX_SAFE_INTEGER]
            };
        }

        const amount: BigDecimal = dimension === TransactionExplorerDataDimension.SourceAmount ? parseBigDecimal(transaction.sourceAmount) : parseBigDecimal(transaction.destinationAmount);
        const account = dimension === TransactionExplorerDataDimension.SourceAmount ? transaction.sourceAccount : transaction.destinationAccount;
        let amountInDefaultCurrency: BigDecimal = amount;

        if (!account) {
            return {
                categoryName: 'Unknown',
                categoryNameNeedI18n: true,
                categoryId: 'unknown',
                categoryIdType: TransactionExplorerDimensionType.Other,
                categoryDisplayOrders: [Number.MAX_SAFE_INTEGER]
            };
        }

        if (account.currency !== defaultCurrency) {
            const exchangedAmount = deps.exchangeRatesStore.getExchangedAmount(amount, account.currency, defaultCurrency);

            if (exchangedAmount) {
                amountInDefaultCurrency = exchangedAmount.truncate();
            } else {
                return {
                    categoryName: 'Unknown',
                    categoryNameNeedI18n: true,
                    categoryId: 'unknown',
                    categoryIdType: TransactionExplorerDimensionType.Other,
                    categoryDisplayOrders: [Number.MAX_SAFE_INTEGER]
                };
            }
        }

        return {
            categoryName: amountInDefaultCurrency.toString(),
            categoryId: amountInDefaultCurrency.toString(),
            categoryIdType: TransactionExplorerDimensionType.Amount,
            categoryDisplayOrders: [amountInDefaultCurrency.toDoubleNumber()]
        };
    } else if (dimension.isSourceAmountRange || dimension.isDestinationAmountRange) {
        const isSourceAmount = dimension.isSourceAmountRange;

        if (dimension.isDestinationAmountRange && transaction.type !== TransactionType.Transfer) {
            return {
                categoryName: 'None',
                categoryNameNeedI18n: true,
                categoryId: 'none',
                categoryIdType: TransactionExplorerDimensionType.Other,
                categoryDisplayOrders: [Number.MAX_SAFE_INTEGER]
            };
        }

        const amount: BigDecimal = dimension.isSourceAmountRange ? parseBigDecimal(transaction.sourceAmount) : parseBigDecimal(transaction.destinationAmount);
        const account = dimension.isSourceAmountRange ? transaction.sourceAccount : transaction.destinationAccount;
        let amountInDefaultCurrency: BigDecimal = amount;

        if (!account) {
            return {
                categoryName: 'Unknown',
                categoryNameNeedI18n: true,
                categoryId: 'unknown',
                categoryIdType: TransactionExplorerDimensionType.Other,
                categoryDisplayOrders: [Number.MAX_SAFE_INTEGER]
            };
        }

        if (account.currency !== defaultCurrency) {
            const exchangedAmount = deps.exchangeRatesStore.getExchangedAmount(amount, account.currency, defaultCurrency);

            if (exchangedAmount) {
                amountInDefaultCurrency = exchangedAmount.truncate();
            } else {
                return {
                    categoryName: 'Unknown',
                    categoryNameNeedI18n: true,
                    categoryId: 'unknown',
                    categoryIdType: TransactionExplorerDimensionType.Other,
                    categoryDisplayOrders: [Number.MAX_SAFE_INTEGER]
                };
            }
        }

        const amountRanges: BigDecimal[] = isSourceAmount ? (sourceAmountRanges ?? []) : (destinationAmountRanges ?? []);
        let matchAmountRangeMin: BigDecimal | undefined = undefined;
        let matchAmountRangeMax: BigDecimal | undefined = undefined;
        let matchAmountRangeIndex: number | undefined = undefined;

        for (let i = 1; i < amountRanges.length; i++) {
            const amountRangeMin = amountRanges[i - 1] as BigDecimal;
            const amountRangeMax = amountRanges[i] as BigDecimal;

            if (amountInDefaultCurrency.lessThan(amountRangeMin)) {
                continue;
            }

            if (amountInDefaultCurrency.greaterThan(amountRangeMax)) {
                continue;
            }

            if (i < amountRanges.length - 1 && amountInDefaultCurrency.equals(amountRangeMax)) {
                continue;
            }

            matchAmountRangeMin = amountRangeMin;
            matchAmountRangeMax = amountRangeMax;
            matchAmountRangeIndex = i - 1;
        }

        if (matchAmountRangeMin && matchAmountRangeMax && isNumber(matchAmountRangeIndex)) {
            return {
                categoryName: `${matchAmountRangeMin.toString()}|${matchAmountRangeMax.toString()}`,
                categoryId: matchAmountRangeIndex.toString(10),
                categoryIdType: TransactionExplorerDimensionType.Other,
                categoryDisplayOrders: [matchAmountRangeIndex]
            };
        } else {
            return {
                categoryName: 'Other',
                categoryNameNeedI18n: true,
                categoryId: 'other',
                categoryIdType: TransactionExplorerDimensionType.Other,
                categoryDisplayOrders: [Number.MAX_SAFE_INTEGER]
            };
        }
    } else {
        return {
            categoryName: '',
            categoryId: '',
            categoryIdType: TransactionExplorerDimensionType.Other,
            categoryDisplayOrders: [0]
        };
    }
}

export function addTransactionToFilteredList(filteredTransactions: TransactionInsightDataItemInQuery[], filteredTransactionSourceAmountsInDefaultCurrency: BigDecimal[], filteredTransactionDestinationAmountsInDefaultCurrency: BigDecimal[], defaultCurrency: string, queryName: string, queryIndex: number, transaction: TransactionInsightDataItem, deps: ExplorerHelpersDeps): void {
    filteredTransactions.push({
        queryIndex: queryIndex,
        queryName: queryName,
        transaction: transaction
    });

    let sourceAmountInDefaultCurrency: BigDecimal | undefined = parseBigDecimal(transaction.sourceAmount);
    let destinationAmountInDefaultCurrency: BigDecimal | undefined = transaction.type === TransactionType.Transfer && transaction.destinationAccount ? parseBigDecimal(transaction.destinationAmount) : undefined;

    if (transaction.sourceAccount.currency !== defaultCurrency) {
        const amount = deps.exchangeRatesStore.getExchangedAmount(parseBigDecimal(transaction.sourceAmount), transaction.sourceAccount.currency, defaultCurrency);
        sourceAmountInDefaultCurrency = amount?.truncate();
    }

    if (transaction.type === TransactionType.Transfer && transaction.destinationAccount && transaction.destinationAccount.currency !== defaultCurrency) {
        const amount = deps.exchangeRatesStore.getExchangedAmount(parseBigDecimal(transaction.destinationAmount), transaction.destinationAccount.currency, defaultCurrency);
        destinationAmountInDefaultCurrency = amount?.truncate();
    }

    if (sourceAmountInDefaultCurrency) {
        filteredTransactionSourceAmountsInDefaultCurrency.push(sourceAmountInDefaultCurrency);
    }

    if (destinationAmountInDefaultCurrency) {
        filteredTransactionDestinationAmountsInDefaultCurrency.push(destinationAmountInDefaultCurrency);
    }
}

export function addTransactionToCategoriedDataMap(timezoneUsedForDateRange: number, categoriedDataMap: Record<string, CategoriedTransactions>, categoryDimension: TransactionExplorerDataDimension, seriesDemension: TransactionExplorerDataDimension, allAmountRanges: AmountRanges, queryName: string, queryIndex: number, transaction: TransactionInsightDataItem, deps: ExplorerHelpersDeps): void {
    const categoriedInfo = getDataCategoryInfo(timezoneUsedForDateRange, categoryDimension, allAmountRanges.categorySourceAmountRanges, allAmountRanges.categoryDestinationAmountRanges, queryName, queryIndex, transaction, deps);
    let categoriedData = categoriedDataMap[categoriedInfo.categoryId];

    if (!categoriedData) {
        categoriedData = {
            categoryName: categoriedInfo.categoryName,
            categoryNameNeedI18n: categoriedInfo.categoryNameNeedI18n,
            categoryNameI18nParameters: categoriedInfo.categoryNameI18nParameters,
            categoryId: categoriedInfo.categoryId,
            categoryIdType: categoriedInfo.categoryIdType,
            categoryDisplayOrders: categoriedInfo.categoryDisplayOrders,
            trasactions: {}
        };
        categoriedDataMap[categoriedInfo.categoryId] = categoriedData;
    }

    const seriesInfo = getDataCategoryInfo(timezoneUsedForDateRange, seriesDemension, allAmountRanges.seriesSourceAmountRanges, allAmountRanges.seriesDestinationAmountRanges, queryName, queryIndex, transaction, deps);
    let seriesData = categoriedData.trasactions[seriesInfo.categoryId];

    if (!seriesData) {
        seriesData = {
            seriesName: seriesInfo.categoryName,
            seriesNameNeedI18n: seriesInfo.categoryNameNeedI18n,
            seriesNameI18nParameters: seriesInfo.categoryNameI18nParameters,
            seriesId: seriesInfo.categoryId,
            seriesIdType: seriesInfo.categoryIdType,
            seriesDisplayOrders: seriesInfo.categoryDisplayOrders,
            trasactions: []
        };
        categoriedData.trasactions[seriesInfo.categoryId] = seriesData;
    }

    seriesData.trasactions.push(transaction);
}

export function buildAllAmountRanges(categoryDimension: TransactionExplorerDataDimension, seriesDimension: TransactionExplorerDataDimension, filteredTransactionSourceAmountsInDefaultCurrency: BigDecimal[], filteredTransactionDestinationAmountsInDefaultCurrency: BigDecimal[], rangeCount: number): AmountRanges {
    const allAmountRanges: AmountRanges = {};

    if (categoryDimension.isSourceAmountRange || seriesDimension.isSourceAmountRange) {
        filteredTransactionSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
        const sorteUniqueAmounts = filteredTransactionSourceAmountsInDefaultCurrency.filter((v, i, a) => i === 0 || v.notEquals(a[i - 1]));

        if (categoryDimension.isSourceAmountRange) {
            allAmountRanges.categorySourceAmountRanges = calculateAmountRanges(sorteUniqueAmounts, categoryDimension, rangeCount);
        }

        if (seriesDimension.isSourceAmountRange) {
            allAmountRanges.seriesSourceAmountRanges = calculateAmountRanges(sorteUniqueAmounts, seriesDimension, rangeCount);
        }
    }

    if (categoryDimension.isDestinationAmountRange || seriesDimension.isDestinationAmountRange) {
        filteredTransactionDestinationAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
        const sorteUniqueAmounts = filteredTransactionDestinationAmountsInDefaultCurrency.filter((v, i, a) => i === 0 || v.notEquals(a[i - 1]));
        if (categoryDimension.isDestinationAmountRange) {
            allAmountRanges.categoryDestinationAmountRanges = calculateAmountRanges(sorteUniqueAmounts, categoryDimension, rangeCount);
        }

        if (seriesDimension.isDestinationAmountRange) {
            allAmountRanges.seriesDestinationAmountRanges = calculateAmountRanges(sorteUniqueAmounts, seriesDimension, rangeCount);
        }
    }

    return allAmountRanges;
}

