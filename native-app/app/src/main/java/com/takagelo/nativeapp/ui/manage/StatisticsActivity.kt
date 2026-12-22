package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.os.Bundle
import android.widget.AdapterView
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.CategoryDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.domain.DateRanges
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.StatisticsCalculator
import com.takagelo.nativeapp.domain.model.TxType
import com.takagelo.framework.SegmentedControl
import com.takagelo.framework.Ui
import com.takagelo.nativeapp.ui.charts.HorizontalBarChartView
import com.takagelo.nativeapp.ui.charts.PieChartView
import com.takagelo.nativeapp.ui.charts.TrendLineChartView
import com.takagelo.nativeapp.ui.widget.AssetTrendView
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId

/**
 * Statistics (Phase 3): period + grouping + chart type pickers, hand-drawn
 * Canvas charts, and a text breakdown. Amounts are converted to the default
 * currency with manual exchange rates (Exchange rates screen); without a
 * rate a currency is counted as-is.
 */
class StatisticsActivity : Activity() {

    private lateinit var accountDao: AccountDao
    private lateinit var categoryDao: CategoryDao
    private lateinit var transactionDao: TransactionDao

    private lateinit var periodSpinner: Spinner
    private lateinit var groupSpinner: Spinner
    private lateinit var chartSegmented: SegmentedControl
    private lateinit var chartContainer: LinearLayout
    private lateinit var breakdown: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val helper = DbHelper(this)
        accountDao = AccountDao(helper)
        categoryDao = CategoryDao(helper)
        transactionDao = TransactionDao(helper)

        val root = Ui.screenRoot(this)
        Ui.installTopBar(this, "Statistics")

        root.addView(Ui.label(this, "Period"))
        periodSpinner = Ui.spinner(this, listOf("This month", "Last 3 months", "Last 12 months", "This year"))
        root.addView(periodSpinner)
        root.addView(Ui.label(this, "Group by"))
        groupSpinner = Ui.spinner(this, listOf("Category (expense)", "Category (income)", "Account (net)"))
        root.addView(groupSpinner)
        root.addView(Ui.label(this, "Chart"))
        chartSegmented = SegmentedControl(this, listOf("Bars", "Pie", "Monthly trend", "Asset trend")) { refresh() }
        root.addView(chartSegmented)

        chartContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(chartContainer)
        breakdown = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(breakdown)

