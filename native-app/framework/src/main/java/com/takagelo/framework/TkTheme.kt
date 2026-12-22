package com.takagelo.framework

import android.content.Context
import android.graphics.Color

/**
 * TakaGelo design tokens (colors match the web app: primary #C67E48,
 * page background #F6F7F8, summary card #EDDDCD light / #7F5E4B dark).
 * Apps using the framework should read colors from here, not hard-code hex.
 *
 * Dark-aware getters take [context] to resolve light/dark at runtime.
 */
object TkTheme {
    val PRIMARY: Int = Color.parseColor("#C67E48")
    val PRIMARY_PRESSED: Int = Color.parseColor("#A96532")
    val PAGE_BG_LIGHT: Int = Color.parseColor("#F6F7F8")
    val PAGE_BG_DARK: Int = Color.parseColor("#121212")
    val CARD_LIGHT: Int = Color.WHITE
    val CARD_DARK: Int = Color.parseColor("#1E1E1E")
    val DIVIDER_LIGHT: Int = Color.parseColor("#E4E4E4")
    val DIVIDER_DARK: Int = Color.parseColor("#3A3A3A")
    val TEXT_PRIMARY_LIGHT: Int = Color.parseColor("#212121")
    val TEXT_PRIMARY_DARK: Int = Color.WHITE
    val TEXT_SECONDARY_LIGHT: Int = Color.parseColor("#757575")
    val TEXT_SECONDARY_DARK: Int = Color.parseColor("#BDBDBD")
    val TEXT_TERTIARY_LIGHT: Int = Color.parseColor("#616161")
    val TEXT_TERTIARY_DARK: Int = Color.parseColor("#9E9E9E")
    val CHEVRON_LIGHT: Int = Color.parseColor("#BDBDBD")
    val CHEVRON_DARK: Int = Color.parseColor("#616161")
    val SUMMARY_BG_LIGHT: Int = Color.parseColor("#EDDDCD")
    val SUMMARY_BG_DARK: Int = Color.parseColor("#7F5E4B")
    /** Web app defaults: income teal #009688, expense red #D43F3F. */
    val INCOME: Int = Color.parseColor("#009688")
    val EXPENSE: Int = Color.parseColor("#D43F3F")
    val DANGER: Int = Color.parseColor("#D43F3F")

    /** Corner radius of cards (dp). */
    const val CARD_RADIUS_DP = 12
    /** Corner radius of pill buttons / segmented controls (dp). */
    const val PILL_RADIUS_DP = 24
    /** Minimum touch target (dp), Material/Android guideline. */
    const val MIN_TOUCH_DP = 48

    /** Dark-aware page background. */
    fun pageBg(context: Context): Int = if (Ui.isDark(context)) PAGE_BG_DARK else PAGE_BG_LIGHT

    /** Dark-aware card background. */
    fun cardBg(context: Context): Int = if (Ui.isDark(context)) CARD_DARK else CARD_LIGHT

    /** Dark-aware divider color. */
    fun divider(context: Context): Int = if (Ui.isDark(context)) DIVIDER_DARK else DIVIDER_LIGHT

    /** Dark-aware primary text color. */
    fun textPrimary(context: Context): Int = if (Ui.isDark(context)) TEXT_PRIMARY_DARK else TEXT_PRIMARY_LIGHT

    /** Dark-aware secondary text color. */
    fun textSecondary(context: Context): Int = if (Ui.isDark(context)) TEXT_SECONDARY_DARK else TEXT_SECONDARY_LIGHT

    /** Dark-aware tertiary text color. */
    fun textTertiary(context: Context): Int = if (Ui.isDark(context)) TEXT_TERTIARY_DARK else TEXT_TERTIARY_LIGHT

    /** Dark-aware chevron color. */
    fun chevron(context: Context): Int = if (Ui.isDark(context)) CHEVRON_DARK else CHEVRON_LIGHT

    /** Dark-aware selected row background. */
    val SELECTED_ROW_LIGHT: Int = Color.parseColor("#E3F2FD")
    val SELECTED_ROW_DARK: Int = Color.parseColor("#2A2A2A")

    fun selectedRowBg(context: Context): Int = if (Ui.isDark(context)) SELECTED_ROW_DARK else SELECTED_ROW_LIGHT
}
