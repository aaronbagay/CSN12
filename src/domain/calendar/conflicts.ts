/**
 * Overlap/conflict detection between instances.
 *
 * Holds: overlaps(a, b) (a.start < b.end && b.start < a.end; touching does not overlap) and
 * helpers to find instances overlapping a given one. Shared by layout and block rules.
 *
 * Spec: ARCHITECTURE §3 (conflict rules), CALENDAR_ENGINE §7.1 step 2, §9 (BLOCK_OVERLAP)
 * Tests: TC-LAY-02, TC-TB-07, TC-TB-11
 */
