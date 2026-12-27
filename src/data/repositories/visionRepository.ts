/**
 * FINISHED EXAMPLE - visionRepository. Nothing to write here: use it as the pattern for the others.
 *
 * Holds: three_year / one_year vision texts; scope is unique among non-deleted rows.
 * Spec / tests: DATA_MODEL §3.2; SRS FR-CY-04; TC-CY-06
 */

import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';

export type VisionScope = 'three_year' | 'one_year';

// 1. The shape of the entity: the standard fields plus its own.
export interface Vision extends StdFields {
  scope: VisionScope;
  body: string;
}

// 2. `extends BaseRepository<Vision>` gives it getById, insert, update, softDelete and the rest for free.
export class VisionRepository extends BaseRepository<Vision> {
  // 3. The table, and which column each field is stored in.
  protected readonly table = 'visions';
  protected readonly columns: ColumnMap<Vision> = { scope: 'scope', body: 'body' };

  // 4. Only the queries that are special to this table.
  /** The vision with this scope, or null. */
  async getByScope(scope: VisionScope): Promise<Vision | null> {
    const visions = await this.selectLive('scope = $1', [scope]);
    return visions[0] ?? null; // [0] of an empty array is undefined; `??` turns that into null
  }
}
