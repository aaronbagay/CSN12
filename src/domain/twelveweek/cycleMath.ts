/**
 * Cycle date math.
 *
 * Holds:
 *  - validate start is a Monday (CYCLE_START_INVALID)
 *  - end_date = start + 90 days; week(n) start = start + (n-1)*7, end = +6 (n = 1..13)
 *  - next cycle start = end_date + 1 day
 *  - date ranges overlap check (CYCLE_OVERLAP is enforced in CycleService + trigger)
 *  - progress label "Week 5 of 12, day 31 of 84"
 *
 * Spec: TDD §4.1; SRS FR-CY-01, 02, 05; DATA_MODEL §3.3, §3.4, §5 rule 1
 * Tests: TC-CY-01, 02, 07 (unit); TC-CY-03 (integration)
 */
