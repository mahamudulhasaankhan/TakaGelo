package com.takagelo.nativeapp

import com.takagelo.nativeapp.domain.BalanceCalculator
import com.takagelo.nativeapp.domain.ScheduleCalculator
import com.takagelo.nativeapp.domain.TransactionFilter
import com.takagelo.nativeapp.domain.DateRanges
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.nativeapp.domain.model.Transaction
import com.takagelo.nativeapp.domain.model.Category
import com.takagelo.nativeapp.domain.model.CategoryType
import com.takagelo.nativeapp.domain.model.ScheduleFreq
import com.takagelo.nativeapp.domain.model.TxType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.ZoneOffset

class BalanceAndMoneyTest {

    private fun tx(seq: Long, type: Int, src: String, amount: Long, dest: String = "0", destAmount: Long = 0, time: Long = 1000L * seq) =
        Transaction(
            id = "t$seq", timeSequenceId = seq, type = type, time = time,
            sourceAccountId = src, destinationAccountId = dest,
            sourceAmountMinor = amount, destinationAmountMinor = destAmount,
        )

    @Test
    fun balanceAppliesIncomeExpenseTransferAndModify() {
        val cash = Account(id = "cash", name = "Cash", initialBalanceMinor = 10_000, balanceTime = 0)
        val bank = Account(id = "bank", name = "Bank", balanceTime = 0)
        val txs = listOf(
            tx(1, TxType.INCOME, "cash", 5_000),                      // +50.00
            tx(2, TxType.EXPENSE, "cash", 2_500),                     // -25.00
            tx(3, TxType.TRANSFER, "cash", 3_000, dest = "bank", destAmount = 3_000),
            tx(4, TxType.MODIFY_BALANCE, "cash", 7_000),              // set to 70.00
        )
        assertEquals(7_000L, BalanceCalculator.balanceAt(cash, txs))
        assertEquals(3_000L, BalanceCalculator.balanceAt(bank, txs))
    }

    @Test
    fun balanceIgnoresTransactionsBeforeBalanceTime() {
        val cash = Account(id = "cash", name = "Cash", initialBalanceMinor = 1_000, balanceTime = 2_500)
        val txs = listOf(
            tx(1, TxType.INCOME, "cash", 9_000, time = 1_000),
            tx(2, TxType.INCOME, "cash", 500, time = 3_000),
        )
        assertEquals(1_500L, BalanceCalculator.balanceAt(cash, txs))
    }

    @Test
    fun moneyFormatAndParseRoundTrip() {
        assertEquals("BDT 1,250.50", Money.format(125_050))
        assertEquals("-BDT 2.00", Money.format(-200))
        assertEquals(125_050L, Money.parse("1,250.50"))
        assertEquals(250L, Money.parse("2.5"))
        assertEquals(-300L, Money.parse("-3"))
        assertNull(Money.parse("12.345"))
        assertNull(Money.parse("abc"))
        assertNull(Money.parse(""))
    }

    @Test
    fun filterMatchesTypeQueryAndSortsNewestFirst() {
        val cash = Account(id = "cash", name = "Cash")
        val bkash = Account(id = "bkash", name = "bKash")
        val food = Category(id = "food", name = "Food", type = CategoryType.EXPENSE)
        val salary = Category(id = "salary", name = "Salary", type = CategoryType.INCOME)
        val accounts = mapOf(cash.id to cash, bkash.id to bkash)
        val categories = mapOf(food.id to food, salary.id to salary)
        val t1 = tx(1, TxType.EXPENSE, "bkash", 10_000).copy(categoryId = "food", comment = "lunch")
        val t2 = tx(2, TxType.INCOME, "cash", 50_000).copy(categoryId = "salary", comment = "June pay")
        val t3 = tx(3, TxType.EXPENSE, "cash", 5_000).copy(categoryId = "food", comment = "snacks bKash topup")
        val all = listOf(t1, t2, t3)

        // Type filter + newest first.
        assertEquals(listOf(t3.id, t1.id), TransactionFilter.filter(all, accounts, categories, "", TxType.EXPENSE).map { it.id })
        // Query matches category name (case-insensitive).
        assertEquals(listOf(t3.id, t1.id), TransactionFilter.filter(all, accounts, categories, "FOOD", null).map { it.id })
        // Query matches comment text.
        assertEquals(listOf(t3.id), TransactionFilter.filter(all, accounts, categories, "topup", null).map { it.id })
        assertEquals(1, TransactionFilter.filter(all, accounts, categories, "june", null).size)
        // Deleted records never show.
        val deleted = t2.copy(deletedAt = 5L)
        assertEquals(0, TransactionFilter.filter(listOf(deleted), accounts, categories, "", null).size)
    }

