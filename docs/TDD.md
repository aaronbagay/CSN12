# Technical Design Document (TDD)

**Project:** CSN-12
**Document:** TDD | **Version:** 0.3 Draft | **Date:** 2026-12-15
**Related:** [SRS.md](SRS.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DATA_MODEL.md](DATA_MODEL.md), [CALENDAR_ENGINE.md](CALENDAR_ENGINE.md), [TEST_PLAN.md](TEST_PLAN.md)

> TDD = Technical Design Document (implementation-level design). Test strategy lives in TEST_PLAN.md.

---

## 1. Scope

Implementation-level design of the services, rules, sequences and platform integration that realize the SRS on the architecture. Calendar internals are in CALENDAR_ENGINE.md; schema is in DATA_MODEL.md.

## 2. Core Interfaces

```ts
interface Db {
  execute(sql: string, params?: unknown[]): Promise<{ rowsAffected: number }>;
  select<T>(sql: string, params?: unknown[]): Promise<T[]>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

interface Clock { now(): Date; today(): LocalDate; }
interface IdGen { next(): string; }              // UUIDv7
interface DeviceInfo { deviceId: string; }

interface Notifier {                              // platform/notifier.ts
  canScheduleExact(): Promise<boolean>;
  openExactAlarmSettings(): Promise<void>;
  scheduleBatch(items: ScheduledReminder[]): Promise<void>;
  cancel(keys: string[]): Promise<void>;
  cancelAll(): Promise<void>;
}
interface ScheduledReminder { key: string; fireAt: LocalDateTime; title: string; body: string; ref: string; }
```

Repositories (one per aggregate) expose typed CRUD; all writes go through `BaseRepository.write()` which stamps `rev`, `updated_at`, `device_id` and relies on triggers for `change_log`.

## 3. Services

| Service | Key methods |
|---|---|
| `CycleService` | `createCycle(name, startDate)`, `activateDueCycles()`, `enterReviewDueCycles()`, `getCycleOverview(id)` |
| `GoalService` | `addGoal`, `addLagIndicator`, `recordMeasurement`, `addTactic`, `updateTactic(applyFromWeek)` |
| `PlanService` | `generateWeekPlan(weekId)`, `lockWeek(weekId)`, `autoLockDueWeeks()`, `addAdhocTask`, `rescheduleTask`, `completeTask` |
| `ScoreService` | `weekScore(weekId)`, `cycleScore(cycleId)`, `breakdown(weekId \| cycleId)`, `finalizeDueWeeks()` |
| `CalendarService` | `getInstances(range)`, `createEvent`, `editEvent(scope)`, `deleteEvent(scope)`, `search`, `importIcs`, `exportIcs` |
| `BlockService` | `weekCompliance(weekRange)` using `evaluateWeekBlocks` |
| `MetricService` | `listMetrics(includeArchived)`, `createMetric`, `updateMetric`, `reorderMetrics(ids)`, `archiveMetric`, `unarchiveMetric`, `getCheckin(date)`, `saveEntry(metricId, date, value, note?)`, `clearEntry(metricId, date)`, `getChartSeries(metricIds, from, to)` |
| `ReminderService` | `replan()`, `onDataChanged()`, `onBoot()` |
| `ReviewService` | `buildSummary(cycleId)`, `saveGoalOutcome`, `saveReflection`, `createNextCycleDraft(cycleId)`, `closeCycle(cycleId)` |
| `BackupService` | `exportJson(password?)`, `previewImport(file, password?)`, `importJson(file, 'replace' \| 'merge', password?)` |
| `MaintenanceService` | Runs on app start and daily: `activateDueCycles`, `enterReviewDueCycles`, `autoLockDueWeeks`, `finalizeDueWeeks`, `ReminderService.replan` |

Every service method that changes more than one row runs in `db.transaction`.

## 4. Key Algorithms and Rules

### 4.1 Cycle date math

```
cycle.end_date      = start_date + 90 days
week(n).start_date  = start_date + (n-1) * 7 days     // n = 1..13
week(n).end_date    = week(n).start_date + 6 days
next.start_date     = cycle.end_date + 1 day           // = start_date + 91 days
```
Example: start 2027-01-04 (Mon) → Week 12 ends 2027-03-28, Week 13 is 2027-03-29 to 2027-04-04, next cycle starts 2027-04-05.

