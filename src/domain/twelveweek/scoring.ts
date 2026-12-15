/**
 * Execution score.
 *
 * Holds:
 *  - weekScore(planned, completed): null when planned = 0, else round(completed/planned*100, 1)
 *  - targetMet (inclusive >=), target = cycle.score_target ?? setting score_target (85)
 *  - cycleScore = SUM(completed) / SUM(planned) over weeks with planned > 0 (NOT the mean of weekly scores)
 *  - breakdown by goal and by tactic; trend series for weeks 1-12 (future weeks null) + target line
 *  - which tasks count: tactic_id set, not deleted, added_after_lock = 0 unless count_adhoc_in_score
 *
 * Spec: TDD §4.4; DATA_MODEL §4; SRS FR-SB-01..06
 * Tests: TC-SB-01..05, 09, 10 (unit); TC-SB-06..08, 11, 12 (integration)
 */
