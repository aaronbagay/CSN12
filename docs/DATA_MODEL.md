# Data Model

**Project:** CSN-12
**Document:** Data Model | **Version:** 0.3 Draft | **Date:** 2026-12-15
**Related:** [SRS.md](SRS.md), [ARCHITECTURE.md](ARCHITECTURE.md), [CALENDAR_ENGINE.md](CALENDAR_ENGINE.md)

---

## 1. Conventions

- Engine: SQLite, `PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;`.
- Primary keys: `id TEXT` holding a UUIDv7 generated on device. Exceptions: `block_types` (fixed ids, §3.14) and `metric_entries` (derived id, §3.20), so that devices converge on merge.
- Standard columns on every entity table (called **STD** below): `rev INTEGER NOT NULL DEFAULT 1`, `created_at TEXT NOT NULL`, `updated_at TEXT NOT NULL`, `deleted_at TEXT NULL`, `device_id TEXT NOT NULL`.
- Time model: floating local. Date-times as `YYYY-MM-DDTHH:mm` (no offset, no `Z`). Dates as `YYYY-MM-DD`. `created_at`/`updated_at`/`deleted_at` are audit timestamps stored as UTC ISO-8601 with `Z` (they are not user-facing calendar times).
- Booleans: `INTEGER` 0/1. Enums: `TEXT` with `CHECK`.
- Weeks: `week_no` 1-13 (13 = review week). Lag measurement `week_no` 0-12 (0 = baseline).

## 2. Entity Relationship Overview

```
visions
cycles 1──* goals 1──* lag_indicators 1──* lag_measurements
              │
              └──* tactics ──* tasks *──1 weeks *──1 cycles
calendars 1──* events 1──* event_overrides
events/tasks 1──* reminders
cycles 1──* weeks 1──1 week_scores
cycles/weeks 1──* review_records
metrics 1──* metric_entries   (independent of cycles)
block_types ── referenced by events.block_type and tactics.block_type
settings, change_log, schema_migrations
```

## 3. Tables

### 3.1 settings
`key TEXT PK, value TEXT NOT NULL, updated_at TEXT`
Seeded keys: `device_id`, `week_start` (`1`=Mon; calendar display only, cycle weeks are always Monday-Sunday), `score_target` (`85`), `max_goals` (`3`), `plan_grace` (`end_of_day_1`), `count_adhoc_in_score` (`0`), `default_calendar_id`, `reminder_horizon_days` (`14`), `time_format` (`24h`/`12h`), `metrics_checkin_prompt` (`off`, or a time as `HH:mm`; default `off`).

### 3.2 visions (STD)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| scope | TEXT | `three_year` or `one_year`, unique among non-deleted |
| body | TEXT | |

### 3.3 cycles (STD)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| name | TEXT | |
| start_date | TEXT | Must be a Monday; day 1 of week 1 |
| end_date | TEXT | `start_date + 90 days` (last day of Week 13) |
| status | TEXT | `draft`, `active`, `review`, `closed` |
| score_target | REAL NULL | Overrides setting for this cycle |
| closed_at | TEXT NULL | |

Constraint: no overlapping `[start_date, end_date]` among non-deleted cycles (enforced in service and by a trigger).

### 3.4 weeks (STD)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| cycle_id | TEXT FK | |
| week_no | INTEGER | 1-13, unique per cycle |
| start_date, end_date | TEXT | 7-day span |
| plan_locked_at | TEXT NULL | |
| finalized_at | TEXT NULL | Set when the week ends; snapshot written |

Created together with the cycle (13 rows).

### 3.5 goals (STD)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| cycle_id | TEXT FK | |
| title, why, description | TEXT | |
| position | INTEGER | |
| outcome | TEXT NULL | `achieved`, `partial`, `not_achieved` (set in review) |
| outcome_note | TEXT NULL | |
| carry_over | INTEGER | 0/1 |
| source_goal_id | TEXT NULL | Goal this was carried from |

### 3.6 lag_indicators (STD)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| goal_id | TEXT FK | |
| name, unit | TEXT | |
| baseline, target | REAL | |
| direction | TEXT | `increase` or `decrease` |

### 3.7 lag_measurements (STD)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| lag_indicator_id | TEXT FK | |
| week_no | INTEGER | 0-12; unique per indicator |
| value | REAL | |
| recorded_on | TEXT | date |

