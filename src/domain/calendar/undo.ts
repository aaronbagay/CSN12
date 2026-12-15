/**
 * Bounded undo stack (default 20) of inverse operations.
 *
 * Holds the stack data structure and the "inverse op" shape for create, edit, delete, move.
 * Recurring-series operations (e.g. a split) undo as one unit. In memory only; cleared on restart.
 * Executing an inverse op is CalendarService's job.
 *
 * Spec: CALENDAR_ENGINE §12; SRS FR-CAL-13 (Should)
 * Tests: TC-CAL-11
 */
