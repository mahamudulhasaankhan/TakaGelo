package com.takagelo.framework

import android.app.Activity
import android.graphics.Rect
import android.graphics.drawable.ColorDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.PopupWindow
import android.widget.TextView

/**
 * Anchored popover menu (`f7-popover`): used by the web app's center tab
 * button — tap "+" to add, long-press for the action menu.
 */
object TkPopover {

    fun showMenu(
        activity: Activity,
        anchor: View,
        items: List<Pair<String, () -> Unit>>,
    ) {
        val panel = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            background = activity.getDrawable(R.drawable.card_bg)
            setPadding(Ui.dp(activity, 6), Ui.dp(activity, 6), Ui.dp(activity, 6), Ui.dp(activity, 6))
        }
        val popup = PopupWindow(
            panel,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            true,
        ).apply {
            setBackgroundDrawable(ColorDrawable(android.graphics.Color.TRANSPARENT))
            elevation = Ui.dp(activity, 8).toFloat()
        }
        for ((label, action) in items) {
            panel.addView(TextView(activity).apply {
                text = label
                textSize = 15f
                setPadding(Ui.dp(activity, 16), Ui.dp(activity, 12), Ui.dp(activity, 16), Ui.dp(activity, 12))
                isClickable = true
                isFocusable = true
                setOnClickListener {
                    popup.dismiss()
                    action()
                }
            })
        }

        val location = IntArray(2)
        anchor.getLocationOnScreen(location)
        panel.measure(
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
        )
        val popupWidth = panel.measuredWidth.coerceAtLeast(Ui.dp(activity, 180))
        val popupHeight = panel.measuredHeight
        val anchorRect = Rect()
        anchor.getGlobalVisibleRect(anchorRect)
        // Pop above the anchor.
        val x = (location[0] + anchor.width - popupWidth).coerceAtLeast(Ui.dp(activity, 8))
        val y = (location[1] - popupHeight - Ui.dp(activity, 8)).coerceAtLeast(Ui.dp(activity, 8))
        popup.showAtLocation(anchor, Gravity.TOP or Gravity.START, x, y)
    }
}
