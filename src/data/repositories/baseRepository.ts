/**
 * BaseRepository: the single write choke point.
 *
 * Holds: write() that stamps rev (+1), updated_at (UTC, Z), device_id on every insert/update;
 * soft delete (deleted_at) instead of DELETE; default "not deleted" filtering; getByIdIncludingDeleted
 * (needed by merge); purge of old tombstones (purge setting). change_log rows come from triggers.
 * Merge import is the only path allowed to bypass write() (data/mergeRules.ts).
 *
 * Spec: TDD §2 (last paragraph); ARCHITECTURE §8 (single choke point), AD-11; DATA_MODEL §1, §5 rule 5
 * Tests: TC-DP-07, TC-DP-08
 */
