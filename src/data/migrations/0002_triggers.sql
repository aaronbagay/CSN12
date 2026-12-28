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

-- cycles
CREATE TRIGGER cycles_log_insert AFTER INSERT ON cycles BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('cycles', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER cycles_log_update AFTER UPDATE ON cycles BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('cycles', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER cycles_log_delete AFTER DELETE ON cycles BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('cycles', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

-- weeks
CREATE TRIGGER weeks_log_insert AFTER INSERT ON weeks BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('weeks', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER weeks_log_update AFTER UPDATE ON weeks BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('weeks', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER weeks_log_delete AFTER DELETE ON weeks BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('weeks', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

-- goals
CREATE TRIGGER goals_log_insert AFTER INSERT ON goals BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('goals', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER goals_log_update AFTER UPDATE ON goals BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('goals', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER goals_log_delete AFTER DELETE ON goals BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('goals', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

-- lag_indicators
CREATE TRIGGER lag_indicators_log_insert AFTER INSERT ON lag_indicators BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('lag_indicators', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER lag_indicators_log_update AFTER UPDATE ON lag_indicators BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('lag_indicators', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER lag_indicators_log_delete AFTER DELETE ON lag_indicators BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('lag_indicators', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

-- lag_measurements
CREATE TRIGGER lag_measurements_log_insert AFTER INSERT ON lag_measurements BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('lag_measurements', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER lag_measurements_log_update AFTER UPDATE ON lag_measurements BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('lag_measurements', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER lag_measurements_log_delete AFTER DELETE ON lag_measurements BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('lag_measurements', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

--tactics
CREATE TRIGGER tactics_log_insert AFTER INSERT ON tactics BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('tactics', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER tactics_log_update AFTER UPDATE ON tactics BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('tactics', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER tactics_log_delete AFTER DELETE ON tactics BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('tactics', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

--tasks 
CREATE TRIGGER tasks_log_insert AFTER INSERT ON tasks BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('tasks', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER tasks_log_update AFTER UPDATE ON tasks BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('tasks', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER tasks_log_delete AFTER DELETE ON tasks BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('tasks', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

--calendars
CREATE TRIGGER calendars_log_insert AFTER INSERT ON calendars BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('calendars', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER calendars_log_update AFTER UPDATE ON calendars BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('calendars', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER calendars_log_delete AFTER DELETE ON calendars BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('calendars', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

--events
CREATE TRIGGER events_log_insert AFTER INSERT ON events BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('events', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER events_log_update AFTER UPDATE ON events BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('events', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER events_log_delete AFTER DELETE ON events BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('events', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

--event_overrides
CREATE TRIGGER event_overrides_log_insert AFTER INSERT ON event_overrides BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('event_overrides', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER event_overrides_log_update AFTER UPDATE ON event_overrides BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('event_overrides', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER event_overrides_log_delete AFTER DELETE ON event_overrides BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('event_overrides', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

--reminders
CREATE TRIGGER reminders_log_insert AFTER INSERT ON reminders BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('reminders', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER reminders_log_update AFTER UPDATE ON reminders BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('reminders', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER reminders_log_delete AFTER DELETE ON reminders BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('reminders', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

--block_types
CREATE TRIGGER block_types_log_insert AFTER INSERT ON block_types BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('block_types', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER block_types_log_update AFTER UPDATE ON block_types BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('block_types', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER block_types_log_delete AFTER DELETE ON block_types BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('block_types', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

--review_records
CREATE TRIGGER review_records_log_insert AFTER INSERT ON review_records BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('review_records', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER review_records_log_update AFTER UPDATE ON review_records BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('review_records', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER review_records_log_delete AFTER DELETE ON review_records BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('review_records', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

--metrics
CREATE TRIGGER metrics_log_insert AFTER INSERT ON metrics BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('metrics', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER metrics_log_update AFTER UPDATE ON metrics BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('metrics', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER metrics_log_delete AFTER DELETE ON metrics BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('metrics', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

--metric_entries
CREATE TRIGGER metric_entries_log_insert AFTER INSERT ON metric_entries BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('metric_entries', NEW.id, 'I', NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER metric_entries_log_update AFTER UPDATE ON metric_entries BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at)
  VALUES ('metric_entries', NEW.id, CASE WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'D' ELSE 'U' END, NEW.rev, NEW.updated_at);
END;
CREATE TRIGGER metric_entries_log_delete AFTER DELETE ON metric_entries BEGIN
  INSERT INTO change_log (entity, entity_id, op, rev, at) VALUES ('metric_entries', OLD.id, 'D', OLD.rev, OLD.updated_at);
END;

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
CREATE TRIGGER cycles_overlap_insert BEFORE INSERT ON cycles
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND NEW.deleted_at IS NULL
  AND EXISTS (
    SELECT 1 FROM cycles AS other
    WHERE other.id IS NOT NEW.id AND other.deleted_at IS NULL
      AND NOT (NEW.end_date < other.start_date OR NEW.start_date > other.end_date)
  )
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_OVERLAP');
END;


CREATE TRIGGER cycles_overlap_update BEFORE UPDATE ON cycles
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND NEW.deleted_at IS NULL
  AND EXISTS (
    SELECT 1 FROM cycles AS other
    WHERE other.id IS NOT NEW.id AND other.deleted_at IS NULL
      AND NOT (NEW.end_date < other.start_date OR NEW.start_date > other.end_date)
  )
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_OVERLAP');
END;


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
CREATE TRIGGER cycles_closed_update BEFORE UPDATE ON cycles
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND OLD.status = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;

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

-- Weeks are in cycles, so the same rule applies to them. The triggers are almost identical to goals.
CREATE TRIGGER weeks_closed_insert BEFORE INSERT ON weeks
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = NEW.cycle_id) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;
CREATE TRIGGER weeks_closed_update BEFORE UPDATE ON weeks
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = NEW.cycle_id) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;

-- Review records are in cycles, so the same rule applies to them. The triggers are almost identical to goals.
CREATE TRIGGER review_records_closed_insert BEFORE INSERT ON review_records
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = NEW.cycle_id) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;
CREATE TRIGGER review_records_closed_update BEFORE UPDATE ON review_records
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = NEW.cycle_id) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;

-- Tactics are in goals, which are in cycles. The triggers are almost identical to goals.
CREATE TRIGGER tactics_closed_insert BEFORE INSERT ON tactics
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = (SELECT cycle_id FROM goals WHERE id = NEW.goal_id)) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;
CREATE TRIGGER tactics_closed_update BEFORE UPDATE ON tactics
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = (SELECT cycle_id FROM goals WHERE id = NEW.goal_id)) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;

-- Lag indicators
CREATE TRIGGER lag_indicators_closed_insert BEFORE INSERT ON lag_indicators
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = (SELECT cycle_id FROM goals WHERE id = NEW.goal_id)) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;
CREATE TRIGGER lag_indicators_closed_update BEFORE UPDATE ON lag_indicators
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = (SELECT cycle_id FROM goals WHERE id = NEW.goal_id)) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;

-- Lag measurements
CREATE TRIGGER lag_measurements_closed_insert BEFORE INSERT ON lag_measurements
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = (SELECT cycle_id FROM goals WHERE id = (SELECT goal_id FROM lag_indicators WHERE id = NEW.lag_indicator_id))) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;
CREATE TRIGGER lag_measurements_closed_update BEFORE UPDATE ON lag_measurements
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (SELECT status FROM cycles WHERE id = (SELECT cycle_id FROM goals WHERE id = (SELECT goal_id FROM lag_indicators WHERE id = NEW.lag_indicator_id))) = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'CYCLE_CLOSED');
END;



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
-- tasks_guard_insert
CREATE TRIGGER tasks_guard_insert BEFORE INSERT ON tasks
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND NEW.tactic_id IS NOT NULL
BEGIN
  SELECT CASE
    WHEN (SELECT status FROM cycles WHERE id = (SELECT cycle_id FROM weeks WHERE id = NEW.week_id)) = 'closed'
      THEN RAISE(ABORT, 'CYCLE_CLOSED')
    WHEN (SELECT finalized_at FROM weeks WHERE id = NEW.week_id) IS NOT NULL
      THEN RAISE(ABORT, 'WEEK_FINALIZED')
  END;
END;

-- tasks_guard_update
CREATE TRIGGER tasks_guard_update BEFORE UPDATE ON tasks
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
  AND (OLD.tactic_id IS NOT NULL OR NEW.tactic_id IS NOT NULL)
BEGIN
  SELECT CASE
    WHEN (SELECT status FROM cycles WHERE id = (SELECT cycle_id FROM weeks WHERE id = OLD.week_id)) = 'closed'
      THEN RAISE(ABORT, 'CYCLE_CLOSED')
    WHEN (SELECT finalized_at FROM weeks WHERE id = OLD.week_id) IS NOT NULL
      THEN RAISE(ABORT, 'WEEK_FINALIZED')
    WHEN (SELECT plan_locked_at FROM weeks WHERE id = OLD.week_id) IS NOT NULL
      AND ((OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) OR OLD.tactic_id IS NOT NEW.tactic_id OR OLD.week_id IS NOT NEW.week_id)
      THEN RAISE(ABORT, 'PLAN_LOCKED')
  END;
  SELECT CASE
    WHEN (SELECT status FROM cycles WHERE id = (SELECT cycle_id FROM weeks WHERE id = NEW.week_id)) = 'closed'
      THEN RAISE(ABORT, 'CYCLE_CLOSED')
    WHEN (SELECT finalized_at FROM weeks WHERE id = NEW.week_id) IS NOT NULL
      THEN RAISE(ABORT, 'WEEK_FINALIZED')
  END;
END;

-- week_scores_guard_update
CREATE TRIGGER week_scores_guard_update BEFORE UPDATE ON week_scores
WHEN NOT EXISTS (SELECT 1 FROM settings WHERE key = 'merge_session' AND value = '1')
BEGIN
  SELECT RAISE(ABORT, 'WEEK_FINALIZED');
END;
