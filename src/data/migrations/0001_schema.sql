-- STEP 2 - 0001_schema: every table from DATA_MODEL §3.
--
-- Three tables are written for you as examples: schema_migrations, settings and visions. Each other
-- table has a note with its section in docs/DATA_MODEL.md and only the details that are easy to miss.
-- Take the column names and types from that section.
--
-- HOW TO READ A TABLE
--   name TEXT NOT NULL                       required text
--   color TEXT                               optional (may be NULL)
--   position INTEGER NOT NULL DEFAULT 0      used when an insert leaves the column out
--   status TEXT CHECK (status IN ('a','b'))  only these values are accepted
--   goal_id TEXT NOT NULL REFERENCES goals(id)   must be the id of an existing goal ("FK" in the docs)
--   Booleans are INTEGER 0/1: CHECK (visible IN (0, 1))
--   Commas go between lines, with none after the last one. Each statement ends with ;
--
-- "(STD)" in DATA_MODEL means: also add the five standard columns, exactly as in `visions` below.
-- "Unique among non-deleted" means a partial unique index, also shown under `visions`. Deleted rows
-- stay in the table, and without the WHERE part they would block a new row.
--
-- You can edit this file freely during Sprint 2, because tests build a new database each time. Once the
-- real app has created a database from it, never edit it again: add a new numbered file instead.
--
-- Don't put PRAGMA lines here. They belong to the code that opens the database.
--
-- Test: pnpm vitest run tests/integration/sprint2/02-schema.test.ts

-- Example 1: a plain table (§3.18)
CREATE TABLE schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL,
  checksum TEXT NOT NULL
);

-- Example 2: key/value settings (§3.1)
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT
);

-- Example 3: an STD table with a CHECK and a partial unique index (§3.2)
CREATE TABLE visions (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('three_year', 'one_year')),
  body TEXT NOT NULL DEFAULT '',
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL
);
CREATE UNIQUE INDEX visions_scope ON visions(scope) WHERE deleted_at IS NULL;

-- cycles
--   §3.3. status is one of draft, active, review, closed, and starts as draft.
--   score_target and closed_at may be NULL. No overlap rule here: that needs a trigger (step 7).
CREATE TABLE cycles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'review', 'closed')),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  score_target INTEGER,
  closed_at TEXT,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL
);

-- weeks
--   §3.4. week_no is 1 to 13: CHECK (week_no BETWEEN 1 AND 13).
--   Unique: (cycle_id, week_no) among non-deleted rows.
CREATE TABLE weeks (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL REFERENCES cycles(id),
  week_no INTEGER NOT NULL CHECK (week_no BETWEEN 1 AND 13),
  start_date TEXT NOT NULL,
  plan_locked_at TEXT,
  finalized_at TEXT,
  end_date TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL
);
CREATE UNIQUE INDEX weeks_cycle_week ON weeks(cycle_id, week_no) WHERE deleted_at IS NULL;

-- goals
--   §3.5. title is required; why and description default to '' ; position and carry_over default to 0.
--   outcome may be NULL, otherwise achieved, partial or not_achieved. (A CHECK lets NULL through by itself.)
--   source_goal_id: plain TEXT, no REFERENCES, so a merged backup can't fail on it.
CREATE TABLE goals (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL REFERENCES cycles(id),
  outcome TEXT,
  outcome_note TEXT,
  title TEXT NOT NULL,
  why TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  carry_over INTEGER NOT NULL DEFAULT 0 CHECK (carry_over IN (0, 1)),
  outcome TEXT CHECK (outcome IN ('achieved', 'partial', 'not_achieved')),
  source_goal_id TEXT,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL
);

-- lag_indicators
--   §3.6. direction is increase or decrease. unit defaults to ''. The rest is required.
CREATE TABLE lag_indicators (
  id TEXT PRIMARY KEY,
  goal_id TEXT NOT NULL REFERENCES goals(id),
  name TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('increase', 'decrease')),
  unit TEXT NOT NULL DEFAULT '',
  baseline REAL NOT NULL,
  target REAL NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL
);

-- lag_measurements
--   §3.7. week_no is 0 to 12 here (0 = baseline).
--   Unique: (lag_indicator_id, week_no) among non-deleted rows.
CREATE TABLE lag_measurements (
  id TEXT PRIMARY KEY,
  lag_indicator_id TEXT NOT NULL REFERENCES lag_indicators(id),
  week_no INTEGER NOT NULL CHECK (week_no BETWEEN 0 AND 12),
  value REAL NOT NULL,
  recorded_on TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL
);
CREATE UNIQUE INDEX lag_measurements_indicator_week ON lag_measurements(lag_indicator_id, week_no) WHERE deleted_at IS NULL;

-- tactics
--   §3.8. weekly_target must be at least 1. active_from_week defaults to 1, description to ''.
--   preferred_days, block_type and archived_at may be NULL.
CREATE TABLE tactics (
  id TEXT PRIMARY KEY,
  goal_id REFERENCES goals(id),
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '', 
  weekly_target INTEGER NOT NULL CHECK (weekly_target >= 1),
  preferred_days TEXT, 
  block_type TEXT,
  archived_at TEXT,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL
);

