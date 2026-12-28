/** Step 8: 0003_search.sql and searchRepository.ts. Case: the storage part of TC-CAL-06. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SearchRepository, toFtsQuery } from '../../../src/data/repositories/searchRepository';
import { openHarness, rawInsert, STAMP, type Harness } from '../../support/repoHarness';

let h: Harness;
let repo: SearchRepository;
beforeEach(async () => {
  h = await openHarness();
  repo = new SearchRepository(h);
  await rawInsert(h.db, 'calendars', { id: 'k', name: 'K', color: '#000' });
  await rawInsert(h.db, 'events', { id: 'e1', calendar_id: 'k', title: 'Quarterly review', location: 'Room 5', start_local: 'a', end_local: 'b' });
  await rawInsert(h.db, 'tasks', { id: 'x1', title: 'Review notes', notes: 'bring coffee' });
});
afterEach(() => h?.db.close());
const find = async (text: string) => (await repo.search(text)).map((hit) => `${hit.kind}:${hit.refId}`).sort();

describe('toFtsQuery', () => {
  it.each([
    ['quarterly rev', '"quarterly"* "rev"*'],
    ['  spaced   out ', '"spaced"* "out"*'],
    ['say "hi"', '"say"* """hi"""*'],
    ['   ', ''],
  ])('%j', (text, query) => {
    expect(toFtsQuery(text)).toBe(query);
  });
});

describe('search', () => {
  it('TC-CAL-06: finds events and tasks, ignoring upper and lower case', async () => {
    expect(await find('review')).toEqual(['event:e1', 'task:x1']);
    expect(await repo.search('quarterly')).toEqual([{ kind: 'event', refId: 'e1', title: 'Quarterly review' }]);
  });
  it('searches location and notes, beginnings of words, and all words together', async () => {
    expect(await find('room')).toEqual(['event:e1']);
    expect(await find('coff')).toEqual(['task:x1']);
    expect(await find('review coffee')).toEqual(['task:x1']);
  });
  it('odd input is harmless', async () => {
    for (const text of ['', '  ', '"', 'AND', '(a OR', 'x-y*']) expect(await find(text), text).toEqual([]);
  });
});

describe('triggers keep the index up to date', () => {
  it('renaming, deleting and restoring an event', async () => {
    await h.db.execute("UPDATE events SET title = 'Planning' WHERE id = 'e1'");
    expect(await find('quarterly')).toEqual([]);
    expect(await find('planning')).toEqual(['event:e1']);
    await h.db.execute(`UPDATE events SET deleted_at = '${STAMP}' WHERE id = 'e1'`);
    expect(await find('planning')).toEqual([]);
    await h.db.execute("UPDATE events SET deleted_at = NULL WHERE id = 'e1'");
    expect(await find('planning')).toEqual(['event:e1']);
    await h.db.execute("DELETE FROM events WHERE id = 'e1'");
    expect(await find('planning')).toEqual([]);
  });
  it('the same for a task', async () => {
    await h.db.execute("UPDATE tasks SET notes = 'bring tea' WHERE id = 'x1'");
    expect(await find('coffee')).toEqual([]);
    expect(await find('tea')).toEqual(['task:x1']);
    await h.db.execute("DELETE FROM tasks WHERE id = 'x1'");
    expect(await find('tea')).toEqual([]);
  });
});

it('rebuild fills an empty index and skips deleted rows', async () => {
  await rawInsert(h.db, 'tasks', { id: 'x2', title: 'Review old', deleted_at: STAMP });
  await h.db.execute('DELETE FROM search_index');
  expect(await find('review')).toEqual([]);
  await repo.rebuild();
  await repo.rebuild();
  expect(await find('review')).toEqual(['event:e1', 'task:x1']);
  expect(await find('coffee room')).toEqual([]);
});
