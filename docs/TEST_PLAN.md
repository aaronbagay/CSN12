# Test Plan

**Project:** CSN-12
**Document:** Test Plan | **Version:** 0.3 Draft | **Date:** 2026-12-15
**Related:** [SRS.md](SRS.md), [CALENDAR_ENGINE.md](CALENDAR_ENGINE.md), [TDD.md](TDD.md), [DATA_MODEL.md](DATA_MODEL.md)

---

## 1. Objectives

Verify every SRS requirement with formal, repeatable test cases (no eyeballed checks). Domain rules are tested as pure functions; persistence against real SQLite; UI and platform behavior on all three target platforms.

## 2. Strategy

| Level | Tooling (proposed) | Scope |
|---|---|---|
| Unit | Vitest | Domain: time math, cycle math, recurrence, layout, scoring, block rules, ICS |
| Integration | Vitest + Node SQLite adapter running the real migrations | Repositories, services, transactions, migrations, backup |
| Component | Vitest + DOM testing library | Views and interaction logic (drag math, forms) |
| End-to-end | WebDriver via `tauri-driver` (Windows, Linux) | Full flows on the packaged desktop app |
| Android | Instrumented tests + physical device checklist | Reminders, permissions, boot, touch interaction |
| Non-functional | Benchmarks, static scans | Performance, offline, privacy |

Determinism: all tests inject `Clock` and `IdGen`; no test reads the real time.

## 3. Environments

| ID | Environment |
|---|---|
| ENV-WIN | Windows 11 (26H2), WebView2 |
| ENV-LIN | The two development machines, both KDE Plasma, WebKitGTK: **Kali** and **Fedora**. Each is tested in an **X11** session and a **Wayland** session (four combinations) for the week grid, drag-to-move, tray, and notifications |
| ENV-AND-LOW | Android emulator at API 31 (Android 12), the `minSdk` |
| ENV-AND-HIGH | Motorola Razr+ (2024), Android 17, main screen (exact-alarm permission behavior) |
| ENV-NODE | Node LTS (unit and integration) |
| ENV-TZ | The recurrence suite (§5.2) runs under `TZ` = America/Regina (no DST), America/Toronto (DST), UTC and Pacific/Auckland. The Toronto run is mandatory: it is the one that catches local-time bugs |

## 4. Fixtures and Criteria

**Standard fixture:** week start Monday; cycle "C1" starting **2027-01-04** (Week 1 = Jan 4-10 … Week 12 = Mar 22-28, Week 13 = Mar 29-Apr 4); target 85; one calendar "Personal" (default).

**Entry:** build green; migrations apply on an empty DB.
**Exit (per release):** all *M* cases pass on ENV-WIN, ENV-LIN (both machines), ENV-AND-HIGH; no open Sev-1/2 defects; coverage floors: domain ≥ 90% lines, services ≥ 80%, repositories ≥ 80%.

Case format: **ID | Req | Level | Setup → Action | Expected.**

## 5. Test Cases

### 5.1 Cycles and Vision

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-CY-01 | FR-CY-01 | Unit | Create cycle, start 2027-01-04 | `end_date` = 2027-04-04; 13 weeks; W1 = 01-04..01-10; W12 = 03-22..03-28; W13 = 03-29..04-04 |
| TC-CY-02 | FR-CY-01 | Unit | Create cycle with start 2027-01-05 (Tuesday) | Rejected, `CYCLE_START_INVALID` |
| TC-CY-03 | FR-CY-02 | Int | C1 exists → create cycle starting 2027-03-29 | Rejected, `CYCLE_OVERLAP`. Starting 2027-04-05 → accepted |
| TC-CY-04 | FR-CY-03 | Int | C1 draft; clock 2027-01-03 → run Maintenance; clock 2027-01-04; clock 2027-03-29; call `closeCycle` | Status: `draft` → `active` → `review` → `closed` at each step |
| TC-CY-05 | FR-CY-03 | Int | C1 active on 2027-01-10; clock jumps to 2027-02-10; run Maintenance | Weeks 1-5 finalized with snapshots (week 5 ended 02-07); status `active`; week 6 (current) not finalized |
| TC-CY-06 | FR-CY-04 | Int | Save 3-year and 1-year vision; edit each; attempt second `one_year` | Texts persist and update; duplicate scope rejected |
| TC-CY-07 | FR-CY-05 | Unit | C1, clock 2027-02-03 | Progress = "Week 5 of 12, day 31 of 84" |

### 5.2 Recurrence (table-driven; all starts at 09:00 unless noted; run through the `RecurrenceEngine` wrapper with `rrule-temporal`, on ENV-TZ, in Node and in a real WebView)

