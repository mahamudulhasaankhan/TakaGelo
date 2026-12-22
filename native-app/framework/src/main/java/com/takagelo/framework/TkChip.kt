package com.takagelo.framework

import android.content.Context
import android.graphics.Color
import android.widget.TextView

/** Framework7-style chip (`f7-chip`): gray pill with a `#` media marker. */
object TkChip {

    fun create(context: Context, text: String): TextView = TextView(context).apply {
        this.text = "# $text"
        textSize = 12f
        setTextColor(Color.parseColor("#424242"))
        background = context.getDrawable(R.drawable.chip_bg)
        setPadding(Ui.dp(context, 10), Ui.dp(context, 4), Ui.dp(context, 10), Ui.dp(context, 4))
        layoutParams = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT,
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { marginEnd = Ui.dp(context, 6) }
    }
}
