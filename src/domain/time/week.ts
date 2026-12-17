/**
 * Week math.
 *
 * Holds:
 *  - isMonday, mondayOf(date)
 *  - display week start from settings.week_start (calendar views only)
 *  - workday sets (default Mon-Fri, configurable; used by buffer-block rules)
 *
 * Note: cycle weeks are ALWAYS Monday-Sunday; week_start only affects calendar display.
 * Spec: SRS C-5, FR-CY-01; DATA_MODEL §3.1 (week_start); TDD §8
 * Tests: tests/unit/time.test.ts
 */

import { LocalDate, dayOfWeek, addDays } from './localDateTime';


export const DEFAULT_WORKDAYS = [1, 2, 3, 4, 5]; // Mon-Fri


export function isMonday(date: LocalDate) : boolean {
    return dayOfWeek(date) === 1;
}

export function mondayOf(date: LocalDate) : LocalDate {
    const dow = dayOfWeek(date);
    return addDays(date, 1 - dow);
}

export function displayWeekStartOf(date: LocalDate, weekStart: number) : LocalDate {
    const dow = dayOfWeek(date);
    const offset = (dow - weekStart + 7) % 7;
    return addDays(date, -offset);
}

export function workdayDates(monday: LocalDate, workdays: number[]) : LocalDate[] {
    return workdays.map(dow => addDays(monday, dow - 1));
}

