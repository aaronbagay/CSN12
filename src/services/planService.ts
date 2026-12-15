/**
 * planService
 *
 * Holds: generateWeekPlan(weekId), lockWeek, autoLockDueWeeks, addAdhocTask, rescheduleTask, completeTask (+uncomplete); enforces twelveweek/weekRules guards.
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §3, §4.2, §4.3, §5.2; FR-WP-01..08; TC-WP-01..16
 */
