package com.takagelo.framework

import android.content.Context
import android.graphics.Color
import android.text.InputType
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Framework7-style labeled input: small gray uppercase header, input box,
 * and a hidden error line.
 *
 * Usage:
 * ```
 * val amount = LabeledInput(this, "Amount", "0.00", InputType.TYPE_CLASS_NUMBER)
 * root.addView(amount)
 * amount.setError("Enter a valid amount")   // or amount.setError(null)
 * val value = amount.text()
 * ```
 */
class LabeledInput(
    context: Context,
    label: String,
    hint: String = "",
    inputType: Int = InputType.TYPE_CLASS_TEXT,
) : LinearLayout(context) {

    private val editText: EditText
    private val errorView: TextView

    init {
        orientation = VERTICAL
        val header = TextView(context).apply {
            text = label.uppercase()
            textSize = 12.5f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(Color.parseColor("#757575"))
            setPadding(0, Ui.dp(context, 14), 0, Ui.dp(context, 4))
        }
        addView(header)
        editText = EditText(context).apply {
            this.hint = hint
            this.inputType = inputType
            background = context.getDrawable(R.drawable.input_bg)
            setPadding(Ui.dp(context, 12), Ui.dp(context, 10), Ui.dp(context, 12), Ui.dp(context, 10))
            layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)
        }
        addView(editText)
        errorView = TextView(context).apply {
            textSize = 13f
            setTextColor(Color.parseColor("#C62828"))
            setPadding(0, Ui.dp(context, 4), 0, 0)
            visibility = GONE
        }
        addView(errorView)
    }

    fun text(): String = editText.text.toString()

    fun setText(value: String) {
        editText.setText(value)
    }

    fun setError(message: String?) {
        if (message.isNullOrEmpty()) {
            errorView.visibility = GONE
        } else {
            errorView.text = message
            errorView.visibility = VISIBLE
        }
    }

    /** The wrapped EditText, for advanced uses (text watchers, selection, ...). */
    fun editText(): EditText = editText
}
