/**
 * Cycle state machine: draft -> active -> review -> closed.
 *
 * Holds: nextStatus(cycle, today) (draft->active at start_date, active->review at week 13 start;
 * closed only via closeCycle), idempotent so it can run after the app was closed for days,
 * and canWrite(cycle) (closed => read-only, CYCLE_CLOSED).
 *
 * Spec: TDD §4.6; SRS FR-CY-03, FR-RV-01, FR-RV-06
 * Tests: TC-CY-04, TC-RV-01, TC-RV-11 (driven by MaintenanceService)
 */