### 3.8 tactics (STD)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| goal_id | TEXT FK | |
| title, description | TEXT | |
| weekly_target | INTEGER | ≥ 1 |
| preferred_days | TEXT NULL | e.g. `MO,WE,FR` |
| block_type | TEXT NULL | FK-like to `block_types.key` |
| active_from_week | INTEGER | Edits apply to weeks ≥ this |
| archived_at | TEXT NULL | |

### 3.9 tasks (STD)
Serves both general tasks (Google Tasks parity) and tactic occurrences.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| list_calendar_id | TEXT NULL FK calendars | Optional owning calendar |
| parent_id | TEXT NULL FK tasks | Subtask |
| title, notes | TEXT | |
| due_date | TEXT NULL | |
| due_time | TEXT NULL | `HH:mm` |
| status | TEXT | `open`, `done` |
| completed_at | TEXT NULL | |
| tactic_id | TEXT NULL FK | Non-null ⇒ counts toward the execution score |
| week_id | TEXT NULL FK | Required when `tactic_id` is set |
| added_after_lock | INTEGER | 0/1; excluded from score unless setting enabled |
| block_event_id | TEXT NULL FK events | Time block the task is placed in |

### 3.10 calendars (STD)
`id, name, color, visible INTEGER, is_default INTEGER, default_reminders TEXT (JSON array of minutes)`.

### 3.11 events (STD)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| calendar_id | TEXT FK | |
| title, description, location | TEXT | |
| all_day | INTEGER | |
| start_local | TEXT | `YYYY-MM-DDTHH:mm`; for all-day, `YYYY-MM-DDT00:00` |
| end_local | TEXT | Exclusive end; all-day end is the day after the last day |
| color | TEXT NULL | Overrides calendar color |
| block_type | TEXT NULL | `strategic`, `buffer`, `breakout` |
| rrule | TEXT NULL | RRULE body without `DTSTART` (e.g. `FREQ=WEEKLY;BYDAY=MO,WE`) |
| series_until | TEXT NULL | Denormalized last possible start (NULL = unbounded); used for range queries |
| series_parent_id | TEXT NULL | Set when created by "this and following" split |
| cycle_id | TEXT NULL FK | Optional link to a cycle |

Indexes: `(start_local)`, `(end_local)`, `(calendar_id, start_local)`, `(rrule IS NOT NULL, series_until)`. FTS5 virtual table `search_index(title, description, location, kind, ref_id)` kept in sync by triggers.

### 3.12 event_overrides (STD)
Exceptions to a recurring series.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| event_id | TEXT FK | Series master |
| original_start | TEXT | Identifies the instance (`YYYY-MM-DDTHH:mm`) |
| cancelled | INTEGER | 1 = instance removed (EXDATE) |
| title, description, location, color, start_local, end_local | NULL-able | Non-null fields override the master |

Unique `(event_id, original_start)`.

### 3.13 reminders (STD)
`id, owner_type ('event'|'task'), owner_id, offset_minutes INTEGER (minutes before start/due), method TEXT ('notification')`. For all-day events and date-only tasks the reference time is a configurable time of day (default 09:00).

### 3.14 block_types (STD)
Seeded with fixed ids (`strategic`, `buffer`, `breakout`) so devices converge on merge. User-editable; the three rows cannot be deleted. The values below are starter values, not hard-coded rules.

| key | label | default_minutes | min_minutes | max_minutes | per | days | description |
|---|---|---|---|---|---|---|---|
| strategic | Strategic Block | 180 | 180 | NULL | week (1) | any | Uninterrupted high-leverage goal work |
| buffer | Buffer Block | 30 | 30 | 60 | day | workdays | Low-value and reactive tasks |
| breakout | Breakout Block | 180 | NULL | 180 | week (1) | any | Work-free time |

Columns also include `id` (= `key`), `color`, `enabled`, and the STD columns.

### 3.15 week_scores
Snapshot written when a week finalizes.
`week_id PK/FK, planned INTEGER, completed INTEGER, score REAL NULL, target REAL, target_met INTEGER NULL, computed_at TEXT`.

### 3.16 review_records (STD)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| cycle_id | TEXT FK | |
| week_id | TEXT NULL FK | NULL ⇒ cycle-level (Week 13) review |
| kind | TEXT | `weekly` or `cycle` |
| went_well, went_poorly, lessons, adjustments | TEXT | |

