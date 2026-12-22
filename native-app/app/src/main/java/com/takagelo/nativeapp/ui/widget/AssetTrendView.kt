package com.takagelo.nativeapp.ui.widget

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.util.AttributeSet
import android.view.View
import com.takagelo.framework.TkTheme
import kotlin.math.max

/**
 * কাস্টম অ্যাসেট ট্রેন্ড چار্ট (লাইন গ্রাফ) — শুধুমাত্র Android Framework Canvas API।
 * কোনো তৃতীয় পক্ষের লাইব্রেরি নেই।
 *
 * ডেটা: দৈনিক ক্লোজিং ব্যালেন্সের তালিকা।
 * Y-অক্ষ: সর্বনিম্ন থেকে সর্বোচ্চ ব্যালেন্স (অটো-স্কেল)।
 * X-অক্ষ: দিনের ইনডেক্স (একগুচ্ছ ডাটা পয়েন্ট)।
 */
class AssetTrendView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : View(context, attrs, defStyleAttr) {

    private val paintLine = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = TkTheme.PRIMARY
        strokeWidth = 3f
        style = Paint.Style.STROKE
    }

    private val paintFill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = TkTheme.PRIMARY
        alpha = 60
        style = Paint.Style.FILL
    }

    private val paintAxis = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = TkTheme.textSecondary(context)
        strokeWidth = 1f
        style = Paint.Style.STROKE
        textSize = 12f
    }

    private val dataPoints = mutableListOf<Float>() // ব্যালেন্স (যেকোনো মুদ্রা)
    private var minValue: Float = 0f
    private var maxValue: Float = 1f

    /** ডেটা সেট করুন এবং রি-ড্র ав� করুন। */
    fun setData(values: List<Float>) {
        dataPoints.clear()
        dataPoints.addAll(values)
        if (dataPoints.isEmpty()) {
            minValue = 0f
            maxValue = 1f
        } else {
            minValue = dataPoints.minOrNull() ?: 0f
            maxValue = dataPoints.maxOrNull() ?: 1f
            if (maxValue == minValue) maxValue = minValue + 1f
        }
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val width = measuredWidth.toFloat()
        val height = measuredHeight.toFloat()
        if (dataPoints.isEmpty() || width < 2 || height < 2) return

        val padding = 20f
        val plotWidth = width - padding * 2
        val plotHeight = height - padding * 2

        val path = Path()
        for (i in dataPoints.indices) {
            val x = padding + (i.toFloat() / max(1, dataPoints.size - 1)) * plotWidth
            val y = padding + plotHeight - ((dataPoints[i] - minValue) / (maxValue - minValue)) * plotHeight
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }

        // ফিল (পATH তলদেশ পর্যন্ত)
        val fillPath = Path(path)
        fillPath.lineTo(width - padding, height - padding)
        fillPath.lineTo(padding, height - padding)
        fillPath.close()
        canvas.drawPath(fillPath, paintFill)

        // লাইন
        canvas.drawPath(path, paintLine)

        // অক্ষ
        canvas.drawLine(padding, height - padding, width - padding, height - padding, paintAxis)
        canvas.drawLine(padding, padding, padding, height - padding, paintAxis)

        // লেবেল
        canvas.drawText(maxValue.toInt().toString(), padding - 30, padding + 5, paintAxis)
        canvas.drawText(minValue.toInt().toString(), padding - 30, height - padding + 5, paintAxis)
        canvas.drawText(dataPoints.size.toString(), width - padding - 20, height - padding + 20, paintAxis)
    }
}