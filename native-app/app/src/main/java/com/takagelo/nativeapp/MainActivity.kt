package com.takagelo.nativeapp

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.CategoryDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.TemplateDao
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.data.newId
import com.takagelo.nativeapp.domain.BalanceCalculator
import com.takagelo.nativeapp.domain.DateRanges
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.nativeapp.domain.model.AccountKind
import com.takagelo.nativeapp.domain.model.Category
import com.takagelo.nativeapp.domain.model.CategoryType
import com.takagelo.nativeapp.domain.model.TxType
import com.takagelo.framework.TkList
import com.takagelo.framework.TkPopover
import com.takagelo.framework.TkPullRefresh
import com.takagelo.framework.Ui
import com.takagelo.nativeapp.ui.lock.LockActivity
import com.takagelo.nativeapp.ui.lock.PinLock
import com.takagelo.nativeapp.ui.manage.CalendarActivity
import com.takagelo.nativeapp.ui.manage.StatisticsActivity
import com.takagelo.nativeapp.ui.manage.VoiceActivity
import com.takagelo.nativeapp.ui.manage.AccountsActivity
import com.takagelo.nativeapp.ui.manage.CategoriesActivity
import com.takagelo.nativeapp.ui.manage.SettingsActivity
import com.takagelo.nativeapp.ui.manage.TagsActivity
import com.takagelo.nativeapp.ui.manage.TemplatesActivity
import com.takagelo.nativeapp.ui.transactions.TransactionEditActivity
import com.takagelo.nativeapp.ui.transactions.TransactionListActivity

/**
 * Home: seeds preset accounts/categories on first launch, then shows total
 * asset, this-month income/expense and per-account balances, refreshed on
 * every resume. Navigation to all Phase 2 screens.
 */
class MainActivity : Activity() {

    private lateinit var accountDao: AccountDao
    private lateinit var transactionDao: TransactionDao

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        if (PinLock.isEnabled(this) && !PinLock.sessionUnlocked) {
            startActivity(Intent(this, LockActivity::class.java))
            finish()
            return
        }
        setContentView(R.layout.activity_main)
        Ui.installTopBar(this, "TakaGelo", showBack = false)

        val helper = DbHelper(this)
        accountDao = AccountDao(helper)
        transactionDao = TransactionDao(helper)
        seedIfEmpty(accountDao, CategoryDao(helper))
        com.takagelo.nativeapp.ui.manage.DriveSyncActivity.runDailyAutoBackupIfNeeded(this, helper)

