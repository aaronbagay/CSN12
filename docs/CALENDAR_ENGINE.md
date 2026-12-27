# Calendar Engine Specification

**Project:** CSN-12
**Document:** Calendar Engine | **Version:** 0.3 Draft | **Date:** 2026-12-15
**Related:** [SRS.md](SRS.md) (FR-CAL, FR-TB), [DATA_MODEL.md](DATA_MODEL.md), [TDD.md](TDD.md)

---

## 1. Purpose

A pure TypeScript module (`src/domain/calendar`) that reproduces the behaviors of Google Calendar needed by the app, minus time zones, guests and sync. It has no I/O: services load rows, call the engine, and persist results.

## 2. Time Model

- **Floating time:** `YYYY-MM-DDTHH:mm`, interpreted as wall-clock time in the device's local zone. No offsets stored.
- **All-day events:** `start_local` = `YYYY-MM-DDT00:00`, `end_local` exclusive (a one-day event on Jan 4 ends Jan 5T00:00).
- **Duration:** computed as the wall-clock difference between `end_local` and `start_local`. A recurring event keeps its wall-clock start time on every instance.
- **Device zone / DST:** a wall-clock time that does not exist on a spring-forward day is rendered at the next valid minute; an ambiguous fall-back time is rendered once. Stored values never change. If the device zone changes, events keep their wall-clock times.
- **Week start:** from `settings.week_start` (default Monday).
- **Time source:** all "now" access goes through an injected `Clock`.

## 3. Core Types

```ts
type LocalDateTime = string;  // 'YYYY-MM-DDTHH:mm'
type LocalDate = string;      // 'YYYY-MM-DD'

interface EventMaster {
  id: string; calendarId: string;
  title: string; description?: string; location?: string;
  allDay: boolean; start: LocalDateTime; end: LocalDateTime;
  color?: string; blockType?: 'strategic' | 'buffer' | 'breakout';
  rrule?: string;               // e.g. 'FREQ=WEEKLY;BYDAY=MO,WE'
  seriesUntil?: LocalDateTime;  // denormalized, null when unbounded
}

interface EventOverride {
  eventId: string; originalStart: LocalDateTime;
  cancelled: boolean;
  patch?: Partial<Pick<EventMaster,'title'|'description'|'location'|'color'|'start'|'end'>>;
}

interface EventInstance {       // what views consume
  eventId: string; instanceKey: string; // `${eventId}@${originalStart}`
  title: string; allDay: boolean;
  start: LocalDateTime; end: LocalDateTime;
  calendarId: string; color: string;
  blockType?: string; isRecurring: boolean; isException: boolean;
}

interface Range { from: LocalDateTime; to: LocalDateTime; } // [from, to)
```

## 4. Recurrence

### 4.1 Supported RRULE subset

| Part | Support |
|---|---|
| `FREQ` | DAILY, WEEKLY, MONTHLY, YEARLY |
| `INTERVAL` | ≥ 1 |
| `BYDAY` | Weekday list; ordinal prefix (`2TU`, `-1FR`) for MONTHLY and YEARLY |
| `BYMONTHDAY` | 1-31 and negatives (`-1` = last day) for MONTHLY |
| `BYMONTH` | For YEARLY |
| `BYSETPOS` | With BYDAY for MONTHLY |
| `COUNT` / `UNTIL` | Mutually exclusive; `UNTIL` is a floating date-time or date |
| `WKST` | From settings |
| Not supported (v1) | `BYHOUR/BYMINUTE/BYSECOND` (time is taken from the master), `BYWEEKNO`, `BYYEARDAY`, `SECONDLY/MINUTELY/HOURLY`, `RDATE`; imports containing them are rejected with a clear message |

Google-style presets map to rules: "Daily", "Every weekday" (`FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR`), "Weekly on {day}", "Monthly on day {n}", "Monthly on the {nth} {weekday}", "Annually on {date}", and "Custom".

### 4.2 Expansion algorithm

`expand(master, overrides, range) → EventInstance[]`

