/**
 * Week 13 review and transition (pure parts).
 *
 * Holds:
 *  - review summary shape: 12 weekly scores, cumulative score, lag outcome per goal, completion per tactic
 *  - closeCycle preconditions: every goal has an outcome (GOAL_OUTCOME_MISSING); empty reflection = warning only
 *  - next-cycle draft plan: start = end_date + 1; which goals carry over (carry_over = 1, source_goal_id),
 *    lag baselines = latest measurement, active tactics copied, recurring block series re-anchored
 *    (no UNTIL or UNTIL after the new start)
 *
 * Spec: TDD §4.7; SRS FR-RV-02..06
 * Tests: TC-RV-02..06, 10 (via ReviewService)
 */
