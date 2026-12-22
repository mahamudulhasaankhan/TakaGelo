package com.takagelo.framework

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.view.View

/**
 * Skeleton loading placeholder (`skeleton-text` in the web app): pulsing
 * gray blocks while data loads. Purely visual.
 */
class TkSkeleton(context: Context) : View(context) {

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFE0E0E0.toInt() }
    private var animator: ValueAnimator? = null

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        animator = ValueAnimator.ofFloat(0.35f, 1f).apply {
            duration = 800
            repeatCount = ValueAnimator.INFINITE
            repeatMode = ValueAnimator.REVERSE
            addUpdateListener {
                paint.alpha = ((it.animatedValue as Float) * 255).toInt()
                invalidate()
            }
            start()
        }
    }

    override fun onDetachedFromWindow() {
        animator?.cancel()
        animator = null
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val density = resources.displayMetrics.density
        val radius = 6f * density
        val widths = listOf(0.55f, 0.85f, 0.4f)
        val blockHeight = 14f * density
        val gap = 10f * density
        widths.forEachIndexed { index, fraction ->
            val top = index * (blockHeight + gap)
            val rect = RectF(0f, top, width * fraction, top + blockHeight)
            canvas.drawRoundRect(rect, radius, radius, paint)
        }
    }
}
