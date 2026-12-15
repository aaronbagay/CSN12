/**
 * tacticRepository
 *
 * Holds: tactics (weekly_target >= 1, preferred_days, block_type, active_from_week, archived_at).
 * Extends BaseRepository (all writes go through write()). Plain typed CRUD, no business rules.
 *
 * Spec / tests: DATA_MODEL §3.8; TC-GT-10, 11
 */
