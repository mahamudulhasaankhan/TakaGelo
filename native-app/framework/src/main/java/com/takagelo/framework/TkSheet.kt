package com.takagelo.framework

import android.app.Activity
import android.app.AlertDialog
import android.app.Dialog
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Bottom sheet (`f7-sheet` / actions): content slides from the bottom in a
 * rounded-top panel. Also a small confirm-dialog helper.
 */
object TkSheet {

    fun show(activity: Activity, content: View): Dialog {
        val dialog = Dialog(activity)
        dialog.setContentView(content)
        dialog.window?.apply {
            setGravity(Gravity.BOTTOM)
            setBackgroundDrawableResource(android.R.color.transparent)
            val params = attributes
            params.width = WindowManager.LayoutParams.MATCH_PARENT
            params.height = WindowManager.LayoutParams.WRAP_CONTENT
            attributes = params
        }
        dialog.show()
        return dialog
    }

    /** Sheet whose panel is a vertical list of tappable labels. */
    fun showMenu(activity: Activity, title: String?, items: List<String>, onSelect: (Int) -> Unit): Dialog {
        val panel = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            background = activity.getDrawable(R.drawable.sheet_bg)
            setPadding(0, Ui.dp(activity, 10), 0, Ui.dp(activity, 10))
        }
        if (title != null) {
            panel.addView(TextView(activity).apply {
                text = title
                textSize = 13f
                setTextColor(TkTheme.TEXT_SECONDARY)
                setPadding(Ui.dp(activity, 20), Ui.dp(activity, 8), Ui.dp(activity, 20), Ui.dp(activity, 4))
            })
        }
        items.forEachIndexed { index, label ->
            panel.addView(TextView(activity).apply {
                text = label
                textSize = 16f
                setPadding(Ui.dp(activity, 20), Ui.dp(activity, 14), Ui.dp(activity, 20), Ui.dp(activity, 14))
                isClickable = true
                isFocusable = true
            }.also { row ->
                row.setOnClickListener {
                    onSelect(index)
                }
            })
        }
        val dialog = show(activity, panel)
        items.indices.forEach { index ->
            (panel.getChildAt(index + if (title != null) 1 else 0)).setOnClickListener {
                dialog.dismiss()
                onSelect(index)
            }
        }
        return dialog
    }

    fun confirm(activity: Activity, title: String, message: String, onYes: () -> Unit) {
        AlertDialog.Builder(activity)
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton("Yes") { _, _ -> onYes() }
            .setNegativeButton("Cancel", null)
            .show()
    }
}
