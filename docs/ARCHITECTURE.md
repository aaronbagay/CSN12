# Architecture

**Project:** CSN-12
**Document:** Architecture | **Version:** 0.3 Draft | **Date:** 2026-12-15
**Related:** [SRS.md](SRS.md), [DATA_MODEL.md](DATA_MODEL.md), [CALENDAR_ENGINE.md](CALENDAR_ENGINE.md), [TDD.md](TDD.md)

---

## 1. Goals and Drivers

1. One codebase for Windows, Linux and Android.
2. Fully on-device; SQLite is the source of truth.
3. Domain logic (calendar engine, scoring, review) independent of the UI and of Tauri, so it is unit-testable in Node.
4. Floating-time model (no time zones) kept simple and explicit.
5. Leave seams for cross-device sync without building it.

## 2. System Context

```
+-------------------------------------------------------------+
|                        Device (offline)                     |
|                                                             |
|  +-------------------+   IPC    +------------------------+  |
|  |  WebView (UI)     | <------> |  Tauri core (Rust)     |  |
|  |  TypeScript app   |          |  - SQL plugin          |  |
|  |  - Domain layer   |          |  - Notification plugin |  |
|  |  - Repositories   |          |  - FS/dialog plugins   |  |
|  +-------------------+          |  - Reminder plugin     |  |
|                                 |    (Android: Kotlin)   |  |
|                                 +-----------+------------+  |
|                                             |               |
|                                    +--------v--------+      |
|                                    |  SQLite (WAL)   |      |
|                                    +-----------------+      |
+-------------------------------------------------------------+
```

No server, no network dependency.

## 3. Layers

| Layer | Language | Responsibility |
|---|---|---|
| UI | React + TypeScript | Views, interaction (drag/resize), state binding. No business rules. |
| Application services | TypeScript | Use cases: `CycleService`, `PlanService`, `ScoreService`, `CalendarService`, `ReviewService`, `MetricService`, `ReminderService`, `BackupService`. Orchestrate repositories and the engine inside transactions. |
| Domain | TypeScript (pure) | Calendar engine (recurrence, layout, conflict rules), scoring, time block rules, cycle date math, state machines, metric rules and chart series. No I/O. |
| Persistence | TypeScript | `Db` interface + repositories. Implemented by the Tauri SQL adapter at runtime and a Node SQLite adapter in tests. |
| Native shell | Rust / Kotlin | Window, SQLite plugin, notifications, file dialogs, Android alarm scheduling, boot receiver. |

Dependency rule: UI → services → domain; services → persistence interfaces; nothing in domain imports Tauri or UI code.

## 4. Key Decisions

