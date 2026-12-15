/**
 * blockTypeRepository
 *
 * Holds: block_types (id = key; editable; the three seeded rows cannot be deleted).
 * Extends BaseRepository (all writes go through write()). Plain typed CRUD, no business rules.
 *
 * Spec / tests: DATA_MODEL §3.14; TC-TB-01, 08, 13
 */
