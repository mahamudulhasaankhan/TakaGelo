package com.takagelo.nativeapp.ui.widget

import android.content.Context
import android.graphics.Color
import android.util.AttributeSet
import android.view.LayoutInflater
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import com.takagelo.framework.Ui
import com.takagelo.nativeapp.R

/**
 * কাস্টম অ্যামাউন্ট কীপ্যাড (ক্যালকুলেটর স্টাইল):
 * 0-9, ., +, -, ×, ÷, ←, C, Done
 *
 * কোয়리와 আউটপুটের জন্য কালব্যাক ব্যবহার করে।
 */
class AmountKeypad @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : LinearLayout(context, attrs, defStyleAttr) {

    private var currentText = ""
    private var onAmountChanged: ((String) -> Unit)? = null
    private var onDone: (() -> Unit)? = null

    init {
        orientation = LinearLayout.VERTICAL
        layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)
        LayoutInflater.from(context).inflate(R.layout.amount_keypad, this, true)
        setupButtons()
    }

    fun setOnAmountChangedListener(listener: (String) -> Unit) {
        onAmountChanged = listener
    }

    fun setOnDoneListener(listener: () -> Unit) {
        onDone = listener
    }

    fun setText(text: String) {
        currentText = text
        updateDisplay()
    }

    fun getText(): String = currentText

    private fun setupButtons() {
        val buttonIds = intArrayOf(
            R.id.btn_7, R.id.btn_8, R.id.btn_9, R.id.btn_div,
            R.id.btn_4, R.id.btn_5, R.id.btn_6, R.id.btn_mul,
            R.id.btn_1, R.id.btn_2, R.id.btn_3, R.id.btn_sub,
            R.id.btn_dot, R.id.btn_0, R.id.btn_back, R.id.btn_add,
        )

        for (id in buttonIds) {
            findViewById<Button>(id).setOnClickListener {
                val btnText = (it as Button).text.toString()
                when (btnText) {
                    "←" -> if (currentText.isNotEmpty()) currentText = currentText.dropLast(1)
                    "C" -> currentText = ""
                    else -> currentText += btnText
                }
                updateDisplay()
            }
        }

        findViewById<Button>(R.id.btn_done).setOnClickListener {
            onDone?.invoke()
        }
    }

    private fun updateDisplay() {
        val display = findViewById<Button>(R.id.btn_display)
        display.text = if (currentText.isEmpty()) "0" else currentText
        onAmountChanged?.invoke(currentText)
    }

    companion object {
        const val MAX_LENGTH = 15
    }
}