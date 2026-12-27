# Software Requirements Specification (SRS)

**Project:** CSN-12
**Document:** SRS | **Version:** 0.3 Draft | **Date:** 2026-12-15
**Related:** [ARCHITECTURE.md](ARCHITECTURE.md), [DATA_MODEL.md](DATA_MODEL.md), [CALENDAR_ENGINE.md](CALENDAR_ENGINE.md), [TDD.md](TDD.md), [TEST_PLAN.md](TEST_PLAN.md)

---

## 1. Purpose and Scope

A cross-platform, fully on-device planner that enforces the **12-Week Year** system (Moran & Lennington) on top of a Google-Calendar-style calendar engine. The app manages the vision, goals, lag and lead indicators, weekly plans, the execution scoreboard, the prescribed time block types, and the Week 13 review and transition.

**Platforms:** Windows, Linux, Android. **Stack:** Tauri 2, React + TypeScript, SQLite (`tauri-plugin-sql`).

**In scope:** everything above; local persistence; reminders; ICS import/export; JSON backup/restore; manual cross-device transfer by merge import (§4.10); daily metrics (§4.11).

**Out of scope (v1):** time zones (all times are floating local wall-clock), Google Calendar sync or any network service, guests/invitations/RSVP, video-meeting links, calendar sharing, continuous cross-device sync (v2; v1 has manual merge import, see §4.10 and NFR-11), iOS/macOS.

## 2. Glossary

| Term | Meaning |
|---|---|
| Cycle | One 12-Week Year: 12 execution weeks + Week 13. Spans 91 days. |
| Vision | Long-term (3-year) and 1-year descriptions of the desired future. |
| Goal | A result the user commits to achieve within a cycle. |
| Lag indicator | Measured result of a goal (e.g. body weight, revenue). Reviewed, not directly controlled. |
| Lead indicator / Tactic | A repeatable action that drives the lag result (e.g. "3 workouts per week"). |
| Weekly plan | The set of tactic occurrences committed to for one week. |
| Execution score | Completed planned tactic occurrences ÷ planned occurrences, as a percentage. |
| Scoreboard | Views of execution score and lag progress. |
| Time block | Calendar event of a prescribed type: Strategic, Buffer, Breakout. |
| Week 13 | Review, reflection and transition week between cycles. |
| Floating time | Wall-clock time with no zone attached; interpreted in the device's local zone. |
| Metric | A user-defined value tracked daily, independent of goals and cycles. |
| Entry | The value of one metric on one date. |
| Check-in | Recording the day's metric entries. |

## 3. Constraints and Assumptions

- C-1: Single user, single device per database in v1.
- C-2: No network access required or used by the app.
- C-3: Android support depends on Tauri 2 mobile. `minSdk` is 31 (Android 12); the primary test device is a Motorola Razr+ (2024) on Android 17. Tauri mobile maturity is verified in the first Android spike (IMPLEMENTATION_PLAN S0).
- C-4: Time block defaults follow the book's prescription and are configurable; verify them against the user's copy.
- C-5: Cycles start on a Monday and weeks run Monday-Sunday. The calendar's display week start is a setting (default Monday) and does not affect cycle weeks.
- C-6: Android is distributed by sideloading (no Play Store).
- C-10: During development, Linux builds are made from source on the developer's machines (`pnpm tauri build`; Kali and Fedora, both KDE Plasma). A small CI (typecheck, lint, Node tests under four time zones) runs from S0. Installers (`.deb`, `.rpm`, AppImage, Windows, apk) come from CI jobs added in S11, before the release.
- C-7: The UI is React + TypeScript on Tauri 2; SQLite is accessed through `tauri-plugin-sql`.
- C-8: Recurrence uses the `rrule-temporal` package behind the `RecurrenceEngine` wrapper (chosen after the spike; CALENDAR_ENGINE §4.4).
- C-9: On Android, v1 targets the main (unfolded) screen only. Foldable cover-screen layouts are out of scope; reminders appear as ordinary notifications, which the cover screen shows.

## 4. Functional Requirements

Priority: **M** = must (MVP), **S** = should, **C** = could.