| ID | Req | Lvl | Rule and start | Expected instance dates |
|---|---|---|---|---|
| TC-REC-01 | FR-CAL-04 | Unit | `FREQ=DAILY;COUNT=3`, 2027-01-04 | 01-04, 01-05, 01-06 |
| TC-REC-02 | FR-CAL-04 | Unit | `FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6`, 2027-01-04 | 01-04, 01-06, 01-08, 01-11, 01-13, 01-15 |
| TC-REC-03 | FR-CAL-04 | Unit | `FREQ=WEEKLY;INTERVAL=2;BYDAY=TU;COUNT=3`, 2027-01-05 | 01-05, 01-19, 02-02 |
| TC-REC-04 | FR-CAL-04 | Unit | `FREQ=MONTHLY;BYDAY=2TU;COUNT=3`, 2027-01-12 | 01-12, 02-09, 03-09 |
| TC-REC-05 | FR-CAL-04 | Unit | `FREQ=MONTHLY;BYMONTHDAY=31;COUNT=3`, 2027-01-31 | 01-31, 03-31, 05-31 (short months skipped) |
| TC-REC-06 | FR-CAL-04 | Unit | `FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3`, 2027-01-31 | 01-31, 02-28, 03-31 |
| TC-REC-07 | FR-CAL-04 | Unit | `FREQ=YEARLY;COUNT=2`, 2028-02-29 | 2028-02-29, 2032-02-29 |
| TC-REC-08 | FR-CAL-04 | Unit | `FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=3`, 2027-01-29 | 01-29, 02-26, 03-31 |
| TC-REC-09 | FR-CAL-04 | Unit | `FREQ=DAILY;UNTIL=2027-01-06T23:59`, 2027-01-04 | 01-04, 01-05, 01-06 |
| TC-REC-10 | FR-CAL-04 | Unit | `FREQ=WEEKLY;BYDAY=MO` unbounded from 2027-01-04; range [02-01T00:00, 02-08T00:00) | Only 02-01 (02-08 excluded, range end exclusive) |
| TC-REC-11 | FR-CAL-04 | Unit | Daily 22:00-02:00 next day, COUNT=2 from 2027-01-04; range [01-05T00:00, 01-05T12:00) | Only the instance starting 01-04T22:00 |
| TC-REC-12 | FR-CAL-04 | Unit | Unbounded daily; range spanning 100 years | Result capped at 10,000 instances with `truncated = true` |
| TC-REC-13 | FR-CAL-04 | Unit | `FREQ=HOURLY` | Rejected, `UNSUPPORTED_RRULE` naming `HOURLY` |
| TC-REC-14 | FR-CAL-17 | Unit | Run with `TZ=America/Toronto`: daily 02:30 including 2027-03-14 | Stored start unchanged; 03-14 instance displayed at 03:30; no duplicate or missing day |
| TC-REC-15 | FR-CAL-04 | Unit | Preset "Every weekday" | Rule = `FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR` |
| TC-REC-16 | FR-CAL-04 | Unit | `FREQ=MONTHLY;BYDAY=-1FR;COUNT=3`, 2027-01-29 | 01-29, 02-26, 03-26 |
| TC-REC-17 | FR-CAL-04 | Unit | `FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29;COUNT=2`, 2028-02-29 | 2028-02-29, 2032-02-29 |
| TC-REC-18 | FR-CAL-04 | Unit | `FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=4`, 2027-01-04 | 01-04, 01-06, 01-18, 01-20 |
| TC-REC-19 | FR-CAL-17 | Unit | `FREQ=DAILY;COUNT=7`, 2027-03-11, under every ENV-TZ zone | 03-11 to 03-17, each at 09:00; identical in all four zones |
| TC-REC-20 | FR-CAL-04 | Unit | Unbounded `FREQ=DAILY` from 2027-01-01; range 2037-06-01 to 2037-07-14 | 43 instances, no error, completes in ≤ 50 ms (spike: under 1 ms) |
| TC-REC-21 | FR-CAL-04 | Unit | Stub the engine to throw its iteration-limit error | Wrapper returns the instances found so far with `truncated = true`; no exception reaches the caller |

### 5.3 Edit and Delete Scopes

Series S: daily 09:00, `COUNT=5` from 2027-01-04 (Jan 4-8).

| ID | Req | Lvl | Action | Expected |
|---|---|---|---|---|
| TC-SCP-01 | FR-CAL-05 | Int | Edit title of Jan 6, scope *this event* | Override at `01-06T09:00`; Jan 6 shows new title with `isException`; others unchanged |
| TC-SCP-02 | FR-CAL-05 | Int | Move Jan 6 to 14:00, scope *this event* | Override keeps `originalStart` 01-06T09:00 and new start 14:00; 5 instances still |
| TC-SCP-03 | FR-CAL-05 | Int | Delete Jan 5, scope *this event* | Instances: Jan 4, 6, 7, 8 |
| TC-SCP-04 | FR-CAL-05 | Int | Edit title of Jan 6, scope *this and following* | Original series ends before Jan 6 (Jan 4, 5); new series Jan 6, 7, 8 (3 instances) with new title and `series_parent_id` = original |
| TC-SCP-05 | FR-CAL-05 | Int | Edit first instance (Jan 4), scope *this and following* | Same result as *all events* (single series, no parent split) |
| TC-SCP-06 | FR-CAL-05 | Int | Override title on Jan 6, then change time to 10:00, scope *all events* | All 5 at 10:00; Jan 6 keeps its title override |
| TC-SCP-07 | FR-CAL-05 | Int | Override on Jan 6 (Wednesday); change rule to weekly Mondays, scope *all events* | Override dropped; user warned beforehand; instances follow the new rule |
| TC-SCP-08 | FR-CAL-05 | Int | Delete Jan 6, scope *this and following* | Instances: Jan 4, 5 |
| TC-SCP-09 | FR-CAL-05 | Int | Series `COUNT=2`; delete each instance with scope *this event* | Series is soft-deleted after the last instance is cancelled |
| TC-SCP-10 | FR-CAL-05 | Int | Delete series, scope *all events* | Master and overrides soft-deleted; no instances in any range |

