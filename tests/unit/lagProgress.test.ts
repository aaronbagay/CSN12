/**
 * Cases: TC-GT-04, 06..09, 12
 * Target: src/domain/twelveweek/lagProgress.ts
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects (lagProgress.ts):
 *   validateLagIndicator({ baseline, target }): void      throws AppError INVALID_INPUT when target == baseline
 *   isValidMeasurementWeek(weekNo): boolean               0..12 (0 = baseline)
 *   latestMeasurement(ms: { weekNo; value }[]): { weekNo; value } | null    highest weekNo, not last entered
 *   lagProgress({ baseline, target }, latest: number | null): { raw; progress; exceeded; latestValue }
 *       progress = clamp(raw, 0, 1); latest null => baseline
 *   leadLagSeries(weeks: { weekNo; planned; completed }[], ms: { weekNo; value }[]):
 *       { weekNo; lead: number | null; lag: number | null }[]
 */

import { describe, expect, it } from 'vitest';
import {
  isValidMeasurementWeek,
  lagProgress,
  latestMeasurement,
  leadLagSeries,
  validateLagIndicator,
} from '../../src/domain/twelveweek/lagProgress';
import { expectAppError } from '../support/expectAppError';

describe('TC-GT-04 indicator validation', () => {
  it('rejects baseline = target', () => {
    expectAppError(() => validateLagIndicator({ baseline: 80, target: 80 }), 'INVALID_INPUT');
  });

  it('accepts increasing and decreasing indicators', () => {
    expect(() => validateLagIndicator({ baseline: 80, target: 70 })).not.toThrow();
    expect(() => validateLagIndicator({ baseline: 0, target: 12000 })).not.toThrow();
  });
});

describe('measurement weeks (FR-GT-04)', () => {
  it.each([0, 1, 12])('week %i is valid', (w) => expect(isValidMeasurementWeek(w)).toBe(true));
  it.each([-1, 13, 1.5])('week %d is not', (w) => expect(isValidMeasurementWeek(w)).toBe(false));
});

describe('TC-GT-06 latest measurement', () => {
  it('is the one with the highest week number, whatever order they were entered in', () => {
    const entered = [
      { weekNo: 5, value: 75 },
      { weekNo: 0, value: 80 },
      { weekNo: 2, value: 78 },
    ];
    expect(latestMeasurement(entered)).toEqual({ weekNo: 5, value: 75 });
  });

  it('is null when there are none', () => {
    expect(latestMeasurement([])).toBeNull();
  });
});

describe('progress', () => {
  it('TC-GT-07: decreasing 80 -> 70, latest 75 is 50%', () => {
    expect(lagProgress({ baseline: 80, target: 70 }, 75)).toEqual({
      raw: 0.5,
      progress: 0.5,
      exceeded: false,
      latestValue: 75,
    });
  });

  it('TC-GT-08: increasing 0 -> 12000, latest 3000 is 25%', () => {
    expect(lagProgress({ baseline: 0, target: 12000 }, 3000).progress).toBe(0.25);
  });

  it('TC-GT-09: overshooting is shown as 100% with exceeded = true and the raw value kept', () => {
    const p = lagProgress({ baseline: 0, target: 100 }, 120);
    expect(p.progress).toBe(1);
    expect(p.exceeded).toBe(true);
    expect(p.raw).toBeCloseTo(1.2);
    expect(p.latestValue).toBe(120);
  });

  it('going the wrong way clamps to 0', () => {
    const p = lagProgress({ baseline: 80, target: 70 }, 85);
    expect(p.progress).toBe(0);
    expect(p.raw).toBeCloseTo(-0.5);
    expect(p.exceeded).toBe(false);
  });

  it('with no measurement uses the baseline (0%)', () => {
    expect(lagProgress({ baseline: 80, target: 70 }, null)).toEqual({
      raw: 0,
      progress: 0,
      exceeded: false,
      latestValue: 80,
    });
  });
});

describe('TC-GT-12 lead vs lag per week', () => {
  it('pairs the execution score with that week’s lag value; missing lag is null', () => {
    const series = leadLagSeries(
      [
        { weekNo: 3, planned: 7, completed: 6 },
        { weekNo: 4, planned: 5, completed: 3 },
      ],
      [{ weekNo: 3, value: 76 }],
    );
    expect(series).toEqual([
      { weekNo: 3, lead: 85.7, lag: 76 },
      { weekNo: 4, lead: 60, lag: null },
    ]);
  });
});
