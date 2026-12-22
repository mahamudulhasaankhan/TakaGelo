package com.takagelo.nativeapp.ui.charts

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View
import com.takagelo.nativeapp.domain.MonthPoint
import com.takagelo.nativeapp.domain.StatSlice

/** Shared palette for all hand-written charts. */
object ChartColors {
    val PALETTE = listOf(
        Color.parseColor("#C67E48"), Color.parseColor("#4CAF50"), Color.parseColor("#2196F3"),
        Color.parseColor("#E91E63"), Color.parseColor("#FF9800"), Color.parseColor("#9C27B0"),
        Color.parseColor("#009688"), Color.parseColor("#795548"), Color.parseColor("#607D8B"),
        Color.parseColor("#F44336"),
    )
    val INCOME = Color.parseColor("#2E7D32")
    val EXPENSE = Color.parseColor("#C62828")
    val GRID = Color.parseColor("#BDBDBD")
    val TEXT = Color.DKGRAY
}

/** Horizontal bar chart: category label on the left, bar, value on the right. */
class HorizontalBarChartView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null,
) : View(context, attrs) {

    var slices: List<StatSlice> = emptyList()
        set(value) { field = value; invalidate() }

    /** Formats a minor-unit amount for labels; supplied by the activity. */
    var formatAmount: (Long) -> String = { it.toString() }

    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ChartColors.TEXT }
    private val barPaint = Paint(Paint.ANTI_ALIAS_FLAG)

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val data = slices.take(10)
        if (data.isEmpty()) {
            textPaint.textSize = 14f * resources.displayMetrics.density
            canvas.drawText("No data for this period", 8f, 24f * resources.displayMetrics.density, textPaint)
            return
        }
        val density = resources.displayMetrics.density
        textPaint.textSize = 13f * density
        val labelWidth = width * 0.30f
        val valueWidth = width * 0.28f
        val chartWidth = width - labelWidth - valueWidth
        val maxAbs = data.maxOf { kotlin.math.abs(it.amountMinor) }.coerceAtLeast(1L).toDouble()
        val rowHeight = height.toFloat() / data.size.coerceAtLeast(1)
        data.forEachIndexed { index, slice ->
            val top = index * rowHeight
            val centerY = top + rowHeight / 2f
            val label = if (slice.label.length > 18) slice.label.take(17) + "…" else slice.label
            canvas.drawText(label, 0f, centerY + textPaint.textSize / 3f, textPaint)
            val fraction = kotlin.math.abs(slice.amountMinor).toDouble() / maxAbs
            barPaint.color = if (slice.amountMinor < 0) ChartColors.EXPENSE else ChartColors.INCOME
            val barHeight = (rowHeight * 0.55f).coerceAtMost(28f * density)
            val rect = RectF(
                labelWidth,
                centerY - barHeight / 2f,
                labelWidth + (chartWidth * fraction).toFloat(),
                centerY + barHeight / 2f,
            )
            canvas.drawRoundRect(rect, 4f * density, 4f * density, barPaint)
            canvas.drawText(formatAmount(slice.amountMinor), labelWidth + chartWidth + 6f * density, centerY + textPaint.textSize / 3f, textPaint)
        }
    }
}

