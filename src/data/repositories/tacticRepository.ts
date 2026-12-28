/**
 * STEP 5f - tactics.
 *
 * Spec: DATA_MODEL §3.8; TC-GT-10, 11
 * Test: pnpm vitest run tests/integration/sprint2/05-simpleRepositories.test.ts
 */

import type { BlockTypeKey } from '../../domain/calendar/types';
import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';


export interface Tactic extends StdFields {
  goalId: string;
  title: string;
  description: string;
  weeklyTarget: number;
  preferredDays: string | null;
  blockType: BlockTypeKey | null;
  activeFromWeek: number;
  archivedAt: string | null;
}

export class TacticRepository extends BaseRepository<Tactic> {
  protected readonly table = 'tactics';
  protected readonly columns: ColumnMap<Tactic> = {
    goalId: 'goal_id',
    title: 'title',
    description: 'description',
    weeklyTarget: 'weekly_target',
    preferredDays: 'preferred_days',
    blockType: 'block_type',
    activeFromWeek: 'active_from_week',
    archivedAt: 'archived_at',
  };

  /**
   * A goal's tactics, archived ones included (the default order is fine).
   */
  async listByGoal(goalId: string): Promise<Tactic[]> {
    return await this.selectLive('goal_id = $1', [goalId]);
  }

  /**
   * Every tactic to plan in one week of a cycle: not archived, active_from_week <= weekNo, and belonging to a
   * non-deleted goal of this cycle.
   * A tactic has no cycle_id, only a goal_id. A subquery finds the right goals inside the condition:
   *   goal_id IN (SELECT id FROM goals WHERE cycle_id = $1 AND deleted_at IS NULL) AND ...
   */
  async listActiveForWeek(cycleId: string, weekNo: number): Promise<Tactic[]> {
    return await this.selectLive(
      'archived_at IS NULL AND active_from_week <= $1 AND goal_id IN (SELECT id FROM goals WHERE cycle_id = $2 AND deleted_at IS NULL)',
      [weekNo, cycleId]
    );
  }
}
