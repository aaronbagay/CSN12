/**
 * lagRepository
 *
 * Holds: lag_indicators and lag_measurements (week_no 0-12, unique per indicator).
 * Extends BaseRepository (all writes go through write()). Plain typed CRUD, no business rules.
 *
 * Spec / tests: DATA_MODEL §3.6, §3.7; TC-GT-03, 05
 */
