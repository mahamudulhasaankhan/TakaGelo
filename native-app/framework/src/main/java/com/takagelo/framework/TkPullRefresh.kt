package com.takagelo.framework

import android.content.Context
import android.graphics.Color
import android.util.AttributeSet
import android.view.Gravity
import android.view.MotionEvent
import android.widget.FrameLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Pull-to-refresh (`ptr` on Framework7 pages) without AndroidX
 * SwipeRefreshLayout: wrap a ScrollView, pull down at the top, release past
 * the threshold to trigger [onRefresh]; call [setRefreshing] false when done.
 *
 * XML usage:
 * ```
 * <com.takagelo.framework.TkPullRefresh android:id="@+id/pullRefresh" ...>
 *     <ScrollView android:layout_width="match_parent" android:layout_height="match_parent">…</ScrollView>
 * </com.takagelo.framework.TkPullRefresh>
 * ```
 */
class TkPullRefresh @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : FrameLayout(context, attrs) {

    var onRefresh: (() -> Unit)? = null

    private val indicator: TextView
    private var startY = 0f
    private var pulling = false
    private var refreshing = false

    init {
        indicator = TextView(context).apply {
            text = "Pull to refresh"
            textSize = 13f
            setTextColor(Color.WHITE)
            background = context.getDrawable(R.drawable.button_primary)
            setPadding(Ui.dp(context, 16), Ui.dp(context, 8), Ui.dp(context, 16), Ui.dp(context, 8))
            gravity = Gravity.CENTER
            visibility = GONE
            layoutParams = LayoutParams(
                LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.CENTER_HORIZONTAL,
            ).apply { topMargin = Ui.dp(context, 8) }
        }
        addView(indicator)
    }

    private fun scrollChild(): ScrollView? =
        (0 until childCount).firstNotNullOfOrNull { i -> getChildAt(i) as? ScrollView }

    fun setRefreshing(value: Boolean) {
        refreshing = value
        val scroll = scrollChild() ?: return
        if (value) {
            indicator.text = "Refreshing…"
            indicator.visibility = VISIBLE
            scroll.translationY = Ui.dp(context, 52).toFloat()
        } else {
            indicator.visibility = GONE
            scroll.translationY = 0f
        }
    }

    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
        if (refreshing) return false
        val scroll = scrollChild() ?: return false
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startY = ev.y
                pulling = false
            }
            MotionEvent.ACTION_MOVE -> {
                if (scroll.scrollY <= 0 && ev.y - startY > Ui.dp(context, 12)) {
                    pulling = true
                    return true
                }
            }
        }
        return false
    }

    override fun onTouchEvent(ev: MotionEvent): Boolean {
        val scroll = scrollChild() ?: return false
        when (ev.actionMasked) {
            MotionEvent.ACTION_MOVE -> {
                val dy = (ev.y - startY).coerceAtLeast(0f)
                val threshold = Ui.dp(context, 90).toFloat()
                scroll.translationY = (dy * 0.5f).coerceAtMost(Ui.dp(context, 110).toFloat())
                if (dy > 0) {
                    indicator.visibility = VISIBLE
                    indicator.text = if (scroll.translationY >= threshold) "Release to refresh" else "Pull to refresh"
                }
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                val threshold = Ui.dp(context, 90).toFloat()
                if (pulling && scroll.translationY >= threshold) {
                    setRefreshing(true)
                    onRefresh?.invoke()
                } else {
                    scroll.translationY = 0f
                    indicator.visibility = GONE
                }
                pulling = false
                return true
            }
        }
        return false
    }
}