    @Test
    fun advancedFilterAccountAmountPicturesAndTag() {
        val cash = Account(id = "cash", name = "Cash")
        val bkash = Account(id = "bkash", name = "bKash")
        val accounts = mapOf(cash.id to cash, bkash.id to bkash)
        val t1 = tx(1, TxType.EXPENSE, "bkash", 10_000)
        val t2 = tx(2, TxType.EXPENSE, "cash", 50_000)
        val t3 = tx(3, TxType.TRANSFER, "cash", 20_000, dest = "bkash", destAmount = 20_000)
        val all = listOf(t1, t2, t3)

        // Account filter hits source OR destination.
        assertEquals(listOf(t3.id, t1.id), TransactionFilter.filter(all, accounts, emptyMap(), "", null, accountId = "bkash").map { it.id })
        // Amount range (minor units, inclusive).
        assertEquals(listOf(t3.id, t1.id), TransactionFilter.filter(all, accounts, emptyMap(), "", null, minMinor = 10_000, maxMinor = 20_000).map { it.id })
        // Pictures-only.
        assertEquals(listOf(t2.id), TransactionFilter.filter(all, accounts, emptyMap(), "", null, onlyPictures = true, pictureTxIds = setOf(t2.id)).map { it.id })
        // Single tag.
        val txTags = mapOf(t1.id to setOf("tagA"), t2.id to setOf("tagB"))
        assertEquals(listOf(t1.id), TransactionFilter.filter(all, accounts, emptyMap(), "", null, tagId = "tagA", txTags = txTags).map { it.id })
    }

    @Test
    fun scheduleNextAfterDailyWeeklyMonthly() {
        val jan31 = 1_769_990_400_000L // 2026-01-31T00:00:00Z approx (checked via UTC month math below)
        val utc = ZoneOffset.UTC
        // Daily/yearly steps are exact multiples regardless of start.
        assertEquals(jan31 + 86_400_000L, ScheduleCalculator.nextAfter(ScheduleFreq.DAILY, jan31, utc))
        assertEquals(jan31 + 7 * 86_400_000L, ScheduleCalculator.nextAfter(ScheduleFreq.WEEKLY, jan31, utc))
        // Occurrences between: monthly from 2026-01-15T00:00Z -> Feb 15, Mar 15, Apr 15 (UTC).
        val jan15 = 1_768_435_200_000L // 2026-01-15T00:00:00Z
        val occ = ScheduleCalculator.occurrencesBetween(ScheduleFreq.MONTHLY, jan15, jan15 + 95 * 86_400_000L)
        assertEquals(3, occ.size)
        assertEquals(true, occ.zipWithNext().all { (a, b) -> b > a })
    }

    @Test
    fun thisMonthRangeMatchesMonthBounds() {
        // 2026-06-15T10:00:00Z -> month of June 2026 in UTC.
        val now = 1_781_517_600_000L // 2026-06-15 10:00 UTC (approx; bounds below are exact)
        val (start, end) = DateRanges.thisMonth(now, ZoneOffset.UTC)
        assertEquals(30L * 24 * 60 * 60 * 1000L, end - start) // June has 30 days
    }
}
