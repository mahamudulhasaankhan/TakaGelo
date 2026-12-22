package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.data.newId
import com.takagelo.nativeapp.domain.BalanceCalculator
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.nativeapp.ui.Ui

/** Accounts: add, hide/show, reorder (up/down), delete, open reconciliation. */
class AccountsActivity : Activity() {

    private lateinit var accountDao: AccountDao
    private lateinit var transactionDao: TransactionDao
    private lateinit var listContainer: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val helper = DbHelper(this)
        accountDao = AccountDao(helper)
        transactionDao = TransactionDao(helper)

        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Accounts"))
        root.addView(Ui.label(this, "Name"))
        val nameInput = Ui.field(this, "e.g. bKash")
        root.addView(nameInput)
        root.addView(Ui.label(this, "Kind"))
        val kindLabels = listOf("Cash", "Bank (checking)", "Savings", "Credit card", "Virtual (bKash/Nagad…)", "Debt (dhar)", "Receivables (pawna)", "Deposit (FDR)", "Investment")
        val kindValues = listOf(1, 2, 8, 3, 4, 5, 6, 9, 7)
        val kindSpinner = Ui.spinner(this, kindLabels)
        root.addView(kindSpinner)
        root.addView(Ui.label(this, "Parent account (for sub-accounts)"))
        val parentSpinner = Ui.spinner(this, listOf("— none —"))
        root.addView(parentSpinner)
        root.addView(Ui.label(this, "Currency"))
        val currencyInput = Ui.field(this, "BDT").apply { setText(Ui.defaultCurrency(this@AccountsActivity)) }
        root.addView(currencyInput)
        root.addView(Ui.label(this, "Initial balance (blank = 0)"))
        val balanceInput = Ui.field(this, "0.00", InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL)
        root.addView(balanceInput)

        root.addView(Ui.button(this, "Add account") {
            val name = nameInput.text.toString().trim()
            if (name.isEmpty()) { toast("Enter a name"); return@button }
            val currency = currencyInput.text.toString().trim().uppercase().ifEmpty { "BDT" }
            val initial = balanceInput.text.toString().trim()
                .let { if (it.isEmpty()) 0L else Money.parse(it) }
            if (initial == null) { toast("Enter a valid initial balance"); return@button }
            val accounts = accountDao.allActive().filter { it.parentId == "0" }
            val parentId = when (val pos = parentSpinner.selectedItemPosition) {
                0 -> "0"
                else -> accounts.getOrNull(pos - 1)?.id ?: "0"
            }
            accountDao.insert(
                Account(
                    id = newId(), name = name, parentId = parentId,
                    category = kindValues[kindSpinner.selectedItemPosition],
                    currency = currency, initialBalanceMinor = initial,
                    balanceTime = System.currentTimeMillis(),
                    displayOrder = (accountDao.allActive().maxOfOrNull { it.displayOrder } ?: 0) + 1,
                )
            )
            nameInput.setText(""); balanceInput.setText("")
            toast("Account added")
            rebuild(parentSpinner)
        })

        root.addView(Ui.label(this, "All accounts (tap name = statement, 👁 = hide/show, long-press = delete)"))
        listContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(listContainer)
        rebuild(parentSpinner)
    }

    private fun rebuild(parentSpinner: Spinner) {
        val accountsAll = accountDao.allActive()
        val transactions = transactionDao.allActive()
        val roots = accountsAll.filter { it.parentId == "0" }
        parentSpinner.adapter = Ui.spinner(this, listOf("— none —") + roots.map { it.name }).adapter
        listContainer.removeAllViews()
        val hide = Ui.hideAmounts(this)
        fun ordered(list: List<Account>) = list.sortedWith(compareBy({ it.displayOrder }, { it.name }))
        fun addRows(list: List<Account>, indent: String) {
            for ((index, account) in ordered(list).withIndex()) {
                val balance = BalanceCalculator.displayBalance(account, accountsAll, transactions)
                val balanceText = if (hide) Money.masked(account.currency) else Money.format(balance, account.currency)
                val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
                val nameView = TextView(this).apply {
                    text = "$indent${account.name} — $balanceText"
                    textSize = 16f
                    setPadding(0, Ui.dp(this@AccountsActivity, 10), 0, Ui.dp(this@AccountsActivity, 10))
                    layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                    setOnClickListener {
                        startActivity(Intent(this@AccountsActivity, ReconciliationActivity::class.java)
                            .putExtra("account_id", account.id))
                    }
                    setOnLongClickListener {
                        AlertDialog.Builder(this@AccountsActivity)
                            .setTitle("Delete ${account.name}?")
                            .setMessage("Its transactions will also be deleted.")
                            .setPositiveButton("Delete") { _, _ ->
                                for (tx in transactions.filter { it.sourceAccountId == account.id || it.destinationAccountId == account.id }) {
                                    transactionDao.softDelete(tx.id)
                                }
                                accountDao.softDelete(account.id)
                                toast("Deleted")
                                rebuild(parentSpinner)
                            }
                            .setNegativeButton("Cancel", null)
                            .show()
                        true
                    }
                }
                row.addView(nameView)
                row.addView(TextView(this).apply {
                    text = " ▲ "
                    textSize = 18f
                    setOnClickListener {
                        if (index == 0) return@setOnClickListener
                        val siblings = ordered(list)
                        swapOrders(siblings[index], siblings[index - 1])
                        rebuild(parentSpinner)
                    }
                })
                row.addView(TextView(this).apply {
                    text = " ▼ "
                    textSize = 18f
                    setOnClickListener {
                        val siblings = ordered(list)
                        if (index >= siblings.size - 1) return@setOnClickListener
                        swapOrders(siblings[index], siblings[index + 1])
                        rebuild(parentSpinner)
                    }
                })
                row.addView(TextView(this).apply {
                    text = if (account.visible) " 👁 " else " — "
                    textSize = 16f
                    setOnClickListener {
                        accountDao.update(account.copy(visible = !account.visible))
                        rebuild(parentSpinner)
                    }
                })
                listContainer.addView(row)
                addRows(accountsAll.filter { it.parentId == account.id }, "$indent    ")
            }
        }
        addRows(roots, "")
        if (listContainer.childCount == 0) listContainer.addView(Ui.bodyText(this, "No accounts yet"))
    }

    private fun swapOrders(a: Account, b: Account) {
        accountDao.update(a.copy(displayOrder = b.displayOrder))
        accountDao.update(b.copy(displayOrder = a.displayOrder))
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
}
