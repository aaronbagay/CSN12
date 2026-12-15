/**
 * RecurrenceEngine: the wrapper around `rrule-temporal`. The wrapper is what gets tested, not the library.
 *
 * Holds:
 *  - interface RecurrenceEngine { occurrences(rule, start, range) -> { starts: LocalDateTime[]; truncated } }
 *  - rrule-temporal implementation using the UTC-CARRIER convention: floating times go in as
 *    DTSTART;TZID=UTC fields and come back as floating wall-clock; floating UNTIL converted to RFC 5545 UTC
 *  - range-bounded query: between(from - duration, to), then filter start < to && end > from
 *  - 10,000-instance cap -> truncated = true; raise the library iteration limit (spike used 200,000)
 *    and map its limit error to truncated = true instead of throwing
 *  - skip invalid dates (BYMONTHDAY=31 in short months, Feb 29) rather than shifting
 *  - computeSeriesUntil(master): last possible start from UNTIL/COUNT, null if unbounded
 *    (stored denormalized in events.series_until)
 *
 * Spec: CALENDAR_ENGINE §4.2-4.4; ARCHITECTURE AD-05; TDD §5.1 (seriesUntil)
 * Tests: TC-REC-01..21 under all four ENV-TZ zones (Toronto run is mandatory)
 * Swappable to `rrule` if the polyfill misbehaves in a WebView (IMPLEMENTATION_PLAN §7).
 */
