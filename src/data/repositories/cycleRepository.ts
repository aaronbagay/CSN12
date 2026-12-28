/**
 * STEP 6a - cycles, their 13 weeks, and the saved week scores.
 *
 * Spec: DATA_MODEL §3.3, §3.4, §3.15; TC-CY-01, 03, 05
 * Test: pnpm vitest run tests/integration/sprint2/06-coreRepositories.test.ts
 */

import type { LocalDate } from '../../domain/time/localDateTime';
import { cycleDates } from '../../domain/twelveweek/cycleMath';
import { BaseRepository, type ColumnMap, type RepoContext, type StdFields } from './baseRepository';


export interface Week extends StdFields {
  cycleId: string;
  weekNo: number;
  startDate: LocalDate;
  endDate: LocalDate;
  planLockedAt: string | null;
  finalizedAt: string | null;
}

export class WeekRepository extends BaseRepository<Week> {
  protected readonly table = 'weeks';
  protected readonly columns: ColumnMap<Week> = {
    cycleId: 'cycle_id',
    weekNo: 'week_no',
    startDate: 'start_date',
    endDate: 'end_date',
    planLockedAt: 'plan_locked_at',
    finalizedAt: 'finalized_at',
  };

  /**
   * A cycle's weeks, ordered by week_no.
   */
  async listByCycle(cycleId: string): Promise<Week[]> {
   return await this.selectLive('cycle_id = $1', [cycleId], 'week_no');
  }

  /**
   * Weeks whose plan must be locked now: not locked yet, and day 1 is over (start_date < today).
   * Only weeks of cycles that are live and not closed; use a subquery like the one in TacticRepository:
   *   cycle_id IN (SELECT id FROM cycles WHERE deleted_at IS NULL AND status <> 'closed')
   * Order by start_date. This is isLockDue from weekRules.ts, written as a query.
   */
  async listDueForLock(today: LocalDate): Promise<Week[]> {
    return await this.selectLive(`plan_locked_at IS NULL AND start_date < $1 AND cycle_id IN (SELECT id FROM cycles WHERE deleted_at IS NULL AND status <> 'closed')`, [today]);
  }

  /**
   * The same for finalizing: finalized_at is empty and the week is over (end_date < today). See isFinalizeDue.
   */
  async listDueForFinalize(today: LocalDate): Promise<Week[]> {
    return await this.selectLive(`finalized_at IS NULL AND end_date < $1 AND cycle_id IN (SELECT id FROM cycles WHERE deleted_at IS NULL AND status <> 'closed')`, [today]);
  }
}

export type CycleStatus = 'draft' | 'active' | 'review' | 'closed';

export interface Cycle extends StdFields {
  name: string;
  startDate: LocalDate;
  endDate: LocalDate;
  status: CycleStatus;
  scoreTarget: number | null;
  closedAt: string | null;
}

export class CycleRepository extends BaseRepository<Cycle> {
  protected readonly table = 'cycles';
  protected readonly columns: ColumnMap<Cycle> = {
    name: 'name',
    startDate: 'start_date',
    endDate: 'end_date',
    status: 'status',
    scoreTarget: 'score_target',
    closedAt: 'closed_at',
  };

  /**
   * All cycles, ordered by start_date.
   */
  async list(): Promise<Cycle[]> {
    return await this.selectLive(undefined, undefined, 'start_date');
  }

  /**
   * Cycles whose dates overlap startDate..endDate. The service uses this to name the cycle that's in the way.
   * Same rule as dateRangesOverlap in cycleMath.ts: each one starts on or before the day the other ends.
   */
  async findOverlapping(startDate: LocalDate, endDate: LocalDate): Promise<Cycle[]> {
    return await this.selectLive(`start_date <= $2 AND end_date >= $1`, [startDate, endDate],'start_date');
  }

