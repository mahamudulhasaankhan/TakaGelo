package com.takagelo.nativeapp.domain

import com.takagelo.nativeapp.domain.model.ScheduleFreq
import java.time.Instant
import java.time.ZoneId

/** Computes the next occurrence of a schedule after [from] epoch millis. */
object ScheduleCalculator {

    fun nextAfter(frequencyType: Int, from: Long, zone: ZoneId = ZoneId.systemDefault()): Long {
        val dateTime = Instant.ofEpochMilli(from).atZone(zone)
        val next = when (frequencyType) {
            ScheduleFreq.DAILY -> dateTime.plusDays(1)
            ScheduleFreq.WEEKLY -> dateTime.plusWeeks(1)
            ScheduleFreq.MONTHLY -> dateTime.plusMonths(1)
            ScheduleFreq.YEARLY -> dateTime.plusYears(1)
            else -> dateTime.plusMonths(1)
        }
        return next.toInstant().toEpochMilli()
    }

    /** All occurrences in (startExclusive, endInclusive], capped at [limit]. */
    fun occurrencesBetween(
        frequencyType: Int,
        startExclusive: Long,
        endInclusive: Long,
        limit: Int = 100,
    ): List<Long> {
        val result = mutableListOf<Long>()
        var cursor = startExclusive
        while (result.size < limit) {
            val next = nextAfter(frequencyType, cursor)
            if (next > endInclusive) break
            result += next
            cursor = next
        }
        return result
    }
}