        val listener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(p: AdapterView<*>?, v: android.view.View?, pos: Int, id: Long) { refresh() }
            override fun onNothingSelected(p: AdapterView<*>?) {}
        }
        periodSpinner.onItemSelectedListener = listener
        groupSpinner.onItemSelectedListener = listener
        refresh()
    }

    private fun zone(): ZoneId = ZoneId.systemDefault()

    private fun periodRange(): Pair<Long, Long> {
        val now = System.currentTimeMillis()
        val zone = ZoneId.systemDefault()
        val thisMonth = DateRanges.thisMonth(now, zone)
        return when (periodSpinner.selectedItemPosition) {
            1 -> { // last 3 months incl. current
                val startMonth = YearMonth.from(Instant.ofEpochMilli(now).atZone(zone)).minusMonths(2)
                startMonth.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli() to thisMonth.second
            }
            2 -> { // last 12 months
                val startMonth = YearMonth.from(Instant.ofEpochMilli(now).atZone(zone)).minusMonths(11)
                startMonth.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli() to thisMonth.second
            }
            3 -> { // this year
                val startMonth = YearMonth.from(Instant.ofEpochMilli(now).atZone(zone)).withMonth(1)
                startMonth.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli() to thisMonth.second
            }
            else -> thisMonth
        }
    }

    private fun refresh() {
        val accounts = accountDao.allActive()
        val categories = categoryDao.allActive()
        val transactions = transactionDao.allActive()
        val accountsById = accounts.associateBy { it.id }
        val categoriesById = categories.associateBy { it.id }
        val defaultCurrency = Ui.defaultCurrency(this)
        val hide = Ui.hideAmounts(this)
        val rates = getSharedPreferences("exchange_rates", MODE_PRIVATE)
        fun convert(minor: Long, currency: String): Long {
            if (currency == defaultCurrency) return minor
            val rate = rates.getString(currency, null)?.toDoubleOrNull() ?: return minor
            return kotlin.math.round(minor * rate).toLong()
        }
        fun fmt(minor: Long): String =
            if (hide) Money.masked(defaultCurrency) else Money.format(minor, defaultCurrency)

        val (start, end) = periodRange()
        chartContainer.removeAllViews()
        breakdown.removeAllViews()

        when (chartSegmented.selectedIndex) {
            3 -> {
                // Daily closing net balance across the selected period (converted to default currency)
                val startDay = Instant.ofEpochMilli(start).atZone(zone()).toLocalDate()
                val endDay = Instant.ofEpochMilli(end - 1).atZone(zone()).toLocalDate()
                val dayValues = mutableListOf<Float>()
                var day = startDay
                val maxDays = 180
                var count = 0
                while (!day.isAfter(endDay) && count < maxDays) {
                    val upTo = day.plusDays(1).atStartOfDay(zone()).toInstant().toEpochMilli() - 1
                    var totalMinor = 0L
                    for (acc in accounts) {
                        val bal = com.takagelo.nativeapp.domain.BalanceCalculator.balanceAt(acc, transactions, upTo)
                        totalMinor += convert(bal, acc.currency)
                    }
                    dayValues += (totalMinor / 100.0).toFloat()
                    day = day.plusDays(1)
                    count++
                }
                val assetChart = AssetTrendView(this).apply {
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT, Ui.dp(this@StatisticsActivity, 240),
                    )
                    setData(dayValues)
                }
                chartContainer.addView(assetChart)
                if (dayValues.isEmpty()) {
                    breakdown.addView(Ui.bodyText(this, "No asset data in this period"))
                } else {
                    val firstMinor = kotlin.math.round(dayValues.first() * 100.0).toLong()
                    val lastMinor = kotlin.math.round(dayValues.last() * 100.0).toLong()
                    breakdown.addView(Ui.bodyText(this, "Start balance: ${fmt(firstMinor)}"))
                    breakdown.addView(Ui.bodyText(this, "End balance: ${fmt(lastMinor)}"))
                    breakdown.addView(Ui.bodyText(this, "Change: ${fmt(lastMinor - firstMinor)}"))
                }
            }
            2 -> {
                val points = StatisticsCalculator.monthlyTrend(transactions, accountsById, start, end, ::convert)
                val chart = TrendLineChartView(this).apply {
                    this.points = points
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT, Ui.dp(this@StatisticsActivity, 240),
                    )
                }
                chartContainer.addView(chart)
                if (points.isEmpty()) {
                    breakdown.addView(Ui.bodyText(this, "No income/expense in this period"))
                } else {
                    for (point in points) {
                        breakdown.addView(Ui.bodyText(this,
                            "${point.yearMonth.month.name.take(3)} ${point.yearMonth.year}: " +
                                "in ${fmt(point.incomeMinor)}, out ${fmt(point.expenseMinor)}"))
                    }
                }
            }
            else -> {
                val slices = when (groupSpinner.selectedItemPosition) {
                    1 -> StatisticsCalculator.byCategory(transactions, accountsById, categoriesById, start, end, TxType.INCOME, ::convert)
                    2 -> StatisticsCalculator.byAccount(transactions, accountsById, start, end, ::convert)
                    else -> StatisticsCalculator.byCategory(transactions, accountsById, categoriesById, start, end, TxType.EXPENSE, ::convert)
                }
                val chartHeight = Ui.dp(this, maxOf(160, slices.take(10).size * 44))
                if (chartSegmented.selectedIndex == 1) {
                    val chart = PieChartView(this).apply {
                        this.slices = slices
                        formatAmount = { fmt(it) }
                        layoutParams = LinearLayout.LayoutParams(
                            LinearLayout.LayoutParams.MATCH_PARENT, Ui.dp(this@StatisticsActivity, 260),
                        )
                    }
                    chartContainer.addView(chart)
                } else {
                    val chart = HorizontalBarChartView(this).apply {
                        this.slices = slices
                        formatAmount = { fmt(it) }
                        layoutParams = LinearLayout.LayoutParams(
                            LinearLayout.LayoutParams.MATCH_PARENT, chartHeight,
                        )
                    }
                    chartContainer.addView(chart)
                }
                if (slices.isEmpty()) {
                    breakdown.addView(Ui.bodyText(this, "No data for this period"))
                } else {
                    val total = slices.sumOf { kotlin.math.abs(it.amountMinor) }
                    for (slice in slices) {
                        val percent = if (total > 0) kotlin.math.abs(slice.amountMinor) * 100 / total else 0L
                        breakdown.addView(Ui.bodyText(this, "${slice.label}: ${fmt(slice.amountMinor)} ($percent%)"))
                    }
                    breakdown.addView(TextView(this).apply {
                        text = "Total: ${fmt(total)}"; textSize = 16f
                        setTypeface(typeface, android.graphics.Typeface.BOLD)
                        setPadding(0, Ui.dp(this@StatisticsActivity, 12), 0, 0)
                    })
                }
            }
        }
    }
}
