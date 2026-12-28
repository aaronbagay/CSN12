/**
 * STEP 9 - metrics and their daily entries. NEW FILE: the repo doesn't have a stub for it yet.
 *
 * Only storage here. Checking that a value fits the metric, or that a date isn't in the future, is
 * MetricService's job (TDD §4.10).
 *
 * Spec: DATA_MODEL §3.19, §3.20, §5 rule 9; TC-MT-11, 14, 25 (storage part), 29
 * Test: pnpm vitest run tests/integration/sprint2/09-metrics.test.ts
 */

import type { LocalDate } from '../../domain/time/localDateTime';
import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';


export type MetricType = 'scale' | 'number' | 'boolean';

export interface Metric extends StdFields {
  name: string;
  type: MetricType;
  unit: string | null;
  minValue: number | null;
  maxValue: number | null;
  scaleLabels: Record<string, string> | null;
  position: number;
  archivedAt: string | null;
}

export class MetricRepository extends BaseRepository<Metric> {
  protected readonly table = 'metrics';
  protected readonly columns: ColumnMap<Metric> = {
    name: 'name',
    type: 'type',
    unit: 'unit',
    minValue: 'min_value',
    maxValue: 'max_value',
    scaleLabels: 'scale_labels',
    position: 'position',
    archivedAt: 'archived_at',
  };
  protected readonly jsonFields = ['scaleLabels'] as const;

  /**
   * Metrics ordered by position. Leave out archived ones (archived_at IS NULL) unless includeArchived is true.
   */
  async list(includeArchived = false): Promise<Metric[]> {
    return await this.selectLive(includeArchived ? '1 = 1' : 'archived_at IS NULL', [], 'position');
  }
}

/**
 * The id of an entry is built from the metric and the date, not generated: 'm1' and '2027-01-20' give
 * 'm1:2027-01-20'. So your PC and phone use the same id for the same day, and merging sees one entry.
 */
export function metricEntryId(metricId: string, date: LocalDate): string {
  return `${metricId}:${date}`;
}

export interface MetricEntry extends StdFields {
  metricId: string;
  entryDate: LocalDate;
  value: number | null;
  note: string | null;
}

export class MetricEntryRepository extends BaseRepository<MetricEntry> {
  protected readonly table = 'metric_entries';
  protected readonly columns: ColumnMap<MetricEntry> = {
    metricId: 'metric_id',
    entryDate: 'entry_date',
    value: 'value',
    note: 'note',
  };

  /**
   * Every entry with entry_date from `from` up to and including `to`, for one metric, ordered by entry_date.
   * SQL has BETWEEN $2 AND $3, which includes both ends.
   */
  async listInRange(metricId: string, from: LocalDate, to: LocalDate): Promise<MetricEntry[]> {
    return await this.selectLive('metric_id = $1 AND entry_date BETWEEN $2 AND $3', [metricId, from, to], 'entry_date');
  }

  /**
   * Store a day's value. The same day always uses the same row, even after it was cleared.
   *
   * Steps:
   *  1. const id = metricEntryId(metricId, date), and look it up with getByIdIncludingDeleted.
   *  2. No row: this.insert({ id, metricId, entryDate: date, value, note: note ?? null })
   *  3. There is a row: update it through this.write('update', id, { ... }) with value and deleted_at: null.
   *     Why not this.update()? It throws NOT_FOUND for a cleared row, and here we want to bring it back.
   *     write() takes COLUMN names (deleted_at, not deletedAt). To build the object first and add the note
   *     later, declare it as `const values: Row = { ... }` and import type { Row } from './baseRepository'.
   *  4. The note: undefined means "keep the old note", so only include it when it was given. An empty text
   *     removes it: note === '' ? null : note     (apply that rule in step 2 as well)
   *  5. Return this.requireById(id).
   */
  async save(metricId: string, date: LocalDate, value: number, note?: string): Promise<MetricEntry> {
    const id = metricEntryId(metricId, date);
    const existing = await this.getByIdIncludingDeleted(id);
    if (!existing) {
      return await this.insert({
        id,
        metricId,
        entryDate: date,
        value,
        note: note === '' ? null : note ?? null,
      });
    } else {
      const values: Record<string, unknown> = {
        value,
        deleted_at: null,
      };
      if (note !== undefined) values.note = note === '' ? null : note;
      await this.write('update', id, values);
      return await this.requireById(id);
    }
  }

  /**
   * Clear a day. This is a soft delete that also wipes the content, so nothing personal stays behind.
   * Steps:
   *  1. getById(metricEntryId(metricId, date)). If null (no entry, or already cleared), return without writing.
   *  2. One this.write('update', ...) that sets value and note to null and deleted_at to the clock's now.
   */
  async clear(metricId: string, date: LocalDate): Promise<void> {
    const existing = await this.getById(metricEntryId(metricId, date));
    if (!existing) return;
    await this.write('update', existing.id, {
      value: null,
      note: null,
      deleted_at: this.ctx.clock.now().toISOString(),
    });
  }

  /**
   * Cleared entries are never purged, so this does nothing and returns 0.
   * Why: if the row were removed, a new entry for that day would start again at rev 1, and lose the next merge
   * against the older "cleared" version on your other device.
   */
  override async purgeTombstones(cutoff: string): Promise<number> {
    if (cutoff !== ''){
      return 0;
    };
    return await super.purgeTombstones(cutoff);
  }
}