### 4.2 Plan generation

For each active tactic in week *W* (where `active_from_week <= W`):
1. Create `weekly_target` task rows with `tactic_id`, `week_id`, `added_after_lock = 0`.
2. If `preferred_days` has *k* days: assign the first `min(k, target)` tasks to those days; remaining tasks have no due date (user schedules).
3. If `block_type` is set, tasks carry no event link until the user places them (FR-TB-07).

Generation is idempotent: it does not create tasks if tactic tasks already exist for that tactic and week; it only tops up when the target was raised before lock.

### 4.3 Lock and after-lock rules

- `lockWeek`: set `plan_locked_at = now`.
- `autoLockDueWeeks`: for unlocked weeks where `now` is past the end of day 1 (setting), call `lockWeek`.
- After lock: reject delete or retarget of tactic tasks (error `PLAN_LOCKED`). Tasks added later get `added_after_lock = 1`.
- After finalization (`weeks.finalized_at` set): reject every tactic-task mutation (complete, uncomplete, reschedule, delete, add) with `WEEK_FINALIZED`. Review notes and lag measurements are exempt until the cycle is closed.

### 4.4 Scoring

```
planned   = count(tasks in week, tactic_id not null, not deleted,
                  added_after_lock = 0 OR setting.count_adhoc_in_score)
completed = count(planned set where status = 'done')
score     = planned == 0 ? null : round(completed / planned * 100, 1)
targetMet = score != null && score >= target
cycleScore = Σcompleted / Σplanned (weeks with planned > 0), same rounding
```
`finalizeDueWeeks` writes `week_scores` and sets `weeks.finalized_at` once `now` is at or after 00:00 of the day after the week's `end_date`. From then on the week is immutable (§4.3).

### 4.5 Lag progress

```
raw = (latest - baseline) / (target - baseline)     // works for increase and decrease
progress = clamp(raw, 0, 1)
exceeded = raw > 1
```
If `target == baseline` the indicator is invalid and rejected at creation.

### 4.6 Cycle state machine

```
draft --(today >= start_date)--> active --(today >= week13.start)--> review --(closeCycle)--> closed
```
Transitions are driven by `MaintenanceService` (idempotent, safe to run repeatedly, including after the app was closed for days). A `closed` cycle rejects writes to itself and its children.

### 4.7 Week 13 transition (`createNextCycleDraft`)

1. Verify cycle status is `review`.
2. Create cycle with `start_date = end_date + 1 day`, `status = draft`.
3. For each goal with `carry_over = 1`: copy goal (`source_goal_id` set), copy lag indicators with `baseline = latest measurement` (editable), copy active tactics.
4. Copy recurring time block events whose series have no `UNTIL` or an `UNTIL` after the new start (as new masters anchored to the new start).
5. Return the draft for editing; nothing is final until the user activates or the start date arrives.

`closeCycle`: requires all goals have an outcome and a cycle-level reflection exists (warning if empty, not blocking); sets `status = closed`, `closed_at`.

### 4.8 Merge import

```
mergeImport(file):                    // already decrypted if it had a password (§4.11)
  validate(file.format, file.schema_version <= local schema_version)
  autoBackup()
  tx {
    set merge-session flag            // guard triggers skip while set
    for table in DEPENDENCY_ORDER:
      for row in file.tables[table]:
        local = repo.getByIdIncludingDeleted(row.id)
        if !local:            integrityOk(row) ? insertRaw(row) : reject(row)
        elif wins(row,local): integrityOk(row) ? updateRaw(row) : reject(row)
        else:                 skip(row)
    recompute week_scores for affected finalized weeks
    clear merge-session flag
  }
  rebuildSearchIndex(); ReminderService.replan()
  return summary

wins(a,b) = (a.rev, a.updated_at, a.device_id) > (b.rev, b.updated_at, b.device_id)
```

