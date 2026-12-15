/**
 * Edit/delete scope planning: "this event", "this and following", "all events".
 *
 * Holds pure functions that take a master + overrides + the target instance + a patch and return
 * the set of row changes to persist (upsert override, set UNTIL / convert COUNT, new master with
 * series_parent_id, drop later overrides, soft-delete series, warnings for dropped overrides).
 * Edge cases: "this and following" on the first instance == "all"; rule change on "this and following"
 * discards later overrides; cancelling the last remaining instance deletes the series.
 *
 * Spec: CALENDAR_ENGINE §5; SRS FR-CAL-05
 * Tests: TC-SCP-01..10 (tests/integration/editScopes.test.ts)
 * CalendarService applies the result inside one transaction.
 */
