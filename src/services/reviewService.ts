/**
 * reviewService
 *
 * Holds: buildSummary(cycleId), saveGoalOutcome, saveReflection, saveWeeklyReview, createNextCycleDraft(cycleId), closeCycle(cycleId); pre-populate Week 13 'Cycle review' / 'Plan next cycle' events.
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §4.7; FR-RV-01..08, FR-WP-06; TC-RV-*, TC-WP-11, 15
 */
