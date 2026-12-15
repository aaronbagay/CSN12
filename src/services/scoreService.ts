/**
 * scoreService
 *
 * Holds: weekScore, cycleScore, breakdown(week or cycle), finalizeDueWeeks (writes week_scores,
 * sets finalized_at once).
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §3, §4.4; FR-SB-01..07; TC-SB-*
 */