`insertRaw`/`updateRaw` bypass `BaseRepository.write()` so `rev`, `updated_at` and `device_id` arrive unchanged. Merge also bypasses `PLAN_LOCKED`, `WEEK_FINALIZED` and `CYCLE_CLOSED` guards because it reconciles history rather than editing it. The `settings` table is not merged.

### 4.9 v2 sync (design only; built after v1)

`SyncService` (v2) runs on app start, resume, and desktop folder-change events.

```
publish():   rows = change_log entries with seq > lastPublishedSeq
             append one JSON line per row (full current row) to changes-<self>.jsonl
             (Android: via the SAF plugin appendFile); update lastPublishedSeq
pull():      for each changes-<peer>.jsonl in the folder (peers not retired):
               if header.snapshot && header.through_seq > cursor[peer]: cursor[peer] = 0
               lines = lines with seq > cursor[peer]
             merge(lines)  # same function as §4.8, inside one transaction, merge-session flag on
             cursor[peer] = max seq read; write cursor-<self>.json
             recompute week_scores; ReminderService.replan()
compact():   N = min(cursor of self as seen in every non-retired peer's cursor file)
             if N > header.through_seq: rewrite own file as snapshot through N (temp file, rename)
join():      new device_id; cursor empty; pull() reads every file in full
retire(id):  add id to own cursor file's `retired`
```

Format: DATA_MODEL §7.2. Conflict rule: DATA_MODEL §7.1. Failure handling: a malformed line is skipped and reported; a missing peer file is treated as no news. Android folder access uses the Kotlin plugin (`listFiles`, `readFile`, `appendFile`, `replaceFile`) over a persisted Storage Access Framework tree URI.

### 4.10 Metrics

Pure functions in `domain/metrics/`: `validateMetric`, `validateValue`, `entryId`, `buildChartSeries`.

```
saveEntry(metricId, date, value, note?):
  metric = metricRepo.get(metricId)                  // else NOT_FOUND
  if date > clock.today(): METRIC_DATE_IN_FUTURE
  validateValue(metric, value)                       // else METRIC_VALUE_INVALID
  row = entryRepo.getByIdIncludingDeleted(metricId + ':' + date)
  if !row:                                insert (rev 1)
  elif row is live and nothing changed:   no write
  else:                                   update value, note; deleted_at = null; rev + 1

clearEntry(metricId, date):
  no row, or already cleared: no write
  else: value = null, note = null, deleted_at = now, rev + 1
```

- Omitting `note` keeps the existing note; an empty note removes it.
- `updateMetric` rejects a type change with `METRIC_TYPE_LOCKED` when the metric has any live entry.
- `MetricService` never calls the lock, finalize or closed-cycle guards, and `ScoreService` never reads metric tables.
- **Check-in screen:** `getCheckin(date)` returns the active metrics in order, each with its entry or `null` ("not recorded"). Taps save at once. Typed numbers and notes save when the field loses focus, after a 500 ms pause, or when the app is hidden. Saving on every keystroke would raise `rev`, which decides merges.
- **Past midnight:** the screen keeps the date it was opened for, shows that date, and offers "Go to today".

```
buildChartSeries(metric, entries, from, to):
  lo = metric.min ?? lowest value in range           // boolean: lo = 0, hi = 1
  hi = metric.max ?? highest value in range
  for each date in from..to:
    no live entry: { date, value: null, position: null }          // a gap, never 0
    else:          { date, value, position: hi == lo ? 0.5 : (value - lo) / (hi - lo) }
```

An entry outside a range that was narrowed later is drawn at the nearest edge (position clamped to 0-1) and still shows its actual value. The view shares its drawing code with the scoreboard's trend chart. A legend names each metric, and each line differs by more than color.

### 4.11 Password-protected backups

Uses Web Crypto; no added dependency. File format: DATA_MODEL §7.3.

```
exportJson(password?):
  json = build backup (DATA_MODEL §7)
  if !password: return json
  salt = 16 random bytes; iv = 12 random bytes       // new for every export
  key  = PBKDF2-HMAC-SHA-256(password as NFC UTF-8, salt, 600,000 iterations) -> 256-bit key
  return envelope(salt, iv, iterations, AES-256-GCM(key, iv, json))

readBackup(file, password?):
  "csn12-backup":            use as is
  "csn12-backup-encrypted":  no password -> BACKUP_PASSWORD_REQUIRED
                             iterations outside 600,000..5,000,000 -> IMPORT_INVALID
                             decrypt fails -> BACKUP_DECRYPT_FAILED
                             then validate the decrypted JSON as usual
```

