package com.takagelo.framework

import android.content.Context
import android.text.Editable
import android.text.TextWatcher
import android.util.AttributeSet
import android.view.Gravity
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Framework7-style searchbar: rounded input with a clear (×) button that
 * appears while there is text. Works from XML or code.
 */
class TkSearchBar @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : LinearLayout(context, attrs) {

    private val editText: EditText
    private val clearButton: TextView
    private var onQueryChanged: ((String) -> Unit)? = null

    var query: String
        get() = editText.text.toString()
        set(value) { editText.setText(value) }

    init {
        orientation = HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        val hint = attrs?.let {
            context.obtainStyledAttributes(it, intArrayOf(android.R.attr.hint))
                .getString(0) ?: "Search"
        } ?: "Search"

        val icon = TextView(context).apply {
            text = "⌕"
            textSize = 20f
            setTextColor(TkTheme.textSecondary(context))
            setPadding(Ui.dp(context, 10), 0, Ui.dp(context, 4), 0)
        }
        addView(icon)

        editText = EditText(context).apply {
            this.hint = hint
            setSingleLine(true)
            background = null
            layoutParams = LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f)
            addTextChangedListener(object : TextWatcher {
                override fun afterTextChanged(s: Editable?) {
                    val value = s?.toString() ?: ""
                    clearButton.visibility = if (value.isEmpty()) GONE else VISIBLE
                    onQueryChanged?.invoke(value)
                }
                override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
                override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            })
        }
        addView(editText)

        clearButton = TextView(context).apply {
            text = "✕"
            textSize = 16f
            setTextColor(TkTheme.PRIMARY)
            setPadding(Ui.dp(context, 10), Ui.dp(context, 8), Ui.dp(context, 12), Ui.dp(context, 8))
            visibility = GONE
            isClickable = true
            isFocusable = true
            setOnClickListener { editText.setText("") }
        }
        addView(clearButton)

        background = context.getDrawable(R.drawable.input_bg)
    }

    fun setOnQueryChangedListener(listener: (String) -> Unit) {
        onQueryChanged = listener
    }
}
