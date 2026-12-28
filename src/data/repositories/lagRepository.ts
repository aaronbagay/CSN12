/**
 * STEP 5e - lag indicators and their weekly measurements. Two tables, so two classes.
 *
 * Spec: DATA_MODEL §3.6, §3.7; TC-GT-03, 05
 * Test: pnpm vitest run tests/integration/sprint2/05-simpleRepositories.test.ts
 */

import type { LocalDate } from '../../domain/time/localDateTime';
import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';


export interface LagIndicatorRecord extends StdFields {
  goalId: string;
  name: string;
  unit: string;
  baseline: number;
  target: number;
  direction: 'increase' | 'decrease';
}

export class LagIndicatorRepository extends BaseRepository<LagIndicatorRecord> {
  protected readonly table = 'lag_indicators';
  protected readonly columns: ColumnMap<LagIndicatorRecord> = {
    goalId: 'goal_id',
    name: 'name',
    unit: 'unit',
    baseline: 'baseline',
    target: 'target',
    direction: 'direction',
  };

  /**
   * A goal's lag indicators (the default order is fine).
   */
  async listByGoal(goalId: string): Promise<LagIndicatorRecord[]> {
    return await this.selectLive('goal_id = $1', [goalId]);
  }
}

export interface LagMeasurementRecord extends StdFields {
  lagIndicatorId: string;
  weekNo: number;
  value: number;
  recordedOn: LocalDate;
}

export class LagMeasurementRepository extends BaseRepository<LagMeasurementRecord> {
  protected readonly table = 'lag_measurements';
  protected readonly columns: ColumnMap<LagMeasurementRecord> = {
    lagIndicatorId: 'lag_indicator_id',
    weekNo: 'week_no',
    value: 'value',
    recordedOn: 'recorded_on',
  };

  /**
   * An indicator's measurements, ordered by week_no.
   */
  async listByIndicator(lagIndicatorId: string): Promise<LagMeasurementRecord[]> {
    return await this.selectLive('lag_indicator_id = $1', [lagIndicatorId], 'week_no');
  }

  /**
   * Store a week's value. There may be only one per indicator and week, so a second value replaces the first.
   * Steps:
   *  1. Look for an existing row: selectLive with 'lag_indicator_id = $1 AND week_no = $2'
   *  2. Found: return this.update(existing.id, { value, recordedOn })
   *  3. Not found: return this.insert(data)
   */
  async record(data: { lagIndicatorId: string; weekNo: number; value: number; recordedOn: LocalDate }): Promise<LagMeasurementRecord> {
    const existing = await this.selectLive('lag_indicator_id = $1 AND week_no = $2', [data.lagIndicatorId, data.weekNo]);
    if (existing.length > 0) {
      return await this.update(existing[0].id, { value: data.value, recordedOn: data.recordedOn });
    } else {
      return await this.insert(data);
    }
  }
}
