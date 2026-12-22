package com.takagelo.nativeapp.ui

import android.app.Activity
import android.content.Context
import android.graphics.Typeface
import android.view.Gravity
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import com.takagelo.nativeapp.R

/**
 * Shared UI preferences + tiny view builders for the programmatic screens.
 * Preferences live in framework SharedPreferences ("ui_prefs"):
 * dark (Boolean), font_scale (Float), hide_amounts (Boolean),
 * default_currency (String).
 */
object Ui {

    private const val PREFS = "ui_prefs"

    fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun isDark(context: Context): Boolean = prefs(context).getBoolean("dark", false)
    fun hideAmounts(context: Context): Boolean = prefs(context).getBoolean("hide_amounts", false)
    fun defaultCurrency(context: Context): String =
        prefs(context).getString("default_currency", "BDT") ?: "BDT"

    /** Call first in onCreate, before setContentView. Applies theme + font scale. */
    fun apply(activity: Activity) {
        if (isDark(activity)) activity.setTheme(R.style.AppThemeDark)
        applyFontScale(activity)
    }

    fun applyFontScale(activity: Activity) {
        val scale = prefs(activity).getFloat("font_scale", 1.0f)
        val config = activity.resources.configuration
        config.fontScale = scale
        @Suppress("DEPRECATION")
        activity.resources.updateConfiguration(config, activity.resources.displayMetrics)
    }

    fun dp(context: Context, value: Int): Int =
        (value * context.resources.displayMetrics.density).toInt()

    /** Root scroll container with padding for programmatic screens. */
    fun screenRoot(activity: Activity): LinearLayout {
        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(activity, 16), dp(activity, 16), dp(activity, 16), dp(activity, 16))
        }
        val scroll = ScrollView(activity).apply { addView(root) }
        activity.setContentView(scroll)
        return root
    }

    fun title(activity: Activity, text: String): TextView = TextView(activity).apply {
        this.text = text
        textSize = 22f
        setTypeface(typeface, Typeface.BOLD)
    }

    fun label(activity: Activity, text: String): TextView = TextView(activity).apply {
        this.text = text
        textSize = 14f
        setPadding(0, dp(activity, 14), 0, dp(activity, 4))
    }

    fun field(activity: Activity, hint: String, inputType: Int = android.text.InputType.TYPE_CLASS_TEXT): EditText =
        EditText(activity).apply {
            this.hint = hint
            this.inputType = inputType
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            )
        }

    fun spinner(activity: Activity, labels: List<String>): Spinner = Spinner(activity).apply {
        adapter = ArrayAdapter(activity, android.R.layout.simple_spinner_item, labels)
            .also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        )
    }

    fun button(activity: Activity, text: String, onClick: () -> Unit): Button = Button(activity).apply {
        this.text = text
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dp(activity, 10) }
        setOnClickListener { onClick() }
    }

    fun bodyText(activity: Activity, text: String, size: Float = 16f): TextView = TextView(activity).apply {
        this.text = text
        textSize = size
        setPadding(0, dp(activity, 10), 0, dp(activity, 10))
    }

    fun centered(activity: Activity, text: String): TextView = bodyText(activity, text).apply {
        gravity = Gravity.CENTER_HORIZONTAL
    }
}
