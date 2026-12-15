/**
 * blockService
 *
 * Holds: weekCompliance(weekRange) via evaluateWeekBlocks; block-type settings edits; place a tactic task in a block (block_event_id).
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §3; FR-TB-03..07; TC-TB-08, 09, 13
 */
