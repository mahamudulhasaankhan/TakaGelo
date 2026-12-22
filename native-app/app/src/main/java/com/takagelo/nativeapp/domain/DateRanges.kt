package com.takagelo.nativeapp.domain

import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId

/** Date-range helpers using java.time (framework, built in from API 26). */
object DateRanges {

    /** [start of this month, start of next month) in epoch millis. */
    fun thisMonth(now: Long, zone: ZoneId = ZoneId.systemDefault()): Pair<Long, Long> {
        val ym = YearMonth.from(Instant.ofEpochMilli(now).atZone(zone))
        val start = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val end = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        return start to end
    }
}