-- calendars
--   §3.10. visible defaults to 1, is_default to 0, default_reminders to '[]' (a JSON list stored as text).
CREATE TABLE calendars (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
  default_reminders TEXT NOT NULL DEFAULT '[]',
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL
);

-- events
--   §3.11. description and location default to '', all_day to 0. series_parent_id: plain TEXT, no REFERENCES.
--   Four normal indexes: (start_local), (end_local), (calendar_id, start_local), (rrule IS NOT NULL, series_until).
--   SQLite really does allow an expression like `rrule IS NOT NULL` inside an index.
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  calendar_id TEXT NOT NULL REFERENCES calendars(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  color TEXT,
  start_local TEXT NOT NULL,
  end_local TEXT NOT NULL,
  all_day INTEGER NOT NULL DEFAULT 0 CHECK (all_day IN (0, 1)),
  block_type TEXT CHECK (block_type IN ('strategic', 'buffer', 'breakout')),
  rrule TEXT,
  series_until TEXT,
  series_parent_id TEXT,
  cycle_id TEXT REFERENCES cycles(id),
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL
);
CREATE INDEX events_start ON events(start_local);
CREATE INDEX events_end ON events(end_local);
CREATE INDEX events_calendar_start ON events(calendar_id, start_local);
CREATE INDEX events_series ON events(rrule IS NOT NULL, series_until);

-- event_overrides
--   §3.12. cancelled defaults to 0. title, description, location, color, start_local, end_local may all be NULL
--   (NULL = same as the series).
--   Unique: (event_id, original_start) among non-deleted rows.
CREATE TABLE event_overrides (
  id TEXT PRIRMARY KEY,
  event_id TEXT NOT NULL REFERNNCES events(id),
  original_start TEXT NOT NULL,
  cancelled INTEGER NOT NULL DEFAULT 0 CHECK (cancelled IN (0, 1)),
  title TEXT,
  description TEXT,
  location TEXT,
  color TEXT,
  start_local TEXT,
  end_local TEXT,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  device_id TEXT NOT NULL
);
CREATE UNIQUE INDEX event_overrides_event_start ON event_overrides(event_id, original_start) WHERE deleted_at IS NULL;
CREATE INDEX orignal_start ON event_overrides(original_start);

-- tasks
--   §3.9. status starts as open, notes as '', added_after_lock as 0.
--   parent_id points at tasks(id), the same table. That's allowed.
--   Rule across two columns, written as its own line after the columns:
--     CHECK (tactic_id IS NULL OR week_id IS NOT NULL)     -- a tactic task needs a week
-- TODO: CREATE TABLE tasks (...)

-- reminders
--   §3.13. owner_type is event or task. owner_id has no REFERENCES, because it can point at either table.
--   method defaults to 'notification', the only allowed value.
-- TODO: CREATE TABLE reminders (...)

-- block_types
--   §3.14. Columns: id, key (unique), label, description, color, default_minutes, min_minutes, max_minutes,
--   per, days, enabled. description defaults to '', enabled to 1. min_minutes and max_minutes may be NULL.
--   per is week or day. days is any or workdays. After the columns: CHECK (id = key).
-- TODO: CREATE TABLE block_types (...)

-- review_records
--   §3.16. kind is weekly or cycle. week_id is NULL for a cycle review. The four text fields default to ''.
-- TODO: CREATE TABLE review_records (...)

-- metrics
--   §3.19. type is scale, number or boolean. position defaults to 0.
--   unit, min_value, max_value, scale_labels and archived_at may be NULL.
--   name is NOT unique. The min/max rules per type are checked in TypeScript later, not here.
-- TODO: CREATE TABLE metrics (...)

-- metric_entries
--   §3.20. value and note may be NULL. Three rules after the columns, all described in §3.20:
--     a UNIQUE (metric_id, entry_date) that INCLUDES deleted rows (so a plain UNIQUE, not a partial index),
--     a CHECK that id is metric_id, a colon, then entry_date (SQL joins text with ||),
--     a CHECK that a non-deleted row has a value.
--   One normal index: (entry_date).
-- TODO: CREATE TABLE metric_entries (...)

-- week_scores  (NOT an STD table: no rev, created_at, ...)
--   §3.15. week_id is both the primary key and a reference: week_id TEXT PRIMARY KEY REFERENCES weeks(id).
--   Column order: week_id, planned, completed, score, target, target_met, computed_at.
--   score and target_met may be NULL (nothing was planned that week). The rest are required.
-- TODO: CREATE TABLE week_scores (...)

-- change_log  (NOT an STD table)
--   §3.17. seq INTEGER PRIMARY KEY AUTOINCREMENT, entity, entity_id, op ('I', 'U' or 'D'), rev, at.
-- TODO: CREATE TABLE change_log (...)
