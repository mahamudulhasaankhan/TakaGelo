package com.takagelo.nativeapp

import com.takagelo.nativeapp.domain.BackupCrypto
import com.takagelo.nativeapp.domain.Csv
import com.takagelo.nativeapp.domain.StatisticsCalculator
import com.takagelo.nativeapp.domain.VoiceParser
import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.nativeapp.domain.model.Category
import com.takagelo.nativeapp.domain.model.CategoryType
import com.takagelo.nativeapp.domain.model.Transaction
import com.takagelo.nativeapp.domain.model.TxType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class Phase34Test {

    private fun tx(seq: Long, type: Int, src: String, amount: Long, time: Long, categoryId: String = "") =
        Transaction(
            id = "t$seq", timeSequenceId = seq, type = type, categoryId = categoryId,
            time = time, sourceAccountId = src, sourceAmountMinor = amount,
        )

    @Test
    fun statisticsGroupsByCategoryWithParentRollup() {
        val food = Category(id = "food", name = "Food", type = CategoryType.EXPENSE)
        val lunch = Category(id = "lunch", name = "Lunch", parentId = "food", type = CategoryType.EXPENSE)
        val salary = Category(id = "salary", name = "Salary", type = CategoryType.INCOME)
        val cash = Account(id = "cash", name = "Cash")
        val accounts = mapOf(cash.id to cash)
        val categories = listOf(food, lunch, salary).associateBy { it.id }
        val day = 1_768_435_200_000L // 2026-01-15
        val txs = listOf(
            tx(1, TxType.EXPENSE, "cash", 10_000, day, categoryId = "lunch"),
            tx(2, TxType.EXPENSE, "cash", 5_000, day, categoryId = "food"),
            tx(3, TxType.INCOME, "cash", 90_000, day, categoryId = "salary"),
        )
        val expense = StatisticsCalculator.byCategory(
            txs, accounts, categories, day, day + 86_400_000L, TxType.EXPENSE, { m, _ -> m },
        )
        assertEquals(1, expense.size)
        assertEquals("food", expense[0].id) // sub rolls into parent
        assertEquals(-15_000L, expense[0].amountMinor)

        val income = StatisticsCalculator.byCategory(
            txs, accounts, categories, day, day + 86_400_000L, TxType.INCOME, { m, _ -> m },
        )
        assertEquals(90_000L, income.single().amountMinor)
    }

    @Test
    fun statisticsMonthlyTrendFillsGaps() {
        val cash = Account(id = "cash", name = "Cash")
        val accounts = mapOf(cash.id to cash)
        val jan15 = 1_768_435_200_000L
        val mar15 = jan15 + 59 * 86_400_000L // approx mid-March UTC (non-critical for grouping by month)
        val txs = listOf(
            tx(1, TxType.INCOME, "cash", 1_000, jan15),
            tx(2, TxType.EXPENSE, "cash", 400, mar15),
        )
        val points = StatisticsCalculator.monthlyTrend(
            txs, accounts, jan15 - 86_400_000L, mar15 + 86_400_000L, { m, _ -> m },
            java.time.ZoneOffset.UTC,
        )
        assertTrue(points.size >= 3)
        assertEquals(1_000L, points.first().incomeMinor)
        assertEquals(400L, points.last().expenseMinor)
        assertTrue(points.zipWithNext().all { (a, b) -> b.yearMonth == a.yearMonth.plusMonths(1) })
    }

    @Test
    fun csvQuotingRoundTrip() {
        val rows = listOf(
            listOf("a,b", "say \"hi\"", "line1\nline2", ""),
            listOf("plain", "123", "", "x"),
        )
        val text = Csv.write(rows)
        assertEquals(rows, Csv.parse(text))
        // LF-only input without trailing newline also parses.
        assertEquals(listOf(listOf("1", "2")), Csv.parse("1,2"))
    }

    @Test
    fun backupCryptoRoundTripAndWrongPassphraseFails() {
        val plain = "{\"hello\":\"world\"}"
        val encrypted = BackupCrypto.encrypt(plain, "correct horse")
        assertEquals(plain, BackupCrypto.decrypt(encrypted, "correct horse"))
        try {
            BackupCrypto.decrypt(encrypted, "wrong")
            fail("wrong passphrase must throw")
        } catch (_: Exception) {
            // expected: GCM auth failure
        }
        assertNotNull(BackupCrypto.encrypt(plain, "pw1234"))
    }

    @Test
    fun voiceParsesTransferBanglaDigitsAndWordNumbers() {
        // English digits + Banglish transfer keywords.
        val transfer = VoiceParser.parse("bkash theke 500 taka pathalam cash e")
        assertEquals(TxType.TRANSFER, transfer.type)
        assertEquals(500_00L, transfer.amountMinor)
        assertEquals("bkash", transfer.accountHint)

        // Bangla digits.
        val banglaDigits = VoiceParser.parse("বাজারে ৫০০ টাকা খরচ")
        assertEquals(TxType.EXPENSE, banglaDigits.type)
        assertEquals(500_00L, banglaDigits.amountMinor)

        // Bangla number words with "sho" multiplier (romanized sho = hundred).
        val words = VoiceParser.parse("dui sho taka khoroch korlam")
        assertEquals(200_00L, words.amountMinor)

        // Income keyword.
        val income = VoiceParser.parse("salary pelam 20000 taka")
        assertEquals(TxType.INCOME, income.type)
        assertEquals(20_000_00L, income.amountMinor)
        assertEquals("salary", income.categoryHint)

        // No amount anywhere.
        assertNull(VoiceParser.parse("hello world").amountMinor)
    }
}
