package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.os.Bundle
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.takagelo.framework.TkList
import com.takagelo.framework.TkSwitch
import com.takagelo.framework.TkTheme
import com.takagelo.framework.Ui

/**
 * Customize which Home overview widgets are shown and in what order.
 * Preferences stored in SharedPreferences ("ui_prefs"):
 *   - "home_widget_order": comma-separated widget IDs
 *   - "home_widget_<id>_enabled": Boolean
 */
class LayoutEditorActivity : Activity() {

    private lateinit var listContainer: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val root = Ui.screenRoot(this)
        Ui.installTopBar(this, "Overview Layout")

        root.addView(Ui.bodyText(this, "Toggle widgets on/off and use arrows to reorder them on Home."))
        listContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(listContainer)
        root.addView(Ui.button(this, "Reset to default") {
            val editor = Ui.prefs(this).edit()
            editor.putString(KEY_ORDER, DEFAULT_ORDER.joinToString(","))
            for ((id, _, defaultOn) in ALL_WIDGETS) {
                editor.putBoolean(enabledKey(id), defaultOn)
            }
            editor.apply()
            Toast.makeText(this, "Layout reset", Toast.LENGTH_SHORT).show()
            render()
        })
        render()
    }

    private fun render() {
        listContainer.removeAllViews()
        val prefs = Ui.prefs(this)
        val order = loadOrder(this)
        val labelOf = ALL_WIDGETS.associate { it.first to it.second }
        val defaultOf = ALL_WIDGETS.associate { it.first to it.third }

        val card = TkList.cardList(this)
        order.forEachIndexed { index, id ->
            val enabled = prefs.getBoolean(enabledKey(id), defaultOf[id] ?: true)
            val controls = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
            }
            controls.addView(TextView(this).apply {
                text = " ▲ "
                textSize = 18f
                setTextColor(TkTheme.textSecondary(this@LayoutEditorActivity))
                setOnClickListener {
                    if (index == 0) return@setOnClickListener
                    val next = order.toMutableList()
                    val tmp = next[index - 1]
                    next[index - 1] = next[index]
                    next[index] = tmp
                    prefs.edit().putString(KEY_ORDER, next.joinToString(",")).apply()
                    render()
                }
            })
            controls.addView(TextView(this).apply {
                text = " ▼ "
                textSize = 18f
                setTextColor(TkTheme.textSecondary(this@LayoutEditorActivity))
                setOnClickListener {
                    if (index >= order.size - 1) return@setOnClickListener
                    val next = order.toMutableList()
                    val tmp = next[index + 1]
                    next[index + 1] = next[index]
                    next[index] = tmp
                    prefs.edit().putString(KEY_ORDER, next.joinToString(",")).apply()
                    render()
                }
            })
            val sw = TkSwitch(this).apply {
                isChecked = enabled
                setOnCheckedChangeListener { _, checked ->
                    prefs.edit().putBoolean(enabledKey(id), checked).apply()
                }
            }
            card.addView(
                TkList.row(
                    context = this,
                    title = labelOf[id] ?: id,
                    media = sw,
                    after = controls,
                    chevron = false,
                )
            )
            if (index < order.size - 1) card.addView(TkList.divider(this))
        }
        listContainer.addView(card)
    }

    companion object {
        const val KEY_ORDER = "home_widget_order"

        const val W_MONTH_OVERVIEW = "month_overview"
        const val W_PERIOD_STATS = "period_stats"
        const val W_ASSET_SUMMARY = "asset_summary"
        const val W_ACCOUNT_BALANCES = "account_balances"
        const val W_RECENT_TX = "recent_transactions"
        const val W_CATEGORY_RANKING = "category_ranking"
        const val W_EXPENSE_PROGRESS = "expense_progress"
        const val W_UNRECONCILED = "unreconciled_counts"

        val ALL_WIDGETS = listOf(
            Triple(W_MONTH_OVERVIEW, "Monthly Expense Overview", true),
            Triple(W_PERIOD_STATS, "Period Income & Expense", true),
            Triple(W_ASSET_SUMMARY, "Asset Summary", true),
            Triple(W_ACCOUNT_BALANCES, "Account Balances", true),
            Triple(W_RECENT_TX, "Recent Transactions", true),
            Triple(W_CATEGORY_RANKING, "Top Expense Categories", true),
            Triple(W_EXPENSE_PROGRESS, "Monthly Expense vs Income", false),
            Triple(W_UNRECONCILED, "Unreconciled Accounts", false),
        )

        val DEFAULT_ORDER = ALL_WIDGETS.map { it.first }

        fun enabledKey(id: String): String = "home_widget_${id}_enabled"

        fun loadOrder(context: android.content.Context): List<String> {
            val saved = Ui.prefs(context).getString(KEY_ORDER, null)
            if (saved.isNullOrBlank()) return DEFAULT_ORDER
            val known = DEFAULT_ORDER.toSet()
            val parsed = saved.split(",").map { it.trim() }.filter { it in known }
            val missing = DEFAULT_ORDER.filter { it !in parsed }
            return parsed + missing
        }

        fun isEnabled(context: android.content.Context, id: String): Boolean {
            val defaultOn = ALL_WIDGETS.firstOrNull { it.first == id }?.third ?: true
            return Ui.prefs(context).getBoolean(enabledKey(id), defaultOn)
        }
    }
}
