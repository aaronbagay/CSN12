/**
 * syncService (v2, NOT v1 — leave empty until S12).
 *
 * Holds (later): publish() to changes-<self>.jsonl, pull() from peers via cursors, compact() snapshot,
 * join(), retire(id). Reuses data/mergeRules.ts. Runs on start, resume, desktop folder change.
 *
 * Spec: TDD §4.9; ARCHITECTURE §8, AD-17; DATA_MODEL §7.2; SRS FR-SY-06, 07 (Could)
 */
