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

// ---------------------------------------------------------------------------
// Arithmetic: the "UTC carrier".
// A floating value is turned into a UTC millisecond count whose UTC fields equal the wall-clock
// fields, the math is done there, and the fields are read back with getUTC*. UTC has no DST, so
// every day is exactly 1440 minutes and the process time zone can never leak in. Never use the
// local-time Date constructor or getters (new Date(y, m, d), getHours(), ...) in this module.
// ---------------------------------------------------------------------------

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

const pad2 = (n: number): string => String(n).padStart(2, '0');

function dateToCarrier(date: LocalDate): number {
    const [year, month, day] = date.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
}

function dateTimeToCarrier(dt: LocalDateTime): number {
    const [date, time] = dt.split('T');
    const [hour, minute] = time.split(':').map(Number);
    return dateToCarrier(date) + hour * 3_600_000 + minute * MS_PER_MINUTE;
}

function carrierToDate(ms: number): LocalDate {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function carrierToDateTime(ms: number): LocalDateTime {
    const d = new Date(ms);
    return `${carrierToDate(ms)}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

export function addDays(date: LocalDate, n: number): LocalDate {
    return carrierToDate(dateToCarrier(date) + n * MS_PER_DAY);
}

export function addMinutes(dt: LocalDateTime, n: number): LocalDateTime {
    return carrierToDateTime(dateTimeToCarrier(dt) + n * MS_PER_MINUTE);
}

/** ISO weekday: Monday = 1 ... Sunday = 7. */
export function dayOfWeek(date: LocalDate): number {
    const dow = new Date(dateToCarrier(date)).getUTCDay(); // 0 = Sunday
    return dow === 0 ? 7 : dow;
}

/** to - from, in whole days. */
export function diffDays(from: LocalDate, to: LocalDate): number {
    return (dateToCarrier(to) - dateToCarrier(from)) / MS_PER_DAY;
}

/** to - from, in wall-clock minutes (DST is ignored by design). */
export function diffMinutes(from: LocalDateTime, to: LocalDateTime): number {
    return (dateTimeToCarrier(to) - dateTimeToCarrier(from)) / MS_PER_MINUTE;
}

export function datePart(dt: LocalDateTime): LocalDate {
    return dt.slice(0, 10);
}

export function toLocalDateTime(date: LocalDate, time: string = '00:00'): LocalDateTime {
    return `${date}T${time}`;
}

// ---------------------------------------------------------------------------
// Display: the only place a time zone appears (FR-CAL-17, TC-REC-14).
// ---------------------------------------------------------------------------

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
    let f = formatters.get(timeZone);
    if (!f) {
        f = new Intl.DateTimeFormat('en-US', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23', // never '24:00' for midnight
        });
        formatters.set(timeZone, f);
    }
    return f;
}

/** The wall-clock time a real instant shows in `timeZone`, as a carrier value. */
function wallCarrierAt(instant: number, timeZone: string): number {
    const parts: Record<string, number> = {};
    for (const p of formatterFor(timeZone).formatToParts(new Date(instant))) {
        if (p.type !== 'literal') parts[p.type] = Number(p.value);
    }
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
}

/** The zone's UTC offset in ms at a real instant (e.g. -5h for Toronto in winter). */
function offsetAt(instant: number, timeZone: string): number {
    return wallCarrierAt(instant, timeZone) - Math.floor(instant / MS_PER_MINUTE) * MS_PER_MINUTE;
}

/**
 * How a stored wall time is shown on a device in `timeZone`. The stored value never changes.
 *  - Ordinary time: shown as is.
 *  - Ambiguous (fall-back, happens twice): shown once, as is.
 *  - Nonexistent (spring-forward gap): shown at the same instant on the far side of the gap,
 *    i.e. pushed forward by the gap's length (02:30 -> 03:30 for a one-hour gap).
 */
export function toDisplayDateTime(dt: LocalDateTime, timeZone: string): LocalDateTime {
    const carrier = dateTimeToCarrier(dt);
    // DST transitions are months apart, so a day either side gives the offsets before and after.
    const offsetBefore = offsetAt(carrier - MS_PER_DAY, timeZone);
    const offsetAfter = offsetAt(carrier + MS_PER_DAY, timeZone);

    for (const offset of [offsetBefore, offsetAfter]) {
        if (wallCarrierAt(carrier - offset, timeZone) === carrier) return dt; // the wall time exists
    }
    // In a gap: read the wall time as if the old offset still applied, then show where that lands.
    return carrierToDateTime(wallCarrierAt(carrier - offsetBefore, timeZone));
}
