/**
 * Maps AppError codes (PLAN_LOCKED, WEEK_FINALIZED, CYCLE_OVERLAP, ...) to user messages and suggested actions (e.g. 'add ad hoc task').
 *
 * UI holds no business rules: call services, render results, map AppError codes via errorMessages.ts.
 * Spec / tests: TDD §7
 */
