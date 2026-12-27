/** Step 4: baseRepository.ts, tried out through the finished VisionRepository. Cases: TC-DP-07, TC-DP-08 (stamps). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../../../src/domain/errors';
import { translateDbError } from '../../../src/data/repositories/baseRepository';
import { VisionRepository } from '../../../src/data/repositories/visionRepository';
import { expectAppErrorAsync } from '../../support/expectAppError';
import { openHarness, type Harness } from '../../support/repoHarness';

let h: Harness;
let repo: VisionRepository;
beforeEach(async () => {
  h = await openHarness();
  repo = new VisionRepository(h);
});
afterEach(() => h?.db.close());

describe('translateDbError', () => {
  it('recognises trigger codes and unique violations', () => {
    expect(translateDbError(new Error('CYCLE_OVERLAP'))).toMatchObject({ code: 'CYCLE_OVERLAP' });
    expect(translateDbError('error returned from database: (code: 1811) WEEK_FINALIZED')).toMatchObject({ code: 'WEEK_FINALIZED' });
    expect(translateDbError(new Error('UNIQUE constraint failed: visions.scope'))).toBeInstanceOf(AppError);
  });
  it('gives anything else back unchanged', () => {
    const error = new Error('disk full');
    expect(translateDbError(error)).toBe(error);
  });
});

describe('insert', () => {
  it('stamps the row and returns it', async () => {
    const now = h.clock.now().toISOString();
    expect(await repo.insert({ scope: 'one_year', body: "It's fine; really" })).toEqual({
      id: '00000000-0000-7000-8000-000000000001',
      scope: 'one_year',
      body: "It's fine; really",
      rev: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deviceId: 'device-A',
    });
  });
  it('uses the id you give it', async () => {
    expect((await repo.insert({ id: 'mine', scope: 'one_year', body: '' })).id).toBe('mine');
  });
  it('turns a unique violation into DUPLICATE', async () => {
    await repo.insert({ scope: 'one_year', body: 'a' });
    await expectAppErrorAsync(repo.insert({ scope: 'one_year', body: 'b' }), 'DUPLICATE');
  });
});

describe('update', () => {
  it('changes only the given fields, raises rev, and stamps updatedAt but not createdAt', async () => {
    const before = await repo.insert({ scope: 'one_year', body: 'a' });
    h.clock.advanceMinutes(5);
    expect(await repo.update(before.id, { body: 'b' })).toEqual({
      ...before,
      body: 'b',
      rev: 2,
      updatedAt: h.clock.now().toISOString(),
    });
  });
  it('ignores undefined fields', async () => {
    const { id } = await repo.insert({ scope: 'one_year', body: 'a' });
    expect((await repo.update(id, { body: undefined })).body).toBe('a');
  });
  it('rejects a field the table does not have', async () => {
    const { id } = await repo.insert({ scope: 'one_year', body: 'a' });
    await expect(repo.update(id, { boddy: 'typo' } as object)).rejects.toThrow(/boddy/);
  });
  it('NOT_FOUND for an unknown id', async () => {
    await expectAppErrorAsync(repo.update('nope', { body: 'x' }), 'NOT_FOUND');
  });
});

describe('TC-DP-07 soft delete and purge', () => {
  it('hides the row but keeps it, with rev raised', async () => {
    const { id } = await repo.insert({ scope: 'one_year', body: 'a' });
    h.clock.advanceMinutes(5);
    await repo.softDelete(id);
    expect(await repo.getById(id)).toBeNull();
    expect(await repo.getByScope('one_year')).toBeNull();
    const now = h.clock.now().toISOString();
    expect(await repo.getByIdIncludingDeleted(id)).toMatchObject({ rev: 2, deletedAt: now, updatedAt: now });
    await expectAppErrorAsync(repo.softDelete(id), 'NOT_FOUND');
    await expectAppErrorAsync(repo.requireById(id), 'NOT_FOUND');
  });
  it('purge removes deleted rows up to the cutoff and never live ones', async () => {
    const gone = await repo.insert({ scope: 'one_year', body: 'a' });
    const live = await repo.insert({ scope: 'three_year', body: 'b' });
    const before = h.clock.now().toISOString();
    h.clock.advanceMinutes(5);
    await repo.softDelete(gone.id);
    expect(await repo.purgeTombstones(before)).toBe(0);
    expect(await repo.purgeTombstones(h.clock.now().toISOString())).toBe(1);
    expect(await repo.getByIdIncludingDeleted(gone.id)).toBeNull();
    expect(await repo.getById(live.id)).not.toBeNull();
  });
});

it('getByIdIncludingDeleted returns null for an unknown id', async () => {
  expect(await repo.getByIdIncludingDeleted('nope')).toBeNull();
});
