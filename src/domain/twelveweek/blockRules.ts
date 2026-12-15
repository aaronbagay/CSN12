/**
 * evaluateWeekBlocks(weekRange, instances, blockTypes) -> Warning[]
 *
 * Warnings (never block saving): MISSING_STRATEGIC, STRATEGIC_TOO_SHORT, MISSING_BREAKOUT,
 * BREAKOUT_TOO_LONG, MISSING_BUFFER_DAY (per workday), BUFFER_OUT_OF_RANGE, BLOCK_OVERLAP,
 * BLOCK_BLOCK_OVERLAP. Rules come from block_types rows (data, not code); disabled types produce no warnings.
 *
 * Note: CALENDAR_ENGINE §9 describes this under the calendar engine; ARCHITECTURE §5 puts
 * "block rules" in twelveweek/. It is here and uses calendar/conflicts.ts.
 * Spec: CALENDAR_ENGINE §9; SRS FR-TB-02..06; DATA_MODEL §3.14
 * Tests: TC-TB-02..07, 11, 12
 */
