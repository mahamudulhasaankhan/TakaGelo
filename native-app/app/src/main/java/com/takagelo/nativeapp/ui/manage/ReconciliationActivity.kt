package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.os.Bundle
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.domain.BalanceCalculator
import com.takagelo.nativeapp.domain.DateRanges
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.model.TxType
import com.takagelo.nativeapp.ui.Ui
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Reconciliation statement for one account: opening balance, running list,
 * closing balance, total in/out for the period. "Mark reconciled" records
 * the check time on the account.
 */
class ReconciliationActivity : Activity() {

    private lateinit var accountDao: AccountDao
    private lateinit var transactionDao: TransactionDao
    private lateinit var resultContainer: LinearLayout
    private lateinit var accountSpinner: Spinner
    private lateinit var rangeSpinner: Spinner
    private var accountIds: List<String> = emptyList()

    private val dateFormat: DateTimeFormatter =
        DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH)

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val helper = DbHelper(this)
        accountDao = AccountDao(helper)
        transactionDao = TransactionDao(helper)

        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Reconciliation statement"))
        root.addView(Ui.label(this, "Account"))
        val accounts = accountDao.allActive().filter { it.visible }
        accountIds = accounts.map { it.id }
        accountSpinner = Ui.spinner(this, accounts.map { it.name })
        root.addView(accountSpinner)
        root.addView(Ui.label(this, "Period"))
        rangeSpinner = Ui.spinner(this, listOf("This month", "Last 30 days", "All time"))
        root.addView(rangeSpinner)

        resultContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(resultContainer)

        val listener = object : android.widget.AdapterView.OnItemSelectedListener {
            override fun onItemSelected(p: android.widget.AdapterView<*>?, v: android.view.View?, pos: Int, id: Long) {
                showStatement()
            }
            override fun onNothingSelected(p: android.widget.AdapterView<*>?) {}
        }
        accountSpinner.onItemSelectedListener = listener
        rangeSpinner.onItemSelectedListener = listener

        root.addView(Ui.button(this, "Mark reconciled") {
            val accountId = accountIds.getOrNull(accountSpinner.selectedItemPosition) ?: return@button
            accountDao.updateReconciled(accountId, System.currentTimeMillis())
            toast("Marked reconciled")
        })

        val preselect = intent.getStringExtra("account_id")
        if (preselect != null) {
            val index = accountIds.indexOf(preselect)
            if (index >= 0) accountSpinner.setSelection(index)
        }
        showStatement()
    }

    private fun showStatement() {
        val accountId = accountIds.getOrNull(accountSpinner.selectedItemPosition) ?: return
        val accounts = accountDao.allActive()
        val account = accounts.firstOrNull { it.id == accountId } ?: return
        val transactions = transactionDao.allActive()
        val now = System.currentTimeMillis()
        val (start, endExclusive) = when (rangeSpinner.selectedItemPosition) {
            1 -> byRange(now - 30L * 24 * 60 * 60 * 1000, now + 1)
            2 -> 0L to (Long.MAX_VALUE / 2)
            else -> DateRanges.thisMonth(now)
        }
        val end = if (endExclusive == Long.MAX_VALUE / 2) Long.MAX_VALUE else endExclusive - 1

        val opening = BalanceCalculator.balanceAt(account, transactions, start - 1)
        var running = opening
        var totalIn = 0L
        var totalOut = 0L
        val lines = mutableListOf<String>()
        val inRange = transactions
            .filter { it.time in start..end && (it.sourceAccountId == accountId || it.destinationAccountId == accountId) }
            .sortedBy { it.timeSequenceId }
        for (tx in inRange) {
            if (tx.sourceAccountId == accountId) {
                when (tx.type) {
                    TxType.MODIFY_BALANCE -> running = tx.sourceAmountMinor
                    TxType.EXPENSE, TxType.TRANSFER -> {
                        running -= tx.sourceAmountMinor
                        totalOut += tx.sourceAmountMinor
                    }
                    TxType.INCOME -> {
                        running += tx.sourceAmountMinor
                        totalIn += tx.sourceAmountMinor
                    }
                }
            }
            if (tx.type == TxType.TRANSFER && tx.destinationAccountId == accountId) {
                running += tx.destinationAmountMinor
                totalIn += tx.destinationAmountMinor
            }
            val date = Instant.ofEpochMilli(tx.time).atZone(ZoneId.systemDefault()).format(dateFormat)
            val label = when (tx.type) {
                TxType.INCOME -> "Income"
                TxType.EXPENSE -> "Expense"
                TxType.TRANSFER -> "Transfer"
                else -> "Balance"
            }
            val note = tx.comment.ifBlank { label }
            lines += "$date  $note  →  ${Money.format(running, account.currency)}"
        }

        resultContainer.removeAllViews()
        val hide = Ui.hideAmounts(this)
        fun money(minor: Long) = if (hide) Money.masked(account.currency) else Money.format(minor, account.currency)
        resultContainer.addView(Ui.bodyText(this, "Opening: ${money(opening)}"))
        resultContainer.addView(Ui.bodyText(this, "Closing: ${money(running)}"))
        resultContainer.addView(Ui.bodyText(this, "Total in: ${money(totalIn)}   Total out: ${money(totalOut)}"))
        resultContainer.addView(Ui.label(this, "Transactions"))
        if (lines.isEmpty()) {
            resultContainer.addView(Ui.bodyText(this, "No transactions in this period"))
        } else {
            for (line in lines) resultContainer.addView(Ui.bodyText(this, line))
        }
        val last = account.lastReconciledTime
        resultContainer.addView(
            Ui.bodyText(
                this,
                if (last == null) "Never reconciled"
                else "Last reconciled: ${Instant.ofEpochMilli(last).atZone(ZoneId.systemDefault()).format(dateFormat)}",
            )
        )
    }

    private fun byRange(start: Long, endExclusive: Long): Pair<Long, Long> = start to endExclusive

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
}
