/**
 * Typed application errors shared by domain and services.
 *
 * Holds:
 *  - class AppError { code; details }
 *  - error codes: PLAN_LOCKED, WEEK_FINALIZED, CYCLE_OVERLAP, CYCLE_CLOSED, CYCLE_START_INVALID,
 *    UNSUPPORTED_RRULE, TASK_OUT_OF_WEEK, GOAL_OUTCOME_MISSING, (migration / DB busy errors)
 *
 * The UI maps codes to messages (see ui/errorMessages.ts). Never put user content in logs.
 * Spec: TDD §7; TEST_PLAN (codes appear in TC-CY-02/03, TC-WP-07/08/13, TC-RV-03/07, TC-REC-13)
 */

export type ErrorCode =
  | 'PLAN_LOCKED'
  | 'WEEK_FINALIZED'
  | 'CYCLE_OVERLAP'
  | 'CYCLE_CLOSED'
  | 'CYCLE_START_INVALID'
  | 'CYCLE_NOT_IN_REVIEW'
  | 'UNSUPPORTED_RRULE'
  | 'INVALID_RRULE'
  | 'TASK_OUT_OF_WEEK'
  | 'GOAL_OUTCOME_MISSING'
  | 'BLOCK_TYPE_PROTECTED'
  | 'DUPLICATE'
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'IMPORT_INVALID'
  | 'MIGRATION_FAILED'
  | 'DB_BUSY';

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, details?: Record<string, unknown>) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}
