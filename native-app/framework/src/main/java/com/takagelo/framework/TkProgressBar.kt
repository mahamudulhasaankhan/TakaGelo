package com.takagelo.framework

import android.animation.ValueAnimator
import android.content.Context
import android.view.View
import android.widget.FrameLayout

/** Framework7-style progressbar (`f7-progressbar`): copper fill on gray track. */
class TkProgressBar(context: Context) : FrameLayout(context) {

    private val fill: View
    private var fraction: Float = 0f

    init {
        background = context.getDrawable(R.drawable.progress_track)
        fill = View(context).apply {
            background = context.getDrawable(R.drawable.progress_fill)
            layoutParams = FrameLayout.LayoutParams(0, LayoutParams.MATCH_PARENT)
        }
        addView(fill)
        layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, Ui.dp(context, 6))
    }

    /** [fraction] 0..1. Animates the fill width when [animate] is true. */
    fun setProgress(fraction: Float, animate: Boolean = true) {
        val target = fraction.coerceIn(0f, 1f)
        val from = this.fraction
        this.fraction = target
        if (!animate) {
            applyWidth(target)
            return
        }
        val animator = ValueAnimator.ofFloat(from, target).apply {
            duration = 450
            addUpdateListener { applyWidth(it.animatedValue as Float) }
        }
        animator.start()
    }

    override fun onSizeChanged(width: Int, height: Int, oldWidth: Int, oldHeight: Int) {
        super.onSizeChanged(width, height, oldWidth, oldHeight)
        applyWidth(fraction)
    }

    private fun applyWidth(value: Float) {
        if (width == 0) return
        fill.layoutParams = LayoutParams((width * value).toInt(), LayoutParams.MATCH_PARENT)
        fill.requestLayout()
    }
}
