/**
 * reminderRepository
 *
 * Holds: reminders (owner_type 'event' or 'task', owner_id, offset_minutes, method).
 * Extends BaseRepository (all writes go through write()). Plain typed CRUD, no business rules.
 *
 * Spec / tests: DATA_MODEL §3.13; TC-NT-02, 03
 */
