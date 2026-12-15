/**
 * Migration runner.
 *
 * Holds: load migrations/NNNN_name.sql in order, take a pre-migration backup (DB file copy on desktop,
 * export snapshot on Android), apply each inside a transaction, record version/name/applied_at/checksum
 * in schema_migrations, then PRAGMA quick_check. Forward-only. On failure: roll back, open read-only,
 * offer restore.
 *
 * Spec: DATA_MODEL §6, §3.18; TDD §5.3, §7; SRS FR-DP-03
 * Tests: TC-DP-03, 04 (tests/integration/persistence.test.ts)
 */
