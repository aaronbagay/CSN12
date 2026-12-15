/**
 * searchRepository
 *
 * Holds: FTS5 queries over search_index; rebuild after merge import.
 * Extends BaseRepository (all writes go through write()). Plain typed CRUD, no business rules.
 *
 * Spec / tests: DATA_MODEL §3.11; CALENDAR_ENGINE §11; TC-CAL-06
 */