### 4.1 Cycles and Vision (FR-CY)

| ID | P | Requirement |
|---|---|---|
| FR-CY-01 | M | User can create a cycle with a name and a start date. The start date must be a Monday. The system derives weeks 1-12 and Week 13 (Monday-Sunday weeks, 91 days total). |
| FR-CY-02 | M | Cycle date ranges must not overlap. |
| FR-CY-03 | M | Cycle status lifecycle: `draft` → `active` → `review` → `closed`. `active` begins at the start date; `review` begins at Week 13; `closed` is set only by completing the transition (FR-RV-06). |
| FR-CY-04 | M | User can store and edit a 3-year vision and a 1-year vision as text. |
| FR-CY-05 | S | Show cycle progress ("Week 5 of 12, day 31 of 84"). |

### 4.2 Goals, Tactics and Indicators (FR-GT)

| ID | P | Requirement |
|---|---|---|
| FR-GT-01 | M | A cycle holds goals. Default recommended maximum is 3; exceeding it shows a warning but is allowed (setting). |
| FR-GT-02 | M | Goal fields: title, why/motivation, description, order. |
| FR-GT-03 | M | Each goal has one or more lag indicators: name, unit, baseline, target, direction (increase or decrease). |
| FR-GT-04 | M | User can record a lag measurement per week (week 0 = baseline through week 12). |
| FR-GT-05 | M | Lag progress % = (latest − baseline) ÷ (target − baseline), clamped to 0-100 for display; the raw value is retained and an "exceeded" flag shown. |
| FR-GT-06 | M | Each goal has tactics (lead indicators): title, weekly target count, optional preferred weekdays, optional preferred time block type. |
| FR-GT-07 | M | Tactic edits mid-cycle apply to unlocked (future) weeks only. |
| FR-GT-08 | S | Lead-vs-lag view: weekly lead completion % beside the lag value for each week. |

### 4.3 Weekly Plan (FR-WP)

