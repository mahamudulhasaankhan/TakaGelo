package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.CategoryDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.model.TxType
import com.takagelo.nativeapp.ui.Ui
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

/** Month calendar: days with income (green) / expense (red) totals; tap a day to list its transactions. */
class CalendarActivity : Activity() {

    private lateinit var transactionDao: TransactionDao
    private lateinit var accountDao: AccountDao
    private lateinit var categoryDao: CategoryDao

    private var month: YearMonth = YearMonth.now()
    private lateinit var monthTitle: TextView
    private lateinit var gridContainer: LinearLayout
    private lateinit var dayList: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val helper = DbHelper(this)
        transactionDao = TransactionDao(helper)
        accountDao = AccountDao(helper)
        categoryDao = CategoryDao(helper)

        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Calendar"))

        val navRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val prev = Button(this).apply {
            text = "◀"
            setOnClickListener { month = month.minusMonths(1); rebuild() }
        }
        monthTitle = TextView(this).apply {
            textSize = 18f; gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val next = Button(this).apply {
            text = "▶"
            setOnClickListener { month = month.plusMonths(1); rebuild() }
        }
        navRow.addView(prev); navRow.addView(monthTitle); navRow.addView(next)
        root.addView(navRow)

        gridContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(gridContainer)
        root.addView(Ui.label(this, "Day transactions"))
        dayList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(dayList)

        rebuild()
    }

    private fun rebuild() {
        monthTitle.text = "${month.month.name.lowercase().replaceFirstChar { it.titlecase() }} ${month.year}"
        gridContainer.removeAllViews()
        dayList.removeAllViews()
        val zone = ZoneId.systemDefault()
        val transactions = transactionDao.allActive()
        val accounts = accountDao.allActive().associateBy { it.id }
        val hide = Ui.hideAmounts(this)

        val firstDay = month.atDay(1)
        val leadingBlanks = firstDay.dayOfWeek.value - 1 // Monday = 0
        val daysInMonth = month.lengthOfMonth()

        // Weekday header.
        val header = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        for (name in listOf("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su")) {
            header.addView(TextView(this).apply {
                text = name; gravity = Gravity.CENTER; textSize = 13f
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            })
        }
        gridContainer.addView(header)

        var row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        gridContainer.addView(row)
        var column = 0
        fun nextRow() {
            row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            gridContainer.addView(row)
            column = 0
        }
        repeat(leadingBlanks) {
            row.addView(TextView(this).apply {
                layoutParams = LinearLayout.LayoutParams(0, Ui.dp(this@CalendarActivity, 56), 1f)
            })
            column++
        }
        for (day in 1..daysInMonth) {
            if (column == 7) nextRow()
            val date: LocalDate = month.atDay(day)
            val dayStart = date.atStartOfDay(zone).toInstant().toEpochMilli()
            val dayEnd = date.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
            val dayTx = transactions.filter { it.time in dayStart until dayEnd }
            var income = 0L
            var expense = 0L
            for (tx in dayTx) {
                when (tx.type) {
                    TxType.INCOME -> income += tx.sourceAmountMinor
                    TxType.EXPENSE -> expense += tx.sourceAmountMinor
                }
            }
            val cell = TextView(this).apply {
                val builder = StringBuilder(day.toString())
                if (income > 0) builder.append("\n+${whole(income)}")
                if (expense > 0) builder.append("\n-${whole(expense)}")
                text = builder.toString()
                gravity = Gravity.CENTER
                textSize = 12f
                setTextColor(
                    when {
                        expense > 0 && income > 0 -> Color.BLACK
                        expense > 0 -> Color.parseColor("#C62828")
                        income > 0 -> Color.parseColor("#2E7D32")
                        else -> Color.DKGRAY
                    }
                )
                if (date == LocalDate.now(zone)) setBackgroundColor(Color.parseColor("#FFF3E0"))
                setPadding(2, Ui.dp(this@CalendarActivity, 6), 2, Ui.dp(this@CalendarActivity, 6))
                layoutParams = LinearLayout.LayoutParams(0, Ui.dp(this@CalendarActivity, 56), 1f)
                setOnClickListener { showDay(date, dayTx, accounts, hide) }
            }
            row.addView(cell)
            column++
        }
    }

    private fun whole(minor: Long): String = (minor / 100).toString()

    private fun showDay(date: LocalDate, dayTx: List<com.takagelo.nativeapp.domain.model.Transaction>, accounts: Map<String, com.takagelo.nativeapp.domain.model.Account>, hide: Boolean) {
        dayList.removeAllViews()
        val categories = categoryDao.allActive().associateBy { it.id }
        dayList.addView(Ui.bodyText(this, date.toString()))
        if (dayTx.isEmpty()) {
            dayList.addView(Ui.bodyText(this, "No transactions"))
            return
        }
        val zone = ZoneId.systemDefault()
        for (tx in dayTx.sortedByDescending { it.timeSequenceId }) {
            val accountName = accounts[tx.sourceAccountId]?.name ?: "?"
            val currency = accounts[tx.sourceAccountId]?.currency ?: "BDT"
            val categoryName = categories[tx.categoryId]?.name ?: when (tx.type) {
                TxType.INCOME -> "Income"
                TxType.TRANSFER -> "Transfer → ${accounts[tx.destinationAccountId]?.name ?: "?"}"
                else -> "Expense"
            }
            val time = Instant.ofEpochMilli(tx.time).atZone(zone).toLocalTime().toString().take(5)
            val amountText = if (hide) Money.masked(currency) else Money.format(tx.sourceAmountMinor, currency)
            val sign = when (tx.type) { TxType.INCOME -> "+"; TxType.EXPENSE -> "-"; else -> "" }
            dayList.addView(Ui.bodyText(this, "$time  $categoryName ($accountName)  $sign$amountText" +
                if (tx.comment.isNotBlank()) "\n${tx.comment}" else ""))
        }
    }
}
