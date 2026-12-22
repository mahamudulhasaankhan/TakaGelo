package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.Toast
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.framework.TkList
import com.takagelo.framework.TkSwitch
import com.takagelo.framework.Ui
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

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
        Ui.installTopBar(this, "Exchange rates")
        val defaultCurrency = Ui.defaultCurrency(this)
        root.addView(Ui.bodyText(this, "Rates convert to $defaultCurrency in Statistics. Example: USD rate 120 → 1 USD = 120 $defaultCurrency."))

        val currencies = AccountDao(DbHelper(this)).allActive()
            .map { it.currency }.distinct().sorted()
        val prefs = getSharedPreferences("exchange_rates", MODE_PRIVATE)
        val autoUpdate = prefs.getBoolean("exchange_auto_update", false)

        root.addView(Ui.label(this, "Auto-update exchange rates"))
        val autoSwitch = TkSwitch(this).apply {
            isChecked = autoUpdate
            setPadding(0, Ui.dp(this@ExchangeRatesActivity, 6), 0, Ui.dp(this@ExchangeRatesActivity, 6))
            setOnCheckedChangeListener { _, checked ->
                prefs.edit().putBoolean("exchange_auto_update", checked).apply()
            }
        }
        root.addView(TkList.row(this, "Auto-update", "Fetch rates from internet daily", media = autoSwitch, chevron = false))

        root.addView(Ui.button(this, "Fetch rates now") {
            fetchRates()
        })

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

    /** ফ্র=float énergiesen? No — fetch from exchangerate.host (free, no API key). */
    private fun fetchRates() {
        Thread {
            try {
                val url = URL("https://api.exchangerate.host/latest?base=BDT")
                val conn = url.openConnection() as HttpURLConnection
                conn.requestMethod = "GET"
                conn.connectTimeout = 15_000
                conn.readTimeout = 15_000
                val response = conn.inputStream.use { `is` ->
                    BufferedReader(InputStreamReader(`is`)).readText()
                }
                conn.disconnect()
                // parse rates object: {"rates":{"USD":0.0084,...}}
                val ratesIdx = response.indexOf("\"rates\"")
                if (ratesIdx < 0) throw Exception("No rates in response")
                val objStart = response.indexOf("{", ratesIdx)
                val objEnd = response.indexOf("}", objStart)
                val ratesObj = response.substring(objStart, objEnd + 1)
                val prefs = getSharedPreferences("exchange_rates", MODE_PRIVATE)
                val editor = prefs.edit()
                val defaultCurrency = Ui.defaultCurrency(this)
                // default currency rate = 1
                editor.putString(defaultCurrency, "1")
                // parse each currency pair "CODE":value
                var pos = objStart + 1
                while (pos < objEnd) {
                    val keyStart = response.indexOf("\"", pos) + 1
                    if (keyStart <= 0 || keyStart >= objEnd) break
                    val keyEnd = response.indexOf("\"", keyStart)
                    if (keyEnd < 0) break
                    val code = response.substring(keyStart, keyEnd)
                    val colon = response.indexOf(":", keyEnd) + 1
                    val comma = response.indexOf(",", colon)
                    val endBrace = response.indexOf("}", colon)
                    val endPos = if (comma >= 0 && comma < endBrace) comma else endBrace
                    val valueStr = response.substring(colon, endPos).trim()
                    val value = valueStr.toDoubleOrNull()
                    if (value != null && code != defaultCurrency) {
                        // BDT base → rate is how many BDT per 1 foreign? API gives foreign per 1 BDT.
                        // Convert: 1 foreign = 1/value BDT
                        val rate = 1.0 / value
                        editor.putString(code, rate.toString())
                    }
                    pos = endPos + 1
                }
                editor.apply()
                runOnUiThread { toast("Rates updated") }
            } catch (e: Exception) {
                runOnUiThread { toast("Fetch failed: ${e.message}") }
            }
        }.start()
    }
}
