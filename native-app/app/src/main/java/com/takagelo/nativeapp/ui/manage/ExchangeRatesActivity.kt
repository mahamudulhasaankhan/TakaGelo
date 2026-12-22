package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.Toast
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.ui.Ui

/**
 * Manual exchange rates (Phase 4): rate = default currency per 1 unit of the
 * foreign currency (e.g. USD rate 120 means 1 USD = 120 BDT). Stored in
 * SharedPreferences ("exchange_rates") and used by Statistics.
 */
class ExchangeRatesActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Exchange rates"))
        val defaultCurrency = Ui.defaultCurrency(this)
        root.addView(Ui.bodyText(this, "Rates convert to $defaultCurrency in Statistics. Example: USD rate 120 → 1 USD = 120 $defaultCurrency."))

        val currencies = AccountDao(DbHelper(this)).allActive()
            .map { it.currency }.distinct().sorted()
        val prefs = getSharedPreferences("exchange_rates", MODE_PRIVATE)
        if (currencies.isEmpty()) {
            root.addView(Ui.bodyText(this, "No accounts/currencies yet"))
            return
        }
        for (currency in currencies) {
            root.addView(Ui.label(this, "$currency → $defaultCurrency"))
            val input = Ui.field(this, if (currency == defaultCurrency) "1" else "Rate", InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL)
            input.setText(prefs.getString(currency, if (currency == defaultCurrency) "1" else "") ?: "")
            if (currency == defaultCurrency) input.isEnabled = false
            root.addView(input)
            root.addView(Ui.button(this, "Save $currency rate") {
                val value = input.text.toString().trim()
                val parsed = value.toDoubleOrNull()
                if (value.isEmpty() || parsed == null || parsed <= 0) {
                    toast("Enter a valid rate")
                } else {
                    prefs.edit().putString(currency, value).apply()
                    toast("$currency rate saved")
                }
            })
        }
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
}
