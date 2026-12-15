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