  /**
   * Create a draft cycle and its 13 weeks: all 14 rows, or none.
   *
   * Steps:
   *  1. const dates = cycleDates(data.startDate)     your Sprint 1 function (domain/twelveweek/cycleMath).
   *     It gives endDate and the weeks, and throws CYCLE_START_INVALID when the date isn't a Monday.
   *  2. return this.ctx.db.transaction(async (tx) => { ... }) and inside it:
   *     a. const ctx: RepoContext = { ...this.ctx, db: tx };     a copy of ctx that uses the transaction
   *     b. insert the cycle with new CycleRepository(ctx).insert({...}): status 'draft', closedAt null
   *     c. loop over dates.weeks and insert each with a new WeekRepository(ctx), one await at a time,
   *        with cycleId from the cycle you just inserted, planLockedAt null and finalizedAt null
   *     d. return { cycle, weeks }
   *
   * If any insert fails, the error leaves the callback and the transaction undoes all of it.
   */
  async createWithWeeks(data: { name: string; startDate: LocalDate; scoreTarget: number | null }): Promise<{ cycle: Cycle; weeks: Week[] }> {
  const dates = cycleDates(data.startDate);
  return this.ctx.db.transaction(async (tx) => {
    const ctx: RepoContext = { ...this.ctx, db: tx };
    const cycleRepo = new CycleRepository(ctx);
    const weekRepo = new WeekRepository(ctx);

    const cycle: Cycle = await cycleRepo.insert({
      name: data.name,
      startDate: data.startDate,
      endDate: dates.endDate,
      status: 'draft',
      scoreTarget: data.scoreTarget,
      closedAt: null,
    });

    const weeks: Week[] = [];
    for (const week of dates.weeks) {
      const insertedWeek: Week = await weekRepo.insert({
        cycleId: cycle.id,
        weekNo: week.weekNo,
        startDate: week.startDate,
        endDate: week.endDate,
        planLockedAt: null,
        finalizedAt: null,
      });
      weeks.push(insertedWeek);
    }

    return { cycle, weeks };
      })
    }
}

export interface WeekScore {
  weekId: string;
  planned: number;
  completed: number;
  score: number | null;
  target: number;
  targetMet: boolean | null;
  computedAt: string;
}

/** week_scores has no standard columns, so like SettingsRepository this uses ctx.db directly. */
export class WeekScoreRepository {
  constructor(private readonly ctx: Pick<RepoContext, 'db' | 'clock'>) {}

  /**
   * The saved score of a week, or null. SELECT the row, then build a WeekScore from it by hand.
   * targetMet has three values: NULL stays null, otherwise 1 -> true and 0 -> false:
   *   targetMet: row.target_met === null ? null : row.target_met === 1
   */
  async get(weekId: string): Promise<WeekScore | null> {
    const rows = await this.ctx.db.select<{ week_id: string; planned: number; completed: number; score: number | null; target: number; target_met: number | null; computed_at: string }>(
      'SELECT week_id, planned, completed, score, target, target_met, computed_at FROM week_scores WHERE week_id = $1',
      [weekId],
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      weekId: row.week_id,
      planned: row.planned,
      completed: row.completed,
      score: row.score,
      target: row.target,
      targetMet: row.target_met === null ? null : row.target_met === 1,
      computedAt: row.computed_at,
    };
  }

  /**
   * Save a week's final score: a plain INSERT with seven columns. A second one for the same week must fail, so no
   * ON CONFLICT here. computed_at is the clock's now, as an ISO string. Booleans must become 0/1 (null stays null).
   */
  async insert(score: Omit<WeekScore, 'computedAt'>): Promise<void> {
    await this.ctx.db.execute('INSERT INTO week_scores (week_id, planned, completed, score, target, target_met, computed_at) VALUES ($1, $2, $3, $4, $5, $6, $7)', [
      score.weekId,
      score.planned,
      score.completed,
      score.score,
      score.target,
      score.targetMet === null ? null : score.targetMet ? 1 : 0,
      this.ctx.clock.now().toISOString(),
    ]);
  }
}
