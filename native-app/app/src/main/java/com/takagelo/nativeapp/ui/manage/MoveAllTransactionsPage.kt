package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.widget.ArrayAdapter
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.domain.model.Transaction
import com.takagelo.nativeapp.domain.model.TxType
import com.takagelo.framework.Ui

/**
 * MoveAllTransactionsPage — এক অ্যাকাউন্টের সকল লেনদেন অন্য অ্যাকাউন্টে স্থানান্তর করুন।
 */
class MoveAllTransactionsPage : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        Ui.installTopBar(this, "Move all transactions")

        val root = Ui.screenRoot(this)
        val helper = DbHelper(this)
        val accountDao = AccountDao(helper)
        val transactionDao = TransactionDao(helper)

        root.addView(Ui.bodyText(this, "Select source and destination accounts. All transactions of the source will be moved to the destination."))

        root.addView(Ui.label(this, "Source account"))
        val sourceSpinner = Spinner(this)
        root.addView(sourceSpinner)

        root.addView(Ui.label(this, "Destination account"))
        val destSpinner = Spinner(this)
        root.addView(destSpinner)

        val accounts = accountDao.allActive().filter { it.visible }
        val labels = accounts.map { it.name }
        val adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, labels)
            .also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        sourceSpinner.adapter = adapter
        destSpinner.adapter = adapter

        root.addView(Ui.button(this, "Move all") {
            val srcIdx = sourceSpinner.selectedItemPosition
            val dstIdx = destSpinner.selectedItemPosition
            if (srcIdx == dstIdx) {
                toast("Source and destination must differ")
                return@button
            }
            val src = accounts[srcIdx].id
            val dst = accounts[dstIdx].id
            val txs = transactionDao.allActive().filter { it.sourceAccountId == src }
            if (txs.isEmpty()) {
                toast("No transactions to move")
                return@button
            }
            AlertDialog.Builder(this)
                .setTitle("Confirm move")
                .setMessage("Move ${txs.size} transaction(s) from '${accounts[srcIdx].name}' to '${accounts[dstIdx].name}'?")
                .setPositiveButton("Move") { _, _ ->
                    for (tx in txs) {
                        transactionDao.update(tx.copy(
                            sourceAccountId = dst,
                            destinationAccountId = if (tx.destinationAccountId == src) dst else tx.destinationAccountId
                        ))
                    }
                    toast("${txs.size} moved")
                    finish()
                }
                .setNegativeButton("Cancel", null)
                .show()
        })

        root.addView(Ui.button(this, "Cancel") { finish() })
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
}