1. If no `rrule`: return the single instance if it intersects `range`.
2. Generate candidate starts from the master's `start` by the rule, bounded by `range.to`, `UNTIL`, and `COUNT`. Candidates before `range.from - duration` are skipped without allocation (count is still respected).
3. Invalid dates are skipped, not shifted (e.g. `BYMONTHDAY=31` skips months with 30 days; yearly 29 Feb skips non-leap years).
4. For each candidate, apply a matching override by `originalStart`: cancelled → drop; patched → replace fields and mark `isException`.
5. Keep instances where `instanceStart < range.to` and `instanceEnd > range.from`.
6. Return sorted by start, then by end descending, then by title.

Safety: an expansion hard cap (default 10,000 instances per call) prevents runaway rules.

### 4.3 Range query (service side)

Load non-recurring rows with `start_local < :to AND end_local > :from`, plus recurring masters with `start_local < :to AND (series_until IS NULL OR series_until >= :from)`, plus overrides for those masters; then expand.

### 4.4 Implementation

Recurrence uses **`rrule-temporal`** behind a `RecurrenceEngine` interface: `occurrences(rule, start, range) → LocalDateTime[]`. The wrapper, not the library, is what TEST_PLAN §5.2 tests.

**Wrapper duties**
- Reject anything outside the §4.1 subset (`UNSUPPORTED_RRULE`, naming the part).
- Keep times floating with the **UTC-carrier convention**: floating `YYYY-MM-DDTHH:mm` is handed to the library as UTC fields (`DTSTART;TZID=UTC:...`) and the results are read back as floating wall-clock times. The device time zone and DST never enter the computation. A floating `UNTIL` is converted to an RFC 5545 UTC value before use.
- Query only the requested range (`between(from - duration, to)`), then filter to instances with `start < to` and `end > from`.
- Enforce the 10,000-instance cap and return `truncated = true`. `rrule-temporal` has its own default iteration limit (10,000) and throws when it is exceeded; the wrapper raises the limit (spike used 200,000) and catches the limit error, mapping it to `truncated = true` instead of failing.
- Skip invalid dates rather than shifting them (§4.2 step 3).

**Why the carrier matters:** in the spike a naive adapter using local `Date` values passed 19 of 19 cases in America/Regina (no DST) but failed 6 of 19 in America/Toronto. TC-REC-14 and the four-zone test matrix (TEST_PLAN §3) exist to keep this from regressing.

**Runtime:** `rrule-temporal` uses native `Temporal` where the WebView provides it (recent Chromium and Firefox) and a bundled polyfill otherwise. Both paths passed the spike in Node 22 and Chrome 158. Real Tauri WebViews (WebView2, WebKitGTK, Android WebView) are verified in the spikes (IMPLEMENTATION_PLAN S0, S1). If the polyfill size or behavior is a problem there, the wrapper allows switching to `rrule`, which also passed the spike.

## 5. Edit and Delete Scopes

| Scope | Edit | Delete |
|---|---|---|
| This event | Upsert an override for `originalStart` with the patch; if the user moves it, the override's `start_local`/`end_local` carry the new times | Upsert an override with `cancelled = 1` |
| This and following | Set `UNTIL` on the master to the instant before `originalStart` (or convert `COUNT` to the remaining count), delete overrides at or after `originalStart`, and create a new master starting at the (possibly edited) instance with `series_parent_id` pointing at the old master and the remaining `COUNT`/`UNTIL` | Set `UNTIL` before `originalStart` and delete later overrides |
| All events | Update the master; overrides whose fields were not changed keep their patches; overrides whose `originalStart` no longer matches the new rule are dropped (user is warned) | Soft-delete master and overrides |

Edge cases: "this and following" on the first instance equals "all events"; changing the rule (not just fields) on "this and following" discards later overrides; deleting the only remaining instance deletes the series.

## 6. Views and Queries

| View | Range | Notes |
|---|---|---|
| Day | one day | All-day lane on top |
| Week | week start → +7d | Seven columns |
| Custom N-day | 2-7 days from an anchor | Same as Week layout |
| Month | 6-week grid covering the month | Cell capacity *k*: if items ≤ *k* show all; otherwise show *k*−1 items plus "+N more" where N = total − (*k*−1) |
| Year | 12 mini-months | Density dots per day |
| Schedule | from a date forward, grouped by day | Lazy-loaded in chunks (e.g. 30 days) |