- Decryption finishes before the auto-backup and before any write, so a wrong password changes nothing.
- AES-GCM also detects damage, but cannot tell a wrong password from a damaged file, so the message names both.
- Export asks for the password twice and warns that it cannot be recovered. An empty password means a plain file.
- The password is held only for the operation. It is not stored in `settings`, logs or errors.

## 5. Sequence Diagrams (text)

### 5.1 Create a recurring event

```
UI -> CalendarService.createEvent(input)
CalendarService -> validate (end > start, rrule parses, supported subset)
CalendarService -> compute seriesUntil (from UNTIL/COUNT)
CalendarService -> Db.transaction { insert event; insert reminders }
CalendarService -> BlockService.weekCompliance (if blockType) -> warnings
CalendarService -> ReminderService.onDataChanged()
CalendarService -> UI (event, warnings)
```

### 5.2 Complete a tactic task

```
UI -> PlanService.completeTask(id)
PlanService -> Db.transaction { update tasks set status='done', completed_at }
PlanService -> ScoreService.weekScore(weekId)
UI <- new score (live), target met flag
```

### 5.3 App start

```
App -> Db.open -> run migrations (backup first) -> quick_check
App -> MaintenanceService.run()   // cycles, locks, snapshots
App -> ReminderService.replan()
App -> render
```

## 6. Reminders Design

### 6.1 Planning

`ReminderService.replan()`:
1. `now`, `horizon = now + reminder_horizon_days`.
2. `CalendarService.upcomingReminders({now, horizon})` expands instances and tasks and returns fire times.
3. If `metrics_checkin_prompt` is set and at least one metric is active, add one prompt per day in the horizon (key `metrics-checkin:<date>`). Its text is fixed ("Time for your daily check-in") and never includes metric names, values or notes. Tapping it opens the check-in.
4. Diff against the previously scheduled set (stored in `settings` as a hash, and in the native plugin); cancel removed, schedule added.
5. Cap the count (default 200); if exceeded, keep the soonest.

Triggers for `replan()`: app start, any event/task/reminder write, a change to the check-in prompt, creating or archiving a metric, `BOOT`/`TIME_CHANGED` signal from native, and a daily maintenance alarm.

### 6.2 Android specifics (**`SCHEDULE_EXACT_ALARM`**)

`minSdk` is 31 (Android 12) and the layout targets the main screen only. Manifest declares `SCHEDULE_EXACT_ALARM` and `POST_NOTIFICATIONS`, plus the receiver registrations for `BOOT_COMPLETED`, `TIME_SET`, `TIMEZONE_CHANGED`, `MY_PACKAGE_REPLACED`.

Flow on first reminder creation:
1. `Notifier.canScheduleExact()`.
2. If false: show an explanation sheet → `openExactAlarmSettings()`; re-check when the app resumes.
3. If still false: schedule inexact alarms and show the persistent banner (FR-NT-02).

Native plugin (Kotlin):
- `scheduleBatch`: persists payloads (file or its own SQLite table), registers `AlarmManager.setExactAndAllowWhileIdle` per item (or `setAndAllowWhileIdle` in fallback), tagged by `key`.
- `AlarmReceiver`: builds and posts the notification (channel "Reminders"), tapping opens the app at the item.
- `BootReceiver`: reads persisted payloads, re-registers future ones, drops past ones, and schedules the daily maintenance alarm; it does not require the WebView.
- Floating times are converted to epoch millis using the device's current zone at registration time; `TIME_SET`/`TIMEZONE_CHANGED` triggers re-registration so wall-clock semantics are preserved.

### 6.3 Desktop

The app is a tray-resident process. The tray icon is created at startup; closing the main window hides it instead of exiting. Reminders come from an in-process scheduler (timers recomputed on `replan`) plus the notification plugin. Tray menu: Open, Quit; Quit warns that reminders will stop. "Start at login" (autostart plugin, setting, default on) launches the app hidden in the tray. A timer at local midnight runs `MaintenanceService` so cycle and week transitions happen while the window is hidden. On a Linux desktop without tray support the app warns and keeps the window open (best effort; verify on the target desktop).