### 5.4 Layout and Interaction

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-LAY-01 | FR-CAL-07 | Unit | A 09:00-10:00, B 09:30-10:30, C 10:00-11:00 | One cluster, 2 columns; A col 0, B col 1, C col 0; widths 50% |
| TC-LAY-02 | FR-CAL-07 | Unit | A 09:00-10:00, D 10:00-11:00 | Two clusters (touching ≠ overlapping); both 100% wide |
| TC-LAY-03 | FR-CAL-07 | Unit | Three events all 09:00-10:00 | 3 columns, each 33.3% |
| TC-LAY-04 | FR-CAL-07 | Unit | A 09:00-12:00, B 09:00-10:00, C 11:00-12:00 | A col 0; B and C col 1; widths 50% |
| TC-LAY-05 | FR-CAL-03 | Unit | All-day lane: X Jan 4-6, Y Jan 5, Z Jan 7 | X lane 0, Y lane 1, Z lane 0 |
| TC-LAY-06 | FR-CAL-03 | Unit | Month grid, week start Mon; all-day event Jan 8 (Fri) to Jan 12 (Tue) | Two segments: Jan 8-10 and Jan 11-12 with continuation markers |
| TC-LAY-07 | FR-CAL-01 | Comp | Month cell capacity 3; 5 events on one day | 2 events shown plus "+3 more" |
| TC-LAY-08 | FR-CAL-06 | Unit | Drag start 09:00 by +22 min; separately +23 min (15-min snap) | 09:15; 09:30 |
| TC-LAY-09 | FR-CAL-06 | Unit | Resize 09:00-10:00 end to 09:05 | End clamps to 09:15 (min duration 15) |
| TC-LAY-10 | FR-CAL-06 | Comp | Drag timed event into the all-day lane of Jan 6; then back | Becomes all-day on Jan 6; reverse restores a timed event |
| TC-LAY-11 | FR-CAL-06 | E2E | Drag event from Mon 09:00-10:00 to Wed 14:00 | Starts Wed 14:00, ends 15:00 (duration kept) |
| TC-LAY-12 | FR-CAL-06 | E2E | Drag-select 13:00-14:30 on an empty grid area | Create dialog prefilled with 13:00-14:30 |
| TC-LAY-13 | FR-CAL-06 | And | Long-press then drag on touch device | Event moves; scroll does not trigger a drag |

### 5.5 Goals, Lag and Lead Indicators

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-GT-01 | FR-GT-01 | Int | `max_goals = 3`; add a 4th goal | Saved with a warning |
| TC-GT-02 | FR-GT-02 | Int | Create goal with title, why, description; reorder two goals | Fields persist; `position` updated |
| TC-GT-03 | FR-GT-03 | Int | Add lag indicator (name, unit, baseline 80, target 70, `decrease`) | Persisted with all fields |
| TC-GT-04 | FR-GT-03 | Unit | Lag indicator with baseline = target | Rejected |
| TC-GT-05 | FR-GT-04 | Int | Record measurement for week 0; week 12; week 13 | Week 0 and 12 accepted; 13 rejected |
| TC-GT-06 | FR-GT-04, 05 | Unit | Measurements recorded in order week 5 (75), week 0 (80), week 2 (78) | Latest = week 5 value 75 |
| TC-GT-07 | FR-GT-05 | Unit | Baseline 80, target 70, latest 75 | Progress 50% |
| TC-GT-08 | FR-GT-05 | Unit | Baseline 0, target 12000, latest 3000 | Progress 25% |
| TC-GT-09 | FR-GT-05 | Unit | Baseline 0, target 100, latest 120 | Progress 100%, `exceeded = true`, raw 120 stored |
| TC-GT-10 | FR-GT-06 | Int | Add tactic target 3, preferred `MO,WE,FR`, block type strategic; target 0 | First saved; second rejected |
| TC-GT-11 | FR-GT-07 | Int | Week 5 locked; change tactic target 3 → 4 | Weeks 1-5 keep 3; `active_from_week` = 6; week 6+ plans use 4 |
| TC-GT-12 | FR-GT-08 | Unit | Week 3: 6 of 7 tactic tasks done, lag value 76; week 4 no lag value | Week 3: lead 85.7 and lag 76; week 4: lead computed, lag null |

