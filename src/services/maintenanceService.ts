/**
 * maintenanceService
 *
 * Holds: run(): activateDueCycles, enterReviewDueCycles, autoLockDueWeeks, finalizeDueWeeks, ReminderService.replan. Idempotent; called on app start, daily, and by the desktop midnight timer.
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §3, §5.3, §6.3; TC-CY-04, 05, TC-WP-16, 17
 */
