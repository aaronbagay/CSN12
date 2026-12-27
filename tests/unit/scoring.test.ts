/**
 * Cases: TC-SB-01..05, 09, 10
 * Target: src/domain/twelveweek/scoring.ts
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects (scoring.ts):
 *   weekScore(planned, completed): number | null          null when planned = 0; else rounded to 1 decimal
 *   isTargetMet(score, target): boolean                    inclusive (>=); false for null
 *   resolveTarget(cycleTarget | null, settingTarget): number
 *   cycleScore(weeks: { planned; completed }[]): number | null   SUM(completed)/SUM(planned), NOT a mean
 *   scoreBreakdown(tasks: { goalId; tacticId; done }[]): { week; byGoal: Record<id, score>; byTactic: Record<id, score> }
 *   trendSeries(scores: { weekNo; score }[], currentWeek, target): { points: { weekNo; score }[]; target }
 *   countsTowardScore(task: { tacticId; deletedAt; addedAfterLock }, countAdhoc): boolean
 */

import { describe, expect, it } from 'vitest';
import {
  countsTowardScore,
  cycleScore,
  isTargetMet,
  resolveTarget,
  scoreBreakdown,
  trendSeries,
  weekScore,
} from '../../src/domain/twelveweek/scoring';

describe('week score', () => {
  it('TC-SB-01: 6 of 7 is 85.7 and meets 85', () => {
    expect(weekScore(7, 6)).toBe(85.7);
    expect(isTargetMet(85.7, 85)).toBe(true);
  });

  it('TC-SB-02: 5 of 7 is 71.4 and misses 85', () => {
    expect(weekScore(7, 5)).toBe(71.4);
    expect(isTargetMet(71.4, 85)).toBe(false);
  });

  it('TC-SB-03: nothing planned is null (n/a), never met', () => {
    expect(weekScore(0, 0)).toBeNull();
    expect(isTargetMet(null, 85)).toBe(false);
  });

  it('TC-SB-05: 17 of 20 is exactly 85.0 and the threshold is inclusive', () => {
    expect(weekScore(20, 17)).toBe(85);
    expect(isTargetMet(85, 85)).toBe(true);
  });

  it('rounds half up to one decimal', () => {
    expect(weekScore(3, 1)).toBe(33.3);
    expect(weekScore(3, 2)).toBe(66.7);
    expect(weekScore(8, 7)).toBe(87.5);
    expect(weekScore(1, 1)).toBe(100);
    expect(weekScore(80, 23)).toBe(28.8); // exactly 28.75, which floating point can turn into 28.7
  });
});

describe('target resolution', () => {
  it('uses the cycle target when set, else the setting', () => {
    expect(resolveTarget(90, 85)).toBe(90);
    expect(resolveTarget(null, 85)).toBe(85);
  });
});

describe('TC-SB-04 cumulative cycle score', () => {
  it('is total completed over total planned (12/14 = 85.7), not the mean of weeks (82.5)', () => {
    expect(
      cycleScore([
        { planned: 4, completed: 3 },
        { planned: 10, completed: 9 },
      ]),
    ).toBe(85.7);
  });

  it('TC-SB-03: weeks with nothing planned are left out', () => {
    expect(
      cycleScore([
        { planned: 4, completed: 3 },
        { planned: 0, completed: 0 },
        { planned: 10, completed: 9 },
      ]),
    ).toBe(85.7);
  });

  it('is null when nothing was planned in any week', () => {
    expect(cycleScore([])).toBeNull();
    expect(cycleScore([{ planned: 0, completed: 0 }])).toBeNull();
  });
});

describe('TC-SB-09 breakdown by goal and tactic', () => {
  const tasks = [
    // G1 / A: 3 of 3
    { goalId: 'G1', tacticId: 'A', done: true },
    { goalId: 'G1', tacticId: 'A', done: true },
    { goalId: 'G1', tacticId: 'A', done: true },
    // G1 / B: 1 of 2
    { goalId: 'G1', tacticId: 'B', done: true },
    { goalId: 'G1', tacticId: 'B', done: false },
    // G2 / C: 2 of 2
    { goalId: 'G2', tacticId: 'C', done: true },
    { goalId: 'G2', tacticId: 'C', done: true },
  ];

  it('scores goals, tactics and the whole week', () => {
    expect(scoreBreakdown(tasks)).toEqual({
      week: 85.7,
      byGoal: { G1: 80, G2: 100 },
      byTactic: { A: 100, B: 50, C: 100 },
    });
  });
});

describe('TC-SB-10 trend series', () => {
  it('has 12 points: past weeks carry values, future weeks are null; target line 85', () => {
    const scores = [
      { weekNo: 1, score: 90 },
      { weekNo: 2, score: 70 },
      { weekNo: 3, score: null }, // nothing planned that week
      { weekNo: 4, score: 85.7 },
    ];
    const series = trendSeries(scores, 4, 85);
    expect(series.target).toBe(85);
    expect(series.points).toHaveLength(12);
    expect(series.points.map((p) => p.weekNo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(series.points.slice(0, 4).map((p) => p.score)).toEqual([90, 70, null, 85.7]);
    expect(series.points.slice(4).every((p) => p.score === null)).toBe(true);
  });

  it('ignores any score given for a week after the current one', () => {
    const series = trendSeries([{ weekNo: 6, score: 50 }], 4, 85);
    expect(series.points[5].score).toBeNull();
  });
});

describe('which tasks count (DATA_MODEL §4)', () => {
  const base = { tacticId: 't1', deletedAt: null, addedAfterLock: false };

  it('counts live tactic tasks from the locked plan', () => {
    expect(countsTowardScore(base, false)).toBe(true);
  });

  it('never counts general tasks or deleted tasks', () => {
    expect(countsTowardScore({ ...base, tacticId: null }, true)).toBe(false);
    expect(countsTowardScore({ ...base, deletedAt: '2027-01-05T10:00:00.000Z' }, true)).toBe(false);
  });

  it('counts ad hoc (added after lock) tasks only when the setting is on', () => {
    expect(countsTowardScore({ ...base, addedAfterLock: true }, false)).toBe(false);
    expect(countsTowardScore({ ...base, addedAfterLock: true }, true)).toBe(true);
  });
});
