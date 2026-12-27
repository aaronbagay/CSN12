/**
 * Pure part of weekly plan generation.
 *
 * Holds: for each active tactic (active_from_week <= W), how many tactic tasks to create and which get a
 * due date (first min(k, target) go to the k preferred days; the rest are unscheduled); top-up logic
 * when the target was raised before lock (idempotent: never duplicates). Block-type tactics get no event link.
 *
 * Spec: TDD §4.2; SRS FR-WP-01, FR-GT-07, FR-TB-07
 * Tests: TC-WP-01..04, TC-GT-11 (PlanService does the writes)
 */

import { AppError } from '../errors';
import { addDays, type LocalDate } from '../time/localDateTime';

/** Offset from Monday of each RRULE-style day code, as stored in tactics.preferred_days. */
const DAY_OFFSETS: Record<string, number> = { MO: 0, TU: 1, WE: 2, TH: 3, FR: 4, SA: 5, SU: 6 };

export function isTacticActiveInWeek(
    tactic: { activeFromWeek: number; archivedAt: string | null },
    weekNo: number,
): boolean {
    return tactic.archivedAt === null && weekNo >= tactic.activeFromWeek;
}

function preferredDates(preferredDays: string | null, weekStartDate: LocalDate): LocalDate[] {
    if (!preferredDays) {
        return [];
    }
    return preferredDays.split(',').map((code) => {
        const offset = DAY_OFFSETS[code];
        if (offset === undefined) {
            throw new AppError('INVALID_INPUT', { field: 'preferredDays' });
        }
        return addDays(weekStartDate, offset);
    });
}

/**
 * The tasks still to create for one tactic in one week. Running it again after they exist returns
 * nothing, and a lowered target never removes tasks.
 */
export function planTacticTasks(input: {
    weeklyTarget: number;
    preferredDays: string | null;
    weekStartDate: LocalDate;
    existingCount: number;
}): { dueDate: LocalDate | null }[] {
    const dates = preferredDates(input.preferredDays, input.weekStartDate);
    const tasks: { dueDate: LocalDate | null }[] = [];
    for (let i = input.existingCount; i < input.weeklyTarget; i++) {
        tasks.push({ dueDate: dates[i] ?? null });
    }
    return tasks;
}
