package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.widget.AdapterView
import android.widget.Spinner
import android.widget.Toast
import com.takagelo.framework.LabeledInput
import com.takagelo.framework.TkList
import com.takagelo.framework.TkSwitch
import com.takagelo.framework.Ui
import com.takagelo.nativeapp.ui.lock.PinLock

/** Settings persisted in SharedPreferences ("ui_prefs"); theme/font apply on recreate. */
class SettingsActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val prefs = Ui.prefs(this)
        val root = Ui.screenRoot(this)
        Ui.installTopBar(this, "Settings")

        // ---------- Appearance ----------
        root.addView(sectionTitle(this, "Appearance"))

        val darkSwitch = TkSwitch(this).apply {
            isChecked = prefs.getBoolean("dark", false)
            setPadding(0, Ui.dp(this@SettingsActivity, 6), 0, Ui.dp(this@SettingsActivity, 6))
            setOnCheckedChangeListener { _, checked ->
                prefs.edit().putBoolean("dark", checked).apply()
                recreate()
            }
        }
        root.addView(TkList.row(this, "Dark mode", "", media = darkSwitch, chevron = false))

        val hideSwitch = TkSwitch(this).apply {
            isChecked = prefs.getBoolean("hide_amounts", false)
            setPadding(0, Ui.dp(this@SettingsActivity, 6), 0, Ui.dp(this@SettingsActivity, 6))
            setOnCheckedChangeListener { _, checked ->
                prefs.edit().putBoolean("hide_amounts", checked).apply()
                toast(if (checked) "Amounts hidden" else "Amounts visible")
            }
        }
        root.addView(TkList.row(this, "Hide amounts", "", media = hideSwitch, chevron = false))

        root.addView(Ui.label(this, "Font size"))
        val fontSpinner: Spinner = Ui.spinner(this, listOf("Small", "Normal", "Large"))
        fontSpinner.layoutParams = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.MATCH_PARENT,
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = Ui.dp(this@SettingsActivity, 4); bottomMargin = Ui.dp(this@SettingsActivity, 12) }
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
        root.addView(fontSpinner)

        root.addView(divider(this))

        // ---------- PIN / Security ----------
        root.addView(sectionTitle(this, "Security"))

        root.addView(Ui.label(this, "App lock PIN (6 digits)"))
        root.addView(Ui.bodyText(this, if (PinLock.isEnabled(this)) "PIN is ON — app asks for it on launch." else "PIN is OFF."))
        val pinType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        val currentPinInput = LabeledInput(this, "Current PIN", "If changing/disabling", pinType)
        root.addView(currentPinInput)
        val newPinInput = LabeledInput(this, "New PIN", "6 digits", pinType)
        root.addView(newPinInput)
        root.addView(Ui.button(this, "Set / change PIN") {
            val newPin = newPinInput.text()
            if (newPin.length != 6 || newPin.any { !it.isDigit() }) {
                toast("PIN must be exactly 6 digits")
                return@button
            }
            if (PinLock.isEnabled(this) && !PinLock.verify(this, currentPinInput.text())) {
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
            if (!PinLock.verify(this, currentPinInput.text())) {
                toast("Current PIN is wrong")
                return@button
            }
            PinLock.disable(this)
            toast("PIN disabled")
            recreate()
        })

        root.addView(divider(this))

        // ---------- Data ----------
        root.addView(sectionTitle(this, "Data"))

        root.addView(Ui.label(this, "Default currency (new accounts)"))
        val currencies = listOf("BDT", "USD", "EUR", "GBP", "INR")
        val currencySpinner = Ui.spinner(this, currencies)
        currencySpinner.layoutParams = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.MATCH_PARENT,
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = Ui.dp(this@SettingsActivity, 4); bottomMargin = Ui.dp(this@SettingsActivity, 12) }
        currencySpinner.setSelection(currencies.indexOf(Ui.defaultCurrency(this)).coerceAtLeast(0))
        currencySpinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(p: AdapterView<*>?, v: android.view.View?, pos: Int, id: Long) {
                prefs.edit().putString("default_currency", currencies[pos]).apply()
            }
            override fun onNothingSelected(p: AdapterView<*>?) {}
        }
        root.addView(currencySpinner)

        root.addView(Ui.label(this, "Language (ভাষা)"))
        val langs = listOf("English", "বাংলা")
        val langSpinner = Ui.spinner(this, langs)
        langSpinner.layoutParams = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.MATCH_PARENT,
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = Ui.dp(this@SettingsActivity, 4); bottomMargin = Ui.dp(this@SettingsActivity, 12) }
        val currentLang = prefs.getString("app_lang", "en")
        langSpinner.setSelection(if (currentLang == "bn") 1 else 0)
        langSpinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(p: AdapterView<*>?, v: android.view.View?, pos: Int, id: Long) {
                val lang = if (pos == 0) "en" else "bn"
                prefs.edit().putString("app_lang", lang).apply()
                applyLanguage(lang)
                recreate()
            }
            override fun onNothingSelected(p: AdapterView<*>?) {}
        }
        root.addView(langSpinner)

        root.addView(divider(this))

        // ---------- Manage ----------
        root.addView(sectionTitle(this, "Manage"))

        root.addView(TkList.row(this, "Accounts") { startActivity(Intent(this, AccountsActivity::class.java)) })
        root.addView(TkList.row(this, "Categories") { startActivity(Intent(this, CategoriesActivity::class.java)) })
        root.addView(TkList.row(this, "Tags") { startActivity(Intent(this, TagsActivity::class.java)) })
        root.addView(TkList.row(this, "Templates & schedules") { startActivity(Intent(this, TemplatesActivity::class.java)) })
        root.addView(TkList.row(this, "Reconciliation statement") { startActivity(Intent(this, ReconciliationActivity::class.java)) })
        root.addView(TkList.row(this, "Statistics") { startActivity(Intent(this, StatisticsActivity::class.java)) })
        root.addView(TkList.row(this, "Calendar") { startActivity(Intent(this, CalendarActivity::class.java)) })
        root.addView(TkList.row(this, "Voice input") { startActivity(Intent(this, VoiceActivity::class.java)) })
        root.addView(TkList.row(this, "Exchange rates") { startActivity(Intent(this, ExchangeRatesActivity::class.java)) })
        root.addView(TkList.row(this, "Data & backup") { startActivity(Intent(this, DataActivity::class.java)) })
        root.addView(TkList.row(this, "Google Drive Sync") { startActivity(Intent(this, DriveSyncActivity::class.java)) })
        root.addView(TkList.row(this, "About") { startActivity(Intent(this, AboutActivity::class.java)) })
        root.addView(TkList.row(this, "Preset accounts") { startActivity(Intent(this, AccountPresetPage::class.java)) })
        root.addView(TkList.row(this, "Preset categories") { startActivity(Intent(this, CategoryPresetPage::class.java)) })
        root.addView(TkList.row(this, "Move all transactions") { startActivity(Intent(this, MoveAllTransactionsPage::class.java)) })
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()

    private fun applyLanguage(lang: String) {
        val locale = java.util.Locale(lang)
        java.util.Locale.setDefault(locale)
        val config = resources.configuration
        config.setLocale(locale)
        resources.updateConfiguration(config, resources.displayMetrics)
    }

    private fun sectionTitle(context: android.content.Context, text: String): android.widget.TextView =
        Ui.label(context, text).apply {
            setPadding(0, Ui.dp(context, 16), 0, Ui.dp(context, 6))
        }

    private fun divider(context: android.content.Context): android.view.View =
        TkList.divider(context).apply {
            layoutParams = android.widget.LinearLayout.LayoutParams(
                android.widget.LinearLayout.LayoutParams.MATCH_PARENT, 1,
            ).apply { topMargin = Ui.dp(context, 8); bottomMargin = Ui.dp(context, 8) }
        }
}
