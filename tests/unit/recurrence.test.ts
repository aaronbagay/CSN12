/**
 * Cases: TC-REC-01..21 (table-driven)
 * Target: src/domain/calendar/recurrenceEngine.ts, rruleSubset.ts, presets.ts. Run under TZ = America/Regina, America/Toronto (mandatory), UTC, Pacific/Auckland.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 */
