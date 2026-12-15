/**
 * Db adapter for tauri-plugin-sql.
 *
 * Holds: open the database in the platform app data dir (platform/appPaths.ts), set
 * PRAGMA journal_mode=WAL and foreign_keys=ON, transaction support, busy/locked retry with
 * backoff (3 attempts) then surface the error.
 *
 * Spec: ARCHITECTURE AD-02, §6 (data dir), §10; DATA_MODEL §1; TDD §7 (DB locked/busy)
 * Tests: S0 Android spike, S6 desktop; TC-DP-09 (manual: DB location)
 */
