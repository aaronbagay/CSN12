/**
 * cycleRepository
 *
 * Holds: cycles + their 13 weeks rows (created together) + week_scores snapshots. Overlap query for CYCLE_OVERLAP. Weeks due for lock/finalize queries used by MaintenanceService.
 * Extends BaseRepository (all writes go through write()). Plain typed CRUD, no business rules.
 *
 * Spec / tests: DATA_MODEL §3.3, §3.4, §3.15; TC-CY-01, 03, 05
 */
