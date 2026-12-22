package com.takagelo.nativeapp

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.CategoryDao
import com.takagelo.nativeapp.data.DbHelper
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
import com.takagelo.nativeapp.ui.Ui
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

        val helper = DbHelper(this)
        accountDao = AccountDao(helper)
        transactionDao = TransactionDao(helper)
        seedIfEmpty(accountDao, CategoryDao(helper))

        findViewById<Button>(R.id.btnTransactions).setOnClickListener {
            startActivity(Intent(this, TransactionListActivity::class.java))
        }
        findViewById<Button>(R.id.btnAddTransaction).setOnClickListener {
            startActivity(Intent(this, TransactionEditActivity::class.java))
        }
        findViewById<Button>(R.id.btnAccounts).setOnClickListener {
            startActivity(Intent(this, AccountsActivity::class.java))
        }
        findViewById<Button>(R.id.btnCategories).setOnClickListener {
            startActivity(Intent(this, CategoriesActivity::class.java))
        }
        findViewById<Button>(R.id.btnTags).setOnClickListener {
            startActivity(Intent(this, TagsActivity::class.java))
        }
        findViewById<Button>(R.id.btnTemplates).setOnClickListener {
            startActivity(Intent(this, TemplatesActivity::class.java))
        }
        findViewById<Button>(R.id.btnSettings).setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }
        findViewById<Button>(R.id.btnStatistics).setOnClickListener {
            startActivity(Intent(this, StatisticsActivity::class.java))
        }
        findViewById<Button>(R.id.btnVoice).setOnClickListener {
            startActivity(Intent(this, VoiceActivity::class.java))
        }
        findViewById<Button>(R.id.btnCalendar).setOnClickListener {
            startActivity(Intent(this, CalendarActivity::class.java))
        }
    }

    override fun onResume() {
        super.onResume()
        if (::accountDao.isInitialized) refresh()
    }

    private fun refresh() {
        val hide = Ui.hideAmounts(this)
        fun fmt(minor: Long, currency: String = "BDT"): String =
            if (hide) Money.masked(currency) else Money.format(minor, currency)

        val accounts = accountDao.allActive().filter { it.visible }
        val transactions = transactionDao.allActive()

        val totals = BalanceCalculator.totalByCurrency(accounts, transactions)
        findViewById<TextView>(R.id.totalAsset).text =
            if (totals.isEmpty()) fmt(0)
            else totals.entries.joinToString("\n") { (currency, minor) -> fmt(minor, currency) }

        val (monthStart, monthEnd) = DateRanges.thisMonth(System.currentTimeMillis())
        val currencyOf = accounts.associate { it.id to it.currency }
        val income = linkedMapOf<String, Long>()
        val expense = linkedMapOf<String, Long>()
        for (tx in transactions) {
            if (tx.time < monthStart || tx.time >= monthEnd) continue
            val currency = currencyOf[tx.sourceAccountId] ?: continue
            when (tx.type) {
                TxType.INCOME -> income[currency] = (income[currency] ?: 0L) + tx.sourceAmountMinor
                TxType.EXPENSE -> expense[currency] = (expense[currency] ?: 0L) + tx.sourceAmountMinor
            }
        }
        fun sumLine(map: Map<String, Long>): String =
            if (map.isEmpty()) fmt(0)
            else map.entries.joinToString(", ") { (c, minor) -> fmt(minor, c) }
        findViewById<TextView>(R.id.monthSummary).text =
            "Income: ${sumLine(income)}   Expense: ${sumLine(expense)}"

        val list = findViewById<LinearLayout>(R.id.accountList)
        list.removeAllViews()
        for (account in accounts.filter { it.parentId == "0" }) {
            val balance = BalanceCalculator.displayBalance(account, accounts, transactions)
            val row = TextView(this).apply {
                text = "${account.name}  —  ${fmt(balance, account.currency)}"
                textSize = 16f
                setPadding(0, 12, 0, 12)
                gravity = Gravity.START
            }
            list.addView(row)
        }
        if (list.childCount == 0) {
            list.addView(TextView(this).apply {
                text = "No accounts yet"
                textSize = 16f
            })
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
}
