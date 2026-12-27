/** Step 7: 0002_triggers.sql. Cases: TC-DP-08, and the database side of TC-CY-03, TC-WP-07, 13, 14, TC-RV-07, TC-DP-18. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VisionRepository } from '../../../src/data/repositories/visionRepository';
import { openHarness, rawCycle, rawInsert, STAMP, type Harness } from '../../support/repoHarness';

let h: Harness;
beforeEach(async () => {
  h = await openHarness();
  await rawCycle(h.db);
});
afterEach(() => h?.db.close());
const run = (sql: string) => h.db.execute(sql);
const mergeOn = () => run("INSERT INTO settings (key, value) VALUES ('merge_session', '1')");

const STD_TABLES = [
  'visions', 'cycles', 'weeks', 'goals', 'lag_indicators', 'lag_measurements', 'tactics', 'tasks', 'calendars', 'events',
  'event_overrides', 'reminders', 'block_types', 'review_records', 'metrics', 'metric_entries',
];

describe('A: change_log', () => {
  it('TC-DP-08: insert, update, soft delete and purge are logged as I, U, D, D', async () => {
    const repo = new VisionRepository(h);
    const { id } = await repo.insert({ scope: 'one_year', body: 'a' });
    h.clock.advanceMinutes(5);
    await repo.update(id, { body: 'b' });
    await repo.softDelete(id);
    const at = h.clock.now().toISOString();
    await repo.purgeTombstones(at);
    const log = await h.db.select("SELECT op, rev FROM change_log WHERE entity = 'visions' AND entity_id = $1 ORDER BY seq", [id]);
    expect(log).toEqual([{ op: 'I', rev: 1 }, { op: 'U', rev: 2 }, { op: 'D', rev: 3 }, { op: 'D', rev: 3 }]);
    expect(await h.db.select("SELECT DISTINCT at FROM change_log WHERE entity = 'visions' AND op <> 'I'")).toEqual([{ at }]);
  });

  it.each(STD_TABLES)('%s logs under its own name', async (table) => {
    const triggers = await h.db.select<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = $1 AND sql LIKE '%change_log%'",
      [table],
    );
    expect(triggers).toHaveLength(3);
    for (const { sql } of triggers) expect(sql).toContain(`'${table}'`);
    for (const event of ['INSERT', 'UPDATE', 'DELETE']) {
      expect(triggers.some(({ sql }) => new RegExp(`AFTER\\s+${event}\\s+ON`, 'i').test(sql)), event).toBe(true);
    }
  });

  it('logs real changes on other tables too', async () => {
    await run("UPDATE goals SET title = 'x', rev = 2 WHERE id = 'g1'");
    await run(`UPDATE goals SET deleted_at = '${STAMP}', rev = 3 WHERE id = 'g1'`);
    await run("UPDATE goals SET deleted_at = NULL, rev = 4 WHERE id = 'g1'");
    const log = await h.db.select<{ op: string }>("SELECT op FROM change_log WHERE entity = 'goals' ORDER BY seq");
    expect(log.map((r) => r.op).join('')).toBe('IUDU');
  });
});

describe('B: overlapping cycles', () => {
  const c2 = { id: 'c2', name: 'C2', start_date: '2027-03-29', end_date: '2027-06-27' };
  it('refuses an overlapping insert, allows the day after', async () => {
    await expect(rawInsert(h.db, 'cycles', c2)).rejects.toThrow('CYCLE_OVERLAP');
    await rawInsert(h.db, 'cycles', { ...c2, start_date: '2027-04-05', end_date: '2027-07-04' });
    await expect(run("UPDATE cycles SET start_date = '2027-03-29' WHERE id = 'c2'")).rejects.toThrow('CYCLE_OVERLAP');
    await run("UPDATE cycles SET name = 'renamed' WHERE id = 'c2'");
  });
  it('deleted cycles are ignored, until one is brought back', async () => {
    await rawInsert(h.db, 'cycles', { ...c2, deleted_at: STAMP });
    await expect(run("UPDATE cycles SET deleted_at = NULL WHERE id = 'c2'")).rejects.toThrow('CYCLE_OVERLAP');
    await run(`UPDATE cycles SET deleted_at = '${STAMP}' WHERE id = 'c1'`);
    await run("UPDATE cycles SET deleted_at = NULL WHERE id = 'c2'");
  });
  it('the merge switch turns it off', async () => {
    await mergeOn();
    await rawInsert(h.db, 'cycles', c2);
  });
});

describe('C: closed cycles', () => {
  const inserts: Array<[string, Record<string, unknown>]> = [
    ['weeks', { id: 'x', cycle_id: 'c1', week_no: 5, start_date: 'a', end_date: 'b' }],
    ['goals', { id: 'x', cycle_id: 'c1', title: 'x' }],
    ['review_records', { id: 'x', cycle_id: 'c1', kind: 'cycle' }],
    ['tactics', { id: 'x', goal_id: 'g1', title: 'x', weekly_target: 1 }],
    ['lag_indicators', { id: 'x', goal_id: 'g1', name: 'x', baseline: 1, target: 2, direction: 'increase' }],
    ['lag_measurements', { id: 'x', lag_indicator_id: 'l1', week_no: 1, value: 1, recorded_on: 'a' }],
    ['tasks', { id: 'x', title: 'x', tactic_id: 't1', week_id: 'w1' }],
  ];
  it.each(inserts)('%s: insert and update are refused', async (table, row) => {
    await rawInsert(h.db, table, { ...row, id: 'before' });
    await run("UPDATE cycles SET status = 'closed' WHERE id = 'c1'");
    await expect(rawInsert(h.db, table, { ...row, id: 'after', ...(table === 'weeks' ? { week_no: 6 } : {}), ...(table === 'lag_measurements' ? { week_no: 2 } : {}) })).rejects.toThrow('CYCLE_CLOSED');
    await expect(run(`UPDATE ${table} SET rev = 9 WHERE id = 'before'`)).rejects.toThrow('CYCLE_CLOSED');
    await mergeOn();
    await run(`UPDATE ${table} SET rev = 9 WHERE id = 'before'`);
  });
  it('the cycle itself: closing works, changing it afterwards does not', async () => {
    await run("UPDATE cycles SET status = 'closed' WHERE id = 'c1'");
    await expect(run("UPDATE cycles SET name = 'x' WHERE id = 'c1'")).rejects.toThrow('CYCLE_CLOSED');
  });
});

describe('D: locked and finalized weeks', () => {
  const set = (what: string) => run(`UPDATE weeks SET ${what} = '${STAMP}' WHERE id = 'w1'`);
  const forbidden = [`deleted_at = '${STAMP}'`, "week_id = 'w2'", 'tactic_id = NULL'];

  it.each(forbidden)('locked: refuses %s', async (change) => {
    await run(`SAVEPOINT s; UPDATE tasks SET ${change} WHERE id = 'task1'; ROLLBACK TO s; RELEASE s`); // fine before the lock
    await set('plan_locked_at');
    await expect(run(`UPDATE tasks SET ${change} WHERE id = 'task1'`)).rejects.toThrow('PLAN_LOCKED');
  });
  it('locked: completing, rescheduling and adding are fine', async () => {
    await set('plan_locked_at');
    await run("UPDATE tasks SET status = 'done', due_date = '2027-01-07' WHERE id = 'task1'");
    await rawInsert(h.db, 'tasks', { id: 'extra', title: 'x', tactic_id: 't1', week_id: 'w1', added_after_lock: 1 });
  });
  it.each(["status = 'done'", ...forbidden])('finalized: refuses %s as WEEK_FINALIZED, also when locked', async (change) => {
    await set('plan_locked_at');
    await set('finalized_at');
    await expect(run(`UPDATE tasks SET ${change} WHERE id = 'task1'`)).rejects.toThrow('WEEK_FINALIZED');
  });
  it('finalized: refuses adding a task or moving one in', async () => {
    await rawInsert(h.db, 'tasks', { id: 'later', title: 'x', tactic_id: 't1', week_id: 'w2' });
    await set('finalized_at');
    await expect(rawInsert(h.db, 'tasks', { id: 'late', title: 'x', tactic_id: 't1', week_id: 'w1' })).rejects.toThrow('WEEK_FINALIZED');
    await expect(run("UPDATE tasks SET week_id = 'w1' WHERE id = 'later'")).rejects.toThrow('WEEK_FINALIZED');
  });
  it('ordinary tasks are never blocked', async () => {
    await rawInsert(h.db, 'tasks', { id: 'plain', title: 'x' });
    await set('finalized_at');
    await run(`UPDATE tasks SET deleted_at = '${STAMP}' WHERE id = 'plain'`);
  });
  it('a saved score cannot change, except during a merge', async () => {
    await run(`INSERT INTO week_scores VALUES ('w1', 7, 6, 85.7, 85, 1, '${STAMP}')`);
    await expect(run('UPDATE week_scores SET completed = 7')).rejects.toThrow('WEEK_FINALIZED');
    await set('finalized_at');
    await mergeOn();
    await run('UPDATE week_scores SET completed = 7');
    await run("UPDATE tasks SET status = 'done' WHERE id = 'task1'");
  });
});
