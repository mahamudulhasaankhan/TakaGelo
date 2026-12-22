package com.takagelo.framework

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
            setBackgroundColor(
                android.graphics.Color.parseColor(if (isDark(activity)) "#121212" else "#F6F7F8")
            )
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

    /** Framework7 block-title / input-header style: small medium-gray uppercase. */
    fun label(activity: Activity, text: String): TextView = TextView(activity).apply {
        this.text = text.uppercase()
        textSize = 12.5f
        setTypeface(typeface, android.graphics.Typeface.BOLD)
        setTextColor(android.graphics.Color.parseColor("#757575"))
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

    /** Copper primary button, matching the web app's #C67E48 theme. */
    fun button(activity: Activity, text: String, onClick: () -> Unit): Button = Button(activity).apply {
        this.text = text
        isAllCaps = false
        textSize = 16f
        setTextColor(android.graphics.Color.WHITE)
        background = activity.getDrawable(R.drawable.button_primary)
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dp(activity, 10) }
        setOnClickListener { onClick() }
    }

    /**
     * Framework7-style top navbar (white bar, copper back chevron, centered
     * dark title on light / light title on dark), matching the web app.
     * Wraps the current content view so it stays fixed above scrolling content.
     * Pass [showBack] = false on Home (no back button there, like the web app).
     */
    fun installTopBar(activity: Activity, title: String, showBack: Boolean = true) {
        val parent = activity.findViewById<android.view.ViewGroup>(android.R.id.content) ?: return
        val child = parent.getChildAt(0) ?: return
        parent.removeView(child)
        val dark = isDark(activity)
        val barBg = if (dark) android.graphics.Color.parseColor("#1E1E1E") else android.graphics.Color.WHITE
        val titleColor = if (dark) android.graphics.Color.WHITE else android.graphics.Color.parseColor("#212121")
        val bar = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setBackgroundColor(barBg)
            setPadding(dp(activity, 8), dp(activity, 10), dp(activity, 8), dp(activity, 10))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            )
        }
        if (showBack) {
            val back = TextView(activity).apply {
                text = "‹"
                textSize = 28f
                setTextColor(android.graphics.Color.parseColor("#C67E48"))
                setPadding(dp(activity, 8), 0, dp(activity, 8), 0)
                setOnClickListener { activity.finish() }
            }
            bar.addView(back)
        } else {
            bar.addView(TextView(activity).apply { text = "  " })
        }
        bar.addView(TextView(activity).apply {
            this.text = title
            textSize = 18f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(titleColor)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        // 1dp bottom divider, like Framework7 navbar border.
        val divider = android.view.View(activity).apply {
            setBackgroundColor(android.graphics.Color.parseColor(if (dark) "#3A3A3A" else "#E4E4E4"))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(activity, 1),
            )
        }
        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = android.widget.FrameLayout.LayoutParams(
                android.widget.FrameLayout.LayoutParams.MATCH_PARENT,
                android.widget.FrameLayout.LayoutParams.MATCH_PARENT,
            )
        }
        child.layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f,
        )
        root.addView(bar)
        root.addView(divider)
        root.addView(child)
        parent.addView(root)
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
