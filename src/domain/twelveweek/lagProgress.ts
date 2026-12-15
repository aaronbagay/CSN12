/**
 * Lag indicator progress.
 *
 * Holds: raw = (latest - baseline) / (target - baseline); progress = clamp(raw, 0, 1); exceeded = raw > 1.
 * latest = measurement with the highest week_no (not the most recently entered), else baseline.
 * Reject indicator when target == baseline. Measurement week_no valid range 0..12.
 * Lead-vs-lag series per week.
 *
 * Spec: TDD §4.5; DATA_MODEL §4; SRS FR-GT-03..05, FR-GT-08
 * Tests: TC-GT-04..09, 12
 */
