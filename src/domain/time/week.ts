/**
 * Week math.
 *
 * Holds:
 *  - isMonday, mondayOf(date)
 *  - display week start from settings.week_start (calendar views only)
 *  - workday sets (default Mon-Fri, configurable; used by buffer-block rules)
 *
 * Note: cycle weeks are ALWAYS Monday-Sunday; week_start only affects calendar display.
 * Spec: SRS C-5, FR-CY-01; DATA_MODEL §3.1 (week_start); TDD §8
 * Tests: tests/unit/time.test.ts
 */
