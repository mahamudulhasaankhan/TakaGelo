package com.takagelo.framework

import android.content.Context
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup

/**
 * Pill segmented control (web app: Framework7 `segmented`): N options in a
 * row, selected one filled copper with white text.
 *
 * Usage:
 * ```
 * val segmented = SegmentedControl(context, listOf("Bars", "Pie", "Trend")) { index -> refresh() }
 * container.addView(segmented)
 * val current = segmented.selectedIndex
 * ```
 */
class SegmentedControl(
    context: Context,
    options: List<String>,
    initialIndex: Int = 0,
    private val onSelect: (Int) -> Unit = {},
) : RadioGroup(context) {

    private val optionIds: List<Int>

    var selectedIndex: Int = initialIndex
        private set

    init {
        orientation = LinearLayout.HORIZONTAL
        val textColors = resources.getColorStateList(R.color.segmented_text, context.theme)
        optionIds = options.mapIndexed { index, label ->
            val id = View.generateViewId()
            val button = RadioButton(context).apply {
                this.id = id
                text = label
                buttonDrawable = null
                background = context.getDrawable(R.drawable.segmented_radio)
                setTextColor(textColors)
                textSize = 14f
                gravity = Gravity.CENTER
                setPadding(
                    Ui.dp(context, 8), Ui.dp(context, 10),
                    Ui.dp(context, 8), Ui.dp(context, 10),
                )
                layoutParams = LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f).apply {
                    if (index > 0) marginStart = Ui.dp(context, 4)
                }
            }
            addView(button)
            id
        }
        setOnCheckedChangeListener { _, checkedId ->
            val index = optionIds.indexOf(checkedId)
            if (index >= 0 && index != selectedIndex) {
                selectedIndex = index
                onSelect(index)
            }
        }
        if (optionIds.isNotEmpty()) {
            check(optionIds[initialIndex.coerceIn(options.indices)])
            // check() fires the listener; keep state consistent without double callback.
            selectedIndex = initialIndex.coerceIn(options.indices)
        }
        layoutParams = LayoutParams(
            LayoutParams.MATCH_PARENT,
            LayoutParams.WRAP_CONTENT,
        )
    }

    /** Programmatically selects an option (fires [onSelect] via the group listener). */
    fun select(index: Int) {
        if (index in optionIds.indices) check(optionIds[index])
    }
}
