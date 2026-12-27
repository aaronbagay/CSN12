/**
 * Lock and finalization rules for weeks.
 *
 * Holds:
 *  - isLockDue(week, now, plan_grace): past end of day 1 (default)
 *  - isFinalizeDue(week, now): at/after 00:00 of the day after end_date
 *  - guard checks for tactic-task mutations:
 *      locked   -> reject delete/retarget (PLAN_LOCKED); reschedule only within the week (TASK_OUT_OF_WEEK);
 *                  new tasks get added_after_lock = 1
 *      finalized-> reject complete/uncomplete/reschedule/delete/add (WEEK_FINALIZED)
 *      review notes + lag measurements stay editable until the cycle is closed
 *  - merge import bypasses all of these
 *
 * Spec: TDD §4.3; SRS FR-WP-02, 03, 04, 08; DATA_MODEL §5 rules 3, 6
 * Tests: TC-WP-05..09, 13..16
 */

import { AppError } from '../errors';
import { addDays, toLocalDateTime, type LocalDate, type LocalDateTime } from '../time/localDateTime';

/** Values of the plan_grace setting. */
export type PlanGrace = 'end_of_day_1';

/** Days after the week's start at which an unlocked plan locks (at 00:00). */
const GRACE_DAYS: Record<PlanGrace, number> = { end_of_day_1: 1 };

export type TacticTaskMutation =
    | { kind: 'complete' | 'uncomplete' | 'delete' | 'retarget' | 'add' }
    | { kind: 'reschedule'; dueDate: LocalDate | null };

export function isLockDue(
    week: { startDate: LocalDate; planLockedAt: string | null },
    nowLocal: LocalDateTime,
    grace: PlanGrace = 'end_of_day_1',
): boolean {
    return week.planLockedAt === null && nowLocal >= toLocalDateTime(addDays(week.startDate, GRACE_DAYS[grace]));
}

export function isFinalizeDue(
    week: { endDate: LocalDate; finalizedAt: string | null },
    nowLocal: LocalDateTime,
): boolean {
    return week.finalizedAt === null && nowLocal >= toLocalDateTime(addDays(week.endDate, 1));
}

/** Value of added_after_lock for a tactic task created in this week now. */
export function isAddedAfterLock(week: { planLockedAt: string | null }): boolean {
    return week.planLockedAt !== null;
}

/** Throws when the week's state forbids the change. A reschedule to null (no due date) stays in the week. */
export function assertTacticTaskMutation(
    week: { startDate: LocalDate; endDate: LocalDate; planLockedAt: string | null; finalizedAt: string | null },
    mutation: TacticTaskMutation,
): void {
    if (week.finalizedAt !== null) {
        throw new AppError('WEEK_FINALIZED');
    }
    if (week.planLockedAt === null) {
        return;
    }
    if (mutation.kind === 'delete' || mutation.kind === 'retarget') {
        throw new AppError('PLAN_LOCKED');
    }
    if (mutation.kind === 'reschedule' && mutation.dueDate !== null) {
        const inWeek = mutation.dueDate >= week.startDate && mutation.dueDate <= week.endDate;
        if (!inWeek) {
            throw new AppError('TASK_OUT_OF_WEEK');
        }
    }
}