Tasks with due dates are merged into views as all-day chips (or timed items when `due_time` is set).

## 7. Layout Algorithms

### 7.1 Timed events (Day/Week)

1. Sort instances by start, then longer first.
2. Form **clusters**: a cluster is a maximal set of transitively overlapping events (overlap means `a.start < b.end && b.start < a.end`; touching events do not overlap).
3. In each cluster assign each event the lowest column index whose last event ended at or before the event's start.
4. Cluster width is divided by the number of columns used; an event may expand to the right across empty adjacent columns.

### 7.2 All-day and multi-day (Month and all-day lane)

Place multi-day items first into rows ("lanes") so that spans do not overlap within a row; split spans at week boundaries in Month view and mark continuation arrows.

### 7.3 Interaction math

- Snap: 15 minutes by default (settings: 5/10/15/30).
- Minimum duration: 15 minutes.
- Drag across days keeps duration; resize changes only `end`.
- Moving a recurring instance is an edit with scope prompt (§5).
- Dragging a timed event into the all-day lane converts it to all-day, and the reverse.

## 8. Reminders

- Offsets: minutes before `start` (events) or `due` (tasks). All-day and date-only items use a configurable reference time (default 09:00).
- Scheduling is done by `ReminderService` over a **rolling horizon** (default 14 days, capped count). The engine exposes `upcomingReminders(range, now)` which expands instances and yields `(instanceKey, fireAt, offset)`.
- Snoozing is out of scope for v1 (could).
- Platform delivery is described in ARCHITECTURE.md §7 and TDD.md §6.

## 9. Time Block Rules (12WY integration)

`evaluateWeekBlocks(weekRange, instances, blockTypes) → Warning[]`

| Warning | Condition |
|---|---|
| `MISSING_STRATEGIC` | No strategic instance in the week |
| `STRATEGIC_TOO_SHORT` | A strategic instance shorter than `min_minutes` |
| `MISSING_BREAKOUT` | No breakout instance in the week |
| `BREAKOUT_TOO_LONG` | A breakout instance longer than `max_minutes` |
| `MISSING_BUFFER_DAY` | A workday with no buffer instance |
| `BUFFER_OUT_OF_RANGE` | Buffer shorter than min or longer than max |
| `BLOCK_OVERLAP` | A timed non-block event overlaps a strategic or breakout instance (all-day events are ignored) |
| `BLOCK_BLOCK_OVERLAP` | Two block instances overlap |

Warnings never prevent saving. Workdays default to Monday-Friday (setting). A block counts for the week and day it starts in. Blocks of a disabled type are treated as ordinary events.

## 10. ICS Import/Export

- **Export:** `VCALENDAR` with `VEVENT` (floating `DTSTART`/`DTEND` with no `TZID` and no `Z`; all-day as `VALUE=DATE`), `RRULE`, `EXDATE` for cancelled overrides, `RECURRENCE-ID` components for patched overrides, `VALARM` for reminders, `VTODO` for tasks, and `X-CSN12-BLOCK-TYPE` for block types. Lines folded at 75 octets, CRLF endings.
- **Import:** parse events and todos; `TZID`/`Z` times are converted to the device's local wall-clock time at import (documented limitation), unsupported RRULE parts reject that event with a per-event report; duplicates detected by `UID`.
- Round-trip requirement: export then import yields equal events (TEST_PLAN TC-CAL-07).

## 11. Search

FTS5 index over title, description, location for events and title/notes for tasks; results ranked by match then recency; recurring events appear once per series with the next occurrence date.

## 12. Undo

A bounded in-memory stack (default 20) of inverse operations for create, edit, delete and move; cleared on app restart. Recurring-series operations undo as one unit.

## 13. Performance Notes

- Expand only the visible range plus one buffer week.
- Memoize per `(range, data revision)`.
- Index-backed range queries; avoid loading all masters unless they are recurring and unbounded.
- Layout is O(n log n) per day cluster; benchmark target in NFR-02.
