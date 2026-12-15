/**
 * cycleService
 *
 * Holds: createCycle(name, startDate), activateDueCycles(), enterReviewDueCycles(), getCycleOverview(id); vision read/write.
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §3, §4.1, §4.6; FR-CY-01..05; TC-CY-03..06, TC-RV-01, 11
 */
