/**
 * taskRepository
 *
 * Holds: tasks: general tasks AND tactic occurrences (tactic_id + week_id). Subtasks via parent_id, block_event_id link. Planned/completed count queries for scoring live here.
 * Extends BaseRepository (all writes go through write()). Plain typed CRUD, no business rules.
 *
 * Spec / tests: DATA_MODEL §3.9, §4; TC-WP-*, TC-SB-06..08, TC-CAL-05
 */
