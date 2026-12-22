package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.AdapterView
import android.widget.Spinner
import android.widget.Switch
import android.widget.Toast
import android.text.InputType
import com.takagelo.nativeapp.ui.Ui
import com.takagelo.nativeapp.ui.lock.PinLock

/** Settings persisted in SharedPreferences ("ui_prefs"); theme/font apply on recreate. */
class SettingsActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val prefs = Ui.prefs(this)
        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Settings"))

        val darkSwitch = Switch(this).apply {
            text = "Dark mode"
            isChecked = prefs.getBoolean("dark", false)
            setPadding(0, Ui.dp(this@SettingsActivity, 16), 0, Ui.dp(this@SettingsActivity, 8))
            setOnCheckedChangeListener { _, checked ->
                prefs.edit().putBoolean("dark", checked).apply()
                recreate()
            }
        }
        root.addView(darkSwitch)

        val hideSwitch = Switch(this).apply {
            text = "Hide amounts"
            isChecked = prefs.getBoolean("hide_amounts", false)
            setPadding(0, Ui.dp(this@SettingsActivity, 8), 0, Ui.dp(this@SettingsActivity, 8))
            setOnCheckedChangeListener { _, checked ->
                prefs.edit().putBoolean("hide_amounts", checked).apply()
                toast(if (checked) "Amounts hidden" else "Amounts visible")
            }
        }
        root.addView(hideSwitch)

        root.addView(Ui.label(this, "App lock PIN (6 digits)"))
        root.addView(Ui.bodyText(this, if (PinLock.isEnabled(this)) "PIN is ON — app asks for it on launch." else "PIN is OFF."))
        val currentPinInput = Ui.field(this, "Current PIN (if changing/disabling)",
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD)
        root.addView(currentPinInput)
        val newPinInput = Ui.field(this, "New PIN (6 digits)",
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD)
        root.addView(newPinInput)
        root.addView(Ui.button(this, "Set / change PIN") {
            val newPin = newPinInput.text.toString().trim()
            if (newPin.length != 6 || newPin.any { !it.isDigit() }) {
                toast("PIN must be exactly 6 digits")
                return@button
            }
            if (PinLock.isEnabled(this) && !PinLock.verify(this, currentPinInput.text.toString().trim())) {
                toast("Current PIN is wrong")
                return@button
            }
            PinLock.setPin(this, newPin)
            toast("PIN saved")
            recreate()
        })
        root.addView(Ui.button(this, "Disable PIN") {
            if (!PinLock.isEnabled(this)) {
                toast("PIN is already off")
                return@button
            }
            if (!PinLock.verify(this, currentPinInput.text.toString().trim())) {
                toast("Current PIN is wrong")
                return@button
            }
            PinLock.disable(this)
            toast("PIN disabled")
            recreate()
        })

        root.addView(Ui.label(this, "Font size"))
        val fontSpinner: Spinner = Ui.spinner(this, listOf("Small", "Normal", "Large"))
        root.addView(fontSpinner)
        val currentScale = prefs.getFloat("font_scale", 1.0f)
        fontSpinner.setSelection(when {
            currentScale < 0.95f -> 0
            currentScale > 1.05f -> 2
            else -> 1
        })
        fontSpinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(p: AdapterView<*>?, v: android.view.View?, pos: Int, id: Long) {
                val scale = listOf(0.85f, 1.0f, 1.15f)[pos]
                if (prefs.getFloat("font_scale", 1.0f) != scale) {
                    prefs.edit().putFloat("font_scale", scale).apply()
                    recreate()
                }
            }
            override fun onNothingSelected(p: AdapterView<*>?) {}
        }

        root.addView(Ui.label(this, "Default currency (new accounts)"))
        val currencies = listOf("BDT", "USD", "EUR", "GBP", "INR")
        val currencySpinner = Ui.spinner(this, currencies)
        root.addView(currencySpinner)
        currencySpinner.setSelection(currencies.indexOf(Ui.defaultCurrency(this)).coerceAtLeast(0))
        currencySpinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(p: AdapterView<*>?, v: android.view.View?, pos: Int, id: Long) {
                prefs.edit().putString("default_currency", currencies[pos]).apply()
            }
            override fun onNothingSelected(p: AdapterView<*>?) {}
        }

        root.addView(Ui.label(this, "Manage"))
        root.addView(Ui.button(this, "Accounts") { startActivity(Intent(this, AccountsActivity::class.java)) })
        root.addView(Ui.button(this, "Categories") { startActivity(Intent(this, CategoriesActivity::class.java)) })
        root.addView(Ui.button(this, "Tags") { startActivity(Intent(this, TagsActivity::class.java)) })
        root.addView(Ui.button(this, "Templates & schedules") { startActivity(Intent(this, TemplatesActivity::class.java)) })
        root.addView(Ui.button(this, "Reconciliation statement") { startActivity(Intent(this, ReconciliationActivity::class.java)) })
        root.addView(Ui.button(this, "Statistics") { startActivity(Intent(this, StatisticsActivity::class.java)) })
        root.addView(Ui.button(this, "Calendar") { startActivity(Intent(this, CalendarActivity::class.java)) })
        root.addView(Ui.button(this, "Voice input") { startActivity(Intent(this, VoiceActivity::class.java)) })
        root.addView(Ui.button(this, "Exchange rates") { startActivity(Intent(this, ExchangeRatesActivity::class.java)) })
        root.addView(Ui.button(this, "Data & backup") { startActivity(Intent(this, DataActivity::class.java)) })
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
}
