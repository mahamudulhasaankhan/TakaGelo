import { ref, computed } from 'vue';
import { defineStore } from 'pinia';
import { useSettingsStore } from './setting.ts';
import { useUserStore } from './user.ts';
import { useAccountsStore } from './account.ts';
import { useTransactionCategoriesStore } from './transactionCategory.ts';
import { useTransactionTagsStore } from './transactionTag.ts';
import { useExchangeRatesStore } from './exchangeRates.ts';
import { type BeforeResolveFunction, itemAndIndex, values } from '@/core/base.ts';
import { type BigDecimal } from '@/core/numeral.ts';
import { type DateTime, DateRangeScene, DateRange } from '@/core/datetime.ts';
import { TimezoneTypeForStatistics } from '@/core/timezone.ts';
import { TransactionType } from '@/core/transaction.ts';
import { TransactionExplorerChartType, TransactionExplorerDataDimension, TransactionExplorerValueMetric, DEFAULT_TRANSACTION_EXPLORER_DATE_RANGE } from '@/core/explorer.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';
import { type Account } from '@/models/account.ts';
import { type TransactionCategory } from '@/models/transaction_category.ts';
import { type TransactionTag } from '@/models/transaction_tag.ts';
import { type TransactionInfoResponse, type TransactionInsightDataItem, type TransactionInsightDataItemWithQueryIndexes } from '@/models/transaction.ts';
import { type InsightsExplorerNewDisplayOrderRequest, type InsightsExplorerInfoResponse, type InsightsExplorerMatchContext, InsightsExplorer, InsightsExplorerBasicInfo } from '@/models/explorer.ts';
import { type CodingAssistantResponse, CodingAssistantType } from '@/models/large_language_model.ts';
import { isDefined, isInteger, isEquals, getObjectOwnFieldCount } from '@/lib/common.ts';
import { BIG_DECIMAL_ZERO, BIG_DECIMAL_POSITIVE_INFINITY, BIG_DECIMAL_NEGATIVE_INFINITY, parseBigDecimal } from '@/lib/numeral.ts';
import { median, percentile, sumMaxN, cumulativePercentage, meanAbsoluteDeviation, medianAbsoluteDeviation, varianceAndStandardDeviation, coefficientOfVariation, skewness, kurtosis, giniCoefficient, herfindahlHirschmanIndex } from '@/lib/math.ts';
import { parseDateTimeFromUnixTime, parseDateTimeFromUnixTimeWithTimezoneOffset, getDateRangeByDateType } from '@/lib/datetime.ts';
import { generateRandomUUID } from '@/lib/misc.ts';
import { isTransactionsEquals } from '@/lib/transaction.ts';
import services, { type ApiResponsePromise } from '@/lib/services.ts';
import logger from '@/lib/logger.ts';
import type {TransactionExplorerPartialFilter, TransactionExplorerFilter, CategoriedTransactions, CategoriedTransactionExplorerData, SeriesTransactions, CategoriedTransactionExplorerDataItem, AmountRanges, TransactionInsightDataItemInQuery, InsightsExplorerTransactionStatisticData} from './explorerTypes.ts';
import { TransactionExplorerDimensionType } from './explorerTypes.ts';

export * from './explorerTypes.ts';
import { buildInsightsExplorerMatchContext, addTransactionToFilteredList, addTransactionToCategoriedDataMap, buildAllAmountRanges } from './explorerHelpers.ts';

