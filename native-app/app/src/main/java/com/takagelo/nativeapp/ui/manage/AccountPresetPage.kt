package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.os.Bundle
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.newId
import com.takagelo.nativeapp.domain.model.AccountKind
import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.framework.Ui

/**
 * AccountPresetPage — চেকবক্স দিয়ে বাল্ক প্রিসেট অ্যাকাউন্ট যোগ করুন।
 *selected preset গুলো এক clotdে তৈরি হবে।
 */
class AccountPresetPage : Activity() {

    private val presets = listOf(
        PresetItem("Cash", AccountKind.CASH, "Cash in hand"),
        PresetItem("bKash", AccountKind.VIRTUAL, "Mobile money"),
        PresetItem("Nagad", AccountKind.VIRTUAL, "Mobile money"),
        PresetItem("Rocket", AccountKind.VIRTUAL, "Mobile money"),
        PresetItem("Upay", AccountKind.VIRTUAL, "Mobile money"),
        PresetItem("Bank (checking)", AccountKind.CHECKING, "Bank account"),
        PresetItem("Savings", AccountKind.SAVINGS, "Savings account"),
        PresetItem("Credit Card", AccountKind.CREDIT_CARD, "Credit card"),
        PresetItem("Receivables (Pawna)", AccountKind.RECEIVABLES, "Money owed to you"),
        PresetItem("Debt (Dhar)", AccountKind.DEBT, "Money you owe"),
        PresetItem("Investment", AccountKind.INVESTMENT, "Investment account"),
        PresetItem("Certificate of Deposit", AccountKind.CERTIFICATE_OF_DEPOSIT, "FDR"),
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        Ui.installTopBar(this, "Add preset accounts")

        val root = Ui.screenRoot(this)
        root.addView(Ui.bodyText(this, "Select the accounts you want to create, then tap 'Add selected'."))

        val container = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(container)

        val checkedBoxes = mutableListOf<CheckBox>()
        for (p in presets) {
            val cb = CheckBox(this).apply {
                text = p.name
                textSize = 16f
                setPadding(0, Ui.dp(this@AccountPresetPage, 8), 0, Ui.dp(this@AccountPresetPage, 8))
            }
            container.addView(cb)
            checkedBoxes.add(cb)
        }

        root.addView(Ui.button(this, "Add selected") {
            val helper = DbHelper(this@AccountPresetPage)
            val dao = AccountDao(helper)
            val now = System.currentTimeMillis()
            var count = 0
            val existing = dao.allActive().map { it.name.lowercase() }.toSet()
            for ((i, cb) in checkedBoxes.withIndex()) {
                if (cb.isChecked) {
                    val name = presets[i].name
                    if (existing.contains(name.lowercase())) continue
                    dao.insert(
                        Account(
                            id = newId(), name = name, parentId = "0",
                            category = presets[i].kind,
                            currency = Ui.defaultCurrency(this@AccountPresetPage),
                            initialBalanceMinor = 0, balanceTime = now,
                            displayOrder = i,
                        )
                    )
                    count++
                }
            }
            if (count == 0) {
                toast("No accounts selected")
            } else {
                toast("$count account(s) added")
                finish()
            }
        })

        root.addView(Ui.button(this, "Cancel") { finish() })
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()

    private data class PresetItem(val name: String, val kind: Int, val desc: String)
}