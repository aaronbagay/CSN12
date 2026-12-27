/** Step 9: metricRepository.ts. Cases: the storage part of TC-MT-01, 07, 11, 14, 17, 25; TC-MT-29 is in 03-seed. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { metricEntryId, MetricEntryRepository, MetricRepository } from '../../../src/data/repositories/metricRepository';
import { openHarness, type Harness } from '../../support/repoHarness';

const focus = {
  id: 'm1', name: 'Focus', type: 'scale', unit: null, minValue: -3, maxValue: 3, scaleLabels: { '2': 'Good' }, position: 1, archivedAt: null,
} as const;
let h: Harness;
let entries: MetricEntryRepository;
beforeEach(async () => {
  h = await openHarness();
  await new MetricRepository(h).insert(focus);
  entries = new MetricEntryRepository(h);
});
afterEach(() => h?.db.close());

it('metrics: keeps all fields, lists by position, hides archived ones', async () => {
  const repo = new MetricRepository(h);
  expect(await repo.getById('m1')).toMatchObject(focus);
  await repo.insert({ ...focus, id: 'm2', name: 'Water', type: 'number', scaleLabels: null, position: 0 });
  expect((await repo.list()).map((m) => m.name)).toEqual(['Water', 'Focus']);
  await repo.update('m2', { archivedAt: h.clock.now().toISOString() });
  expect((await repo.list()).map((m) => m.name)).toEqual(['Focus']);
  expect(await repo.list(true)).toHaveLength(2);
});

it('metricEntryId', () => {
  expect(metricEntryId('m1', '2027-01-20')).toBe('m1:2027-01-20');
});

describe('entries', () => {
  const day = '2027-01-20';
  it('TC-MT-11: a second value for the same day updates the same row', async () => {
    expect(await entries.save('m1', day, 1)).toMatchObject({ id: 'm1:2027-01-20', value: 1, note: null, rev: 1 });
    expect(await entries.save('m1', day, 2)).toMatchObject({ value: 2, rev: 2 });
    expect(await h.db.select('SELECT id FROM metric_entries')).toHaveLength(1);
  });
  it('TC-MT-17: the note is kept, changed or removed', async () => {
    expect((await entries.save('m1', day, 0, 'first')).note).toBe('first');
    expect((await entries.save('m1', day, 0)).note).toBe('first');
    expect((await entries.save('m1', day, 0, 'second')).note).toBe('second');
    expect(await entries.save('m1', day, 0, '')).toMatchObject({ note: null, value: 0 });
    expect((await entries.save('m1', '2027-01-21', 0, '')).note).toBeNull();
  });
  it('TC-MT-14: clearing wipes the row, and saving again brings it back', async () => {
    await entries.save('m1', day, 1, 'private');
    await entries.clear('m1', day);
    expect(await entries.getById('m1:2027-01-20')).toBeNull();
    const now = h.clock.now().toISOString();
    expect(await entries.getByIdIncludingDeleted('m1:2027-01-20')).toMatchObject({ value: null, note: null, rev: 2, deletedAt: now });
    await entries.clear('m1', day); // already cleared: no write
    await entries.clear('m1', '2027-01-25'); // never existed: no error
    expect(await entries.save('m1', day, 2)).toMatchObject({ value: 2, note: null, rev: 3, deletedAt: null });
  });
  it('purge never removes a cleared entry', async () => {
    await entries.save('m1', day, 1);
    await entries.clear('m1', day);
    expect(await entries.purgeTombstones('2099-01-01T00:00:00.000Z')).toBe(0);
    expect((await entries.save('m1', day, 2)).rev).toBe(3);
  });
  it('lists a range, both ends included, without gaps being filled in', async () => {
    for (const d of ['2027-01-17', '2027-01-20', '2027-01-18', '2027-01-21']) await entries.save('m1', d, 1);
    expect((await entries.listInRange('m1', '2027-01-18', '2027-01-20')).map((e) => e.entryDate)).toEqual(['2027-01-18', '2027-01-20']);
    expect(await entries.listInRange('other', '2027-01-18', '2027-01-20')).toEqual([]);
  });
});
