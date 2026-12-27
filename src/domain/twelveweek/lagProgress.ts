/**
 * Lag indicator progress.
 *
 * Holds: raw = (latest - baseline) / (target - baseline); progress = clamp(raw, 0, 1); exceeded = raw > 1.
 * latest = measurement with the highest week_no (not the most recently entered), else baseline.
 * Reject indicator when target == baseline. Measurement week_no valid range 0..12.
 * Lead-vs-lag series per week.
 *
 * Spec: TDD §4.5; DATA_MODEL §4; SRS FR-GT-03..05, FR-GT-08
 * Tests: TC-GT-04..09, 12
 */

import { AppError } from '../errors';
import { weekScore } from './scoring';

const LAST_MEASUREMENT_WEEK = 12;

export interface LagIndicator {
    baseline: number;
    target: number;
}

export interface LagMeasurement {
    weekNo: number;
    value: number;
}

export function validateLagIndicator(indicator: LagIndicator): void {
    if (indicator.target === indicator.baseline) {
        throw new AppError('INVALID_INPUT', { field: 'target', reason: 'target equals baseline' });
    }
}

/** Week 0 is the baseline measurement; Week 13 has none. */
export function isValidMeasurementWeek(weekNo: number): boolean {
    return Number.isInteger(weekNo) && weekNo >= 0 && weekNo <= LAST_MEASUREMENT_WEEK;
}

/** The measurement with the highest week number, whatever order they were entered in. */
export function latestMeasurement(measurements: LagMeasurement[]): LagMeasurement | null {
    return measurements.reduce<LagMeasurement | null>(
        (latest, m) => (latest === null || m.weekNo > latest.weekNo ? m : latest),
        null,
    );
}

/** Works for increasing and decreasing indicators. No measurement yet counts as the baseline. */
export function lagProgress(
    indicator: LagIndicator,
    latest: number | null,
): { raw: number; progress: number; exceeded: boolean; latestValue: number } {
    validateLagIndicator(indicator);
    const { baseline, target } = indicator;
    const latestValue = latest ?? baseline;
    // `|| 0` turns -0 (0 divided by a negative range) into plain 0.
    const raw = (latestValue - baseline) / (target - baseline) || 0;
    return {
        raw,
        progress: Math.min(Math.max(raw, 0), 1),
        exceeded: raw > 1,
        latestValue,
    };
}

/** For each week: the execution score (lead) beside the lag value measured that week, if any. */
export function leadLagSeries(
    weeks: { weekNo: number; planned: number; completed: number }[],
    measurements: LagMeasurement[],
): { weekNo: number; lead: number | null; lag: number | null }[] {
    const lagByWeek = new Map(measurements.map((m) => [m.weekNo, m.value]));
    return weeks.map(({ weekNo, planned, completed }) => ({
        weekNo,
        lead: weekScore(planned, completed),
        lag: lagByWeek.get(weekNo) ?? null,
    }));
}
