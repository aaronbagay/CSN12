/**
 * eventRepository
 *
 * Holds: events + event_overrides. Range query: non-recurring with start < to AND end > from, plus recurring masters with start < to AND (series_until IS NULL OR series_until >= from), plus their overrides. Lookup by ICS UID for import dedupe.
 * Extends BaseRepository (all writes go through write()). Plain typed CRUD, no business rules.
 *
 * Spec / tests: DATA_MODEL §3.11, §3.12; CALENDAR_ENGINE §4.3
 */