### 5.6 Weekly Plan

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-WP-01 | FR-WP-01 | Int | Tactic A target 3 preferred `MO,WE,FR`; B target 2; C target 1 → generate W1 | 6 tasks; A due Jan 4, 6, 8; B and C have no due date |
| TC-WP-02 | FR-WP-01 | Int | Tactic target 4 preferred `TU,TH` | 4 tasks; 2 due Tue and Thu; 2 unscheduled |
| TC-WP-03 | FR-WP-01 | Int | Run generation twice | Still 6 tasks |
| TC-WP-04 | FR-WP-01 | Int | Raise A target 3 → 4 before lock; regenerate | A has 4 tasks (not 7) |
| TC-WP-05 | FR-WP-02 | Int | `lockWeek(W1)` | `plan_locked_at` set |
| TC-WP-06 | FR-WP-02 | Int | Grace = end of day 1; clock 2027-01-04T23:59 then 2027-01-05T00:00 | Unlocked at first; auto-locked at second |
| TC-WP-07 | FR-WP-03 | Int | Locked week; delete a tactic task | Rejected, `PLAN_LOCKED` |
| TC-WP-08 | FR-WP-03 | Int | Locked week; move a task from Tue to Thu; move to next week | Thursday accepted; next week rejected, `TASK_OUT_OF_WEEK` |
| TC-WP-09 | FR-WP-04 | Int | Locked week; add ad hoc task | `added_after_lock = 1`; not in planned count (counted when setting on) |
| TC-WP-10 | FR-WP-05 | Comp | Plan view for W1 | Occurrences grouped by goal then by day; checkbox toggles completion |
| TC-WP-11 | FR-WP-06 | Int | Save weekly review for W1 with all four text fields | Record retrievable and editable |
| TC-WP-12 | FR-WP-07 | Comp | Clock 2027-01-05 | Daily view lists that day's tactic tasks, blocks and due tasks |
| TC-WP-13 | FR-WP-08 | Int | W1 finalized (clock 2027-01-11); complete, then uncomplete, a W1 tactic task | Both rejected, `WEEK_FINALIZED`; score and snapshot unchanged |
| TC-WP-14 | FR-WP-08 | Int | W1 finalized; reschedule a W1 task; delete one; add an ad hoc task to W1 | Each rejected, `WEEK_FINALIZED` |
| TC-WP-15 | FR-WP-08 | Int | W1 finalized, cycle active; save the W1 weekly review; record the W1 lag measurement | Both accepted; after `closeCycle` both rejected, `CYCLE_CLOSED` |
| TC-WP-16 | FR-WP-08 | Int | Clock 2027-01-10T23:59 then 2027-01-11T00:00; run Maintenance each time | W1 editable at first; finalized with snapshot at the second |
| TC-WP-17 | FR-WP-08, FR-NT-05 | Int | Hidden tray process; injected clock crosses local midnight 2027-01-10 → 01-11 | Midnight timer runs Maintenance: W1 finalized without the window being opened |

### 5.7 Execution Scoreboard

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-SB-01 | FR-SB-01, 02 | Unit | 7 planned, 6 done; target 85 | 85.7; target met |
| TC-SB-02 | FR-SB-01, 02 | Unit | 7 planned, 5 done | 71.4; not met |
| TC-SB-03 | FR-SB-01 | Unit | 0 planned | `null` (n/a); excluded from cumulative |
| TC-SB-04 | FR-SB-03 | Unit | W1 3/4, W2 9/10 | Cumulative 85.7 (12/14), not the weekly mean 82.5 |
| TC-SB-05 | FR-SB-02 | Unit | 20 planned, 17 done | 85.0; met (threshold inclusive) |
| TC-SB-06 | FR-SB-01, FR-WP-04 | Int | 5 locked tasks (4 done) + 2 ad hoc done | 80.0 (4/5); with `count_adhoc_in_score` on: 6/7 = 85.7 |
| TC-SB-07 | FR-SB-05 | Int | Complete a task, then uncomplete it | Score updates after each action within the same transaction |
| TC-SB-08 | FR-SB-05 | Int | Week ends (clock past end); `finalizeDueWeeks` | `week_scores` row written with planned, completed, score, target; `finalized_at` set once |
| TC-SB-09 | FR-SB-04 | Unit | G1: tactic A 3/3, B 1/2; G2: tactic C 2/2 | G1 80.0, G2 100.0, week 85.7; per-tactic A 100.0, B 50.0, C 100.0 |
| TC-SB-10 | FR-SB-06 | Unit | Cycle at week 4 | Series for weeks 1-12: weeks 1-4 values, weeks 5-12 `null`; target line 85 |
| TC-SB-11 | FR-SB-02 | Int | Cycle `score_target` 90; score 85.7 | Not met |
| TC-SB-12 | FR-SB-02 | Int | Setting target 80; score 85.7 | Met |
| TC-SB-13 | FR-SB-07 | Comp | Goal with lag 50% progress | Lag panel shows 50% with latest value and unit |

### 5.8 Time Blocks

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-TB-01 | FR-TB-01, 02 | Int | Fresh DB | `block_types` has strategic (180 min), buffer (30-60, default 30), breakout (max 180) |
| TC-TB-02 | FR-TB-02, 03 | Unit | Strategic 09:00-12:00; then 09:00-11:00 | No warning; `STRATEGIC_TOO_SHORT` (event still saved) |
| TC-TB-03 | FR-TB-02, 03 | Unit | Breakout 4 hours | `BREAKOUT_TOO_LONG`, saved |
| TC-TB-04 | FR-TB-02, 03 | Unit | Buffer 45 min; 90 min; 15 min | OK; `BUFFER_OUT_OF_RANGE`; `BUFFER_OUT_OF_RANGE` |
| TC-TB-05 | FR-TB-04 | Unit | Week with no blocks | `MISSING_STRATEGIC`, `MISSING_BREAKOUT`, and `MISSING_BUFFER_DAY` for Mon-Fri (5) |
| TC-TB-06 | FR-TB-05 | Unit | Recurring buffer `FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR`, 30 min | No buffer warnings for that week |
| TC-TB-07 | FR-TB-06 | Unit | Strategic 09:00-12:00 + meeting 10:00-11:00; then meeting 12:00-13:00 | `BLOCK_OVERLAP`; no warning for the adjacent meeting |
| TC-TB-08 | FR-TB-03 | Int | Set strategic `min_minutes` to 120; create 120-min strategic | No warning |
| TC-TB-09 | FR-TB-07 | Int | Drop a tactic task into a strategic block | `tasks.block_event_id` = block id; task still counted for scoring |
| TC-TB-10 | FR-TB-01 | E2E | One of each block type in a week | Three visibly distinct colors; legend lists them |
| TC-TB-11 | FR-TB-06 | Unit | Two block instances overlapping | `BLOCK_BLOCK_OVERLAP` |
| TC-TB-12 | FR-TB-02, 04 | Unit | Workdays set to Mon-Sat; no buffers | `MISSING_BUFFER_DAY` ×6 |
| TC-TB-13 | FR-TB-03 | Int | Edit label, color, limits and days of a type; disable breakout; try to delete a seeded type | Edits persist after restart; disabled type yields no `MISSING_BREAKOUT`; deletion rejected |
| TC-TB-14 | FR-TB-06 | Unit | Strategic block on Monday + all-day event on Monday | No `BLOCK_OVERLAP` |

