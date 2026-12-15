/**
 * Clock interface: the only way any code reads "now".
 *
 * Holds:
 *  - interface Clock { now(): Date; today(): LocalDate }
 *  - (system implementation lives in platform/ or the app bootstrap, not here)
 *
 * Spec: TDD §2; ARCHITECTURE §10 (Testability); CALENDAR_ENGINE §2 (Time source)
 * Tests: tests/support/fakeClock.ts implements it; no test reads the real clock (IMPLEMENTATION_PLAN §5)
 */

import type { LocalDate, LocalDateTime } from './localDateTime';

export interface Clock {
  /** The current instant. Use for audit timestamps (created_at/updated_at, stored as UTC with 'Z'). */
  now(): Date;
  /** The current wall-clock time on this device as floating time. Use for every calendar/cycle rule. */
  nowLocal(): LocalDateTime;
  /** The current local date. Same as nowLocal().slice(0, 10). */
  today(): LocalDate;
}