| # | Decision | Rationale | Status |
|---|---|---|---|
| AD-01 | Business logic lives in TypeScript, not Rust | Matches the stated stack; one language for logic and tests; keeps Android build simple | Proposed |
| AD-02 | SQLite accessed through `tauri-plugin-sql` behind a `Db` interface | Works on desktop and Android with no custom Rust; interface allows a Node adapter for tests and a later swap to Rust commands | Decided |
| AD-03 | Recurring events stored as a master row plus override rows; instances expanded at query time for the visible range | Small storage, cheap edits of "all events", matches ICS semantics | Proposed |
| AD-04 | Floating time everywhere (`YYYY-MM-DDTHH:mm` strings, `YYYY-MM-DD` for all-day) | Time zones are out of scope; avoids offset bugs | Decided |
| AD-05 | Recurrence uses the `rrule-temporal` package, restricted to the supported subset, behind a `RecurrenceEngine` wrapper | Passed all 19 spike cases (TC-REC-01..15 plus four extras) on Node and Chrome in four time zones; active releases; native Temporal where the WebView has it; the wrapper keeps it swappable | Decided |
| AD-06 | Tactic occurrences are rows in `tasks` (with `tactic_id` and `week_id`) | One task concept shared by Google-Tasks parity and the 12WY plan | Proposed |
| AD-07 | Execution score computed from `tasks` by query; snapshot written at week end | Live score stays consistent; history preserved if rules change later | Proposed |
| AD-08 | Time block rules stored in a `block_types` table | Prescribed defaults are editable without code changes | Proposed |
| AD-09 | Reminders scheduled over a rolling horizon, not for all future instances | Android alarm limits and cost; recurring events are unbounded | Proposed |
| AD-10 | Android reminders: `AlarmManager` exact alarms with `SCHEDULE_EXACT_ALARM` | See §7 | Decided |
| AD-11 | Every synced-candidate table carries `id` (UUIDv7, with the two exceptions in DATA_MODEL §1), `rev`, `updated_at`, `deleted_at`, `device_id` | Sync seam, see §8 | Proposed |
| AD-12 | UI is React with TypeScript | Chosen by the project owner | Decided |
| AD-13 | Desktop runs as a tray-resident process | Reminders must fire with the window closed | Decided |
| AD-14 | v1 cross-device transfer is merge import of the JSON backup; v2 uses Syncthing / Syncthing-Fork with per-device change files | Syncing the live SQLite file is unsafe; merge rules reuse the sync seams | Decided |
| AD-15 | Database unencrypted in v1 | Reviewed 2026-12-27, when metrics added health data: v1 relies on OS app-private storage and disk encryption (§9); encryption can be weighed again after v1 | Decided |
| AD-16 | Android `minSdk` 31 (Android 12); v1 targets the main screen only | Single sideloaded target; API 31 is where `SCHEDULE_EXACT_ALARM` begins, so alarm code has no pre-31 branch | Decided |
| AD-17 | v2 sync: one append-only change file per device, merged with the v1 row rules; compaction by snapshot after all active peers have read; devices can be retired | Single writer per file means no Syncthing conflicts | Decided (v2) |
| AD-18 | Metrics are a separate aggregate with no link to goals, cycles or scoring | They are for tracking only; cycle locks must never block an entry | Decided |
| AD-19 | A metric entry's `id` is derived from its metric and date | Two devices recording the same day produce the same row, so merge resolves it instead of rejecting a duplicate | Decided |
| AD-20 | Backup files are plain JSON by default, with an optional password | Backup files leave the app's private storage; a password protects them in transit without complicating the database. Web Crypto (AES-256-GCM, PBKDF2) needs no added dependency | Decided |

## 5. Module Layout

```
src/
  domain/
    time/          floating date/time helpers, week math
    calendar/      recurrence, expansion, layout, conflicts, ICS
    twelveweek/    cycle math, scoring, lag progress, block rules, review
    metrics/       metric validation, entry ids, chart series
  services/        use-case orchestration
  data/
    db.ts          Db interface
    tauriDb.ts     adapter for tauri-plugin-sql
    repositories/  one per aggregate
    migrations/    NNNN_name.sql
  ui/              views, components, state
  platform/        thin wrappers for notifications, dialogs, app paths
src-tauri/
  src/             Rust entry, plugin registration
  gen/android/     Android project (Kotlin reminder plugin, receivers)
tests/
  unit/ integration/ e2e/
```

## 6. Platform Notes

| Concern | Windows | Linux | Android |
|---|---|---|---|
| WebView | WebView2 | WebKitGTK | Android System WebView |
| Input | Mouse, keyboard | Mouse, keyboard | Touch (long-press to drag, bottom sheets) |
| Reminders | Tray-resident process + notification plugin | Same | Exact alarms via Kotlin plugin |
| Data dir | App data dir | XDG data dir | App-private storage |
| Packaging | MSI/NSIS (CI, from S11) | Built from source with `pnpm tauri build` during development; `.deb`, `.rpm` and AppImage from CI jobs added in S11 | APK (AAB if ever published) |

Rendering differences between WebKitGTK, WebView2 and Android WebView are a known risk; the UI is tested on all three (see TEST_PLAN.md).

## 7. Android Reminders and `SCHEDULE_EXACT_ALARM`

> **Flagged:** this project declares `SCHEDULE_EXACT_ALARM`, not `USE_EXACT_ALARM`.