        // Bottom tabbar, same 5 slots as the web app (center + = add).
        findViewById<LinearLayout>(R.id.tabDetails).setOnClickListener {
            startActivity(Intent(this, TransactionListActivity::class.java))
        }
        findViewById<LinearLayout>(R.id.tabAccounts).setOnClickListener {
            startActivity(Intent(this, AccountsActivity::class.java))
        }
        // Center + button: mode switch (add / mic / keyboard)
        findViewById<LinearLayout>(R.id.tabAdd).setOnClickListener {
            val prefs = Ui.prefs(this)
            val mode = prefs.getString("center_button_mode", "add")
            when (mode) {
                "add" -> startActivity(Intent(this, TransactionEditActivity::class.java))
                "mic" -> startActivity(Intent(this, VoiceActivity::class.java))
                "keyboard" -> startActivity(Intent(this, TransactionEditActivity::class.java))
                else -> startActivity(Intent(this, TransactionEditActivity::class.java))
            }
        }
        // Long-press the center + button: action popover with dynamic Templates list + mode switch (web app behavior).
        findViewById<LinearLayout>(R.id.tabAdd).setOnLongClickListener { anchor ->
            val helper = DbHelper(this)
            val templateDao = TemplateDao(helper)
            val normalTemplates = templateDao.allActive().filter { it.templateType == 1 }
            val menuItems = mutableListOf<Pair<String, () -> Unit>>()
            menuItems += "Add transaction (keyboard)" to { startActivity(Intent(this, TransactionEditActivity::class.java)) }
            menuItems += "Voice input (mic)" to { startActivity(Intent(this, VoiceActivity::class.java)) }
            menuItems += "---" to {}
            if (normalTemplates.isNotEmpty()) {
                menuItems += "Templates" to {}
                for (t in normalTemplates) {
                    menuItems += t.name to {
                        startActivity(
                            Intent(this, TransactionEditActivity::class.java)
                                .putExtra("template_id", t.id)
                        )
                    }
                }
            } else {
                menuItems += "Templates (none)" to { startActivity(Intent(this, com.takagelo.nativeapp.ui.manage.TemplatesActivity::class.java)) }
            }
            menuItems += "Calendar" to { startActivity(Intent(this, CalendarActivity::class.java)) }
            menuItems += "---" to {}
            menuItems += "Center button mode: ${modeLabel(modePrefs)}" to {
                cycleCenterButtonMode(modePrefs)
                toast("Center button: ${modeLabel(modePrefs)} mode")
            }
            TkPopover.showMenu(this, anchor, menuItems)
            true
        }
        val pullRefresh = findViewById<TkPullRefresh>(R.id.pullRefresh)
        pullRefresh.onRefresh = {
            refresh()
            pullRefresh.postDelayed({ pullRefresh.setRefreshing(false) }, 600)
        }
        findViewById<LinearLayout>(R.id.tabStatistics).setOnClickListener {
            startActivity(Intent(this, StatisticsActivity::class.java))
        }
        findViewById<LinearLayout>(R.id.tabSettings).setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }
        findViewById<TextView>(R.id.toggleAmount).setOnClickListener {
            val hide = !Ui.hideAmounts(this)
            Ui.prefs(this).edit().putBoolean("hide_amounts", hide).apply()
            refresh()
        }
    }

    override fun onResume() {
        super.onResume()
        if (::accountDao.isInitialized) refresh()
        // অটো-লক টাইমআউট চেক
        if (PinLock.isEnabled(this) && PinLock.isAutoLocked(this)) {
            sessionUnlocked = false
            startActivity(Intent(this, LockActivity::class.java))
            finish()
            return
        }
        PinLock.markActive(this)
    }

    private fun refresh() {
        val hide = Ui.hideAmounts(this)
        val defaultCurrency = Ui.defaultCurrency(this)
        val rates = getSharedPreferences("exchange_rates", MODE_PRIVATE)
        fun convert(minor: Long, currency: String): Long {
            if (currency == defaultCurrency) return minor
            val rate = rates.getString(currency, null)?.toDoubleOrNull() ?: return minor
            return kotlin.math.round(minor * rate).toLong()
        }
        fun fmt(minor: Long): String =
            if (hide) Money.masked(defaultCurrency) else Money.format(minor, defaultCurrency)

        val accounts = accountDao.allActive()
        val categories = CategoryDao(DbHelper(this)).allActive()
        val categoriesById = categories.associateBy { it.id }
        val transactions = transactionDao.allActive()
        val currencyOf = accounts.associate { it.id to it.currency }
        val now = System.currentTimeMillis()
        val zone = java.time.ZoneId.systemDefault()

        fun incomeExpense(range: Pair<Long, Long>): Pair<Long, Long> {
            var income = 0L
            var expense = 0L
            for (tx in transactions) {
                if (tx.time < range.first || tx.time >= range.second) continue
                val currency = currencyOf[tx.sourceAccountId] ?: continue
                when (tx.type) {
                    TxType.INCOME -> income += convert(tx.sourceAmountMinor, currency)
                    TxType.EXPENSE -> expense += convert(tx.sourceAmountMinor, currency)
                }
            }
            return income to expense
        }

        // Widget 1: current month overview (cream card).
        val monthRange = DateRanges.thisMonth(now, zone)
        val (monthIncome, monthExpense) = incomeExpense(monthRange)
        val monthName = java.time.YearMonth.from(java.time.Instant.ofEpochMilli(now).atZone(zone))
            .month.name.lowercase().replaceFirstChar { it.titlecase() }
        findViewById<TextView>(R.id.monthTitle).text = "$monthName · Expense"
        findViewById<TextView>(R.id.monthExpenseAmount).text = fmt(monthExpense)
        findViewById<TextView>(R.id.monthIncomeLine).text = "Monthly income  ${fmt(monthIncome)}"
        findViewById<TextView>(R.id.toggleAmount).text = if (hide) "🙈" else "👁"

        // Widget 2: period income/expense rows (Today / This Week / This Month / This Year).
        val container = findViewById<LinearLayout>(R.id.periodList)
        container.removeAllViews()
        val dateFmt = java.time.format.DateTimeFormatter.ofPattern("d MMM", java.util.Locale.ENGLISH)
        fun rangeLabel(range: Pair<Long, Long>): String {
            val s = java.time.Instant.ofEpochMilli(range.first).atZone(zone).toLocalDate()
            val e = java.time.Instant.ofEpochMilli(range.second - 1).atZone(zone).toLocalDate()
            return if (s == e) s.format(dateFmt) else "${s.format(dateFmt)} - ${e.format(dateFmt)}"
        }
        val periods = listOf(
            Triple("T", "Today", DateRanges.today(now, zone)),
            Triple("W", "This Week", DateRanges.thisWeek(now, zone)),
            Triple("M", "This Month", monthRange),
            Triple("Y", "This Year", DateRanges.thisYear(now, zone)),
        )
        periods.forEachIndexed { index, (initial, label, range) ->
            val (income, expense) = incomeExpense(range)
            val amounts = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.END
            }
            amounts.addView(TextView(this).apply {
                text = if (hide) Money.masked(defaultCurrency) else Money.format(income, defaultCurrency)
                textSize = 13f
                setTextColor(android.graphics.Color.parseColor("#2E7D32"))
                setTextColor(com.takagelo.framework.TkTheme.INCOME)
            })
            amounts.addView(TextView(this).apply {
                text = if (hide) Money.masked(defaultCurrency) else Money.format(expense, defaultCurrency)
                textSize = 13f
                setTextColor(android.graphics.Color.parseColor("#C62828"))
                setTextColor(com.takagelo.framework.TkTheme.EXPENSE)
            })
            container.addView(
                TkList.row(
                    context = this,
                    title = label,
                    footer = rangeLabel(range),
                    media = TkList.avatar(this, initial),
                    after = amounts,
                    chevron = true,
                ) {
                    startActivity(
                        Intent(this@MainActivity, TransactionListActivity::class.java)
                            .putExtra("date_type", label)
                    )
                }
            )
            if (index < periods.size - 1) container.addView(TkList.divider(this))
        }

        // Additional configurable Home overview widgets (LayoutEditorActivity)
        val extra = findViewById<LinearLayout>(R.id.extraWidgets)
        extra.removeAllViews()
        val layoutOrder = com.takagelo.nativeapp.ui.manage.LayoutEditorActivity.loadOrder(this)
        val totalAsset = accounts.filter { it.visible && it.parentId == "0" }.sumOf { acc ->
            convert(BalanceCalculator.displayBalance(acc, accounts, transactions), acc.currency)
        }
        val accountsById = accounts.associateBy { it.id }
        val txDateFmt = java.time.format.DateTimeFormatter.ofPattern("d MMM", java.util.Locale.ENGLISH)

        for (widgetId in layoutOrder) {
            if (!com.takagelo.nativeapp.ui.manage.LayoutEditorActivity.isEnabled(this, widgetId)) continue
            when (widgetId) {
                com.takagelo.nativeapp.ui.manage.LayoutEditorActivity.W_ASSET_SUMMARY -> {
                    val card = TkList.cardList(this)
                    val valView = TextView(this).apply {
                        text = fmt(totalAsset)
                        textSize = 18f
                        setTypeface(typeface, android.graphics.Typeface.BOLD)
                        setTextColor(com.takagelo.framework.TkTheme.textPrimary(this@MainActivity))
                    }
                    card.addView(TkList.row(this, "Total Net Asset", "${accounts.count { it.visible }} active accounts", after = valView, chevron = true) {
                        startActivity(Intent(this@MainActivity, AccountsActivity::class.java))
                    })
                    extra.addView(card)
                }
                com.takagelo.nativeapp.ui.manage.LayoutEditorActivity.W_ACCOUNT_BALANCES -> {
                    val visibleRoots = accounts.filter { it.visible && it.parentId == "0" }
                    if (visibleRoots.isNotEmpty()) {
                        extra.addView(TkList.blockTitle(this, "Accounts"))
                        val card = TkList.cardList(this)
                        visibleRoots.take(6).forEachIndexed { idx, acc ->
                            val bal = BalanceCalculator.displayBalance(acc, accounts, transactions)
                            val balView = TextView(this).apply {
                                text = if (hide) Money.masked(acc.currency) else Money.format(bal, acc.currency)
                                textSize = 14f
                                setTextColor(com.takagelo.framework.TkTheme.textPrimary(this@MainActivity))
                            }
                            card.addView(TkList.row(this, acc.name, acc.currency, media = TkList.categoryIcon(this, acc.name, 34), after = balView, chevron = true) {
                                startActivity(Intent(this@MainActivity, com.takagelo.nativeapp.ui.manage.ReconciliationActivity::class.java).putExtra("account_id", acc.id))
                            })
                            if (idx < minOf(visibleRoots.size, 6) - 1) card.addView(TkList.divider(this))
                        }
                        extra.addView(card)
                    }
                }
                com.takagelo.nativeapp.ui.manage.LayoutEditorActivity.W_RECENT_TX -> {
                    val recent = transactions.sortedByDescending { it.time }.take(5)
                    if (recent.isNotEmpty()) {
                        extra.addView(TkList.blockTitle(this, "Recent Transactions"))
                        val card = TkList.cardList(this)
                        recent.forEachIndexed { idx, tx ->
                            val catName = categoriesById[tx.categoryId]?.name ?: when (tx.type) {
                                TxType.INCOME -> "Income"
                                TxType.TRANSFER -> "Transfer"
                                TxType.MODIFY_BALANCE -> "Balance"
                                else -> "Expense"
                            }
                            val acc = accountsById[tx.sourceAccountId]
                            val cur = acc?.currency ?: defaultCurrency
                            val dateStr = java.time.Instant.ofEpochMilli(tx.time).atZone(zone).toLocalDate().format(txDateFmt)
                            val amtView = TextView(this).apply {
                                text = if (hide) Money.masked(cur) else Money.format(tx.sourceAmountMinor, cur)
                                textSize = 14f
                                setTextColor(when (tx.type) {
                                    TxType.INCOME -> com.takagelo.framework.TkTheme.INCOME
                                    TxType.EXPENSE -> com.takagelo.framework.TkTheme.EXPENSE
                                    else -> com.takagelo.framework.TkTheme.textPrimary(this@MainActivity)
                                })
                            }
                            card.addView(TkList.row(this, catName, "${acc?.name ?: ""} · $dateStr", media = TkList.categoryIcon(this, catName, 34), after = amtView, chevron = true) {
                                startActivity(Intent(this@MainActivity, TransactionEditActivity::class.java).putExtra("tx_id", tx.id))
                            })
                            if (idx < recent.size - 1) card.addView(TkList.divider(this))
                        }
                        extra.addView(card)
                    }
                }
                com.takagelo.nativeapp.ui.manage.LayoutEditorActivity.W_CATEGORY_RANKING -> {
                    val slices = com.takagelo.nativeapp.domain.StatisticsCalculator.byCategory(
                        transactions, accountsById, categoriesById, monthRange.first, monthRange.second, TxType.EXPENSE, ::convert
                    ).take(5)
                    if (slices.isNotEmpty()) {
                        extra.addView(TkList.blockTitle(this, "Top Expense Categories"))
                        val card = TkList.cardList(this)
                        val totalExp = slices.sumOf { kotlin.math.abs(it.amountMinor) }.coerceAtLeast(1L)
                        slices.forEachIndexed { idx, slice ->
                            val pct = (kotlin.math.abs(slice.amountMinor) * 100 / totalExp).toInt()
                            val amtView = TextView(this).apply {
                                text = "${fmt(slice.amountMinor)} ($pct%)"
                                textSize = 13f
                                setTextColor(com.takagelo.framework.TkTheme.EXPENSE)
                            }
                            card.addView(TkList.row(this, slice.label, media = TkList.categoryIcon(this, slice.label, 32), after = amtView, chevron = false))
                            if (idx < slices.size - 1) card.addView(TkList.divider(this))
                        }
                        extra.addView(card)
                    }
                }
                com.takagelo.nativeapp.ui.manage.LayoutEditorActivity.W_EXPENSE_PROGRESS -> {
                    val card = TkList.cardList(this).apply {
                        setPadding(Ui.dp(this@MainActivity, 16), Ui.dp(this@MainActivity, 12), Ui.dp(this@MainActivity, 16), Ui.dp(this@MainActivity, 12))
                    }
                    val pct = if (monthIncome > 0) ((monthExpense * 100) / monthIncome).toInt().coerceIn(0, 100) else 0
                    card.addView(TextView(this).apply {
                        text = "Monthly Expense / Income: $pct%"
                        textSize = 14f
                        setTextColor(com.takagelo.framework.TkTheme.textPrimary(this@MainActivity))
                    })
                    card.addView(com.takagelo.framework.TkProgressBar(this).apply {
                        setProgress(pct)
                        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, Ui.dp(this@MainActivity, 10)).apply {
                            topMargin = Ui.dp(this@MainActivity, 8)
                        }
                    })
                    extra.addView(card)
                }
                com.takagelo.nativeapp.ui.manage.LayoutEditorActivity.W_UNRECONCILED -> {
                    val unreconciled = accounts.filter { acc ->
                        acc.visible && transactions.any { tx ->
                            (tx.sourceAccountId == acc.id || tx.destinationAccountId == acc.id) &&
                                tx.time > (acc.lastReconciledTime ?: 0L)
                        }
                    }
                    val card = TkList.cardList(this)
                    card.addView(TkList.row(this, "Unreconciled Accounts", "${unreconciled.size} accounts need review", chevron = true) {
                        startActivity(Intent(this@MainActivity, AccountsActivity::class.java))
                    })
                    extra.addView(card)
                }
            }
        }
    }

    private fun seedIfEmpty(accountDao: AccountDao, categoryDao: CategoryDao) {
        if (accountDao.countActive() > 0) return
        val now = System.currentTimeMillis()
        val presets = listOf(
            Account(id = newId(), name = "Cash", category = AccountKind.CASH, displayOrder = 0, updatedAt = now),
            Account(id = newId(), name = "bKash", category = AccountKind.VIRTUAL, displayOrder = 1, updatedAt = now),
            Account(id = newId(), name = "Nagad", category = AccountKind.VIRTUAL, displayOrder = 2, updatedAt = now),
            Account(id = newId(), name = "Bank", category = AccountKind.CHECKING, displayOrder = 3, updatedAt = now),
        )
        presets.forEach(accountDao::insert)
        val categories = listOf(
            Category(id = newId(), name = "Food", type = CategoryType.EXPENSE, displayOrder = 0, updatedAt = now),
            Category(id = newId(), name = "Transport", type = CategoryType.EXPENSE, displayOrder = 1, updatedAt = now),
            Category(id = newId(), name = "Salary", type = CategoryType.INCOME, displayOrder = 0, updatedAt = now),
            Category(id = newId(), name = "Other Income", type = CategoryType.INCOME, displayOrder = 1, updatedAt = now),
        )
        categories.forEach(categoryDao::insert)
    }

    private val modePrefs by lazy { Ui.prefs(this) }

    private fun modeLabel(prefs: android.content.SharedPreferences): String {
        return when (prefs.getString("center_button_mode", "add")) {
            "mic" -> "মাই크 (ভয়েস)"
            else -> "কীবোর্ড (অ্যাড)"
        }
    }

    private fun cycleCenterButtonMode(prefs: android.content.SharedPreferences) {
        val current = prefs.getString("center_button_mode", "add")
        val next = when (current) {
            "add" -> "mic"
            else -> "add"
        }
        prefs.edit().putString("center_button_mode", next).apply()
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
}
