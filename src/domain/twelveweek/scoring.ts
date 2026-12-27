/**
 * Execution score.
 *
 * Holds:
 *  - weekScore(planned, completed): null when planned = 0, else round(completed/planned*100, 1)
 *  - targetMet (inclusive >=), target = cycle.score_target ?? setting score_target (85)
 *  - cycleScore = SUM(completed) / SUM(planned) over weeks with planned > 0 (NOT the mean of weekly scores)
 *  - breakdown by goal and by tactic; trend series for weeks 1-12 (future weeks null) + target line
 *  - which tasks count: tactic_id set, not deleted, added_after_lock = 0 unless count_adhoc_in_score
 *
 * Spec: TDD §4.4; DATA_MODEL §4; SRS FR-SB-01..06
 * Tests: TC-SB-01..05, 09, 10 (unit); TC-SB-06..08, 11, 12 (integration)
 */

const LAST_EXECUTION_WEEK = 12;

/** Percentage with one decimal, or null (n/a) when nothing was planned. */
export function weekScore(planned: number, completed: number): number | null {
    if (planned === 0) {
        return null;
    }
    // Multiply before dividing: 23 / 80 * 1000 is 287.49999999999994 in floating point, which
    // would round to 28.7 instead of 28.8.
    return Math.round((completed * 1000) / planned) / 10;
}

export function isTargetMet(score: number | null, scoreTarget: number): boolean {
    return score !== null && score >= scoreTarget;
}

/** The cycle's own target when it has one, else the score_target setting. */
export function resolveTarget(cycleTarget: number | null, settingTarget: number): number {
    return cycleTarget ?? settingTarget;
}

/** Total completed over total planned, so a week with more tasks weighs more. */
export function cycleScore(weeks: { planned: number; completed: number }[]): number | null {
    const totalPlanned = weeks.reduce((sum, week) => sum + week.planned, 0);
    const totalCompleted = weeks.reduce((sum, week) => sum + week.completed, 0);
    return weekScore(totalPlanned, totalCompleted);
}

export interface ScoredTask {
    goalId: string;
    tacticId: string;
    done: boolean;
}

export interface ScoreBreakdown {
    week: number | null;
    byGoal: Record<string, number | null>;
    byTactic: Record<string, number | null>;
}

function scoreOf(tasks: ScoredTask[]): number | null {
    return weekScore(tasks.length, tasks.filter((task) => task.done).length);
}

function scoreByKey(tasks: ScoredTask[], keyOf: (task: ScoredTask) => string): Record<string, number | null> {
    const groups = new Map<string, ScoredTask[]>();
    for (const task of tasks) {
        const group = groups.get(keyOf(task));
        if (group) group.push(task);
        else groups.set(keyOf(task), [task]);
    }
    return Object.fromEntries([...groups].map(([key, group]) => [key, scoreOf(group)]));
}

/** Pass only tasks that count (see countsTowardScore). */
export function scoreBreakdown(tasks: ScoredTask[]): ScoreBreakdown {
    return {
        week: scoreOf(tasks),
        byGoal: scoreByKey(tasks, (task) => task.goalId),
        byTactic: scoreByKey(tasks, (task) => task.tacticId),
    };
}

export interface WeekScorePoint {
    weekNo: number;
    score: number | null;
}

/** One point for each of weeks 1-12. Weeks after currentWeek, or without a score, are null. */
export function trendSeries(
    scores: WeekScorePoint[],
    currentWeek: number,
    target: number,
): { points: WeekScorePoint[]; target: number } {
    const scoreByWeek = new Map(scores.map((s) => [s.weekNo, s.score]));
    const points: WeekScorePoint[] = [];
    for (let weekNo = 1; weekNo <= LAST_EXECUTION_WEEK; weekNo++) {
        const score = weekNo <= currentWeek ? (scoreByWeek.get(weekNo) ?? null) : null;
        points.push({ weekNo, score });
    }
    return { points, target };
}

export function countsTowardScore(
    task: { tacticId: string | null; deletedAt: string | null; addedAfterLock: boolean },
    countAdhoc: boolean,
): boolean {
    return task.tacticId !== null && task.deletedAt === null && (!task.addedAfterLock || countAdhoc);
}
