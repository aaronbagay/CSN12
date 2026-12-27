/**
 * STEP 5d - goals.
 *
 * Spec: DATA_MODEL §3.5; TC-GT-01, 02
 * Test: pnpm vitest run tests/integration/sprint2/05-simpleRepositories.test.ts
 */

import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';
import { todo } from '../todo';

export type GoalOutcome = 'achieved' | 'partial' | 'not_achieved';

export interface Goal extends StdFields {
  cycleId: string;
  title: string;
  why: string;
  description: string;
  position: number;
  outcome: GoalOutcome | null;
  outcomeNote: string | null;
  carryOver: boolean;
  sourceGoalId: string | null;
}

export class GoalRepository extends BaseRepository<Goal> {
  protected readonly table = 'goals';
  protected readonly columns: ColumnMap<Goal> = {
    cycleId: 'cycle_id',
    title: 'title',
    why: 'why',
    description: 'description',
    position: 'position',
    outcome: 'outcome',
    outcomeNote: 'outcome_note',
    carryOver: 'carry_over',
    sourceGoalId: 'source_goal_id',
  };
  protected readonly booleanFields = ['carryOver'] as const;

  /**
   * A cycle's goals, ordered by position. Same pattern as getByScope in visionRepository.ts, but return the whole list.
   */
  async listByCycle(cycleId: string): Promise<Goal[]> {
    return todo('GoalRepository.listByCycle', cycleId);
  }
}
