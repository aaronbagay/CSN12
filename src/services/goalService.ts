/**
 * goalService
 *
 * Holds: addGoal (warn above max_goals), addLagIndicator, recordMeasurement, addTactic, updateTactic(applyFromWeek) — edits apply to unlocked weeks only.
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §3; FR-GT-01..08; TC-GT-01..12
 */
