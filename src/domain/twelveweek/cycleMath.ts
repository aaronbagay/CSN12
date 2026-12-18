/**
 * Cycle date math.
 *
 * Holds:
 *  - validate start is a Monday (CYCLE_START_INVALID)
 *  - end_date = start + 90 days; week(n) start = start + (n-1)*7, end = +6 (n = 1..13)
 *  - next cycle start = end_date + 1 day
 *  - date ranges overlap check (CYCLE_OVERLAP is enforced in CycleService + trigger)
 *  - progress label "Week 5 of 12, day 31 of 84"
 *
 * Spec: TDD §4.1; SRS FR-CY-01, 02, 05; DATA_MODEL §3.3, §3.4, §5 rule 1
 * Tests: TC-CY-01, 02, 07 (unit); TC-CY-03 (integration)
 */

import { AppError } from '../errors';
import * as time from '../time/localDateTime';
import * as week from '../time/week';





export function cycleDates(start: time.LocalDate): { startDate: time.LocalDate; endDate: time.LocalDate; weeks: { weekNo: number; startDate: time.LocalDate; endDate: time.LocalDate; }[] } {
    if (!week.isMonday(start)) {
        throw new AppError('CYCLE_START_INVALID');
    }

    const endDate = time.addDays(start, 90);
    const weeks = [];
    for (let i = 1; i <= 13; i++) {
        const weekStart = time.addDays(start, (i - 1) * 7);
        const weekEnd = time.addDays(weekStart, 6);
        weeks.push({ weekNo: i, startDate: weekStart, endDate: weekEnd });
    }

    return { startDate: start, endDate, weeks };
}


export function nextCycleStart(endDate: time.LocalDate): time.LocalDate {
    return time.addDays(endDate, 1);
}

export function dateRangesOverlap(range1: { startDate: time.LocalDate; endDate: time.LocalDate;}, range2: {startDate: time.LocalDate; endDate: time.LocalDate;}) {
    return range1.startDate <= range2.endDate && range2.startDate <= range1.endDate;
}

const DAYS_PER_WEEK = 7;
const EXECUTION_WEEKS = 12;
const EXECUTION_DAYS = EXECUTION_WEEKS * DAYS_PER_WEEK; // 84

/**
 * Progress through the execution weeks, e.g. "Week 5 of 12, day 31 of 84".
 * The start date is day 1 / week 1. Dates outside weeks 1-12 are not handled yet.
 */
export function cycleProgress(startDate: time.LocalDate, currentDate: time.LocalDate): { weekNo: number; dayNo: number; label: string;} {
    const daysSinceStart = time.diffDays(startDate, currentDate); // 0 on the start date
    const dayNo = daysSinceStart + 1;                              // count from 1, not 0
    const weekNo = Math.floor(daysSinceStart / DAYS_PER_WEEK) + 1;
    const label = `Week ${weekNo} of ${EXECUTION_WEEKS}, day ${dayNo} of ${EXECUTION_DAYS}`;

    return { weekNo, dayNo, label };
}