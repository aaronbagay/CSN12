/**
 * Pure part of weekly plan generation.
 *
 * Holds: for each active tactic (active_from_week <= W), how many tactic tasks to create and which get a
 * due date (first min(k, target) go to the k preferred days; the rest are unscheduled); top-up logic
 * when the target was raised before lock (idempotent: never duplicates). Block-type tactics get no event link.
 *
 * Spec: TDD §4.2; SRS FR-WP-01, FR-GT-07, FR-TB-07
 * Tests: TC-WP-01..04, TC-GT-11 (PlanService does the writes)
 */
