/**
 * STEP 6b - tasks: ordinary tasks, and tasks generated from tactics (tacticId and weekId set).
 *
 * Spec: DATA_MODEL §3.9, §4; TC-WP-*, TC-SB-06..08, TC-CAL-05
 * Test: pnpm vitest run tests/integration/sprint2/06-coreRepositories.test.ts
 */

import type { LocalDate } from '../../domain/time/localDateTime';
import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';


export interface Task extends StdFields {
  listCalendarId: string | null;
  parentId: string | null;
  title: string;
  notes: string;
  dueDate: LocalDate | null;
  dueTime: string | null;
  status: 'open' | 'done';
  completedAt: string | null;
  tacticId: string | null;
  weekId: string | null;
  addedAfterLock: boolean;
  blockEventId: string | null;
}

export class TaskRepository extends BaseRepository<Task> {
  protected readonly table = 'tasks';
  protected readonly columns: ColumnMap<Task> = {
    listCalendarId: 'list_calendar_id',
    parentId: 'parent_id',
    title: 'title',
    notes: 'notes',
    dueDate: 'due_date',
    dueTime: 'due_time',
    status: 'status',
    completedAt: 'completed_at',
    tacticId: 'tactic_id',
    weekId: 'week_id',
    addedAfterLock: 'added_after_lock',
    blockEventId: 'block_event_id',
  };
  protected readonly booleanFields = ['addedAfterLock'] as const;

  /**
   * The tactic tasks of a week (tactic_id IS NOT NULL). The default order (id) is the order they were created in.
   */
  async listByWeek(weekId: string): Promise<Task[]> {
    return await this.selectLive('week_id = $1 AND tactic_id IS NOT NULL', [weekId]);
  }

  /**
   * The subtasks of a task: rows whose parent_id is this id.
   */
  async listSubtasks(parentId: string): Promise<Task[]> {
    return await this.selectLive('parent_id = $1', [parentId]);
  }

  /**
   * The two numbers behind the weekly score: how many tactic tasks were planned, and how many are done.
   * This returns numbers rather than tasks, so use this.ctx.db.select and not selectLive.
   *
   *   SELECT COUNT(*) AS planned, COUNT(CASE WHEN status = 'done' THEN 1 END) AS completed
   *   FROM tasks WHERE ...
   *
   * COUNT(CASE ...) counts only the rows where the CASE gives a value.
   *
   * Conditions (DATA_MODEL §4): this week, tactic_id not NULL, not deleted, and not added after the lock,
   * unless includeAdhoc is true: (added_after_lock = 0 OR $2 = 1)  with  includeAdhoc ? 1 : 0  as $2.
   */
  async countForScore(weekId: string, includeAdhoc: boolean): Promise<{ planned: number; completed: number }> {
    return await this.ctx.db.select<{ planned: number; completed: number }>(
      `SELECT COUNT(*) AS planned, COUNT(CASE WHEN status = 'done' THEN 1 END) AS completed
       FROM tasks
       WHERE week_id = $1 AND tactic_id IS NOT NULL AND deleted_at IS NULL AND (added_after_lock = 0 OR $2 = 1)`,
      [weekId, includeAdhoc ? 1 : 0],
    ).then(rows => rows[0]);
  }
}
