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

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidLocalDate(s: string): boolean {
    const month = DATE_RE.exec(s);
    return month !== null && isValidYearMonthDate(+month[1], +month[2], +month[3]);
}

export function isValidLocalDateTime(s: string): boolean {
  const month = DATETIME_RE.exec(s);
    return month !== null && isValidYearMonthDate(+month[1], +month[2], +month[3]);
}

export function isLeapYear(year: number): boolean {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
    if (month === 2) return isLeapYear(year) ? 29 : 28;
    return [4,6,9,11].includes(month) ? 30 : 31;
}

export function isValidYearMonthDate (year: number, month: number, day: number): boolean{
   return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);  
}