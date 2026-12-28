/**
 * STEP 5b - block types: strategic, buffer, breakout.
 *
 * Spec: DATA_MODEL §3.14; TC-TB-01, 08, 13
 * Test: pnpm vitest run tests/integration/sprint2/05-simpleRepositories.test.ts
 */

import type { BlockTypeKey } from '../../domain/calendar/types';
import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';
import { AppError } from '../../domain/errors';

// Its own fields match BlockType in domain/twelveweek/blockRules.ts, so evaluateWeekBlocks accepts these rows.
export interface BlockTypeRecord extends StdFields {
  key: BlockTypeKey;
  label: string;
  description: string;
  color: string;
  defaultMinutes: number;
  minMinutes: number | null;
  maxMinutes: number | null;
  per: 'week' | 'day';
  days: 'any' | 'workdays';
  enabled: boolean;
}

export class BlockTypeRepository extends BaseRepository<BlockTypeRecord> {
  protected readonly table = 'block_types';
  protected readonly columns: ColumnMap<BlockTypeRecord> = {
    key: 'key',
    label: 'label',
    description: 'description',
    color: 'color',
    defaultMinutes: 'default_minutes',
    minMinutes: 'min_minutes',
    maxMinutes: 'max_minutes',
    per: 'per',
    days: 'days',
    enabled: 'enabled',
  };
  protected readonly booleanFields = ['enabled'] as const;

  /**
   * All block types, ordered by key. One line: selectLive's defaults fit the first two arguments, so pass
   * undefined for those and 'key' for the third.
   */
  async list(): Promise<BlockTypeRecord[]> {
    const rows = await this.selectLive(undefined, undefined, 'key');
    return rows;
  }

  /**
   * The three seeded types can never be deleted, so this always throws new AppError('BLOCK_TYPE_PROTECTED', { id }).
   * `override` means: replace the version inherited from BaseRepository.
   * Import AppError from '../../domain/errors'.
   */
  override async softDelete(id: string): Promise<void> {
    const protectedIds = ['strategic', 'buffer', 'breakout'];
    if (protectedIds.includes(id)) {
      throw new AppError('BLOCK_TYPE_PROTECTED', { id });
    }
    await super.softDelete(id);
  }
}