export const useExplorersStore = defineStore('explorers', () => {
    const settingsStore = useSettingsStore();
    const userStore = useUserStore();
    const accountsStore = useAccountsStore();
    const transactionCategoriesStore = useTransactionCategoriesStore();
    const transactionTagsStore = useTransactionTagsStore();
    const exchangeRatesStore = useExchangeRatesStore();

    function loadInsightsExplorerList(explorations: InsightsExplorerBasicInfo[]): void {
        allExplorationBasicInfos.value = explorations;
        allExplorationBasicInfosMap.value = {};

        for (const exploration of explorations) {
            allExplorationBasicInfosMap.value[exploration.id] = exploration;
        }
    }

    function addExplorationToInsightsExplorerList(exploration: InsightsExplorerBasicInfo): void {
        allExplorationBasicInfos.value.push(exploration);
        allExplorationBasicInfosMap.value[exploration.id] = exploration;
    }

    function updateExplorationInInsightsExplorerList(currentExploration: InsightsExplorerBasicInfo): void {
        for (const [explorer, index] of itemAndIndex(allExplorationBasicInfos.value)) {
            if (explorer.id === currentExploration.id) {
                allExplorationBasicInfos.value.splice(index, 1, currentExploration);
                break;
            }
        }

        allExplorationBasicInfosMap.value[currentExploration.id] = currentExploration;
    }

    function updateExplorerDisplayOrderInInsightsExplorerList({ from, to }: { from: number, to: number }): void {
        allExplorationBasicInfos.value.splice(to, 0, allExplorationBasicInfos.value.splice(from, 1)[0] as InsightsExplorer);
    }

    function updateExplorationVisibilityInInsightsExplorerList({ explorationId, hidden }: { explorationId: string, hidden: boolean }): void {
        if (allExplorationBasicInfosMap.value[explorationId]) {
            allExplorationBasicInfosMap.value[explorationId]!.hidden = hidden;
        }
    }

    function removeExplorationFromInsightsExplorerList(currentExploration: InsightsExplorerBasicInfo): void {
        for (const [insightsExplorer, index] of itemAndIndex(allExplorationBasicInfos.value)) {
            if (insightsExplorer.id === currentExploration.id) {
                allExplorationBasicInfos.value.splice(index, 1);
                break;
            }
        }

        if (allExplorationBasicInfosMap.value[currentExploration.id]) {
            delete allExplorationBasicInfosMap.value[currentExploration.id];
        }
    }

    const transactionExplorerFilter = ref<TransactionExplorerFilter>({
        dateRangeType: DEFAULT_TRANSACTION_EXPLORER_DATE_RANGE.type,
        startTime: 0,
        endTime: 0
    });

    const transactionExplorerAllData = ref<TransactionInfoResponse[]>([]);
    const transactionExplorerStateInvalid = ref<boolean>(true);

    const allExplorationBasicInfos = ref<InsightsExplorerBasicInfo[]>([]);
    const allExplorationBasicInfosMap = ref<Record<string, InsightsExplorerBasicInfo>>({});
    const currentExploration = ref<InsightsExplorer>(InsightsExplorer.createNewExplorer(generateRandomUUID()));
    const insightsExplorerListStateInvalid = ref<boolean>(true);

    const allTransactions = computed<TransactionInsightDataItem[]>(() => {
        if (!transactionExplorerAllData.value || transactionExplorerAllData.value.length < 1) {
            return [];
        }

        const result: TransactionInsightDataItem[] = [];

        for (const transaction of transactionExplorerAllData.value) {
            const sourceAccount: Account | undefined = accountsStore.allAccountsMap[transaction.sourceAccountId];

            if (!sourceAccount) {
                continue;
            }

            let destinationAccount: Account | undefined = undefined

            if (transaction.destinationAccountId && transaction.destinationAccountId !== '0') {
                destinationAccount = accountsStore.allAccountsMap[transaction.destinationAccountId];

                if (!destinationAccount) {
                    continue;
                }
            }

            const secondaryCategory: TransactionCategory | undefined = transactionCategoriesStore.allTransactionCategoriesMap[transaction.categoryId];

            if (!secondaryCategory) {
                continue;
            }

            const primaryCategory: TransactionCategory | undefined = transactionCategoriesStore.allTransactionCategoriesMap[secondaryCategory.parentId];

            if (!primaryCategory) {
                continue;
            }

            const tags: TransactionTag[] = [];

            for (const tagId of transaction.tagIds) {
                const tag: TransactionTag | undefined = transactionTagsStore.allTransactionTagsMap[tagId];

                if (tag) {
                    tags.push(tag);
                }
            }

            const item: TransactionInsightDataItem = {
                ...transaction,
                id: transaction.id,
                time: transaction.time,
                utcOffset: transaction.utcOffset,
                type: transaction.type,
                primaryCategory: primaryCategory,
                primaryCategoryName: primaryCategory.name,
                secondaryCategory: secondaryCategory,
                secondaryCategoryName: secondaryCategory.name,
                sourceAccount: sourceAccount,
                sourceAccountName: sourceAccount.name,
                destinationAccount: destinationAccount,
                destinationAccountName: destinationAccount?.name,
                sourceAmount: transaction.sourceAmount,
                destinationAmount: transaction.destinationAmount,
                hideAmount: transaction.hideAmount,
                tags: tags,
                comment: transaction.comment,
                geoLocation: transaction.geoLocation
            };

            result.push(item);
        }

        return result;
    });

    const isUsingAmountRange = computed<boolean>(() => {
        const chartType = TransactionExplorerChartType.valueOf(currentExploration.value.chartType);
        const categoryDimension = TransactionExplorerDataDimension.valueOf(currentExploration.value.categoryDimension);
        const seriesDimension = chartType?.seriesDimensionRequired ? TransactionExplorerDataDimension.valueOf(currentExploration.value.seriesDimension) : TransactionExplorerDataDimension.SeriesDimensionDefault;
        return categoryDimension?.isSourceAmountRange || seriesDimension?.isSourceAmountRange
            || categoryDimension?.isDestinationAmountRange || seriesDimension?.isDestinationAmountRange
            || false;
    });

    const filteredTransactionsInDataTable = computed<TransactionInsightDataItem[]>(() => {
        if (!allTransactions.value || allTransactions.value.length < 1) {
            return [];
        }

        if (!currentExploration.value.queries || currentExploration.value.queries.length < 1) {
            return allTransactions.value;
        }

        const result: TransactionInsightDataItem[] = [];

        for (const transaction of allTransactions.value) {
            const matchOptions: InsightsExplorerMatchContext = buildInsightsExplorerMatchContext(currentExploration.value, transaction);

            for (const query of currentExploration.value.queries) {
                if (currentExploration.value.datatableQuerySource && currentExploration.value.datatableQuerySource !== query.id) {
                    continue;
                }

                if (query.match(transaction, matchOptions)) {
                    result.push(transaction);
                    break;
                }
            }
        }

        return result;
    });

    const filteredTransactionsForCustomChart = computed<TransactionInsightDataItemWithQueryIndexes[]>(() => {
        if (!allTransactions.value || allTransactions.value.length < 1) {
            return [];
        }

        if (!currentExploration.value.queries || currentExploration.value.queries.length < 1) {
            return allTransactions.value.map(transaction => ({
                ...transaction,
                queryIndexes: []
            }));
        }

        const result: TransactionInsightDataItemWithQueryIndexes[] = [];

        for (const transaction of allTransactions.value) {
            const matchOptions: InsightsExplorerMatchContext = buildInsightsExplorerMatchContext(currentExploration.value, transaction);
            const queryIndexes: number[] = [];

            for (const [query, index] of itemAndIndex(currentExploration.value.queries)) {
                if (query.match(transaction, matchOptions)) {
                    queryIndexes.push(index);
                }
            }

            if (queryIndexes.length > 0) {
                result.push({
                    ...transaction,
                    queryIndexes: queryIndexes
                });
            }
        }

        return result;
    });

    const filteredTransactionsInDataTableStatistic = computed<InsightsExplorerTransactionStatisticData>(() => {
        const defaultCurrency = userStore.currentUserDefaultCurrency;
        const statisticData: InsightsExplorerTransactionStatisticData = {
            totalCount: 0,
            totalAmount: BIG_DECIMAL_ZERO,
            totalIncome: BIG_DECIMAL_ZERO,
            totalExpense: BIG_DECIMAL_ZERO,
            netIncome: BIG_DECIMAL_ZERO,
            averageAmount: BIG_DECIMAL_ZERO,
            medianAmount: BIG_DECIMAL_ZERO,
            minimumAmount: BIG_DECIMAL_POSITIVE_INFINITY,
            maximumAmount: BIG_DECIMAL_NEGATIVE_INFINITY,
            p90Amount: BIG_DECIMAL_ZERO,
            range: BIG_DECIMAL_ZERO,
            interquartileRange: BIG_DECIMAL_ZERO,
            medianToMeanRatio: undefined,
            top5AmountShare: undefined,
            transactionsFor80PercentAmount: undefined,
            variance: undefined,
            standardDeviation: undefined,
            coefficientOfVariation: undefined
        };

        const sourceAmounts: BigDecimal[] = [];

        for (const transaction of filteredTransactionsInDataTable.value) {
            statisticData.totalCount++;

            let amountInDefaultCurrency: BigDecimal = parseBigDecimal(transaction.sourceAmount);

            if (transaction.sourceAccount.currency !== defaultCurrency) {
                const amount = exchangeRatesStore.getExchangedAmount(parseBigDecimal(transaction.sourceAmount), transaction.sourceAccount.currency, defaultCurrency);

                if (amount) {
                    amountInDefaultCurrency = amount.truncate();
                } else {
                    continue;
                }
            }

            statisticData.totalAmount = statisticData.totalAmount.add(amountInDefaultCurrency);
            sourceAmounts.push(amountInDefaultCurrency);

            if (transaction.type === TransactionType.Income) {
                statisticData.totalIncome = statisticData.totalIncome.add(amountInDefaultCurrency);
            } else if (transaction.type === TransactionType.Expense) {
                statisticData.totalExpense = statisticData.totalExpense.add(amountInDefaultCurrency);
            }

            if (amountInDefaultCurrency.isPositiveOrZero() && amountInDefaultCurrency.lessThan(statisticData.minimumAmount)) {
                statisticData.minimumAmount = amountInDefaultCurrency;
            }

            if (amountInDefaultCurrency.greaterThan(statisticData.maximumAmount)) {
                statisticData.maximumAmount = amountInDefaultCurrency;
            }
        }

        statisticData.netIncome = statisticData.totalIncome.subtract(statisticData.totalExpense);

        if (statisticData.minimumAmount.isPositiveInfinity()) {
            statisticData.minimumAmount = BIG_DECIMAL_ZERO;
        }

        if (statisticData.maximumAmount.isNegativeInfinity()) {
            statisticData.maximumAmount = BIG_DECIMAL_ZERO;
        }

        if (sourceAmounts.length > 0) {
            statisticData.averageAmount = statisticData.totalAmount.divide(sourceAmounts.length).truncate();
        }

        statisticData.range = statisticData.maximumAmount.subtract(statisticData.minimumAmount);

        if (sourceAmounts.length > 0) {
            sourceAmounts.sort((a, b) => a.compareTo(b));
            statisticData.medianAmount = median(sourceAmounts, item => item).truncate();
            statisticData.p90Amount = percentile(sourceAmounts, 0.9, item => item).truncate();

            const q1 = percentile(sourceAmounts, 0.25, item => item);
            const q3 = percentile(sourceAmounts, 0.75, item => item);
            statisticData.interquartileRange = q3.subtract(q1).truncate();
            statisticData.medianToMeanRatio = !statisticData.averageAmount.isZero() ? statisticData.medianAmount.divide(statisticData.averageAmount) : undefined;
        }

        if (sourceAmounts.length > 5) {
            const top5AmountSum = sumMaxN(sourceAmounts, 5, item => item);
            statisticData.top5AmountShare = statisticData.totalAmount.isPositive() ? top5AmountSum.divide(statisticData.totalAmount).multiply(100) : BIG_DECIMAL_ZERO;
        }

        if (sourceAmounts.length > 0) {
            statisticData.transactionsFor80PercentAmount = cumulativePercentage(sourceAmounts, 0.8, statisticData.totalAmount, item => item);
        }

        if (sourceAmounts.length > 0) {
            const averageAmountForVarianceCalculation: BigDecimal = statisticData.totalAmount.divide(sourceAmounts.length).divide(AMOUNT_FACTOR);
            const { variance, standardDeviation } = varianceAndStandardDeviation(sourceAmounts, averageAmountForVarianceCalculation, item => item.divide(AMOUNT_FACTOR));
            statisticData.variance = variance;
            statisticData.standardDeviation = standardDeviation;
            statisticData.coefficientOfVariation = coefficientOfVariation(standardDeviation, averageAmountForVarianceCalculation);
        }

        return statisticData;
    });

    const categoriedTransactions = computed<Record<string, CategoriedTransactions>>(() => {
        if (!allTransactions.value || allTransactions.value.length < 1) {
            return {};
        }

        const chartType = TransactionExplorerChartType.valueOf(currentExploration.value.chartType);
        const categoryDimension = TransactionExplorerDataDimension.valueOf(currentExploration.value.categoryDimension);
        const seriesDimension = chartType?.seriesDimensionRequired ? TransactionExplorerDataDimension.valueOf(currentExploration.value.seriesDimension) : TransactionExplorerDataDimension.SeriesDimensionDefault;

        if (!chartType || !categoryDimension || !seriesDimension) {
            return {};
        }

        const defaultCurrency = userStore.currentUserDefaultCurrency;
        const filteredTransactions: TransactionInsightDataItemInQuery[] = [];
        const filteredTransactionSourceAmountsInDefaultCurrency: BigDecimal[] = [];
        const filteredTransactionDestinationAmountsInDefaultCurrency: BigDecimal[] = [];

        for (const transaction of allTransactions.value) {
            if (!currentExploration.value.queries || currentExploration.value.queries.length < 1) {
                addTransactionToFilteredList(filteredTransactions, filteredTransactionSourceAmountsInDefaultCurrency, filteredTransactionDestinationAmountsInDefaultCurrency, defaultCurrency, '', 0, transaction, { settingsStore, userStore, accountsStore, exchangeRatesStore, currentExploration: currentExploration.value });
                continue;
            }

            const matchContext: InsightsExplorerMatchContext = buildInsightsExplorerMatchContext(currentExploration.value, transaction);

            for (const [query, index] of itemAndIndex(currentExploration.value.queries)) {
                if (query.match(transaction, matchContext)) {
                    addTransactionToFilteredList(filteredTransactions, filteredTransactionSourceAmountsInDefaultCurrency, filteredTransactionDestinationAmountsInDefaultCurrency, defaultCurrency, query.name, index, transaction, { settingsStore, userStore, accountsStore, exchangeRatesStore, currentExploration: currentExploration.value });

                    if (categoryDimension !== TransactionExplorerDataDimension.Query) {
                        break;
                    }
                }
            }
        }

        const categoriedDataMap: Record<string, CategoriedTransactions> = {};
        const allAmountRanges: AmountRanges = buildAllAmountRanges(categoryDimension, seriesDimension, filteredTransactionSourceAmountsInDefaultCurrency, filteredTransactionDestinationAmountsInDefaultCurrency, currentExploration.value.amountRangeCount);

        for (const item of filteredTransactions) {
            addTransactionToCategoriedDataMap(currentExploration.value.timezoneUsedForDateRange, categoriedDataMap, categoryDimension, seriesDimension, allAmountRanges, item.queryName, item.queryIndex, item.transaction, { settingsStore, userStore, accountsStore, exchangeRatesStore, currentExploration: currentExploration.value });
        }

        return categoriedDataMap;
    });

    const categoriedTransactionExplorerData = computed<CategoriedTransactionExplorerData[]>(() => {
        if (!allTransactions.value || allTransactions.value.length < 1) {
            return [];
        }

        const chartType = TransactionExplorerChartType.valueOf(currentExploration.value.chartType);
        const categoryDimension = TransactionExplorerDataDimension.valueOf(currentExploration.value.categoryDimension);
        const seriesDimension = chartType?.seriesDimensionRequired ? TransactionExplorerDataDimension.valueOf(currentExploration.value.seriesDimension) : TransactionExplorerDataDimension.SeriesDimensionDefault;
        const valueMetric = TransactionExplorerValueMetric.valueOf(currentExploration.value.valueMetric);

        if (!chartType || !categoryDimension || !seriesDimension || !valueMetric) {
            return [];
        }

        const defaultCurrency = userStore.currentUserDefaultCurrency;
        const result: CategoriedTransactionExplorerData[] = [];
        const categoriedDataMap = categoriedTransactions.value;
        let needCalculateDailyTransactionCount: boolean = false;

        if (valueMetric === TransactionExplorerValueMetric.ActiveTransactionDays
            || valueMetric === TransactionExplorerValueMetric.TransactionsPerDay
            || valueMetric === TransactionExplorerValueMetric.AverageAmountPerActiveDay) {
            needCalculateDailyTransactionCount = true;
        }

        for (const categoriedTransactions of values(categoriedDataMap)) {
            const dataItems: CategoriedTransactionExplorerDataItem[] = [];
            let allSeriesTransactions: Record<string, SeriesTransactions> = categoriedTransactions.trasactions;

            if (!chartType.seriesDimensionRequired) {
                const transactions: TransactionInsightDataItem[] = [];

                for (const seriesTransactions of values(categoriedTransactions.trasactions)) {
                    transactions.push(...seriesTransactions.trasactions);
                }

                allSeriesTransactions = {};
                allSeriesTransactions['none'] = {
                    seriesName: valueMetric?.name ?? 'Unknown',
                    seriesNameNeedI18n: true,
                    seriesId: 'none',
                    seriesIdType: TransactionExplorerDimensionType.Other,
                    seriesDisplayOrders: [0],
                    trasactions: transactions
                };
            }

            for (const seriesTransactions of values(allSeriesTransactions)) {
                const transactionDateMapCount: Record<string, number> = {};
                const allSourceAmountsInDefaultCurrency: BigDecimal[] = [];
                let totalSourceAmountSumInDefaultCurrency: BigDecimal = BIG_DECIMAL_ZERO;
                let totalSourceIncomeAmountSumInDefaultCurrency: BigDecimal = BIG_DECIMAL_ZERO;
                let totalSourceExpenseAmountSumInDefaultCurrency: BigDecimal = BIG_DECIMAL_ZERO;
                let minimumSourceAmountInDefaultCurrency: BigDecimal = BIG_DECIMAL_POSITIVE_INFINITY;
                let maximumSourceAmountInDefaultCurrency: BigDecimal = BIG_DECIMAL_NEGATIVE_INFINITY;

                for (const transaction of seriesTransactions.trasactions) {
                    let amountInDefaultCurrency: BigDecimal = parseBigDecimal(transaction.sourceAmount);

                    if (transaction.sourceAccount.currency !== defaultCurrency) {
                        const amount = exchangeRatesStore.getExchangedAmount(parseBigDecimal(transaction.sourceAmount), transaction.sourceAccount.currency, defaultCurrency);

                        if (amount) {
                            amountInDefaultCurrency = amount.truncate();
                        } else {
                            continue;
                        }
                    }

                    if (needCalculateDailyTransactionCount) {
                        let transactionTimeUtfOffset: number | undefined = undefined;

                        if (currentExploration.value.timezoneUsedForDateRange === TimezoneTypeForStatistics.TransactionTimezone.type) {
                            transactionTimeUtfOffset = transaction.utcOffset;
                        }

                        const transactionDateTime: DateTime = isDefined(transactionTimeUtfOffset) ? parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transactionTimeUtfOffset) : parseDateTimeFromUnixTime(transaction.time);
                        const transactionYearMonthDay: string = transactionDateTime.getGregorianCalendarYearDashMonthDashDay();

                        if (transactionDateMapCount[transactionYearMonthDay]) {
                            transactionDateMapCount[transactionYearMonthDay]++;
                        } else {
                            transactionDateMapCount[transactionYearMonthDay] = 1;
                        }
                    }

                    allSourceAmountsInDefaultCurrency.push(amountInDefaultCurrency);
                    totalSourceAmountSumInDefaultCurrency = totalSourceAmountSumInDefaultCurrency.add(amountInDefaultCurrency);

                    if (transaction.type === TransactionType.Income) {
                        totalSourceIncomeAmountSumInDefaultCurrency = totalSourceIncomeAmountSumInDefaultCurrency.add(amountInDefaultCurrency);
                    } else if (transaction.type === TransactionType.Expense) {
                        totalSourceExpenseAmountSumInDefaultCurrency = totalSourceExpenseAmountSumInDefaultCurrency.add(amountInDefaultCurrency);
                    }

                    if (amountInDefaultCurrency.isPositiveOrZero() && amountInDefaultCurrency.lessThan(minimumSourceAmountInDefaultCurrency)) {
                        minimumSourceAmountInDefaultCurrency = amountInDefaultCurrency;
                    }

                    if (amountInDefaultCurrency.greaterThan(maximumSourceAmountInDefaultCurrency)) {
                        maximumSourceAmountInDefaultCurrency = amountInDefaultCurrency;
                    }
                }

                let value: BigDecimal = BIG_DECIMAL_ZERO;

                if (valueMetric === TransactionExplorerValueMetric.TransactionCount) {
                    value = parseBigDecimal(allSourceAmountsInDefaultCurrency.length);
                } else if (valueMetric === TransactionExplorerValueMetric.ActiveTransactionDays) {
                    value = parseBigDecimal(getObjectOwnFieldCount(transactionDateMapCount));
                } else if (valueMetric === TransactionExplorerValueMetric.TransactionsPerDay) {
                    const activeDays = getObjectOwnFieldCount(transactionDateMapCount);
                    value = activeDays > 0 ? parseBigDecimal(allSourceAmountsInDefaultCurrency.length).divide(activeDays) : BIG_DECIMAL_ZERO;
                } else if (valueMetric === TransactionExplorerValueMetric.AverageAmountPerActiveDay) {
                    const activeDays = getObjectOwnFieldCount(transactionDateMapCount);
                    value = activeDays > 0 ? totalSourceAmountSumInDefaultCurrency.divide(activeDays).truncate() : BIG_DECIMAL_ZERO;
                } else if (valueMetric === TransactionExplorerValueMetric.SourceIncomeAmountSum) {
                    value = totalSourceIncomeAmountSumInDefaultCurrency;
                } else if (valueMetric === TransactionExplorerValueMetric.SourceExpenseAmountSum) {
                    value = totalSourceExpenseAmountSumInDefaultCurrency;
                } else if (valueMetric === TransactionExplorerValueMetric.SourceNetIncomeAmountSum) {
                    value = totalSourceIncomeAmountSumInDefaultCurrency.subtract(totalSourceExpenseAmountSumInDefaultCurrency);
                } else if (valueMetric === TransactionExplorerValueMetric.SrouceAmountExpenseIncomeRatio) {
                    value = !totalSourceIncomeAmountSumInDefaultCurrency.isZero() ? totalSourceExpenseAmountSumInDefaultCurrency.divide(totalSourceIncomeAmountSumInDefaultCurrency).multiply(100) : BIG_DECIMAL_ZERO;
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountSavingsRate) {
                    value = !totalSourceIncomeAmountSumInDefaultCurrency.isZero() ? totalSourceIncomeAmountSumInDefaultCurrency.subtract(totalSourceExpenseAmountSumInDefaultCurrency).divide(totalSourceIncomeAmountSumInDefaultCurrency).multiply(100) : BIG_DECIMAL_ZERO;
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountSum) {
                    value = totalSourceAmountSumInDefaultCurrency;
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountAverage) {
                    value = allSourceAmountsInDefaultCurrency.length > 0 ? totalSourceAmountSumInDefaultCurrency.divide(allSourceAmountsInDefaultCurrency.length).truncate() : BIG_DECIMAL_ZERO;
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountMedian) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        allSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
                        value = median(allSourceAmountsInDefaultCurrency, item => item).truncate();
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountMinimum) {
                    value = minimumSourceAmountInDefaultCurrency.isPositiveInfinity() ? BIG_DECIMAL_ZERO : minimumSourceAmountInDefaultCurrency;
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountMaximum) {
                    value = maximumSourceAmountInDefaultCurrency.isNegativeInfinity() ? BIG_DECIMAL_ZERO : maximumSourceAmountInDefaultCurrency;
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountQ1Amount
                    || valueMetric === TransactionExplorerValueMetric.SourceAmountQ3Amount
                    || valueMetric === TransactionExplorerValueMetric.SourceAmount10thPercentile
                    || valueMetric === TransactionExplorerValueMetric.SourceAmount90thPercentile
                    || valueMetric === TransactionExplorerValueMetric.SourceAmount95thPercentile
                    || valueMetric === TransactionExplorerValueMetric.SourceAmount99thPercentile) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        allSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));

                        if (valueMetric === TransactionExplorerValueMetric.SourceAmountQ1Amount) {
                            value = percentile(allSourceAmountsInDefaultCurrency, 0.25, item => item).truncate();
                        } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountQ3Amount) {
                            value = percentile(allSourceAmountsInDefaultCurrency, 0.75, item => item).truncate();
                        } else if (valueMetric === TransactionExplorerValueMetric.SourceAmount10thPercentile) {
                            value = percentile(allSourceAmountsInDefaultCurrency, 0.1, item => item).truncate();
                        } else if (valueMetric === TransactionExplorerValueMetric.SourceAmount90thPercentile) {
                            value = percentile(allSourceAmountsInDefaultCurrency, 0.9, item => item).truncate();
                        } else if (valueMetric === TransactionExplorerValueMetric.SourceAmount95thPercentile) {
                            value = percentile(allSourceAmountsInDefaultCurrency, 0.95, item => item).truncate();
                        } else if (valueMetric === TransactionExplorerValueMetric.SourceAmount99thPercentile) {
                            value = percentile(allSourceAmountsInDefaultCurrency, 0.99, item => item).truncate();
                        }
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountRange) {
                    const finalMinimumSourceAmountInDefaultCurrency = minimumSourceAmountInDefaultCurrency.isPositiveInfinity() ? BIG_DECIMAL_ZERO : minimumSourceAmountInDefaultCurrency;
                    const finalMaximumSourceAmountInDefaultCurrency = maximumSourceAmountInDefaultCurrency.isNegativeInfinity() ? BIG_DECIMAL_ZERO : maximumSourceAmountInDefaultCurrency;
                    value = finalMaximumSourceAmountInDefaultCurrency.subtract(finalMinimumSourceAmountInDefaultCurrency);
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountInterquartileRange) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        allSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
                        const q1 = percentile(allSourceAmountsInDefaultCurrency, 0.25, item => item);
                        const q3 = percentile(allSourceAmountsInDefaultCurrency, 0.75, item => item);
                        value = q3.subtract(q1).truncate();
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountMeanAbsoluteDeviation) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        const averageSourceAmountInDefaultCurrency = totalSourceAmountSumInDefaultCurrency.divide(allSourceAmountsInDefaultCurrency.length);
                        value = meanAbsoluteDeviation(allSourceAmountsInDefaultCurrency, averageSourceAmountInDefaultCurrency, item => item).truncate();
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountMedianAbsoluteDeviation) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        allSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
                        const medianSourceAmountInDefaultCurrency = median(allSourceAmountsInDefaultCurrency, item => item);
                        value = medianAbsoluteDeviation(allSourceAmountsInDefaultCurrency, medianSourceAmountInDefaultCurrency, item => item).truncate();
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountMedianToMeanRatio) {
                    if (allSourceAmountsInDefaultCurrency.length > 0 && !totalSourceAmountSumInDefaultCurrency.isZero()) {
                        allSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
                        const medianSourceAmountInDefaultCurrency = median(allSourceAmountsInDefaultCurrency, item => item);
                        const averageSourceAmountInDefaultCurrency = totalSourceAmountSumInDefaultCurrency.divide(allSourceAmountsInDefaultCurrency.length);
                        value = !averageSourceAmountInDefaultCurrency.isZero() ? medianSourceAmountInDefaultCurrency.divide(averageSourceAmountInDefaultCurrency) : BIG_DECIMAL_ZERO;
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceMaximumAmountShare) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        value = !maximumSourceAmountInDefaultCurrency.isNegativeInfinity() ? maximumSourceAmountInDefaultCurrency.divide(totalSourceAmountSumInDefaultCurrency).multiply(100) : BIG_DECIMAL_ZERO;
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceTop5AmountSum) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        allSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
                        value = sumMaxN(allSourceAmountsInDefaultCurrency, 5, item => item);
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceTop5AmountShare) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        allSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
                        const top5AmountSum = sumMaxN(allSourceAmountsInDefaultCurrency, 5, item => item);
                        value = totalSourceAmountSumInDefaultCurrency.isPositive() ? top5AmountSum.divide(totalSourceAmountSumInDefaultCurrency).multiply(100) : BIG_DECIMAL_ZERO;
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.TransactionsForEightyPercentOfSourceAmount) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        allSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
                        value = cumulativePercentage(allSourceAmountsInDefaultCurrency, 0.8, totalSourceAmountSumInDefaultCurrency, item => item);
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountOutlierCount
                    || valueMetric === TransactionExplorerValueMetric.SourceAmountOutlierRatio) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        allSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
                        const q1 = percentile(allSourceAmountsInDefaultCurrency, 0.25, item => item);
                        const q3 = percentile(allSourceAmountsInDefaultCurrency, 0.75, item => item);
                        const iqr = q3.subtract(q1);
                        const lowerBound = q1.subtract(iqr.multiply(1.5));
                        const upperBound = q3.add(iqr.multiply(1.5));

                        let outlierCount = 0;
                        for (const amount of allSourceAmountsInDefaultCurrency) {
                            if (amount.lessThan(lowerBound) || amount.greaterThan(upperBound)) {
                                outlierCount++;
                            }
                        }

                        if (valueMetric === TransactionExplorerValueMetric.SourceAmountOutlierCount) {
                            value = parseBigDecimal(outlierCount);
                        } else {
                            value = allSourceAmountsInDefaultCurrency.length > 0 ? parseBigDecimal(outlierCount).divide(allSourceAmountsInDefaultCurrency.length).multiply(100) : BIG_DECIMAL_ZERO;
                        }
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountVariance
                    || valueMetric === TransactionExplorerValueMetric.SourceAmountStandardDeviation
                    || valueMetric === TransactionExplorerValueMetric.SourceAmountCoefficientOfVariation
                    || valueMetric === TransactionExplorerValueMetric.SourceAmountSkewness
                    || valueMetric === TransactionExplorerValueMetric.SourceAmountKurtosis) {
                    if (allSourceAmountsInDefaultCurrency.length > 0) {
                        const averageSourceAmountInDefaultCurrency = totalSourceAmountSumInDefaultCurrency.divide(allSourceAmountsInDefaultCurrency.length).divide(AMOUNT_FACTOR);
                        const { variance, standardDeviation } = varianceAndStandardDeviation(allSourceAmountsInDefaultCurrency, averageSourceAmountInDefaultCurrency, item => item.divide(AMOUNT_FACTOR));

                        if (valueMetric === TransactionExplorerValueMetric.SourceAmountVariance) {
                            value = variance;
                        } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountStandardDeviation) {
                            value = standardDeviation;
                        } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountCoefficientOfVariation) {
                            value = coefficientOfVariation(standardDeviation, averageSourceAmountInDefaultCurrency) ?? BIG_DECIMAL_ZERO;
                        } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountSkewness) {
                            value = skewness(allSourceAmountsInDefaultCurrency, averageSourceAmountInDefaultCurrency, standardDeviation, item => item.divide(AMOUNT_FACTOR));
                        } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountKurtosis) {
                            value = kurtosis(allSourceAmountsInDefaultCurrency, averageSourceAmountInDefaultCurrency, variance, item => item.divide(AMOUNT_FACTOR));
                        }
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountGiniCoefficient) {
                    if (allSourceAmountsInDefaultCurrency.length > 0 && !totalSourceAmountSumInDefaultCurrency.isZero()) {
                        allSourceAmountsInDefaultCurrency.sort((a, b) => a.compareTo(b));
                        value = giniCoefficient(allSourceAmountsInDefaultCurrency, totalSourceAmountSumInDefaultCurrency, item => item);
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                } else if (valueMetric === TransactionExplorerValueMetric.SourceAmountHerfindahlHirschmanIndex) {
                    if (allSourceAmountsInDefaultCurrency.length > 0 && !totalSourceAmountSumInDefaultCurrency.isZero()) {
                        value = herfindahlHirschmanIndex(allSourceAmountsInDefaultCurrency, totalSourceAmountSumInDefaultCurrency, item => item);
                    } else {
                        value = BIG_DECIMAL_ZERO;
                    }
                }

                dataItems.push({
                    seriesName: seriesTransactions.seriesName,
                    seriesNameNeedI18n: seriesTransactions.seriesNameNeedI18n,
                    seriesNameI18nParameters: seriesTransactions.seriesNameI18nParameters,
                    seriesId: seriesTransactions.seriesId,
                    seriesIdType: seriesTransactions.seriesIdType,
                    seriesDisplayOrders: seriesTransactions.seriesDisplayOrders,
                    value: value
                });
            }

            result.push({
                categoryName: categoriedTransactions.categoryName,
                categoryNameNeedI18n: categoriedTransactions.categoryNameNeedI18n,
                categoryNameI18nParameters: categoriedTransactions.categoryNameI18nParameters,
                categoryId: categoriedTransactions.categoryId,
                categoryIdType: categoriedTransactions.categoryIdType,
                categoryDisplayOrders: categoriedTransactions.categoryDisplayOrders,
                data: dataItems
            });
        }

        return result;
    });

    function updateTransactionExplorerInvalidState(invalidState: boolean): void {
        transactionExplorerStateInvalid.value = invalidState;
    }

    function updateInsightsExplorerListInvalidState(invalidState: boolean): void {
        insightsExplorerListStateInvalid.value = invalidState;
    }

    function updateCurrentExploration(exploration: InsightsExplorer): void {
        currentExploration.value = exploration;
    }

    function resetTransactionExplorers(): void {
        transactionExplorerFilter.value.dateRangeType = DEFAULT_TRANSACTION_EXPLORER_DATE_RANGE.type;
        transactionExplorerFilter.value.startTime = 0;
        transactionExplorerFilter.value.endTime = 0;
        transactionExplorerAllData.value = [];
        allExplorationBasicInfos.value = [];
        allExplorationBasicInfosMap.value = {};
        currentExploration.value = InsightsExplorer.createNewExplorer(generateRandomUUID());
        transactionExplorerStateInvalid.value = true;
        insightsExplorerListStateInvalid.value = true;
    }

    function initTransactionExplorerFilter(filter?: TransactionExplorerPartialFilter, resetQuery?: boolean): void {
        if (filter && isInteger(filter.dateRangeType)) {
            transactionExplorerFilter.value.dateRangeType = filter.dateRangeType;
        } else {
            transactionExplorerFilter.value.dateRangeType = settingsStore.appSettings.insightsExplorerDefaultDateRangeType;
        }

        let dateRangeTypeValid = true;

        if (!DateRange.isAvailableForScene(transactionExplorerFilter.value.dateRangeType, DateRangeScene.InsightsExplorer)) {
            transactionExplorerFilter.value.dateRangeType = DEFAULT_TRANSACTION_EXPLORER_DATE_RANGE.type;
            dateRangeTypeValid = false;
        }

        if (dateRangeTypeValid && transactionExplorerFilter.value.dateRangeType === DateRange.Custom.type) {
            if (filter && isInteger(filter.startTime)) {
                transactionExplorerFilter.value.startTime = filter.startTime;
            } else {
                transactionExplorerFilter.value.startTime = 0;
            }

            if (filter && isInteger(filter.endTime)) {
                transactionExplorerFilter.value.endTime = filter.endTime;
            } else {
                transactionExplorerFilter.value.endTime = 0;
            }
        } else {
            const dateRange = getDateRangeByDateType(transactionExplorerFilter.value.dateRangeType, userStore.currentUserFirstDayOfWeek, userStore.currentUserFiscalYearStart);

            if (dateRange) {
                transactionExplorerFilter.value.dateRangeType = dateRange.dateType;
                transactionExplorerFilter.value.startTime = dateRange.minTime;
                transactionExplorerFilter.value.endTime = dateRange.maxTime;
            }
        }

        if (resetQuery) {
            currentExploration.value = InsightsExplorer.createNewExplorer(generateRandomUUID());
        }
    }

    function updateTransactionExplorerFilter(filter: TransactionExplorerPartialFilter): boolean {
        let changed = false;

        if (filter && isInteger(filter.dateRangeType) && transactionExplorerFilter.value.dateRangeType !== filter.dateRangeType) {
            transactionExplorerFilter.value.dateRangeType = filter.dateRangeType;
            changed = true;
        }

        if (filter && isInteger(filter.startTime) && transactionExplorerFilter.value.startTime !== filter.startTime) {
            transactionExplorerFilter.value.startTime = filter.startTime;
            changed = true;
        }

        if (filter && isInteger(filter.endTime) && transactionExplorerFilter.value.endTime !== filter.endTime) {
            transactionExplorerFilter.value.endTime = filter.endTime;
            changed = true;
        }

        return changed;
    }

    function getTransactionExplorerPageParams(currentExplorationId: string, activeTab: string): string {
        const querys: string[] = [];

        if (currentExplorationId) {
            querys.push('id=' + currentExplorationId);
        }

        if (activeTab) {
            querys.push('activeTab=' + activeTab);
        }

        querys.push('dateRangeType=' + transactionExplorerFilter.value.dateRangeType);
        querys.push('startTime=' + transactionExplorerFilter.value.startTime);
        querys.push('endTime=' + transactionExplorerFilter.value.endTime);

        return querys.join('&');
    }

    function loadAllTransactions({ force }: { force: boolean }): Promise<TransactionInfoResponse[]> {
        return new Promise((resolve, reject) => {
            services.getAllTransactions({
                startTime: transactionExplorerFilter.value.startTime,
                endTime: transactionExplorerFilter.value.endTime,
                withPictures: true
            }).then(response => {
                const data = response.data;

                if (!data || !data.success || !data.result) {
                    reject({ message: 'Unable to retrieve all transactions' });
                    return;
                }

                if (transactionExplorerStateInvalid.value) {
                    updateTransactionExplorerInvalidState(false);
                }

                if (force && data.result && isTransactionsEquals(transactionExplorerAllData.value, data.result)) {
                    reject({ message: 'Data is up to date', isUpToDate: true });
                    return;
                }

                transactionExplorerAllData.value = data.result;

                resolve(data.result);
            }).catch(error => {
                logger.error('failed to load all transactions', error);

                if (error.response && error.response.data && error.response.data.errorMessage) {
                    reject({ error: error.response.data });
                } else if (!error.processed) {
                    reject({ message: 'Unable to retrieve all transactions' });
                } else {
                    reject(error);
                }
            });
        });
    }

    function loadAllExplorationBasicInfos({ force }: { force?: boolean }): Promise<InsightsExplorerBasicInfo[]> {
        if (!force && !insightsExplorerListStateInvalid.value) {
            return new Promise((resolve) => {
                resolve(allExplorationBasicInfos.value);
            });
        }

        return new Promise((resolve, reject) => {
            services.getAllExplorations().then(response => {
                const data = response.data;

                if (!data || !data.success || !data.result) {
                    reject({ message: 'Unable to retrieve exploration list' });
                    return;
                }

                if (insightsExplorerListStateInvalid.value) {
                    updateInsightsExplorerListInvalidState(false);
                }

                const explorationBasicInfos = InsightsExplorerBasicInfo.ofMulti(data.result);

                if (force && data.result && isEquals(allExplorationBasicInfos.value, explorationBasicInfos)) {
                    reject({ message: 'Exploration list is up to date', isUpToDate: true });
                    return;
                }

                loadInsightsExplorerList(explorationBasicInfos);

                resolve(explorationBasicInfos);
            }).catch(error => {
                if (force) {
                    logger.error('failed to force load exploration list', error);
                } else {
                    logger.error('failed to load exploration list', error);
                }

                if (error.response && error.response.data && error.response.data.errorMessage) {
                    reject({ error: error.response.data });
                } else if (!error.processed) {
                    reject({ message: 'Unable to retrieve exploration list' });
                } else {
                    reject(error);
                }
            });
        });
    }

    function getExploration({ explorationId }: { explorationId: string }): Promise<InsightsExplorer> {
        return new Promise((resolve, reject) => {
            services.getExploration({
                id: explorationId
            }).then(response => {
                const data = response.data;

                if (!data || !data.success || !data.result) {
                    reject({ message: 'Unable to retrieve exploration' });
                    return;
                }

                const insightsExplorer = InsightsExplorer.of(data.result);

                resolve(insightsExplorer);
            }).catch(error => {
                logger.error('failed to load exploration info', error);

                if (error.response && error.response.data && error.response.data.errorMessage) {
                    reject({ error: error.response.data });
                } else if (!error.processed) {
                    reject({ message: 'Unable to retrieve exploration' });
                } else {
                    reject(error);
                }
            });
        });
    }

    function saveExploration({ exploration, saveAs, clientSessionId }: { exploration: InsightsExplorer, saveAs?: boolean, clientSessionId: string }): Promise<InsightsExplorer> {
        return new Promise((resolve, reject) => {
            let promise: ApiResponsePromise<InsightsExplorerInfoResponse>;

            if (!exploration.id || saveAs) {
                promise = services.addExploration(exploration.toCreateRequest(clientSessionId));
            } else {
                promise = services.modifyExploration(exploration.toModifyRequest());
            }

            promise.then(response => {
                const data = response.data;

                if (!data || !data.success || !data.result) {
                    if (!exploration.id) {
                        reject({ message: 'Unable to add exploration' });
                    } else {
                        reject({ message: 'Unable to save exploration' });
                    }
                    return;
                }

                const explorationBasicInfo = InsightsExplorerBasicInfo.of(data.result);

                if (!exploration.id || saveAs) {
                    addExplorationToInsightsExplorerList(explorationBasicInfo);
                } else {
                    updateExplorationInInsightsExplorerList(explorationBasicInfo);
                }

                resolve(InsightsExplorer.of(data.result));
            }).catch(error => {
                logger.error('failed to save exploration', error);

                if (error.response && error.response.data && error.response.data.errorMessage) {
                    reject({ error: error.response.data });
                } else if (!error.processed) {
                    if (!exploration.id) {
                        reject({ message: 'Unable to add exploration' });
                    } else {
                        reject({ message: 'Unable to save exploration' });
                    }
                } else {
                    reject(error);
                }
            });
        });
    }

    function changeExplorationDisplayOrder({ explorationId, from, to }: { explorationId: string, from: number, to: number }): Promise<void> {
        return new Promise((resolve, reject) => {
            let currentExploration: InsightsExplorerBasicInfo | null = null;

            for (const exploration of allExplorationBasicInfos.value) {
                if (exploration.id === explorationId) {
                    currentExploration = exploration;
                    break;
                }
            }

            if (!currentExploration || !allExplorationBasicInfos.value[to]) {
                reject({ message: 'Unable to move exploration' });
                return;
            }

            if (!insightsExplorerListStateInvalid.value) {
                updateInsightsExplorerListInvalidState(true);
            }

            updateExplorerDisplayOrderInInsightsExplorerList({ from, to });

            resolve();
        });
    }

    function updateExplorationDisplayOrders(): Promise<boolean> {
        const newDisplayOrders: InsightsExplorerNewDisplayOrderRequest[] = [];

        for (const [exploration, index] of itemAndIndex(allExplorationBasicInfos.value)) {
            newDisplayOrders.push({
                id: exploration.id,
                displayOrder: index + 1
            });
        }

        return new Promise((resolve, reject) => {
            services.moveExploration({
                newDisplayOrders: newDisplayOrders
            }).then(response => {
                const data = response.data;

                if (!data || !data.success || !data.result) {
                    reject({ message: 'Unable to move exploration' });
                    return;
                }

                loadAllExplorationBasicInfos({ force: false }).finally(() => {
                    if (insightsExplorerListStateInvalid.value) {
                        updateInsightsExplorerListInvalidState(false);
                    }

                    resolve(data.result);
                });
            }).catch(error => {
                logger.error('failed to save explorations display order', error);

                if (error.response && error.response.data && error.response.data.errorMessage) {
                    reject({ error: error.response.data });
                } else if (!error.processed) {
                    reject({ message: 'Unable to move exploration' });
                } else {
                    reject(error);
                }
            });
        });
    }

    function hideExploration({ exploration, hidden }: { exploration: InsightsExplorer | InsightsExplorerBasicInfo, hidden: boolean }): Promise<boolean> {
        return new Promise((resolve, reject) => {
            services.hideExploration({
                id: exploration.id,
                hidden: hidden
            }).then(response => {
                const data = response.data;

                if (!data || !data.success || !data.result) {
                    if (hidden) {
                        reject({ message: 'Unable to hide this exploration' });
                    } else {
                        reject({ message: 'Unable to unhide this exploration' });
                    }
                    return;
                }

                exploration.hidden = hidden;
                updateExplorationVisibilityInInsightsExplorerList({ explorationId: exploration.id, hidden });

                resolve(data.result);
            }).catch(error => {
                logger.error('failed to change exploration visibility', error);

                if (error.response && error.response.data && error.response.data.errorMessage) {
                    reject({ error: error.response.data });
                } else if (!error.processed) {
                    if (hidden) {
                        reject({ message: 'Unable to hide this exploration' });
                    } else {
                        reject({ message: 'Unable to unhide this exploration' });
                    }
                } else {
                    reject(error);
                }
            });
        });
    }

    function deleteExploration({ exploration, beforeResolve }: { exploration: InsightsExplorer, beforeResolve?: BeforeResolveFunction }): Promise<boolean> {
        return new Promise((resolve, reject) => {
            services.deleteExploration({
                id: exploration.id
            }).then(response => {
                const data = response.data;

                if (!data || !data.success || !data.result) {
                    reject({ message: 'Unable to delete this exploration' });
                    return;
                }

                if (beforeResolve) {
                    beforeResolve(() => {
                        removeExplorationFromInsightsExplorerList(exploration);
                    });
                } else {
                    removeExplorationFromInsightsExplorerList(exploration);
                }

                resolve(data.result);
            }).catch(error => {
                logger.error('failed to delete exploration', error);

                if (error.response && error.response.data && error.response.data.errorMessage) {
                    reject({ error: error.response.data });
                } else if (!error.processed) {
                    reject({ message: 'Unable to delete this exploration' });
                } else {
                    reject(error);
                }
            });
        });
    }

    function generateCustomChartCode({ userPrompt, currentCode, cancelableUuid }: { userPrompt: string, currentCode: string, cancelableUuid?: string }): Promise<CodingAssistantResponse> {
        return new Promise((resolve, reject) => {
            services.generateCode({
                type: CodingAssistantType.InsightsExplorerCustomChart,
                userPrompt: userPrompt,
                code: currentCode
            }, cancelableUuid).then(response => {
                const data = response.data;

                if (!data || !data.success || !data.result) {
                    reject({ message: 'Unable to generate code' });
                    return;
                }

                resolve(data.result);
            }).catch(error => {
                if (error.canceled) {
                    reject(error);
                }

                logger.error('failed to generate code', error);

                if (error.response && error.response.data && error.response.data.errorMessage) {
                    reject({ error: error.response.data });
                } else if (!error.processed) {
                    reject({ message: 'Unable to generate code' });
                } else {
                    reject(error);
                }
            });
        });
    }

    function cancelGenerateCustomChartCode(cancelableUuid: string): void {
        services.cancelRequest(cancelableUuid);
    }

    return {
        // states
        transactionExplorerFilter,
        transactionExplorerStateInvalid,
        allExplorationBasicInfos,
        allExplorationBasicInfosMap,
        currentExploration,
        insightsExplorerListStateInvalid,
        // computed
        isUsingAmountRange,
        filteredTransactionsInDataTable,
        filteredTransactionsForCustomChart,
        filteredTransactionsInDataTableStatistic,
        categoriedTransactionExplorerData,
        categoriedTransactions,
        // functions
        updateTransactionExplorerInvalidState,
        updateInsightsExplorerListInvalidState,
        updateCurrentExploration,
        resetTransactionExplorers,
        initTransactionExplorerFilter,
        updateTransactionExplorerFilter,
        getTransactionExplorerPageParams,
        loadAllTransactions,
        loadAllExplorationBasicInfos,
        getExploration,
        saveExploration,
        changeExplorationDisplayOrder,
        updateExplorationDisplayOrders,
        hideExploration,
        deleteExploration,
        generateCustomChartCode,
        cancelGenerateCustomChartCode
    };
});