### 3.17 change_log
`seq INTEGER PK AUTOINCREMENT, entity TEXT, entity_id TEXT, op TEXT ('I'|'U'|'D'), rev INTEGER, at TEXT`. Written by triggers. Not consumed in v1.

### 3.18 schema_migrations
`version INTEGER PK, name TEXT, applied_at TEXT, checksum TEXT`.

### 3.19 metrics (STD)
User-defined daily metrics (SRS §4.11). Not linked to goals or cycles. Never seeded.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| name | TEXT | Not unique; a duplicate name only warns |
| type | TEXT | `scale`, `number`, `boolean`; fixed once the metric has entries |
| unit | TEXT NULL | |
| min_value, max_value | REAL NULL | `scale`: both required, whole numbers, min < max. `number`: each optional. `boolean`: both NULL |
| scale_labels | TEXT NULL | `scale` only: JSON object of point to description, e.g. `{"0":"Usual","2":"Good"}` |
| position | INTEGER | Order in the check-in |
| archived_at | TEXT NULL | Set = hidden from the check-in; entries are kept |

### 3.20 metric_entries (STD)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | Derived, not a UUID: `<metric_id>:<entry_date>` |
| metric_id | TEXT FK | |
| entry_date | TEXT | `YYYY-MM-DD` |
| value | REAL NULL | `boolean` stored as 0/1. NULL only when the entry is cleared |
| note | TEXT NULL | |

Constraints: unique `(metric_id, entry_date)`, cleared rows included; `CHECK (id = metric_id || ':' || entry_date)`; `CHECK (deleted_at IS NOT NULL OR value IS NOT NULL)`. Index: `(entry_date)`.

"Not recorded" means there is no row, or only a cleared one. Metric names, values and notes are not added to `search_index`.

## 4. Derived Values (queries, not columns)

| Value | Definition |
|---|---|
| Planned (week) | `COUNT(tasks)` where `week_id = W`, `tactic_id NOT NULL`, `deleted_at IS NULL`, and (`added_after_lock = 0` or setting `count_adhoc_in_score = 1`) |
| Completed (week) | Same set with `status = 'done'` |
| Week score | `ROUND(completed * 100.0 / planned, 1)`; NULL when planned = 0 |
| Cycle cumulative score | `SUM(completed) * 100.0 / SUM(planned)` over the cycle's weeks with planned > 0 |
| Lag progress | `(latest - baseline) / (target - baseline)`, clamped for display; latest = highest `week_no` measurement, else baseline |
| Block compliance (week) | Count of events by `block_type` in the week vs `block_types` rules |
| Metric chart position | `(value - min) / (max - min)`. A missing limit is replaced by the lowest or highest value in the selected date range; 0.5 when min = max. Dates not recorded are NULL (a gap) |

## 5. Integrity Rules

1. `cycles.start_date` must be a Monday; `end_date = start_date + 90 days`.
2. A `closed` cycle and all its children are read-only (service-level guard plus trigger).
3. After `weeks.plan_locked_at` is set, tasks with `tactic_id` in that week cannot be soft-deleted or have `tactic_id`/`week_id` changed.
4. `tasks.week_id` must belong to the same cycle as `tasks.tactic_id`'s goal.
5. Every write increments `rev`, sets `updated_at` and `device_id` (repository choke point). Exception: merge import (§7.1).
6. Once `weeks.finalized_at` is set, tactic tasks in that week are read-only (`WEEK_FINALIZED`) and its `week_scores` row is fixed. Merge import is exempt: guard triggers skip when the merge-session flag is set, and affected snapshots are recomputed.
7. Metrics and their entries are exempt from rules 2, 3 and 6: no lock, finalized week or closed cycle blocks a write to them.
8. A metric entry's value must fit its metric's type and range, and `entry_date` cannot be after today. Both are checked in the service when the user saves, so existing entries survive a later range change. Merge import does not re-check them.
9. Clearing a metric entry sets `deleted_at` and sets `value` and `note` to NULL, so nothing personal stays in the row. Entering that date again updates the same row (`deleted_at` = NULL, `rev` + 1). Purge skips cleared entries: if one were removed, a new entry would restart at `rev` 1 and lose the next merge to another device's older clear.

## 6. Migrations

- Files `src/data/migrations/NNNN_name.sql`, applied in order inside a transaction, recorded in `schema_migrations` with checksum.
- A copy of the DB file (desktop) or an export snapshot (Android) is taken before any migration.
- Forward-only; a failed migration rolls back and the app opens read-only with an error screen offering restore.