/** Donut-style pie chart with a total in the middle. */
class PieChartView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null,
) : View(context, attrs) {

    var slices: List<StatSlice> = emptyList()
        set(value) { field = value; invalidate() }

    var formatAmount: (Long) -> String = { it.toString() }

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ChartColors.TEXT; textAlign = Paint.Align.CENTER }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val density = resources.displayMetrics.density
        textPaint.textSize = 13f * density
        val positives = slices.filter { it.amountMinor > 0 }
        val negatives = slices.filter { it.amountMinor < 0 }
        val data = (positives + negatives.map { it.copy(amountMinor = -it.amountMinor) }).take(10)
        val total = data.sumOf { it.amountMinor }
        if (data.isEmpty() || total <= 0L) {
            canvas.drawText("No data for this period", width / 2f, height / 2f, textPaint)
            return
        }
        val size = minOf(width, height).toFloat() * 0.92f
        val left = (width - size) / 2f
        val top = (height - size) / 2f
        val rect = RectF(left, top, left + size, top + size)
        var startAngle = -90f
        data.forEachIndexed { index, slice ->
            val sweep = 360f * slice.amountMinor.toFloat() / total.toFloat()
            paint.color = ChartColors.PALETTE[index % ChartColors.PALETTE.size]
            canvas.drawArc(rect, startAngle, sweep, true, paint)
            startAngle += sweep
        }
        // Center hole (donut) + total label.
        paint.color = Color.WHITE
        val hole = size * 0.28f
        canvas.drawCircle(width / 2f, height / 2f, hole, paint)
        textPaint.textSize = 15f * density
        textPaint.typeface = android.graphics.Typeface.DEFAULT_BOLD
        canvas.drawText(formatAmount(total), width / 2f, height / 2f + textPaint.textSize / 3f, textPaint)
    }
}

/** Monthly income (green) vs expense (red) line chart. */
class TrendLineChartView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null,
) : View(context, attrs) {

    var points: List<MonthPoint> = emptyList()
        set(value) { field = value; invalidate() }

    private val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = 3f; style = Paint.Style.STROKE }
    private val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ChartColors.GRID; strokeWidth = 1f }
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ChartColors.TEXT; textAlign = Paint.Align.CENTER }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val density = resources.displayMetrics.density
        textPaint.textSize = 11f * density
        if (points.isEmpty()) {
            canvas.drawText("No data for this period", width / 2f, height / 2f, textPaint)
            return
        }
        val padLeft = 8f * density
        val padRight = 8f * density
        val padTop = 16f * density
        val padBottom = 26f * density
        val chartW = width - padLeft - padRight
        val chartH = height - padTop - padBottom
        val baseline = padTop + chartH

        // Zero line + gridlines at 25/50/75%.
        for (fraction in listOf(0f, 0.25f, 0.5f, 0.75f, 1f)) {
            val y = baseline - chartH * fraction
            canvas.drawLine(padLeft, y, padLeft + chartW, y, gridPaint)
        }

        val maxValue = points.maxOf { maxOf(it.incomeMinor, it.expenseMinor) }.coerceAtLeast(1L).toDouble()
        fun x(index: Int): Float =
            if (points.size == 1) padLeft + chartW / 2f
            else padLeft + chartW * index / (points.size - 1)
        fun y(value: Long): Float = baseline - chartH * (value.toDouble() / maxValue).toFloat()

        fun drawSeries(values: List<Long>, color: Int) {
            linePaint.color = color
            canvas.drawCircle(x(0), y(values[0]), 4f * density, Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color })
            for (i in 1 until values.size) {
                canvas.drawLine(x(i - 1), y(values[i - 1]), x(i), y(values[i]), linePaint)
                canvas.drawCircle(x(i), y(values[i]), 4f * density, Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color })
            }
        }
        drawSeries(points.map { it.incomeMinor }, ChartColors.INCOME)
        drawSeries(points.map { it.expenseMinor }, ChartColors.EXPENSE)

        // Month labels (short: Jan, Feb… first letter + month number if crowded).
        points.forEachIndexed { index, point ->
            if (points.size <= 12 || index % 2 == 0) {
                canvas.drawText(point.yearMonth.month.name.take(3), x(index), baseline + 16f * density, textPaint)
            }
        }
        textPaint.textAlign = Paint.Align.LEFT
        textPaint.color = ChartColors.INCOME
        canvas.drawText("— Income", padLeft, padTop - 4f * density, textPaint)
        textPaint.color = ChartColors.EXPENSE
        canvas.drawText("— Expense", padLeft + 90f * density, padTop - 4f * density, textPaint)
    }
}