### 5.9 Week 13 Review and Transition

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-RV-01 | FR-RV-01 | Int | Clock 2027-03-29; run Maintenance | C1 status `review`; review wizard offered on open |
| TC-RV-02 | FR-RV-02 | Int | C1 with known scores | Summary lists 12 weekly scores, cumulative score, lag outcome per goal, completion per tactic |
| TC-RV-03 | FR-RV-03, 06 | Int | Two goals; only one has an outcome → `closeCycle` | Rejected, `GOAL_OUTCOME_MISSING`; after both set → allowed |
| TC-RV-04 | FR-RV-04 | Int | Save cycle reflection; separately close with empty reflection | Saved with `kind = cycle`; empty → warning but allowed |
| TC-RV-05 | FR-RV-05 | Int | Goal G1 `carry_over`, G2 not; lag latest = 75; create next draft | Draft starts 2027-04-05; G1 copied with `source_goal_id`, tactics copied, lag baseline 75 (editable); G2 not copied |
| TC-RV-06 | FR-RV-05 | Int | Strategic block series every Tuesday, no `UNTIL` | New master in the draft cycle; first instance 2027-04-06 |
| TC-RV-07 | FR-RV-06 | Int | Closed cycle; edit a goal | Rejected, `CYCLE_CLOSED`; all data still readable |
| TC-RV-08 | FR-RV-08 | Comp | Two closed cycles | History list shows each cycle with final score and goal outcomes |
| TC-RV-09 | FR-RV-07 | Int | C1 enters review | Events "Cycle review" and "Plan next cycle" exist in week 13 and are editable |
| TC-RV-10 | FR-RV-05 | Int | `createNextCycleDraft` while C1 is `active` | Rejected |
| TC-RV-11 | FR-CY-03 | Int | Draft cycle starting 2027-04-05; clock reaches that day | Status becomes `active` |

### 5.10 Persistence and Backup

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-DP-01 | FR-DP-01 | E2E | Create event, task, goal; restart the app | All present |
| TC-DP-02 | FR-DP-02 | Int | Force the reminder insert to throw while creating an event | No event row remains |
| TC-DP-03 | FR-DP-03 | Int | Apply a test migration v1 → v2 | Pre-migration backup exists; `schema_migrations` updated with checksum |
| TC-DP-04 | FR-DP-03 | Int | Migration with a failing statement | Rolled back; app opens read-only offering restore |
| TC-DP-05 | FR-DP-04 | Int | Export JSON, wipe DB, import | Row counts and per-table checksums equal the original |
| TC-DP-06 | FR-DP-04 | Int | Import file with wrong `format` or newer `schema_version` | Rejected; DB unchanged |
| TC-DP-07 | FR-DP-05 | Int | Delete an event; query; run purge | `deleted_at` set and excluded from queries; purge removes the row |
| TC-DP-08 | FR-DP-06 | Int | Insert, update, delete an entity | `rev` increments each write; `updated_at`, `device_id` stamped; `change_log` has I, U, D rows |
| TC-DP-09 | FR-DP-07 | Manual | Locate the DB on each platform | In the platform's standard app data directory |
| TC-DP-10 | NFR-05 | Int | Kill the process mid-transaction (child process) | Reopen succeeds, `integrity_check` = ok, partial transaction absent |
| TC-DP-11 | FR-DP-04 | Int | Merge import where the file row has higher `rev`, another lower | Higher-`rev` row wins in each case |
| TC-DP-12 | FR-SY-01 | Int | Export on device A; Replace-import on device B | B matches A (row counts, per-table checksums); B keeps its own `device_id` |
| TC-DP-13 | FR-SY-02 | Unit | Same `id`: local rev 3 vs incoming rev 4; then local rev 4 vs incoming rev 3 | Incoming wins; local kept |
| TC-DP-14 | FR-SY-02 | Unit | Same `id`, rev 3 both: incoming `updated_at` later; then equal `updated_at` with `device_id` "B" vs "A" | Incoming wins; the row from "B" wins |
| TC-DP-15 | FR-SY-02 | Int | Local live row rev 2; incoming tombstone rev 3; then incoming tombstone rev 2 with older `updated_at` | Row deleted; local live row kept |
| TC-DP-16 | FR-SY-03 | Int | Merge the same file twice; then inject a failure midway through a merge | Second run: summary all skipped, checksums unchanged; failed merge applies nothing |
| TC-DP-17 | FR-SY-04 | Int | Incoming cycle overlapping a local cycle; incoming goal whose cycle is missing | Both rejected and listed; local rows untouched |
| TC-DP-18 | FR-SY-05 | Int | Merge brings extra completed tasks into a finalized week | Tasks applied despite the guard; `week_scores` recomputed |
| TC-DP-19 | FR-SY-01, 02 | Int | A creates event e1, B creates event e2; exchange files both ways with Merge | Both devices hold e1 and e2 with identical checksums |
| TC-DP-20 | FR-DP-08 | Int | Export with password "pässword"; Replace-import into an empty DB; Merge-import into another DB | Both succeed; row counts and per-table checksums equal the original |
| TC-DP-21 | FR-DP-08 | Int | Import that file with no password; with a wrong one; with the right one after changing one byte of `data` | `BACKUP_PASSWORD_REQUIRED`; `BACKUP_DECRYPT_FAILED`; `BACKUP_DECRYPT_FAILED`. DB unchanged each time |
| TC-DP-22 | FR-DP-08 | Int | DB holds a metric "Focus" with the note "sample note"; export twice with the same password; search both files, `settings` and logs | No metric name, note or password found; the two files differ |
| TC-DP-23 | FR-DP-08 | Comp | Export screen: leave the password empty; enter two that differ; enter two that match | Plain-JSON notice; export blocked; export allowed after the cannot-be-recovered warning |
| TC-DP-24 | FR-DP-08 | Dev | Export with a password on each of WIN, LIN and AND; import each file on the other two | All six imports succeed |

