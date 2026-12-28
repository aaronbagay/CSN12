/** Step 10: the parts of tauriDb.ts that can be checked without the real app. */
import { describe, expect, it } from 'vitest';
import { TauriDb, withBusyRetry } from '../../../src/data/tauriDb';
import { expectAppErrorAsync } from '../../support/expectAppError';

const locked = 'error returned from database: (code: 5) database is locked';

/** An action that fails `failures` times and then returns 'done'. */
function flaky(failures: number, error: unknown = locked) {
  const state = { calls: 0 };
  const action = async () => {
    state.calls++;
    if (state.calls <= failures) throw error;
    return 'done';
  };
  return { state, action };
}

describe('withBusyRetry', () => {
  it('tries up to 3 times, waiting longer each time', async () => {
    const { state, action } = flaky(2);
    const pauses: number[] = [];
    const pause = async (ms: number) => {
      pauses.push(ms);
    };
    expect(await withBusyRetry(action, pause)).toBe('done');
    expect(state.calls).toBe(3);
    expect(pauses).toEqual([100, 200]);
  });
  it('gives up with DB_BUSY', async () => {
    const { state, action } = flaky(9);
    await expectAppErrorAsync(withBusyRetry(action, async () => {}), 'DB_BUSY');
    expect(state.calls).toBe(3);
  });
  it('does not retry other errors', async () => {
    const { state, action } = flaky(9, new Error('syntax error'));
    await expect(withBusyRetry(action, async () => {})).rejects.toThrow('syntax error');
    expect(state.calls).toBe(1);
  });
});

it('TauriDb passes SQL and parameters on, and refuses transactions for now', async () => {
  const calls: unknown[] = [];
  const db = new TauriDb({
    execute: async (sql, params) => {
      calls.push([sql, params]);
      return { rowsAffected: 2, lastInsertId: 7 };
    },
    select: async <T>(sql: string, params?: unknown[]) => {
      calls.push([sql, params]);
      return [{ n: 1 }] as T;
    },
  });
  expect(await db.execute('A $1', [1])).toEqual({ rowsAffected: 2 });
  expect(await db.select('B')).toEqual([{ n: 1 }]);
  expect(calls).toEqual([['A $1', [1]], ['B', []]]);
  await expect(db.transaction(async () => 1)).rejects.toThrow(/not built yet/);
});
