/**
 * All-day lane and Month grid layout.
 *
 * Holds:
 *  - lane packing for multi-day items (no overlapping spans in a lane)
 *  - splitting spans at week boundaries in Month view, with continuation markers
 *  - month cell capacity k: show all if <= k, else k-1 items + "+N more"
 *  - 6-week month grid range; Year view density per day
 *
 * Spec: CALENDAR_ENGINE §6, §7.2; SRS FR-CAL-01, FR-CAL-03
 * Tests: TC-LAY-05, 06, 07
 */
