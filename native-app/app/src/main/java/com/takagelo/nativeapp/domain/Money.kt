package com.takagelo.nativeapp.domain

/**
 * Money helpers. Amounts are integer minor units (poisha) everywhere in the
 * app; this object is the only place that converts to/from display text.
 * Parsing is done with string math, never floating point.
 */
object Money {

    /** Masked amount for the hide-amounts setting. */
    fun masked(currency: String = "BDT"): String = "$currency ••••••"

    /** "BDT 1,250.50" — negative amounts get a leading '-'. */
    fun format(minor: Long, currency: String = "BDT"): String {
        val sign = if (minor < 0) "-" else ""
        val abs = kotlin.math.abs(minor)
        val whole = groupThousands(abs / 100)
        val fraction = (abs % 100).toString().padStart(2, '0')
        return "$sign$currency $whole.$fraction"
    }

    /**
     * Parses user input like "1250", "1,250.50", "2.5" into minor units.
     * Returns null for empty/invalid input or more than 2 fraction digits.
     */
    fun parse(text: String): Long? {
        val cleaned = text.trim().replace(",", "")
        if (cleaned.isEmpty()) return null
        var negative = false
        var body = cleaned
        if (body.startsWith("-")) {
            negative = true
            body = body.substring(1)
        } else if (body.startsWith("+")) {
            body = body.substring(1)
        }
        if (body.isEmpty() || body.count { it == '.' } > 1) return null
        val parts = body.split(".")
        val wholePart = parts[0]
        val fractionPart = if (parts.size == 2) parts[1] else ""
        if ((wholePart.isEmpty() && fractionPart.isEmpty()) ||
            wholePart.any { !it.isDigit() } ||
            fractionPart.any { !it.isDigit() } ||
            fractionPart.length > 2
        ) return null
        val whole = if (wholePart.isEmpty()) 0L else wholePart.toLongOrNull() ?: return null
        val fraction = fractionPart.padEnd(2, '0').let { if (it.isEmpty()) 0L else it.toLong() }
        val minor = whole * 100 + fraction
        return if (negative) -minor else minor
    }

    private fun groupThousands(value: Long): String {
        val digits = value.toString()
        val out = StringBuilder()
        var count = 0
        for (i in digits.length - 1 downTo 0) {
            out.append(digits[i])
            count++
            if (count == 3 && i > 0) {
                out.append(',')
                count = 0
            }
        }
        return out.reverse().toString()
    }
}
