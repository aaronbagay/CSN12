# CSN-12: Documentation Index

**Version:** 0.3 Draft | **Date:** 2026-12-15
**Stack:** Tauri 2, React + TypeScript, SQLite (`tauri-plugin-sql`) | **Targets:** Windows, Linux, Android | **Storage:** on-device

A cross-platform planner that enforces the 12-Week Year system (vision, goals, lag and lead indicators, weekly plan, execution scoreboard, prescribed time blocks, Week 13 review and transition) on top of a Google-Calendar-style engine (no time zones). CSN-12 is a separate project from Tracer Bullets.

## Documents

| Document | Purpose |
|---|---|
| [SRS.md](SRS.md) | What the system must do (FR/NFR IDs) |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Layers, decisions, platform notes, Android exact alarms, cross-device sync |
| [DATA_MODEL.md](DATA_MODEL.md) | SQLite schema, derived values, migrations, backup and merge rules |
| [CALENDAR_ENGINE.md](CALENDAR_ENGINE.md) | Time model, recurrence, edit scopes, layout, ICS, block rules |
| [TDD.md](TDD.md) | Technical Design Document: services, algorithms, sequences, reminders, build |
| [TEST_PLAN.md](TEST_PLAN.md) | Strategy and formal test cases with traceability to the SRS |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Phases, sprints, milestones, exit criteria, risks |
| [S0_RESULTS.md](S0_RESULTS.md) | Results of the S0 platform spikes |

Suggested reading order: SRS → ARCHITECTURE → DATA_MODEL → CALENDAR_ENGINE → TDD → TEST_PLAN → IMPLEMENTATION_PLAN.

## Decisions

| Decision | Reflected in |
|---|---|
| UI in React | ARCHITECTURE §3, AD-12 |
| SQLite through `tauri-plugin-sql` | ARCHITECTURE AD-02 |
| RRULE library instead of a custom implementation: **`rrule-temporal`**, chosen after a spike (19/19 cases on Node and Chrome in four time zones) | ARCHITECTURE AD-05, CALENDAR_ENGINE §4.4, TEST_PLAN §5.2 |
| Tray-resident process for desktop reminders | SRS FR-NT-05, TDD §6.3 |
| Android distributed by sideloading (`SCHEDULE_EXACT_ALARM`) | SRS FR-NT-02, ARCHITECTURE §7 |
| v1 cross-device transfer by merge import; v2 continuous sync with Syncthing / Syncthing-Fork | SRS §4.10, ARCHITECTURE §8, DATA_MODEL §7.1, TDD §4.8 |
| v2 sync design: per-device `changes-<id>.jsonl`, row-level conflicts, snapshot compaction, retire-device action, SAF folder access, merge on start/resume (desktop also on folder change), no stale-device prompt | SRS FR-SY-06/07, ARCHITECTURE §8 and AD-17, DATA_MODEL §7.2, TDD §4.9 |
| Database unencrypted in v1 (reviewed when metrics were added); backups are plain JSON with an optional password | SRS FR-DP-08, ARCHITECTURE §9, AD-15, AD-20, TDD §4.11 |
| Daily metrics are for tracking only: independent of goals and cycles, with no score, penalty or lock; the trend chart is in v1 | SRS §4.11, ARCHITECTURE AD-18, TDD §4.10 |
| Metrics move between devices through the same backup and merge import; entry ids are derived from metric and date | SRS FR-MT-10, ARCHITECTURE AD-19, DATA_MODEL §3.20 |
| Cycle score = cumulative ratio | SRS FR-SB-03, TDD §4.4 |
| Weekly plan auto-locks at end of day 1 | SRS FR-WP-02 |
| Past weeks cannot be edited | SRS FR-WP-08, DATA_MODEL §5 rule 6 |
| Cycles start on a Monday (weeks Monday-Sunday); display week start defaults to Monday | SRS FR-CY-01, C-5 |
| Time block types editable, not hard-coded; starter values confirmed against the book (Strategic 180 min once a week, Buffer 30-60 min daily, Breakout up to 180 min once a week) | SRS FR-TB-03, C-4, DATA_MODEL §3.14 |
| Past weeks: review notes and lag measurements stay editable until the cycle closes; no grace after a week ends; "start at login" defaults on | SRS FR-WP-08, FR-NT-05 |
| Linux: both machines (Kali, Fedora) run KDE Plasma; build from source with `pnpm tauri build` for now, Wayland and X11 checked on each; small CI from S0 (typecheck, lint, Node tests in four time zones); installer and platform build jobs added in S11 | SRS C-10, ARCHITECTURE §6 and §11, TDD §9, TEST_PLAN §3, IMPLEMENTATION_PLAN S0 and S11 |
| Android `minSdk` 31; main screen only (no cover-screen layout in v1) | SRS C-3, C-9, ARCHITECTURE AD-16 |
| TDD = Technical Design Document | TDD header |
| Product name CSN-12; separate from Tracer Bullets | all documents |

## Open Items

| # | Open item | Status |
|---|---|---|
| 7 | Tauri mobile maturity and Android 17 behavior (exact alarms with screen off and after reboot, `tauri-plugin-sql`, `rrule-temporal` in Android WebView, week-grid scroll) | Closed for the Razr+: SQL, exact alarms (screen off and after reboot), `rrule-temporal` and grid scroll pass. See [S0_RESULTS.md](S0_RESULTS.md) |

## Deferred Past v1

| Item | Notes |
|---|---|
| User-defined block types | FR-TB-08 (Could) |
| Natural-language quick-add | Could |
| Time zone support | Floating-time model; adding zones needs a migration and a data-model change |
| Database encryption | Reviewed 2026-12-27, not in v1; avoid choices that make adding it hard |
| Import of earlier metric entries | FR-MT-14 (Could); format to be decided |

## Assumptions to Confirm

- Single user; each device keeps its own database, and data moves between devices by merge import in v1.
- Calendar parity target is Google Calendar's core scheduling features; guests, Meet links, sharing and Google sync are excluded.
- Performance targets in NFR-02/03 are starting points to be validated on real devices.
- Windows 11 (26H2) is available for the Windows spike and release testing (ENV-WIN).