### 5.11 Reminders and Notifications

| ID | Req | Lvl | Env | Setup → Action | Expected |
|---|---|---|---|---|---|
| TC-NT-01 | FR-NT-01 | Dev | WIN, LIN, AND | Event 09:00 with a 10-minute reminder | Notification at 08:50 on each platform |
| TC-NT-02 | FR-CAL-09 | Int | NODE | Event with reminders 10 min and 1 day | Two scheduled fire times |
| TC-NT-03 | FR-CAL-09 | Int | NODE | Calendar default reminder 15 min; create event | Event gets the 15-minute reminder |
| TC-NT-04 | FR-CAL-09 | Unit | NODE | All-day event Jan 5, reminder 1 day before, reference time 09:00 | Fires 2027-01-04T09:00 |
| TC-NT-05 | FR-NT-02 | Dev | AND-HIGH | Exact alarm permission granted | Alarms registered as exact; fire within the minute |
| TC-NT-06 | FR-NT-02 | Dev | AND-HIGH | Permission denied | Explanation sheet shown, then settings screen; if still denied: inexact alarms plus a persistent banner; after granting, banner clears and alarms re-registered exact |
| TC-NT-07 | FR-NT-03 | Dev | AND | Schedule reminder, reboot without opening the app | Notification still fires |
| TC-NT-08 | FR-NT-03 | Dev | AND | Change device time; update the app package | Alarms re-registered; times keep wall-clock semantics |
| TC-NT-09 | FR-NT-01 | Int | NODE | Unbounded daily event with a reminder | Only the next 14 days scheduled; total ≤ 200 |
| TC-NT-10 | FR-NT-01 | Int | NODE | Edit one event after scheduling | Only that event's reminders are cancelled and re-added |
| TC-NT-11 | FR-NT-05 | Dev | WIN, LIN | Close the window while the tray icon is active | Window hides, process stays, reminder still fires |
| TC-NT-12 | FR-NT-01 | Dev | AND-HIGH | Deny `POST_NOTIFICATIONS` | In-app message explains and links to settings |
| TC-NT-13 | FR-NT-04 | Dev | WIN, LIN, AND | Enable morning daily plan prompt at 07:30 | Notification at 07:30 |
| TC-NT-14 | FR-NT-05 | Dev | WIN, LIN | Choose Quit from the tray menu | Notice that reminders will stop; process exits; no reminder fires |
| TC-NT-15 | FR-NT-05 | Dev | WIN, LIN | "Start at login" on; restart the computer | App starts hidden in the tray; a due reminder fires |
| TC-NT-16 | FR-NT-05 | Dev | LIN | Desktop without tray support | App warns and the window stays open when closed |
| TC-NT-17 | FR-NT-04, FR-MT-13 | Dev | WIN, LIN, AND | Fresh install; then enable the check-in prompt at 21:00, with "Focus" defined | Off at first; then a notification at 21:00 that contains no metric name, value or note |

### 5.12 Calendar Features

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-CAL-01 | FR-CAL-01 | E2E | Switch Day, Week, 3-day, Month, Year, Schedule | Each renders the same seeded events correctly |
| TC-CAL-02 | FR-CAL-02 | E2E | Create, edit, delete an event with all fields | Changes reflected and persisted |
| TC-CAL-03 | FR-CAL-03 | E2E | 3-day all-day event | Shown in the all-day lane (Week) and spanning cells (Month) |
| TC-CAL-04 | FR-CAL-08 | E2E | Two calendars; hide one | Its events disappear; visibility persists after restart |
| TC-CAL-05 | FR-CAL-10 | Int | Task with due date and a subtask; complete the parent | Appears on the calendar by due date; completion toggles; subtask preserved |
| TC-CAL-06 | FR-CAL-11 | Int | Event "Quarterly review" and task "Review notes"; search "review" | Both returned; recurring event listed once with next occurrence |
| TC-CAL-07 | FR-CAL-12 | Unit | Export a set of events (all-day, recurring with an exception, with reminders) then import | Imported set equals the original (title, times, rule, exceptions, reminders) |
| TC-CAL-08 | FR-CAL-12 | Unit | Import ICS with `DTSTART:20270104T150000Z` on a device in zone UTC-6 | Stored as `2027-01-04T09:00` |
| TC-CAL-09 | FR-CAL-12 | Unit | Import event with `BYHOUR` | That event rejected with a per-event report; others imported |
| TC-CAL-10 | FR-CAL-12 | Int | Import the same file twice | No duplicates (matched by `UID`) |
| TC-CAL-11 | FR-CAL-13 | Unit | Create, move, delete, then undo three times | Original state restored; a series split undoes as one unit |
| TC-CAL-12 | FR-CAL-14 | E2E | Press shortcuts: `c`, `d`, `w`, `m`, `t`, `/` | Create dialog, Day, Week, Month, today, search focus |
| TC-CAL-13 | FR-CAL-15 | Comp | Quick-add title + start time | Event created in the default calendar |
| TC-CAL-14 | FR-CAL-16 | Comp | Week view for the current week with injected clock | Time indicator at the injected time on today's column |
| TC-CAL-15 | FR-CAL-16 | Comp | Click a date in the mini-month | Main view navigates to that date |
| TC-CAL-16 | FR-CAL-17 | Int | Save an event; inspect schema and UI | No time zone field in UI; stored start/end contain no offset or `Z` |

