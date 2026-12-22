package com.takagelo.framework

import android.content.Context
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Framework7-style list components (`f7-list strong inset dividers` +
 * `f7-list-item`): a white rounded card holding rows with optional media
 * (avatar/icon) on the left, title/subtitle/footer in the middle, custom
 * "after" content (amounts) and a chevron on the right.
 */
object TkList {

    /** White rounded card container that holds rows. */
    fun cardList(context: Context): LinearLayout = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        background = context.getDrawable(R.drawable.card_bg)
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = Ui.dp(context, 12) }
    }

    /** Section/block title above a card (Framework7 `block-title`). */
    fun blockTitle(context: Context, text: String): TextView = TextView(context).apply {
        this.text = text.uppercase()
        textSize = 12.5f
        setTypeface(typeface, Typeface.BOLD)
        setTextColor(TkTheme.textSecondary(context))
        setPadding(0, Ui.dp(context, 18), 0, Ui.dp(context, 6))
    }

    /** 1dp divider between rows. */
    fun divider(context: Context): View = View(context).apply {
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, 1,
        )
        setBackgroundColor(TkTheme.divider(context))
    }

    /**
     * One list row. [media] optional left view (avatar/icon), [subtitle] and
     * [footer] optional small lines, [after] optional right-aligned view
     * (amounts etc.), [chevron] shows the › affordance of linked rows.
     */
    fun row(
        context: Context,
        title: String,
        subtitle: String? = null,
        footer: String? = null,
        media: View? = null,
        after: View? = null,
        chevron: Boolean = true,
        onClick: (() -> Unit)? = null,
    ): LinearLayout {
        val rowLayout = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(
                Ui.dp(context, 16), Ui.dp(context, 12),
                Ui.dp(context, 12), Ui.dp(context, 12),
            )
            if (onClick != null) {
                isClickable = true
                isFocusable = true
                setOnClickListener { onClick() }

            }
        }
        media?.let { rowLayout.addView(it) }

        val middle = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            setPadding(Ui.dp(context, if (media != null) 12 else 0), 0, Ui.dp(context, 8), 0)
        }
        middle.addView(TextView(context).apply {
            text = title
            textSize = 16f
            setTextColor(TkTheme.textPrimary(context))
        })
        if (!subtitle.isNullOrEmpty()) {
            middle.addView(TextView(context).apply {
                text = subtitle
                textSize = 13f
                setTextColor(TkTheme.textSecondary(context))
            })
        }
        if (!footer.isNullOrEmpty()) {
            middle.addView(TextView(context).apply {
                text = footer
                textSize = 12f
                setTextColor(TkTheme.textTertiary(context))
            })
        }
        rowLayout.addView(middle)

        after?.let { rowLayout.addView(it) }
        if (chevron) {
            rowLayout.addView(TextView(context).apply {
                text = "›"
                textSize = 22f
                setTextColor(TkTheme.chevron(context))
                setPadding(Ui.dp(context, 6), 0, 0, 0)
            })
        }
        return rowLayout
    }

    /** Circular initial avatar used as row media (category/account leading letter). */
    fun avatar(context: Context, letter: String, sizeDp: Int = 40): TextView = TextView(context).apply {
        text = letter.take(1).uppercase()
        textSize = (sizeDp * 0.42f)
        setTypeface(typeface, Typeface.BOLD)
        setTextColor(TkTheme.PRIMARY)
        setBackgroundResource(R.drawable.avatar_bg)
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(Ui.dp(context, sizeDp), Ui.dp(context, sizeDp))
    }

    /** Category icon based on category name (falls back to letter avatar). */
    fun categoryIcon(context: Context, categoryName: String, sizeDp: Int = 40): View {
        val iconRes = when (categoryName.lowercase()) {
            "food", "khaba", "bazar" -> R.drawable.ic_category_food
            "transport", "cng", "bus", "rickshaw" -> R.drawable.ic_category_transport
            "income", "salary", "beton" -> R.drawable.ic_category_income
            "shopping", "kina" -> R.drawable.ic_category_shopping
            "health", "doctor", "oshudh" -> R.drawable.ic_category_health
            "utilities", "bill", "recharge" -> R.drawable.ic_category_utilities
            "rent", "basha" -> R.drawable.ic_category_rent
            "education", "boi", "tuition" -> R.drawable.ic_category_education
            else -> R.drawable.ic_category_other
        }
        return ImageView(context).apply {
            setImageResource(iconRes)
            setColorFilter(TkTheme.PRIMARY)
            layoutParams = LinearLayout.LayoutParams(Ui.dp(context, sizeDp), Ui.dp(context, sizeDp))
            scaleType = ImageView.ScaleType.CENTER_INSIDE
        }
    }
}
