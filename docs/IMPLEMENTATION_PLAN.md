# Implementation Plan

**Project:** CSN-12
**Document:** Implementation Plan | **Version:** 0.3 Draft | **Date:** 2026-12-15
**Related:** [SRS.md](SRS.md), [ARCHITECTURE.md](ARCHITECTURE.md), [TDD.md](TDD.md) (§10), [TEST_PLAN.md](TEST_PLAN.md)

---

## 1. Approach and Assumptions

- **One developer**, working part-time. The plan assumes about **10 hours per week**, so a 2-week sprint holds about 20 hours. This is an assumption, not a measurement. Re-estimate after Sprint 1 using actual velocity, and move dates rather than quality gates.
- **Sprints are 2 weeks, Monday to Sunday.** Dates below are indicative and start on Monday 2027-01-04 (the standard test fixture's cycle start).
- **Use the method on itself.** Sprints are grouped into 13-week cycles (12 execution weeks plus a review and transition week) so the build can be run with the 12-Week Year system. Week 13 of each cycle is a review week with no sprint, which doubles as schedule buffer.
- **Test-first where the logic is pure.** Domain and calendar code is written against the TEST_PLAN cases (table-driven). A sprint is not done until its listed cases pass.
- **Order follows TDD §10** (pure domain → persistence → calendar engine → services → shell → UI → reminders → backup → polish), with a platform spike first, because Android and WebView risks decide whether the stack works.
- **Scope:** v1 is every *Must* and *Should* requirement in the SRS. *Could* items (FR-CAL-18, FR-TB-08, FR-SY-06/07, FR-MT-14) and the deferred items in the README are not scheduled in v1.
- **Metrics (added 2026-12-27)** are spread over S2 and S5-S11. The dates below have not moved; section 6.1 gives the estimated extra work and when to decide on it.

## 2. Phase Overview

| Phase | Sprints | Dates (indicative) | Outcome | Milestone |
|---|---|---|---|---|
| 0 Foundations and spikes | S0 | 2027-01-04 to 01-17 | Stack proven on Windows, Linux, and the Razr+ | M0 |
| 1 Domain and persistence | S1, S2 | 01-18 to 02-14 | Pure rules and SQLite layer tested | M1 |
| 2 Calendar engine | S3, S4 | 02-15 to 03-14 | Recurrence, scopes, layout, ICS | M2 |
| 3 Services and 12WY logic | S5 | 03-15 to 03-28 | A whole simulated cycle runs headless | M3 |
| Cycle 1 review (Week 13) | none | 03-29 to 04-04 | Review, adjust plan | |
| 4 UI | S6, S7, S8 | 04-05 to 05-16 | Usable desktop app | M4 |
| 5 Reminders | S9, S10 | 05-17 to 06-13 | Desktop tray and Android alarms | M5 |
| 6 Backup, polish, release | S11 | 06-14 to 06-27 | v1.0 packaged | M6 |
| Cycle 2 review (Week 13) | none | 06-28 to 07-04 | Review, use v1 for real | |
| 7 v2 sync | S12, S13, S14 | 07-05 to 08-15 | Syncthing change-file sync | M7 |

Cycle 1 is 2027-01-04 to 2027-04-04, Cycle 2 is 2027-04-05 to 2027-07-04, Cycle 3 starts 2027-07-05. All start on a Monday, as the app requires.

## 3. Sprint Details

Each sprint lists its goal, scope, the TEST_PLAN cases that must pass, and the exit check.

### S0: Foundations and spikes (Phase 0)
**Goal:** prove the stack and remove the biggest unknowns before writing product code.
- Repo, pnpm workspace, Tauri 2 + React + TypeScript skeleton, lint, typecheck, test runner, and a small CI: one Ubuntu job on every push or pull request running typecheck, lint, unit and integration tests in Node, and the recurrence suite under the four ENV-TZ zones. The same checks exist as local scripts. Add the RRULE spike code as `tests/spikes/rrule` for reference.
- **Android spike on the Razr+** (Android 17), `minSdk` 31: install the sideloaded debug apk; `tauri-plugin-sql` reads and writes; a Kotlin plugin schedules an exact alarm that fires with the screen off and after a reboot (grant flow for `SCHEDULE_EXACT_ALARM`); `rrule-temporal` runs in Android WebView (note native Temporal or polyfill, and bundle cost); a 7-column week grid with 200 events scrolls smoothly.
- **Desktop spike (Linux):** build from source with `pnpm tauri build` on Fedora (KDE Plasma); Kali Linux is deferred past S0 (no hardware available); in each, run the week grid (drag-to-move) and `rrule-temporal` in an **X11 session and a Wayland session**; tray icon, hide-on-close, notification, autostart. Record the WebKitGTK version on each machine and any needed workaround (for example a WebKit environment variable).
- **Desktop spike (Windows 11 26H2):** same week grid and `rrule-temporal` in WebView2; tray icon, hide-on-close, notification, start at login.
- Write down results and any change to the decisions (for example, switching to `rrule` if the polyfill misbehaves).
- **Exit (M0):** each spike item is recorded as pass, fail or workaround, and the small CI is green on the skeleton. Open item 7 in the README is closed or turned into a specific risk. If Android alarms or `tauri-plugin-sql` fail with no workaround, stop and revisit the stack before S1.

### S1: Domain core (Phase 1)
**Goal:** floating time, cycles, scoring, block rules as pure functions with no I/O.
- Floating date/time helpers, week math (Monday weeks), `Clock` and `IdGen` interfaces.
- Cycle date math, status state machine, 13-week generation.
- Execution score, cumulative cycle score, lag progress, weekly task planning (the pure part), block-type rule evaluation (warnings only).
- **Tests:** TC-CY-01, 02, 07, TC-SB-01..13 (pure ones), TC-TB unit cases except TC-TB-06 (S3), TC-GT unit cases, TC-WP unit cases for lock math.
- **Exit:** domain coverage ≥ 90% lines; no import of Tauri or UI code in `domain/`.

### S2: Persistence (Phase 1)
**Goal:** durable on-device storage behind the `Db` interface.
- `Db` interface, Node adapter (real SQLite), `tauriDb` adapter skeleton, migrations runner with pre-migration backup, schema from DATA_MODEL (including `metrics` and `metric_entries`), repositories with the single write choke point (`rev`, `updated_at`, `device_id`), `change_log` triggers, FTS index, seeded `block_types` and settings.
- Metric entries: derived id, reviving a cleared row, and the purge exception (DATA_MODEL §5 rule 9).
- **Tests:** TC-DP-01..11 (schema, migrations, integrity, crash recovery), TC-MT-29, repository round trips, uniqueness rules.
- **Exit (M1):** migrations apply on an empty DB; `integrity_check` ok after the kill test (TC-DP-10); repositories ≥ 80% coverage; domain ≥ 90%.

### S3: Recurrence and expansion (Phase 2)
**Goal:** the `RecurrenceEngine` wrapper over `rrule-temporal`.
- Wrapper with UTC-carrier convention, subset validation, range-bounded queries, 10,000 cap, iteration-limit mapping to `truncated`, invalid-date skipping, presets.
- Expansion with overrides; range query; sorting rules.
- **Tests:** TC-REC-01..21 under all four ENV-TZ zones (Regina, Toronto, UTC, Auckland), and in a real WebView from the S0 spike harness. TC-REC-14, 19 under Toronto must pass.
- **Exit:** the Toronto run is a required CI job and a step of the local test script; any local-time bug fails it.

### S4: Edit scopes, layout, conflicts, ICS (Phase 2)
**Goal:** the rest of the calendar engine, still headless.
- Edit and delete scopes (this / this and following / all), event layout for day and week and month views (overlap columns, "+N more"), conflict detection, reminders model, ICS export and import (floating times, `X-CSN12-BLOCK-TYPE`), tasks and task lists parity.
- **Tests:** TC-SCP-01..10, TC-LAY-01..13, TC-CAL ICS cases (TC-CAL-07 and related).
- **Exit (M2):** all calendar-engine cases pass in Node; ICS round trip is lossless for supported fields.

### S5: Services and 12WY logic (Phase 3)
**Goal:** the app's rules working end to end without a UI.
- Services: cycle, goal and tactic, plan generation, lock after day 1, past-week immutability (`WEEK_FINALIZED`), scoreboard and `week_scores` snapshots, MaintenanceService (status changes, finalization on app start), review data, Week 13 transition (`createNextCycleDraft`), block-type settings service.
- Metrics: pure rules in `domain/metrics/` (validation, entry ids, chart series) and `MetricService` (TDD §4.10).
- **Tests:** TC-GT, TC-WP-01..17, TC-SB-01..13, TC-TB-01..13, TC-RV-01..11 (service level, injected clock); TC-MT-01..07, 11, 12, 14..20, 26.
- **Exit (M3):** an integration test replays a full cycle (draft → active → review → closed, 12 weeks of tasks, scores, a Week 13 review, a next-cycle draft) on a fake clock with the expected scores from TEST_PLAN; adding metric entries throughout the replay leaves those scores unchanged.

### Week 13 of Cycle 1: review (2027-03-29 to 04-04)
Run the app's own review: compare planned vs completed sprint work, recompute velocity, adjust Cycle 2 dates and scope. This is the point to decide what is cut (section 6).

### S6: App shell and calendar views (Phase 4)
**Goal:** the desktop UI skeleton with a working calendar.
- Tauri shell, routing, state, `tauriDb` against the real plugin, theme, settings screen. Day, week, month, and agenda views; create, edit, delete events; drag to move and resize (mouse); all-day events; calendars with colors.
- Check that `crypto.subtle` works in WebView2 and WebKitGTK (needed for backup passwords in S11).
- **Tests:** UI component tests, TC-LAY view cases, TC-CAL view and interaction cases (e2e on desktop via `tauri-driver`).
- **Exit:** create and view recurring events on Windows and Linux; NFR-02 benchmark measured (month view, 5,000 instances).

### S7: Plan, scoreboard, goals (Phase 4)
**Goal:** the 12-Week Year screens and the metrics screens.
- Vision, cycle setup, goals with lag indicators, tactics with schedule patterns, plan generation, weekly plan view with lock state, execution scoreboard with weekly and cumulative scores and target line.
- Metrics: create, edit, reorder and archive; daily check-in with past dates and notes; scale point descriptions; trend chart, sharing its drawing code with the scoreboard chart.
- **Tests:** e2e of TC-GT, TC-WP, TC-SB flows; TC-MT-08, 09, 13, 27, 28, and TC-MT-10 on desktop; accessibility pass on these screens.
- **Exit:** a user can set up a cycle, generate a week, tick tasks, and see the correct score (TEST_PLAN fixture values); a nine-metric check-in takes under a minute on desktop.

### S8: Time blocks, review wizard, Android layout (Phase 4)
**Goal:** finish the UI and make it work with touch.
- Block-type settings and block warnings in the calendar; Week 13 review wizard and transition; tasks and search; Android touch layouts (long-press to drag, bottom sheets) on the main screen only, including the check-in. Check `crypto.subtle` in Android WebView.
- **Tests:** TC-TB UI cases, TC-RV flows, Android instrumented tests for touch interaction on ENV-AND-HIGH; TC-MT-10 on the Razr+.
- **Exit (M4):** every Must UI requirement works on desktop; the Android build installs on the Razr+ and shows the same data.

### S9: Desktop reminders (Phase 5)
**Goal:** reminders fire with the window closed.
- Tray-resident process, hide-on-close, Quit warning, start-at-login (default on), in-process scheduler with rolling horizon (14 days, cap 200), morning plan prompt, daily check-in prompt (default off), Linux no-tray fallback.
- **Tests:** TC-NT-02..04, 09..11, 13..17 on ENV-WIN and ENV-LIN (Kali and Fedora, X11 and Wayland); reboot test with start-at-login.
- **Exit:** a reminder fires on both desktops with the window closed and after a restart.

### S10: Android reminders (Phase 5)
**Goal:** exact alarms that survive reboot and updates.
- Kotlin plugin (`scheduleBatch`, `cancel`, `canScheduleExactAlarms`, `openExactAlarmSettings`), `AlarmReceiver`, `BootReceiver`, persisted payloads, grant flow and fallback banner, `POST_NOTIFICATIONS`.
- **Tests:** TC-NT-01, 05..08, 12, 13, 17 on the Razr+; ENV-AND-LOW (API 31 emulator) for the permission flow.
- **Exit (M5):** a reminder fires with the screen off, after a reboot, and after an app update; denied-permission paths behave as specified.

### S11: Backup, merge import, polish, release (Phase 6)
**Goal:** a releasable v1.
- **Add the heavy CI jobs first:** Windows build, Fedora container for the `.rpm`, Ubuntu `.deb` and AppImage, Android build; installers as artifacts. The small S0 CI already runs the tests.
- JSON export; Replace and Merge import with summary and rejected-row list; optional password on export (FR-DP-08, *Should*); ICS import/export UI; settings; performance and accessibility pass; privacy check (no network, strict CSP); packaging (MSI/NSIS, AppImage/deb, apk).
- **Tests:** TC-DP-12..19 (merge), TC-MT-21..25 (metrics in backup and merge), TC-DP-20..24 (backup password), TC-NFR-01..10, full regression of every *Must* case on ENV-WIN, ENV-LIN, ENV-AND-HIGH.
- **Exit (M6, v1.0):** TEST_PLAN exit criteria met (all *M* cases pass, no open Sev-1/2, coverage floors); installers built from CI (the heavy jobs are added at the start of S11); a backup from the Razr+ merges into desktop and back with identical checksums.

### Week 13 of Cycle 2: review and real use (2027-06-28 to 07-04)
Use v1 for the next real cycle. Record defects and friction as the v1.1 backlog.

### S12 to S14: v2 sync (Phase 7)
Scheduled after v1 is in use; confirm scope before starting.
- **S12 (spike):** prove Storage Access Framework access to the Syncthing-Fork folder from the Kotlin plugin (`listFiles`, `readFile`, `appendFile`, `replaceFile`); decide between the SAF route and the app-owned folder fallback. Write the v2 test cases (TC-SY series) for FR-SY-06/07.
- **S13:** change-file writer and reader, cursors, merge on start/resume, desktop folder watcher, "Join existing data".
- **S14:** snapshot compaction, retire device, failure handling (malformed lines, missing files), end-to-end test with two real devices over Syncthing.
- **Exit (M7):** two devices converge to identical checksums after concurrent edits; compaction never drops lines a non-retired peer hasn't read; a replaced phone joins from the apk.

## 4. Milestones

| M | Name | Target | Exit evidence |
|---|---|---|---|
| M0 | Stack proven | 2027-01-17 | Spike results recorded; item 7 closed or turned into a risk |
| M1 | Domain and persistence | 2027-02-14 | TC-CY, TC-SB, TC-DP (core) pass; coverage floors met |
| M2 | Calendar engine | 2027-03-14 | TC-REC (all four zones), TC-SCP, TC-LAY, ICS cases pass |
| M3 | Headless cycle | 2027-03-28 | Full-cycle replay test passes with expected scores |
| M4 | Usable desktop app | 2027-05-16 | All Must UI works on Windows and Linux; Android installs on the Razr+ |
| M5 | Reminders | 2027-06-13 | Desktop tray and Android exact alarms verified on devices |
| M6 | v1.0 | 2027-06-27 | TEST_PLAN exit criteria; installers and apk built |
| M7 | v2 sync | 2027-08-15 | Two-device convergence test passes |

## 5. Definition of Done (every sprint)

- Typecheck, lint and tests green in CI (the small Ubuntu job from S0); from S11 also the Windows, Fedora and Android jobs.
- Every TEST_PLAN case listed for the sprint passes; new behavior without a case gets a case added to TEST_PLAN first.
- Each finished module's test file is listed in `tests/tsconfig.done.json`, so CI requires it. Steps: [tests/README.md](../tests/README.md#when-a-module-is-finished).
- Coverage floors hold (domain ≥ 90%, services ≥ 80%, repositories ≥ 80%).
- No test reads the real clock or a real random source.
- Docs updated where behavior changed (SRS, DATA_MODEL, CALENDAR_ENGINE, TDD); version bumped.
- Sprint review note written (what shipped, velocity, what moved), kept with the cycle review.

## 6. Scope Control

If velocity falls behind (for a one-person, 10-hour-a-week plan this is likely), cut in this order, and record each cut as a decision:
1. *Could* requirements and polish items.
2. Backup password (FR-DP-08). Backups stay plain JSON with the warning.
3. ICS import (keep export), event search, task-list extras.
4. Scale point descriptions (FR-MT-12) and the daily check-in prompt.
5. Drag-to-resize on touch (keep drag-to-move).
6. Month-view extras.

Never cut: the data safety items (migrations with backup, merge integrity, past-week immutability), recurrence correctness tests (including the Toronto run), the scoring rules, or exact-alarm reminders. These are why the app exists.

### 6.1 Effect of adding metrics

Rough estimates, not measurements. Replace them with real velocity after S1.

| Sprint | Added work | Hours |
|---|---|---|
| S2 | Two tables, repositories, purge exception | 2 |
| S5 | Metric rules and service | 5 |
| S7 | Metric editor, check-in, trend chart | 10 |
| S6, S8 | Android layout for the check-in; `crypto.subtle` checks | 2 |
| S9, S10 | Check-in prompt | 2 |
| S11 | Metrics in backup and merge (3); backup password (6) | 9 |
| **Total** | | **30** |

That is about one and a half sprints at 20 hours each, and S7 takes the largest share. The dates in section 2 do not include it.

**Decide at the Cycle 1 review (2027-03-29 to 04-04), using real velocity:**

- **Keep the dates:** apply the cuts above, starting from the top. Cutting the backup password alone saves about 6 hours.
- **Keep the scope:** add one sprint after S7 for the metrics screens. v1.0 moves from 2027-06-27 to 2027-07-11, and the Cycle 2 review and v2 sync move two weeks later. The extra sprint covers about 20 of the 30 hours; the rest comes from the review weeks or small cuts.

## 7. Risks and Triggers

| Risk | Trigger | Response |
|---|---|---|
| Tauri mobile or `tauri-plugin-sql` fails on Android | S0 spike fails | Stop; evaluate Rust-side SQLite commands (the `Db` interface allows this) or revisit the stack |
| Android 17 changes break exact alarms or boot receivers | S0 or S10 test fails | Check platform docs, use the settings deep link, fall back to inexact alarms plus banner; log as a known limitation |
| `rrule-temporal` polyfill is slow or too large in a WebView | S0 or S3 measurement | Switch the wrapper to `rrule` (passed the same cases) |
| WebKitGTK rendering or drag-and-drop problems | S6 e2e | Simplify the interaction; add Linux-specific handling |
| Wayland or X11 rendering or drag problems in WebKitGTK | S0, S6 or S9 on either machine or session | Record the workaround; if one session type is unusable, document it and keep the other as the supported one |
| Tray unsupported on a non-Plasma desktop | Only if the app moves to another desktop | No-tray fallback keeps the window open (TC-NT-16) |
| `crypto.subtle` missing in a WebView | S6 or S8 check fails | Encrypt in a Rust command using the same file format, or cut the backup password (section 6) |
| Metrics make S7 overrun | S7 is not done after two weeks | Finish the check-in first, then the trend chart; use section 6.1 to choose between cuts and dates |
| Schedule slips (10 h/week assumption wrong) | Velocity at S1 review is below plan by 25% | Re-plan using section 6; move dates, not exit criteria |
| Data loss bug in migrations or merge | Any failing TC-DP case | Stop feature work until fixed (Sev-1) |

## 8. Release Checklist (v1.0)

- All *M* cases pass on ENV-WIN, ENV-LIN, ENV-AND-HIGH; ENV-AND-LOW permission flow checked.
- No open Sev-1 or Sev-2 defects; coverage floors met.
- No network permissions in the Android manifest beyond what Tauri requires; CSP strict; no outbound requests.
- Backup export carries the plain-JSON warning, or asks for a password if that shipped; merge round trip between Razr+ and desktop verified.
- Installers built from CI (MSI/NSIS, `.deb`, `.rpm`, AppImage, apk); apk sideload instructions written.
- Database encryption: reviewed 2026-12-27, unencrypted in v1 (ARCHITECTURE AD-15). Confirm that no real metrics, backups or exports are in the public repo.