### 5.13 Non-Functional

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-NFR-01 | NFR-01 | E2E | Disable network; run TC-CY-01, TC-WP-01, TC-SB-01, TC-CAL-02 flows | All pass |
| TC-NFR-02 | NFR-02 | Bench | Seed 5,000 expanded instances in one month; render Month | ≤ 300 ms on the mid-range Android device; week navigation ≤ 100 ms on desktop |
| TC-NFR-03 | NFR-03 | Bench | Cold start with a 1-year dataset | ≤ 2 s desktop, ≤ 3 s Android |
| TC-NFR-04 | NFR-04 | E2E | Same backup imported on WIN, LIN, AND | Identical week scores and cycle score on all |
| TC-NFR-05 | NFR-06 | Static | Scan sources, CSP, Tauri capabilities, Android manifest | No outbound network calls; no telemetry; manifest network permission removed or justified |
| TC-NFR-06 | NFR-07 | Manual | Create an event using keyboard only (desktop); contrast check on core screens | Completed without a mouse; contrast meets WCAG AA |
| TC-NFR-07 | NFR-08 | CI | Run domain and integration suites in plain Node | Pass with no Tauri runtime present |
| TC-NFR-08 | NFR-09 | CI | Typecheck and lint | Zero errors |
| TC-NFR-09 | NFR-10 | Int | Schema test | No user-facing time column stores offsets or `Z` |
| TC-NFR-10 | NFR-11 | Int | Schema test | Every entity table has `id`, `rev`, `created_at`, `updated_at`, `deleted_at`, `device_id` |

### 5.14 Metrics

**Metrics fixture:** "Focus" (scale, -3 to 3), "Water" (number, minimum 0, unit L), "Read" (boolean), in that order. Clock 2027-01-20 unless noted. C1 is the standard fixture (§4).

| ID | Req | Lvl | Setup → Action | Expected |
|---|---|---|---|---|
| TC-MT-01 | FR-MT-01 | Int | Create the three fixture metrics | All fields persist, including the negative minimum |
| TC-MT-02 | FR-MT-01 | Unit | Scale with no maximum; scale 3 to 3; scale 0 to 2.5; empty name; number with no limits | First four rejected; last accepted |
| TC-MT-03 | FR-MT-01 | Int | Create a second metric named "Focus" | Saved with a warning |
| TC-MT-04 | FR-MT-02 | Int | Rename "Water", change its unit to mL, move it to first place; reopen the list | Changes persist; order is Water, Focus, Read |
| TC-MT-05 | FR-MT-02 | Int | "Focus" has no entries: change type to number. "Read" has one entry: change type to scale | First accepted; second rejected, `METRIC_TYPE_LOCKED` |
| TC-MT-06 | FR-MT-02 | Int | "Focus" entry 3 on 01-19; change the range to -2..2; then enter 3 on 01-20 | The 01-19 entry is still 3; the new entry is rejected |
| TC-MT-07 | FR-MT-03 | Int | "Read" has entries; archive it, open the check-in, then unarchive it | Hidden from the check-in while archived; entries still returned by queries; back in the check-in afterwards |
| TC-MT-08 | FR-MT-04 | Comp | Open the check-in | Date is 2027-01-20; all three metrics in one view, in order |
| TC-MT-09 | FR-MT-04 | E2E | Enter Focus = 1; kill the app without any save action; reopen | Focus = 1 for that date |
| TC-MT-10 | FR-MT-04 | Manual | Nine metrics (4 scale, 1 number, 4 boolean); time a full check-in without notes on Android and on desktop | Under 60 s on each |
| TC-MT-11 | FR-MT-05 | Int | Enter Focus = 1, then Focus = 2, for the same date | One entry, value 2, `rev` = 2 |
| TC-MT-12 | FR-MT-05 | Unit | Focus: -3, 3, -4, 4, 1.5. Water: 2.5, -1 | Accepted: -3, 3, 2.5. The rest rejected, `METRIC_VALUE_INVALID` |
| TC-MT-13 | FR-MT-06 | Comp | Focus = 0 and Read = no on 01-19; nothing on 01-18 | 01-19 shows 0 and "no"; 01-18 shows "not recorded" for both |
| TC-MT-14 | FR-MT-06 | Int | Enter Focus = 1 with a note, clear it, then enter Focus = 2 for the same date | "Not recorded" after clearing, with the stored value and note empty; then one entry, value 2, no uniqueness error |
| TC-MT-15 | FR-MT-07 | Int | Add an entry for 2026-06-01; change it; clear it | All accepted |
| TC-MT-16 | FR-MT-07 | Int | Clock 2027-01-20T23:59: enter for 01-21. Clock 2027-01-21T00:00: enter for 01-21 | First rejected, `METRIC_DATE_IN_FUTURE`; second accepted |
| TC-MT-17 | FR-MT-08 | Int | Add a note to an entry; edit it; remove it | Note persists and updates; the value is unchanged throughout |
| TC-MT-18 | FR-MT-09 | Int | No cycle exists; create a metric and an entry | Both saved |
| TC-MT-19 | FR-MT-09 | Int | C1 week 1 finalized; add, change and clear an entry for 2027-01-06. Close C1; repeat | All accepted; no `WEEK_FINALIZED` or `CYCLE_CLOSED` |
| TC-MT-20 | FR-MT-09 | Int | C1 week 3 with known scores; add entries on some days and leave others empty | Weekly and cumulative scores unchanged; no warnings about missed days |
| TC-MT-21 | FR-MT-10 | Int | Export the fixture with entries, notes and one archived metric; Replace-import into an empty DB | Row counts and per-table checksums equal the original |
| TC-MT-22 | FR-MT-10, FR-SY-02 | Int | Devices A and B share "Focus"; A enters 1 and B later enters 2 for 01-20; merge both ways | One entry on each device, value 2; nothing rejected |
| TC-MT-23 | FR-MT-10, FR-SY-04 | Int | Merge a file holding a new metric and its entries; then a file holding an entry whose metric is missing | First: all inserted. Second: entry rejected and listed |
| TC-MT-24 | FR-MT-10 | Int | A and B each create their own "Read" metric with entries; merge | Both metrics and all entries kept |
| TC-MT-25 | FR-MT-06, 10 | Int | A clears an entry and merges to B; A runs purge, then re-enters that date; merge B's file into A | A's re-entered value survives |
| TC-MT-26 | FR-MT-11 | Unit | Build chart series for 01-18 to 01-20: Focus -3, none, 3; Water 1, 2, none | Focus positions 0, `null`, 1 within its range; Water has `null` on 01-20; actual values included |
| TC-MT-27 | FR-MT-11 | Comp | Select Focus and Water; then deselect Water | Both drawn and named in the legend, lines broken at gaps; then only Focus |
| TC-MT-28 | FR-MT-12 | Comp | Describe point 2 of Focus as "Good"; open the check-in and select 2 | "Good" is shown; points without a description show only the number |
| TC-MT-29 | FR-MT-13 | Int | Fresh DB after all migrations and seeds | No metrics and no entries |

