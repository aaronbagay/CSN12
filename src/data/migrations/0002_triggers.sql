-- STEP 7 - 0002_triggers: rules the database enforces by itself.
--
-- A trigger is code SQLite runs whenever a table changes. The services will check the same rules first
-- and give friendlier errors. These are the safety net for when a service has a bug.
--
-- HOW TO READ A TRIGGER
--   CREATE TRIGGER some_name BEFORE UPDATE ON goals     when it runs
--   WHEN <condition>                                    optional: only for rows where this is true
--   BEGIN  <statements, each ending in ;>  END;         what it does
--   NEW.title is the value being written, OLD.title is the value before. INSERT has only NEW, DELETE only OLD.
--   SELECT RAISE(ABORT, 'SOME_CODE');                   refuse the change with this message
--
-- NULL TRAP: `a <> b` is never true when either side is NULL. To ask "did it change?" write `a IS NOT b`.
--
-- Test: pnpm vitest run tests/integration/sprint2/07-triggers.test.ts

------------------------------------------------------------------------------------------------------
-- PART A: change_log. Three triggers for each of the 16 STD tables. `visions` is written for you.
--
-- The log records a soft delete (deleted_at goes from NULL to a value) as 'D', although it is an UPDATE.
-- `at` uses the row's own updated_at, not the real clock, so tests stay predictable.
------------------------------------------------------------------------------------------------------
CREATE TRIGGER visions_log_insert AFTER INSERT ON visions BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('visions', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER visions_log_update AFTER UPDATE ON visions BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('visions', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER visions_log_delete AFTER DELETE ON visions BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('visions', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

-- TODO: copy the three triggers above for each table below, and replace `visions` everywhere in the copy.
-- This is find-and-replace work, so let your editor do it.
--   cycles, weeks, goals, lag_indicators, lag_measurements, tactics, tasks, calendars,
--   events, event_overrides, reminders, block_types, review_records, metrics, metric_entries

------------------------------------------------------------------------------------------------------
-- THE MERGE SWITCH (used by parts B, C and D)
-- Importing a backup (Sprint 11) must be able to write to closed cycles and finished weeks. It will put
-- a row merge_session = '1' in settings, inside its transaction, and remove it before the end. So every
-- guard starts its WHEN with this line:
--   NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
------------------------------------------------------------------------------------------------------

------------------------------------------------------------------------------------------------------
-- PART B: cycles may not overlap. Two triggers: BEFORE INSERT and BEFORE UPDATE ON cycles.
--
-- Refuse with 'CYCLE_OVERLAP' when all of these are true:
--   1. the merge switch is off
--   2. the new row isn't deleted
--   3. EXISTS a row in cycles with another id, not deleted, whose dates overlap the new row's.
--      The overlap rule is the one in dateRangesOverlap (cycleMath.ts), in SQL.
------------------------------------------------------------------------------------------------------
-- TODO: cycles_overlap_insert
-- TODO: cycles_overlap_update

------------------------------------------------------------------------------------------------------
-- PART C: a closed cycle and everything in it is read-only ('CYCLE_CLOSED').
--
-- For cycles itself: one BEFORE UPDATE trigger, when OLD.status = 'closed'. (Look at OLD, not NEW.
-- Otherwise nobody could ever close a cycle.)
--
-- For its children: a BEFORE INSERT and a BEFORE UPDATE trigger each. `goals` is written for you. The
-- only difference between tables is how you get from the row to its cycle:
--   weeks, review_records            NEW.cycle_id, the same as goals
--   tactics, lag_indicators          NEW.goal_id -> goals -> cycles   (one JOIN)
--   lag_measurements                 NEW.lag_indicator_id -> lag_indicators -> goals -> cycles   (two JOINs)
-- Tasks are in part D. Don't add DELETE triggers: only the purge of old deleted rows really deletes.
------------------------------------------------------------------------------------------------------
CREATE TRIGGER goals_closed_insert BEFORE INSERT ON goals
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = NEW.cycle_id) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;
CREATE TRIGGER goals_closed_update BEFORE UPDATE ON goals
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = NEW.cycle_id) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;

-- TODO: cycles_closed_update
-- TODO: weeks, review_records, tactics, lag_indicators, lag_measurements (two triggers each)

------------------------------------------------------------------------------------------------------
-- PART D: tactic tasks in closed, finalized and locked weeks. Two triggers on tasks, one on week_scores.
--
-- Several rules can apply to one task, and SQLite doesn't promise an order between triggers. So put them
-- in ONE trigger, with a CASE that checks them in order and stops at the first match:
--   SELECT CASE
--     WHEN <the week's cycle is closed>  THEN RAISE(ABORT, 'CYCLE_CLOSED')
--     WHEN <the week is finalized>       THEN RAISE(ABORT, 'WEEK_FINALIZED')
--     WHEN <locked, and a forbidden change> THEN RAISE(ABORT, 'PLAN_LOCKED')
--   END;
--
-- tasks_guard_insert (BEFORE INSERT): only when NEW.tactic_id IS NOT NULL. Checks NEW.week_id for closed
--   and finalized. Adding a task to a locked week is allowed.
--
-- tasks_guard_update (BEFORE UPDATE): when OLD or NEW has a tactic_id. Two SELECT CASE statements:
--   first for OLD.week_id: closed, finalized, then locked. Locked only forbids
--     deleting (deleted_at goes from NULL to a value), or changing tactic_id or week_id.
--     Completing or rescheduling a task in a locked week is fine.
--   then for NEW.week_id: closed and finalized, so a task can't be moved into a finished week.
--
-- week_scores_guard_update (BEFORE UPDATE ON week_scores): a saved score never changes.
--   Always 'WEEK_FINALIZED', unless the merge switch is on.
------------------------------------------------------------------------------------------------------
-- TODO: tasks_guard_insert
-- TODO: tasks_guard_update
-- TODO: week_scores_guard_update
