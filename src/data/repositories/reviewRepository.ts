/**
 * reviewRepository
 *
 * Holds: review_records (kind 'weekly' or 'cycle'; week_id NULL means cycle-level).
 * Extends BaseRepository (all writes go through write()). Plain typed CRUD, no business rules.
 *
 * Spec / tests: DATA_MODEL §3.16; TC-WP-11, 15; TC-RV-04
 */
