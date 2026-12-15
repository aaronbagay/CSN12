/**
 * Row-level merge rules, shared by v1 merge import and v2 sync.
 *
 * Holds:
 *  - wins(a, b) = (rev, updated_at, device_id) compared lexicographically
 *  - DEPENDENCY_ORDER of tables for import
 *  - integrity checks: missing parent, uniqueness breaks (overlapping cycles, weeks(cycle_id, week_no),
 *    visions.scope, event_overrides(event_id, original_start)) -> reject + list
 *  - insertRaw / updateRaw that bypass BaseRepository.write() so rev/updated_at/device_id arrive unchanged
 *  - settings table is never merged
 *
 * Spec: TDD §4.8; DATA_MODEL §7.1; SRS FR-SY-02..04
 * Tests: TC-DP-13, 14 (unit); TC-DP-15..19 (integration)
 */
