package com.takagelo.framework

import android.graphics.Color

/**
 * TakaGelo design tokens (colors match the web app: primary #C67E48,
 * page background #F6F7F8, summary card #EDDDCD light / #7F5E4B dark).
 * Apps using the framework should read colors from here, not hard-code hex.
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
    val TEXT_SECONDARY: Int = Color.parseColor("#757575")
    val SUMMARY_BG_LIGHT: Int = Color.parseColor("#EDDDCD")
    val SUMMARY_BG_DARK: Int = Color.parseColor("#7F5E4B")
    val INCOME: Int = Color.parseColor("#2E7D32")
    val EXPENSE: Int = Color.parseColor("#C62828")
    val DANGER: Int = Color.parseColor("#C62828")

    /** Corner radius of cards (dp). */
    const val CARD_RADIUS_DP = 12
    /** Corner radius of pill buttons / segmented controls (dp). */
    const val PILL_RADIUS_DP = 24
    /** Minimum touch target (dp), Material/Android guideline. */
    const val MIN_TOUCH_DP = 48
}
