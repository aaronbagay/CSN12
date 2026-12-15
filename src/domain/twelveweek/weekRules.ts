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
