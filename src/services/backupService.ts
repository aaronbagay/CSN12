/**
 * backupService
 *
 * Holds: exportJson(), previewImport(file), importJson(file, 'replace' or 'merge'): auto-backup first,
 * merge-session flag, dependency order, recompute week_scores, rebuild search, replan reminders,
 * return summary (inserted/updated/deleted/skipped/rejected). Replace keeps the local device_id.
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §4.8; DATA_MODEL §7, §7.1; FR-DP-04, FR-SY-01..05; TC-DP-05, 06, 11..19
 */