| ID | P | Requirement |
|---|---|---|
| FR-WP-01 | M | For each week the system generates tactic occurrences (as tasks) from each tactic's weekly target and preferred weekdays. |
| FR-WP-02 | M | A week's plan can be locked manually. An unlocked week auto-locks at the end of its first day (grace period, configurable). |
| FR-WP-03 | M | After lock, tactic tasks cannot be deleted or have their tactic changed. They can be rescheduled within the week and completed. |
| FR-WP-04 | M | After lock, ad hoc tasks can be added; they are flagged `added_after_lock` and excluded from the execution score by default (setting). |
| FR-WP-05 | M | The weekly plan view groups occurrences by goal and by day, with completion checkboxes. |
| FR-WP-06 | M | A weekly review record (what worked, what didn't, adjustments) can be saved for each week. |
| FR-WP-07 | S | A daily plan view shows today's tactic occurrences, time blocks and due tasks. |
| FR-WP-08 | M | Past weeks cannot be edited. Once a week is finalized (its last day has ended), its tactic tasks cannot be completed, uncompleted, rescheduled, deleted or added to, and its score snapshot is fixed. Review notes and lag measurements stay editable until the cycle is closed. |

### 4.4 Execution Scoreboard (FR-SB)

| ID | P | Requirement |
|---|---|---|
| FR-SB-01 | M | Weekly execution score = completed ÷ planned × 100, rounded to one decimal. If planned = 0 the score is `n/a` and the week is excluded from aggregates. |
| FR-SB-02 | M | Target threshold defaults to 85% (configurable). Each week shows target met / not met. |
| FR-SB-03 | M | Cycle cumulative score = Σ completed ÷ Σ planned across weeks that have planned items (the in-progress week included). |
| FR-SB-04 | M | Breakdown by goal and by tactic for a week and for the cycle. |
| FR-SB-05 | M | The current week's score updates immediately when a task is completed or uncompleted. A snapshot is stored when the week ends. |
| FR-SB-06 | M | Trend chart of weekly score for weeks 1-12 with a target line. |
| FR-SB-07 | S | Lag indicator panel showing progress per goal. |

### 4.5 Time Blocks (FR-TB)

| ID | P | Requirement |
|---|---|---|
| FR-TB-01 | M | Three prescribed block types exist: **Strategic**, **Buffer**, **Breakout**. Each is a calendar event subtype with its own color. |
| FR-TB-02 | M | Seeded starter values (editable, not hard-coded): Strategic = 180 min, once per week, uninterrupted, for high-leverage work on goals. Buffer = 30-60 min (default 30), each workday, for low-value and reactive tasks. Breakout = up to 180 min, once per week, work-free time. |
| FR-TB-03 | M | Block types are data-driven and fully editable in a settings screen (label, color, duration limits, cadence, applicable days, enabled). The three seeded types cannot be deleted and keep their rule keys. Violations produce warnings, never hard blocks. |
| FR-TB-04 | M | A weekly block compliance indicator shows missing Strategic, missing Breakout, and workdays without a Buffer. |
| FR-TB-05 | M | Blocks can recur using the calendar engine. |
| FR-TB-06 | M | Warn when another event overlaps a Strategic or Breakout block. |
| FR-TB-07 | S | Tactic tasks can be dropped into a Strategic or Buffer block, linking the task to it. |
| FR-TB-08 | C | User-defined block types beyond the three seeded ones. |

### 4.6 Calendar (FR-CAL)

| ID | P | Requirement |
|---|---|---|
| FR-CAL-01 | M | Views: Day, Week, custom N-day (2-7), Month, Year, Schedule (agenda). |
| FR-CAL-02 | M | Event CRUD: title, description, location, start, end, all-day, calendar, color, reminders. |
| FR-CAL-03 | M | All-day and multi-day events render in the all-day lane (Day/Week) and span cells (Month). |
| FR-CAL-04 | M | Recurrence: daily, weekly, monthly, yearly; interval; weekday set; monthly by day-of-month or nth weekday; end never / on date / after N occurrences; custom rule within the supported RRULE subset. |
| FR-CAL-05 | M | Edit and delete scope: this event, this and following, all events. |
| FR-CAL-06 | M | Drag to move, resize to change duration, drag-select on the grid to create; 15-minute snapping. |
| FR-CAL-07 | M | Overlapping events lay out side by side in columns. |
| FR-CAL-08 | M | Multiple calendars, each with a color and a visibility toggle, plus a default calendar. |
| FR-CAL-09 | M | Multiple reminders per event and per task, with default reminders per calendar. |
| FR-CAL-10 | M | Tasks appear on the calendar by due date and in a task list. Completion toggle and subtasks supported. |
| FR-CAL-11 | M | Full-text search over events and tasks. |
| FR-CAL-12 | M | ICS import and export (VEVENT required, VTODO should). Imported times are treated as floating. |
| FR-CAL-13 | S | Undo for the last create/edit/delete/move action. |
| FR-CAL-14 | S | Desktop keyboard shortcuts (create, view switch, today, navigate, search). |
| FR-CAL-15 | S | Quick-add popover (title + time). Natural-language parsing is **C**. |
| FR-CAL-16 | M | Current-time indicator, Today button, mini-month navigator. |
| FR-CAL-17 | M | No time zone support: every time is floating local wall-clock. |
| FR-CAL-18 | C | Weekend toggle, week numbers, working hours shading. |

### 4.7 Week 13 Review and Transition (FR-RV)

| ID | P | Requirement |
|---|---|---|
| FR-RV-01 | M | When a cycle enters Week 13 its status becomes `review` and the Review wizard is offered. |
| FR-RV-02 | M | Review summary: final cumulative score, weekly scores, lag outcome per goal, completion per tactic. |
| FR-RV-03 | M | Each goal gets an outcome (achieved / partially achieved / not achieved) with a note and a carry-over flag. |
| FR-RV-04 | M | Reflection prompts (what worked, what didn't, lessons, adjustments) are stored with the cycle. |
| FR-RV-05 | M | "Plan next cycle" creates a `draft` cycle starting the day after Week 13 ends, seeded with carry-over goals and their tactics and lag indicators (new baselines editable) and the recurring time blocks. |
| FR-RV-06 | M | Completing the transition sets the cycle to `closed`. A closed cycle is read-only and fully viewable. |
| FR-RV-07 | S | Week 13 is pre-populated with editable "Cycle review" and "Plan next cycle" events. |
| FR-RV-08 | M | A cycle history list shows each cycle with its final score and goal outcomes. |

### 4.8 Data and Persistence (FR-DP)

| ID | P | Requirement |
|---|---|---|
| FR-DP-01 | M | Every event, task, goal, indicator, plan item, score snapshot, review, metric and metric entry is stored in local SQLite. |
| FR-DP-02 | M | All multi-row writes are transactional. |
| FR-DP-03 | M | Schema changes use forward-only versioned migrations. A backup copy of the database is taken before migrating. |
| FR-DP-04 | M | Full export to and import from a JSON backup file (Replace or Merge, see §4.10). |
| FR-DP-05 | M | Deletes are soft (`deleted_at`) with a purge setting. Purge skips cleared metric entries, which hold no value or note. |
| FR-DP-06 | S | Sync-ready fields exist on every entity: UUIDv7 id (metric entries use an id derived from the metric and date), `rev`, `updated_at`, `device_id`; changes are recorded in `change_log`. |
| FR-DP-07 | M | The database lives in the platform's standard app data directory. |
| FR-DP-08 | S | User can set an optional password when exporting a backup. The file is then encrypted and needs that password to import (Replace or Merge). Without a password the export is plain JSON, and the app says so. The password is never stored, and the app warns that it cannot be recovered. |

### 4.9 Notifications (FR-NT)

| ID | P | Requirement |
|---|---|---|
| FR-NT-01 | M | Event and task reminders fire as OS notifications on all three platforms. |
| FR-NT-02 | M | **Android: reminders use `SCHEDULE_EXACT_ALARM` (not `USE_EXACT_ALARM`).** The app shows an in-app explanation and sends the user to the system "Alarms & reminders" grant screen. If not granted, reminders fall back to inexact alarms and a persistent banner explains the limitation. |
| FR-NT-03 | M | Android reminders are rescheduled after reboot, time change, and app update. |
| FR-NT-04 | S | Optional prompts: morning daily plan, start-of-week planning, end-of-week review, daily metrics check-in (default off). Times configurable. |
| FR-NT-05 | M | Desktop: the app is a tray-resident process. Closing the window hides it to the tray and reminders keep firing. Quit from the tray menu stops reminders, and the app says so before quitting. A "start at login" setting (default on) starts the app hidden in the tray. On a Linux desktop without tray support the app warns and keeps the window open. |

### 4.10 Cross-Device Transfer (FR-SY)

| ID | P | Requirement |
|---|---|---|
| FR-SY-01 | M | User can export a backup file on any platform and import it on another. Import offers **Replace** (restore) or **Merge**. The file can travel by any means (for example LocalSend). |
| FR-SY-02 | M | Merge works per row by `id`: higher `rev` wins; on a tie the later `updated_at` wins; on a further tie the higher `device_id` wins. Soft-deleted rows (tombstones) take part like any other row. |
| FR-SY-03 | M | Merge runs in one transaction, is idempotent (importing the same file twice changes nothing), and ends with a summary (inserted, updated, deleted, skipped, rejected). |
| FR-SY-04 | M | Merge validates integrity. Rows whose parent is missing, or that would break a uniqueness rule (overlapping cycles, duplicate week number, duplicate vision scope), are rejected and listed; the local row is kept. |
| FR-SY-05 | M | After a merge, week score snapshots are recomputed and derived state (reminders, search index) is rebuilt. |
| FR-SY-06 | C | v2: continuous sync using Syncthing (Windows/Linux) and Syncthing-Fork (Android). Each device appends to its own `changes-<device_id>.jsonl` file in a synced folder and merges other devices' files on start, on resume, and (desktop) when the folder changes. Format and rules: DATA_MODEL §7.2, ARCHITECTURE §8. |
| FR-SY-07 | C | v2: a device that has been replaced can be retired from any remaining device, so it no longer blocks compaction. A fresh install joins by merging the existing snapshots. |

The live database file is never synced; only exported data is.

### 4.11 Metrics (FR-MT)

Daily self-monitoring, separate from the 12-Week Year system.

| ID | P | Requirement |
|---|---|---|
| FR-MT-01 | M | User can define a metric with a name, a type (`scale`, `number` or `boolean`) and an optional unit. A scale requires a whole-number minimum and maximum, with minimum < maximum; negative values are allowed. A number may have a minimum, a maximum, both or neither. A name already in use by another metric shows a warning but is allowed. |
| FR-MT-02 | M | User can edit a metric's name, unit and range, and reorder metrics. The type cannot change once the metric has entries. Changing the range never alters existing entries. |
| FR-MT-03 | M | User can archive and unarchive a metric. An archived metric is hidden from the check-in; its entries are kept and stay viewable. Metrics cannot be deleted in v1. |
| FR-MT-04 | M | A check-in screen shows every active metric for one date in a single view, in the user's order, and opens on today. Each value is saved as it is entered. A check-in of nine metrics without notes takes under one minute. |
| FR-MT-05 | M | A metric has at most one entry per date; entering a value again replaces it. Scale values are whole numbers within the range, number values respect any limits set, and boolean values are yes or no. Invalid values are rejected. |
| FR-MT-06 | M | A metric with no entry for a date is shown as "not recorded", which is distinct from 0 and from "no". Clearing an entry returns that date to "not recorded". |
| FR-MT-07 | M | User can add, change or clear entries for any past date, with no time limit. Entries for future dates are rejected. |
| FR-MT-08 | M | An entry can carry an optional text note. |
| FR-MT-09 | M | Metrics are independent of goals and cycles. They work with no cycle present, are not affected by locked weeks, finalized weeks or closed cycles, and never change an execution score. Missed days carry no penalty. |
| FR-MT-10 | M | Metrics and entries are included in backup, Replace and Merge (§4.10). Entries for the same metric and date made on two devices are the same entry, resolved by FR-SY-02, and are never rejected as duplicates. |
| FR-MT-11 | M | A trend chart overlays one or more selected metrics over a chosen date range. Each metric is drawn against its own range, actual values can be read from the chart, and dates that are not recorded appear as gaps. |
| FR-MT-12 | S | Each point on a scale can have a short description, shown during the check-in, so that ratings stay consistent over time. |
| FR-MT-13 | M | The app ships with no predefined metrics. Notifications never contain metric names, values or notes. |
| FR-MT-14 | C | User can import earlier entries from a file. The format is to be decided. |

## 5. Non-Functional Requirements

| ID | Requirement |
|---|---|
| NFR-01 | Offline-first: every feature works with no network. |
| NFR-02 | Month view with 5,000 expanded instances renders in ≤ 300 ms on a mid-range Android device; week navigation ≤ 100 ms on desktop (initial targets, to be validated). |
| NFR-03 | Cold start ≤ 2 s on desktop and ≤ 3 s on Android (initial targets). |
| NFR-04 | Feature and data parity across platforms; layouts adapt to mouse/keyboard (desktop) and touch (Android). |
| NFR-05 | No data loss on crash or power loss (SQLite WAL, transactional writes). |
| NFR-06 | No telemetry and no outbound network calls. |
| NFR-07 | Baseline accessibility: keyboard navigation on desktop, sufficient contrast, labels for assistive tech. |
| NFR-08 | Domain logic (calendar engine, scoring, review) runs without Tauri so it can be unit-tested in Node. |
| NFR-09 | Strict TypeScript; lint and format enforced in CI. |
| NFR-10 | Dates and times stored as ISO 8601 strings in floating form. |
| NFR-11 | Sync readiness: the schema and repository layer must not prevent adding a sync mechanism later (see ARCHITECTURE.md §8). |

## 6. Traceability

Every FR/NFR ID above is referenced by at least one test case in [TEST_PLAN.md](TEST_PLAN.md). Requirements without a case are listed in its coverage gaps section.
