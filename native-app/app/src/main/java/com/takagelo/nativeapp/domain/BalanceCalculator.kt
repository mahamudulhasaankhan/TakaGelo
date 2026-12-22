package com.takagelo.nativeapp.domain

import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.nativeapp.domain.model.Transaction
import com.takagelo.nativeapp.domain.model.TxType

/**
 * Balance computation ported from the web app
 * (src/lib/local/adapter.ts `balanceAt`). Pure Kotlin — unit-testable.
 */
object BalanceCalculator {

    /**
     * Balance of [account] considering transactions with
     * balanceTime <= time <= [upToTime], in timeSequenceId order.
     */
    fun balanceAt(
        account: Account,
        transactions: List<Transaction>,
        upToTime: Long = Long.MAX_VALUE,
    ): Long {
        val own = transactions
            .asSequence()
            .filter { it.deletedAt == 0L }
            .filter { it.time >= account.balanceTime && it.time <= upToTime }
            .sortedBy { it.timeSequenceId }

        var balance = account.initialBalanceMinor
        for (tx in own) {
            if (tx.sourceAccountId == account.id) {
                when (tx.type) {
                    TxType.MODIFY_BALANCE -> balance = tx.sourceAmountMinor
                    TxType.EXPENSE, TxType.TRANSFER -> balance -= tx.sourceAmountMinor
                    TxType.INCOME -> balance += tx.sourceAmountMinor
                }
            }
            if (tx.type == TxType.TRANSFER && tx.destinationAccountId == account.id) {
                balance += tx.destinationAmountMinor
            }
        }
        return balance
    }

    /** Balance including direct sub-accounts (the web app rolls subs into the parent). */
    fun displayBalance(
        account: Account,
        allAccounts: List<Account>,
        transactions: List<Transaction>,
    ): Long {
        var total = balanceAt(account, transactions)
        for (sub in allAccounts) {
            if (sub.parentId == account.id && sub.deletedAt == 0L) {
                total += balanceAt(sub, transactions)
            }
        }
        return total
    }

    /** Root-account balances grouped by currency (minor units per currency). */
    fun totalByCurrency(
        accounts: List<Account>,
        transactions: List<Transaction>,
    ): Map<String, Long> {
        val totals = linkedMapOf<String, Long>()
        for (account in accounts) {
            if (account.parentId != "0" || account.deletedAt != 0L) continue
            val balance = displayBalance(account, accounts, transactions)
            totals[account.currency] = (totals[account.currency] ?: 0L) + balance
        }
        return totals
    }
}
