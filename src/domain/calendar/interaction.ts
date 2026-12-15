/**
 * Drag/resize math (no DOM).
 *
 * Holds: snap (default 15 min; 5/10/15/30 setting), minimum duration 15 min, drag across days keeps
 * duration, resize changes only end, timed <-> all-day conversion when dropped in/out of the all-day lane.
 * Moving a recurring instance is an edit -> needs a scope (editScopes.ts).
 *
 * Spec: CALENDAR_ENGINE §7.3; SRS FR-CAL-06
 * Tests: TC-LAY-08, 09 (unit); TC-LAY-10..13 exercise it through the UI
 */