## 7. Error Handling

| Error | Handling |
|---|---|
| `PLAN_LOCKED` | Show a message explaining the rule; offer "add ad hoc task" |
| `WEEK_FINALIZED` | Show that past weeks are read-only; no override |
| `CYCLE_OVERLAP` | Block creation with the conflicting cycle's dates |
| `CYCLE_CLOSED` | UI is read-only; services reject writes |
| `UNSUPPORTED_RRULE` | Reject import/edit with the unsupported part named |
| `METRIC_VALUE_INVALID` | Keep the field open and show the allowed range |
| `METRIC_DATE_IN_FUTURE` | Date picker stops at today; the service rejects anything later |
| `METRIC_TYPE_LOCKED` | Explain that the type is fixed once there are entries; suggest archiving and creating a new metric |
| `BACKUP_PASSWORD_REQUIRED` | Ask for the password |
| `BACKUP_DECRYPT_FAILED` | "Wrong password or damaged file"; allow another try; nothing was changed |
| Migration failure | Roll back, open read-only, offer restore from the pre-migration backup |
| DB locked/busy | Retry with backoff (3 attempts), then surface error |
| Exact alarm denied | Fallback path in §6.2 |

Errors are typed (`AppError` with `code`); the UI maps codes to messages. No error text is logged with user content to external services (there are none).

## 8. Configuration and Settings

Settings are read through `SettingsService` with typed accessors and defaults. `week_start` only affects calendar display; cycle weeks are always Monday-Sunday, so it can change at any time.

## 9. Build, Packaging and CI

| Item | Design |
|---|---|
| Toolchain | Node LTS, pnpm, React, Rust stable, Tauri 2 CLI, Android SDK/NDK (for Android builds) |
| Scripts | `dev`, `build`, `test:unit`, `test:int`, `test:done`, `test:tz`, `test:e2e`, `lint`, `typecheck:tests`, `tauri android build` |
| Local checks | `typecheck`, `lint`, `test:unit`, `test:int` and the recurrence suite under all four ENV-TZ zones, as scripts that CI also runs |
| CI from S0 | One Ubuntu job on every push or pull request: typecheck, lint, unit and integration tests in Node, recurrence suite under the four ENV-TZ zones |
| CI added in S11 | Windows build; Ubuntu desktop build (`.deb`, AppImage); Fedora container job (`.rpm`); Android build (assemble, lint); installers kept as artifacts |
| Artifacts | Development: Linux built from source on Kali and Fedora (`pnpm tauri build`), Android debug apk built locally. From the S11 CI jobs: Windows installer, Linux `.deb`, `.rpm` and AppImage, Android APK |
| Quality gates | Typecheck, lint, unit and integration tests green; coverage floors from TEST_PLAN.md. Until every module is written, CI requires the test files listed in `tests/tsconfig.done.json` (`pnpm test:done`) and runs the rest for information |

## 10. Implementation Order

The phased plan with sprints, milestones and exit criteria is in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). The dependency order it follows: domain (time, cycles, scoring) → persistence (`Db`, migrations, repositories) → calendar engine (recurrence, scopes, layout, ICS) → services → Tauri shell and SQL adapter → UI → reminders (desktop, then Android) → backup and merge import → polish and release. v2 sync follows v1.

## 11. Open Design Points

- Android: Tauri mobile maturity and Android 17 alarm and background behavior (verified in the first spike).
- Real-WebView behavior of `rrule-temporal` (native Temporal or polyfill) on WebView2, WebKitGTK and Android WebView.
- v2: whether the Storage Access Framework route works with Syncthing-Fork (proved in the v2 spike).
- `crypto.subtle` in the real WebViews (WebView2, WebKitGTK, Android WebView), needed for §4.11.
- v2: the change files in the Syncthing folder would hold metric entries as plain text; decide whether they need encryption.
- Deferred past v1: user-defined block types, natural-language quick-add, time zones, database encryption (README).
