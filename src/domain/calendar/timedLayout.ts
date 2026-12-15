/**
 * Day/Week timed-event layout (overlap columns).
 *
 * Holds: sort (start, then longer first) -> clusters of transitively overlapping events
 * (touching != overlapping) -> lowest free column -> width = cluster width / columns used,
 * with expansion right across empty adjacent columns.
 *
 * Spec: CALENDAR_ENGINE §7.1; SRS FR-CAL-07
 * Tests: TC-LAY-01..04 (tests/unit/layout.test.ts)
 */
