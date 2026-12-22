package com.takagelo.nativeapp.domain

import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.nativeapp.domain.model.Category
import com.takagelo.nativeapp.domain.model.Transaction
import com.takagelo.nativeapp.domain.model.TxType
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId

/** One bar/pie slice: a category (or account) total in default-currency minor units. */
data class StatSlice(
    val id: String,
    val label: String,
    /** Signed converted minor units (expense negative when [signed] sums are used). */
    val amountMinor: Long,
)

/** One month point of the income/expense trend (converted minor units). */
data class MonthPoint(
    val yearMonth: YearMonth,
    val incomeMinor: Long,
    val expenseMinor: Long,
)

/**
 * Statistics ported from the web app's grouping rules
 * (src/lib/local/adapter.ts `statisticItems`): income adds, expense subtracts,
 * transfers produce an out-leg and an in-leg. Amounts are converted to the
 * default currency by a caller-supplied [convert] function (minor -> minor).
 */
/** Convert minor units of a currency to default-currency minor units. */
typealias Converter = (minor: Long, currency: String) -> Long

object StatisticsCalculator {

    fun byCategory(
        transactions: List<Transaction>,
        accountsById: Map<String, Account>,
        categoriesById: Map<String, Category>,
        start: Long,
        endExclusive: Long,
        type: Int?, // EXPENSE / INCOME / null = both, transfer legs included by sign
        convert: Converter,
        groupByParent: Boolean = true,
    ): List<StatSlice> {
        val totals = linkedMapOf<String, Long>()
        val labels = linkedMapOf<String, String>()
        fun keyAndLabel(tx: Transaction): Pair<String, String> {
            val category = categoriesById[tx.categoryId]
            val primary = if (groupByParent && category != null && category.parentId != "0") {
                categoriesById[category.parentId] ?: category
            } else category
            return (primary?.id ?: "") to (primary?.name ?: "Uncategorized")
        }
        for (tx in transactions) {
            if (tx.deletedAt != 0L || tx.time < start || tx.time >= endExclusive) continue
            val currency = accountsById[tx.sourceAccountId]?.currency ?: "BDT"
            val (key, label) = keyAndLabel(tx)
            when (tx.type) {
                TxType.INCOME -> if (type == null || type == TxType.INCOME) {
                    totals[key] = (totals[key] ?: 0L) + convert(tx.sourceAmountMinor, currency)
                    labels[key] = label
                }
                TxType.EXPENSE -> if (type == null || type == TxType.EXPENSE) {
                    totals[key] = (totals[key] ?: 0L) - convert(tx.sourceAmountMinor, currency)
                    labels[key] = label
                }
                TxType.TRANSFER -> {
                    // Out leg in source currency, in leg in destination currency.
                    val destCurrency = accountsById[tx.destinationAccountId]?.currency ?: currency
                    if (type == null || type == TxType.EXPENSE) {
                        totals[key] = (totals[key] ?: 0L) - convert(tx.sourceAmountMinor, currency)
                        labels[key] = label
                    }
                    if (type == null || type == TxType.INCOME) {
                        totals[key] = (totals[key] ?: 0L) + convert(tx.destinationAmountMinor, destCurrency)
                        labels[key] = label
                    }
                }
            }
        }
        return totals.entries
            .map { StatSlice(it.key, labels[it.key] ?: "Uncategorized", it.value) }
            .filter { it.amountMinor != 0L }
            .sortedByDescending { kotlin.math.abs(it.amountMinor) }
    }

    fun byAccount(
        transactions: List<Transaction>,
        accountsById: Map<String, Account>,
        start: Long,
        endExclusive: Long,
        convert: Converter,
    ): List<StatSlice> {
        val totals = linkedMapOf<String, Long>()
        for (tx in transactions) {
            if (tx.deletedAt != 0L || tx.time < start || tx.time >= endExclusive) continue
            val source = accountsById[tx.sourceAccountId]
            val sourceCurrency = source?.currency ?: "BDT"
            when (tx.type) {
                TxType.INCOME -> {
                    val id = tx.sourceAccountId
                    totals[id] = (totals[id] ?: 0L) + convert(tx.sourceAmountMinor, sourceCurrency)
                }
                TxType.EXPENSE -> {
                    val id = tx.sourceAccountId
                    totals[id] = (totals[id] ?: 0L) - convert(tx.sourceAmountMinor, sourceCurrency)
                }
                TxType.TRANSFER -> {
                    val destCurrency = accountsById[tx.destinationAccountId]?.currency ?: sourceCurrency
                    totals[tx.sourceAccountId] =
                        (totals[tx.sourceAccountId] ?: 0L) - convert(tx.sourceAmountMinor, sourceCurrency)
                    totals[tx.destinationAccountId] =
                        (totals[tx.destinationAccountId] ?: 0L) + convert(tx.destinationAmountMinor, destCurrency)
                }
                TxType.MODIFY_BALANCE -> Unit
            }
        }
        return totals.entries
            .map { StatSlice(it.key, accountsById[it.key]?.name ?: "Unknown", it.value) }
            .filter { it.amountMinor != 0L }
            .sortedByDescending { kotlin.math.abs(it.amountMinor) }
    }

    /** Monthly income/expense points covering [start, endExclusive), one per month touched. */
    fun monthlyTrend(
        transactions: List<Transaction>,
        accountsById: Map<String, Account>,
        start: Long,
        endExclusive: Long,
        convert: Converter,
        zone: ZoneId = ZoneId.systemDefault(),
    ): List<MonthPoint> {
        val income = linkedMapOf<YearMonth, Long>()
        val expense = linkedMapOf<YearMonth, Long>()
        for (tx in transactions) {
            if (tx.deletedAt != 0L || tx.time < start || tx.time >= endExclusive) continue
            if (tx.type != TxType.INCOME && tx.type != TxType.EXPENSE) continue
            val ym = YearMonth.from(Instant.ofEpochMilli(tx.time).atZone(zone))
            val currency = accountsById[tx.sourceAccountId]?.currency ?: "BDT"
            val converted = convert(tx.sourceAmountMinor, currency)
            if (tx.type == TxType.INCOME) {
                income[ym] = (income[ym] ?: 0L) + converted
            } else {
                expense[ym] = (expense[ym] ?: 0L) + converted
            }
        }
        val months = sortedSetOf<YearMonth>().apply {
            addAll(income.keys); addAll(expense.keys)
        }
        // Ensure continuity between first and last month.
        if (months.isNotEmpty()) {
            var cursor = months.first()
            val last = months.last()
            while (cursor <= last) {
                months += cursor
                cursor = cursor.plusMonths(1)
            }
        }
        return months.map { MonthPoint(it, income[it] ?: 0L, expense[it] ?: 0L) }
    }
}