## 6. Traceability

| Requirement | Cases |
|---|---|
| FR-CY-01 | TC-CY-01, 02 |
| FR-CY-02 | TC-CY-03 |
| FR-CY-03 | TC-CY-04, 05, TC-RV-11 |
| FR-CY-04 | TC-CY-06 |
| FR-CY-05 | TC-CY-07 |
| FR-GT-01..08 | TC-GT-01..12 |
| FR-WP-01..08 | TC-WP-01..17 (FR-WP-04 also TC-SB-06) |
| FR-SB-01..07 | TC-SB-01..13 |
| FR-TB-01..07 | TC-TB-01..14 |
| FR-CAL-01 | TC-CAL-01, TC-LAY-07 |
| FR-CAL-02 | TC-CAL-02 |
| FR-CAL-03 | TC-CAL-03, TC-LAY-05, 06 |
| FR-CAL-04 | TC-REC-01..13, 15..18, 20, 21 |
| FR-CAL-05 | TC-SCP-01..10 |
| FR-CAL-06 | TC-LAY-08..13 |
| FR-CAL-07 | TC-LAY-01..04 |
| FR-CAL-08 | TC-CAL-04 |
| FR-CAL-09 | TC-NT-02, 03, 04 |
| FR-CAL-10 | TC-CAL-05 |
| FR-CAL-11 | TC-CAL-06 |
| FR-CAL-12 | TC-CAL-07..10 |
| FR-CAL-13 | TC-CAL-11 |
| FR-CAL-14 | TC-CAL-12 |
| FR-CAL-15 | TC-CAL-13 |
| FR-CAL-16 | TC-CAL-14, 15 |
| FR-CAL-17 | TC-CAL-16, TC-REC-14, 19 |
| FR-RV-01..08 | TC-RV-01..10 |
| FR-DP-01..08 | TC-DP-01..11, 20..24 |
| FR-SY-01..05 | TC-DP-12..19 |
| FR-NT-01..05 | TC-NT-01, 05..17, TC-WP-17 |
| FR-MT-01..13 | TC-MT-01..29 (FR-MT-13 also TC-NT-17) |
| NFR-01..11 | TC-NFR-01..10, TC-DP-10 (NFR-05) |

**Coverage gaps:** five *Could* requirements have no case yet; add when promoted: FR-CAL-18 (weekend toggle, week numbers, working hours shading), FR-TB-08 (user-defined block types), FR-SY-06 and FR-SY-07 (v2 Syncthing sync and retire device; cases are written when v2 is scheduled, covering change-file append, snapshot compaction, join, retire, and the Android folder permission), and FR-MT-14 (import of earlier metric entries; cases are written when the format is decided). Past-week immutability (FR-WP-08) is covered by TC-SB-08 and TC-WP-13..17.

## 7. Defect Severity

| Sev | Definition |
|---|---|
| 1 | Data loss or corruption; app does not start; wrong score or wrong recurrence output |
| 2 | Core feature unusable on a target platform; reminders missed |
| 3 | Feature works with a workaround; layout defects |
| 4 | Cosmetic |
