package com.takagelo.nativeapp.domain

import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId

/** Date-range helpers using java.time (framework, built in from API 26). */
object DateRanges {

    /** [start of today, start of tomorrow) in epoch millis. */
    fun today(now: Long, zone: ZoneId = ZoneId.systemDefault()): Pair<Long, Long> {
        val date = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val start = date.atStartOfDay(zone).toInstant().toEpochMilli()
        val end = date.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
        return start to end
    }

    /** [Monday of this week, next Monday) in epoch millis. */
    fun thisWeek(now: Long, zone: ZoneId = ZoneId.systemDefault()): Pair<Long, Long> {
        val date = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val monday = date.minusDays((date.dayOfWeek.value - 1).toLong())
        val start = monday.atStartOfDay(zone).toInstant().toEpochMilli()
        val end = monday.plusWeeks(1).atStartOfDay(zone).toInstant().toEpochMilli()
        return start to end
    }

    /** [Jan 1 of this year, Jan 1 of next year) in epoch millis. */
    fun thisYear(now: Long, zone: ZoneId = ZoneId.systemDefault()): Pair<Long, Long> {
        val date = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val start = date.withDayOfYear(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val end = date.withDayOfYear(1).plusYears(1).atStartOfDay(zone).toInstant().toEpochMilli()
        return start to end
    }

    /** [start of this month, start of next month) in epoch millis. */
    fun thisMonth(now: Long, zone: ZoneId = ZoneId.systemDefault()): Pair<Long, Long> {
        val ym = YearMonth.from(Instant.ofEpochMilli(now).atZone(zone))
        val start = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val end = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        return start to end
    }
}
