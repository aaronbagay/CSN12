/**
 * Node SQLite adapter implementing the Db interface, running the real migrations from src/data/migrations.
 * Used by every integration test. Fresh in-memory or temp-file DB per test.
 * Spec: ARCHITECTURE §3 (Persistence); TEST_PLAN §2 (Integration); TC-NFR-07
 */