## 7. Backup Format (JSON)

```json
{
  "format": "csn12-backup",
  "version": 1,
  "exported_at": "2026-12-15T07:45:00Z",
  "schema_version": 1,
  "device_id": "…",
  "tables": { "cycles": [ … ], "goals": [ … ], "events": [ … ] }
}
```

Import validates `format` and `schema_version`, runs inside a transaction, and replaces or merges per user choice (§7.1). An export with a password wraps this JSON as described in §7.3.

### 7.1 Scope and Merge Rules

**Exported:** all STD tables, `block_types`, and `settings` (excluding `device_id`). **Not exported:** `week_scores` (recomputed), `change_log`, `schema_migrations`.

**Replace:** takes an automatic pre-import backup, wipes local data, loads the file. The local `device_id` is kept.

**Merge** (per row by `id`; `settings` are not merged):

1. Row absent locally: insert (tombstones included).
2. Row present: keep the one with the higher `rev`; on a tie the later `updated_at`; on a further tie the higher `device_id`.
3. Incoming rows are written unchanged (`rev`, `updated_at`, `device_id` are not re-stamped).
4. Integrity: a row whose parent is missing, or that would break a uniqueness rule (overlapping cycles, `weeks(cycle_id, week_no)`, `visions.scope`, `event_overrides(event_id, original_start)`, `metric_entries(metric_id, entry_date)`), is rejected and listed; the local row is kept.
5. Tables are processed in dependency order inside one transaction (for example `metrics` before `metric_entries`); the operation is idempotent.
6. Afterwards: recompute `week_scores` for affected finalized weeks, rebuild the search index, run `ReminderService.replan()`.
7. Result is a summary: inserted, updated, deleted, skipped, rejected.

Known limitation: winner selection is per row, so if two devices edit different fields of the same row, one device's field edit is lost. Per-field merge is a later candidate.

For metric entries this means that when two devices record the same metric and date, the entry changed more times wins, even if the other was entered later; a clear counts as a change. If one device changes a metric's type while another already has entries for it, those entries are kept as they are. Setting up metrics on one device and merging before logging on another avoids the second case.

### 7.2 v2 Change Files (Syncthing)

The v2 files live in the shared folder `csn12/`. `<id>` is a `device_id`.

**`changes-<id>.jsonl`** (one writer: device `<id>`). Line 1 is a header; later lines are changes.

```
{"v":1,"type":"header","device_id":"<id>","snapshot":false,"through_seq":0}
{"v":1,"seq":41,"table":"tasks","id":"<uuid>","rev":3,"updated_at":"2027-01-05T09:12","device_id":"<id>","deleted_at":null,"row":{ ...all columns... }}
```

- `seq` increases by 1 per line and is never reused. A tombstone is a line with `deleted_at` set (the row is still included).
- Source: `change_log` entries not yet written. The line carries the full current row, so a reader needs no earlier lines for that `id`.
- `snapshot: true` with `through_seq = N` means the file was compacted: it holds the latest line per `id` up to `N`, followed by newer lines.

**`cursor-<id>.json`** (one writer: device `<id>`):

```
{"v":1,"device_id":"<id>","read":{"<peer_id>":41},"retired":["<old_id>"],"merged_at":"2027-01-05T09:15"}
```

**Reader rules:** read each peer file from its stored cursor; if the header is a snapshot with `through_seq` above the cursor, re-read the whole file. Apply lines with the §7.1 merge rules in dependency order inside one transaction, then store the new cursor locally and write it to the cursor file. Idempotent by construction.

**Compaction rule:** a device may drop lines up to `N` from its own file when every device not listed in any `retired` set has `read[<id>] >= N`. Tombstones are kept in the snapshot. Writes use a temp file and rename.

**Join and retire:** a fresh install has no cursor and reads every peer file in full. Retiring a device adds its id to the retiring device's own `retired` list; a retired device is ignored by the compaction rule.

### 7.3 Password-Protected Backup

```json
{
  "format": "csn12-backup-encrypted",
  "version": 1,
  "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "<base64, 16 bytes>" },
  "cipher": { "name": "AES-GCM", "iv": "<base64, 12 bytes>" },
  "data": "<base64: encrypted §7 JSON with its authentication tag>"
}
```

Everything from the §7 JSON, including `device_id` and `exported_at`, is inside `data`. Salt and IV are new for every export. Method: TDD §4.11.
