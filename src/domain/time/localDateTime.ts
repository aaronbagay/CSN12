/**
 * Floating date/time primitives. No time zones, ever.
 *
 * Holds:
 *  - types LocalDate ('YYYY-MM-DD') and LocalDateTime ('YYYY-MM-DDTHH:mm')
 *  - parse/validate/format, compare, addDays, addMinutes, diffMinutes (wall-clock)
 *  - day-of-week for a LocalDate
 *  - how a nonexistent (spring-forward) or ambiguous (fall-back) wall time is *displayed*;
 *    stored values never change
 *
 * Spec: CALENDAR_ENGINE §2, §3; ARCHITECTURE AD-04; SRS NFR-10, FR-CAL-17
 * Tests: tests/unit/time.test.ts; TC-REC-14, TC-REC-19 rely on this staying zone-free
 * Rule: pure, no Date.now(); the device zone must never leak into the math.
 */

/** 'YYYY-MM-DD' — a calendar date with no time zone. */
export type LocalDate = string;

/** 'YYYY-MM-DDTHH:mm' — a wall-clock date-time with no offset and no 'Z'. */
export type LocalDateTime = string;
