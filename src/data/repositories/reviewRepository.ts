/**
 * STEP 5h - weekly and cycle reviews.
 *
 * Spec: DATA_MODEL §3.16; TC-WP-11, 15; TC-RV-04
 * Test: pnpm vitest run tests/integration/sprint2/05-simpleRepositories.test.ts
 */

import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';
import { todo } from '../todo';

export interface ReviewRecord extends StdFields {
  cycleId: string;
  weekId: string | null;
  kind: 'weekly' | 'cycle';
  wentWell: string;
  wentPoorly: string;
  lessons: string;
  adjustments: string;
}

export class ReviewRepository extends BaseRepository<ReviewRecord> {
  protected readonly table = 'review_records';
  protected readonly columns: ColumnMap<ReviewRecord> = {
    cycleId: 'cycle_id',
    weekId: 'week_id',
    kind: 'kind',
    wentWell: 'went_well',
    wentPoorly: 'went_poorly',
    lessons: 'lessons',
    adjustments: 'adjustments',
  };

  /**
   * The weekly review of this week, or null. Conditions: kind = 'weekly' and the week_id.
   */
  async getWeekly(weekId: string): Promise<ReviewRecord | null> {
    return todo('ReviewRepository.getWeekly', weekId);
  }

  /**
   * The Week 13 review of this cycle, or null. Conditions: kind = 'cycle' and the cycle_id.
   */
  async getForCycle(cycleId: string): Promise<ReviewRecord | null> {
    return todo('ReviewRepository.getForCycle', cycleId);
  }
}