- **Permission model:** on recent Android versions `SCHEDULE_EXACT_ALARM` may be denied by default and must be granted by the user from the "Alarms & reminders" system screen. The app checks `canScheduleExactAlarms()` and, if false, shows an explanation and deep-links to that screen.
- **Distribution:** sideloaded (decided), so Play Store exact-alarm policy review does not apply. Calendar apps are the category Play allows to use `USE_EXACT_ALARM`; if the app is ever published, revisit this decision.
- **Fallback:** if not granted, schedule inexact alarms and show a persistent banner.
- **Components:** Kotlin Tauri plugin exposing `scheduleBatch`, `cancel`, `canScheduleExactAlarms`, `openExactAlarmSettings`; an `AlarmReceiver` that posts the notification; a `BootReceiver` (`BOOT_COMPLETED`, also time-change and package-replaced events) that asks the web layer or a stored schedule to re-register alarms.
- **Persistence of schedule:** the plugin stores scheduled alarm payloads so the boot receiver can restore them without launching the WebView.
- **Rolling horizon:** the `ReminderService` computes upcoming reminders (default next 14 days, capped count) and re-plans on app open, on data change, and from a daily maintenance alarm.
- **Also required:** `POST_NOTIFICATIONS` runtime permission on current Android versions.
- **API level:** `minSdk` 31, so `canScheduleExactAlarms()` always exists. Behavior on Android 17 (exact-alarm grant, boot receivers, background limits) is unverified and is checked in the first Android spike (IMPLEMENTATION_PLAN S0).

## 8. Cross-Device Sync (v1 merge import, v2 Syncthing)

**Never sync the live database file.** SQLite in WAL mode spans several files; folder-sync tools can copy them mid-write or create conflict copies. Sync always moves exported data, never the `.db`.

**v1 (MVP): merge import.** Export writes the JSON backup (DATA_MODEL §7). On another device the user chooses Merge. The file can travel by any means (LocalSend, USB, a Syncthing folder used manually). Merge rules are in DATA_MODEL §7.1.

**v2: Syncthing / Syncthing-Fork (design decided).**

| Topic | Decision |
|---|---|
| Layout | A shared folder `csn12/` holds, per device: `changes-<device_id>.jsonl` (append-only), `cursor-<device_id>.json` (what this device has read from each peer, and which devices it has retired). Every file has exactly one writer, so Syncthing never creates conflict copies. Formats: DATA_MODEL §7.2 |
| Conflict policy | Same as v1: per row, higher `rev`, then later `updated_at`, then higher `device_id`. Two devices editing different fields of one row lose one edit; accepted for a single-user app |
| Writing | After each committed write batch (debounced about 1 s) the app appends the new `change_log` entries as lines. Never sync the `.db` |
| Merging | On app start, on resume, and on desktop when the folder changes (debounced about 2 s). Android does no background merging in v2. The merge uses the merge-session flag and recomputes week scores (as in v1) |
| Compaction | A device rewrites its own file as a snapshot (latest line per row; tombstones kept) once every non-retired peer's cursor has passed the lines being dropped. Rewrites are atomic (temp file, then rename). A reader that sees a snapshot header past its cursor re-reads the file; merging is idempotent |
| New or replaced device | A fresh install gets a new `device_id` and offers "Join existing data", which merges every device's snapshot and changes. The sideloaded apk can be installed on any device |
| Retire device | Any device can mark another `device_id` as retired in its own cursor file. Retired devices are ignored by the compaction check, so a lost phone cannot block compaction forever |
| Stale devices | No special prompt. Merging is idempotent, and there is a single user |
| Android folder access | Kotlin plugin uses the Storage Access Framework: the user picks the Syncthing-Fork folder once, and the plugin keeps the persisted tree-URI permission. Plugin calls: `listFiles`, `readFile`, `appendFile`, `replaceFile`. Fallback if SAF proves unworkable: point Syncthing-Fork at an app-owned external files folder. This is the first thing proved in the v2 spike |
| Safety | The app shows the sync folder path and last-merge time, and never deletes or edits another device's files |

Seams that make this possible:

| Seam | Mechanism |
|---|---|
| Stable identity | UUIDv7 primary keys generated on device; derived ids for metric entries (AD-19) |
| Change detection | `rev` and `updated_at` on every row; triggers append to `change_log(entity, entity_id, op, rev, at)` |
| Deletions | Soft delete tombstones (`deleted_at`) retained until a purge policy allows removal; cleared metric entries are never purged (DATA_MODEL §5) |
| Origin | `device_id` stored in `settings` and stamped on rows |
| Floating time | Compatible with any transport since no offsets are involved |
| Conflict policy | v1 and v2: row level (`rev`, then `updated_at`, then `device_id`); per-field merge is a later candidate |
| Transport | v1: any file transfer; v2: Syncthing (Windows/Linux) and Syncthing-Fork (Android) |

The repository layer must route all writes through one place that stamps `rev`, `updated_at`, `device_id`, so a future sync layer has a single choke point. Merge import is the one exception: it writes rows with their incoming `rev`, `updated_at` and `device_id` unchanged.

## 9. Security and Privacy

- No telemetry, no outbound requests; Tauri capabilities restricted to the minimum plugins; strict CSP.
- Metrics can hold health data. Metric names, values and notes never appear in notifications, logs or the search index, and no metrics are seeded.
- Database is unencrypted in v1 (decided, AD-15), relying on OS app-private storage and disk encryption. Whether encryption (e.g. SQLCipher) is needed will be weighed later, so avoid choices that make adding it hard.
- On Android, remove or avoid network permissions if the Tauri template allows it (verify during build).
- Backup files are plain JSON unless the user sets a password at export (AD-20). The UI says which one is being made, and warns that a forgotten password cannot be recovered. The password is never stored or logged. Automatic backups (before a migration or an import) stay in the app's own data directory and are not password-protected.

## 10. Quality Attributes and How They Are Met

| Attribute | Approach |
|---|---|
| Reliability | WAL mode, transactions, pre-migration backup, `PRAGMA foreign_keys=ON`, integrity check on start (cheap `quick_check`) |
| Performance | Range-bounded queries with indexes; expansion only for the visible range; memoized layout per view |
| Testability | Pure domain; `Db` interface with Node adapter; deterministic clock injected (`Clock` interface) |
| Portability | Platform APIs hidden behind `platform/` wrappers |
| Evolvability | Forward-only migrations; rules in tables (`block_types`, settings) not code |

## 11. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Tauri 2 mobile plugin ecosystem is thinner | Android features need custom Kotlin | Isolate in one plugin; spike early |
| WebView differences (WebKitGTK especially) | Drag/drop, CSS, performance inconsistencies | Early cross-platform spike of the week grid |
| Tray-resident reminders | Quitting from the tray stops reminders; some Linux desktops (for example GNOME) hide tray icons without an extension | Quit warning, start-at-login setting; both development machines run KDE Plasma, which shows tray icons natively; the no-tray fallback covers other desktops |
| Wayland versus X11 on Linux | WebKitGTK rendering or drag-and-drop quirks in one session type | Test the week grid and tray in both sessions on both machines (Kali and Fedora, Plasma) in the S0 spike and again before release |
| RRULE correctness | Wrong occurrences | Table-driven tests (TEST_PLAN §5.2) run under four time zones including a DST zone; the spike showed a naive local-time adapter passes in Regina (no DST) but fails 6 of 19 cases under Toronto |
| `rrule-temporal` in Android WebView and WebKitGTK | Larger bundle (about 66 KB gzipped) if the polyfill is used; unverified in real Tauri WebViews | Check in the Android spike and the desktop week-grid spike; the wrapper allows swapping to `rrule` (about 14 KB gzipped) |
| Web Crypto needs a secure context; unverified in the Tauri WebViews, WebKitGTK especially | Password-protected backups unavailable on a platform | Check `crypto.subtle` on all three platforms before building the feature; fallback is a Rust command for the same file format |
| Android 17 background and alarm rules | Reminders late or missed | Verify on the Razr+ in the first spike (exact alarm with screen off, after reboot) |
| Android alarm restrictions and OEM battery policies | Late or dropped reminders | Exact alarms, boot restore, user guidance screen |
