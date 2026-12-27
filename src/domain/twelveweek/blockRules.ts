/**
 * evaluateWeekBlocks(weekRange, instances, blockTypes) -> Warning[]
 *
 * Warnings (never block saving): MISSING_STRATEGIC, STRATEGIC_TOO_SHORT, MISSING_BREAKOUT,
 * BREAKOUT_TOO_LONG, MISSING_BUFFER_DAY (per workday), BUFFER_OUT_OF_RANGE, BLOCK_OVERLAP,
 * BLOCK_BLOCK_OVERLAP. Rules come from block_types rows (data, not code); disabled types produce no warnings.
 *
 * Note: CALENDAR_ENGINE §9 describes this under the calendar engine; ARCHITECTURE §5 puts
 * "block rules" in twelveweek/. It is here and uses calendar/conflicts.ts.
 * Spec: CALENDAR_ENGINE §9; SRS FR-TB-02..06; DATA_MODEL §3.14
 * Tests: TC-TB-02..07, 11, 12
 */

import { overlaps } from '../calendar/conflicts';
import type { BlockTypeKey, EventInstance, Range } from '../calendar/types';
import { datePart, diffMinutes, type LocalDate } from '../time/localDateTime';
import { DEFAULT_WORKDAYS, workdayDates } from '../time/week';

export interface BlockType {
    key: BlockTypeKey;
    label: string;
    color: string;
    defaultMinutes: number;
    minMinutes: number | null;
    maxMinutes: number | null;
    per: 'week' | 'day';
    days: 'any' | 'workdays';
    enabled: boolean;
}

export type BlockWarningCode =
    | 'MISSING_STRATEGIC'
    | 'STRATEGIC_TOO_SHORT'
    | 'MISSING_BREAKOUT'
    | 'BREAKOUT_TOO_LONG'
    | 'MISSING_BUFFER_DAY'
    | 'BUFFER_OUT_OF_RANGE'
    | 'BLOCK_OVERLAP'
    | 'BLOCK_BLOCK_OVERLAP';

export interface BlockWarning {
    code: BlockWarningCode;
    instanceKey?: string;
    otherInstanceKey?: string;
    /** Set when something is missing on one particular day. */
    date?: LocalDate;
}

/**
 * The codes each type can raise. Limits and cadence come from the block_types row; a limit with no
 * code here (such as a maximum on strategic blocks) raises nothing.
 */
const CODES: Record<
    BlockTypeKey,
    { missing: BlockWarningCode; tooShort?: BlockWarningCode; tooLong?: BlockWarningCode; warnsOnEventOverlap: boolean }
> = {
    strategic: { missing: 'MISSING_STRATEGIC', tooShort: 'STRATEGIC_TOO_SHORT', warnsOnEventOverlap: true },
    buffer: {
        missing: 'MISSING_BUFFER_DAY',
        tooShort: 'BUFFER_OUT_OF_RANGE',
        tooLong: 'BUFFER_OUT_OF_RANGE',
        warnsOnEventOverlap: false,
    },
    breakout: { missing: 'MISSING_BREAKOUT', tooLong: 'BREAKOUT_TOO_LONG', warnsOnEventOverlap: true },
};

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

function missingWarnings(type: BlockType, blocks: EventInstance[], monday: LocalDate, workdays: number[]): BlockWarning[] {
    const code = CODES[type.key].missing;
    const days = workdayDates(monday, type.days === 'workdays' ? workdays : ALL_DAYS);
    const covered = new Set(blocks.map((block) => datePart(block.start)));

    if (type.per === 'day') {
        return days.filter((date) => !covered.has(date)).map((date) => ({ code, date }));
    }
    return days.some((date) => covered.has(date)) ? [] : [{ code }];
}

function lengthWarnings(type: BlockType, blocks: EventInstance[]): BlockWarning[] {
    const { tooShort, tooLong } = CODES[type.key];
    const warnings: BlockWarning[] = [];
    for (const { start, end, instanceKey } of blocks) {
        const minutes = diffMinutes(start, end);
        if (tooShort && type.minMinutes !== null && minutes < type.minMinutes) {
            warnings.push({ code: tooShort, instanceKey });
        }
        if (tooLong && type.maxMinutes !== null && minutes > type.maxMinutes) {
            warnings.push({ code: tooLong, instanceKey });
        }
    }
    return warnings;
}

function overlapWarnings(blocks: EventInstance[], events: EventInstance[]): BlockWarning[] {
    const warnings: BlockWarning[] = [];
    blocks.forEach((block, i) => {
        // Only look at later blocks, so each overlapping pair is reported once.
        for (const other of blocks.slice(i + 1)) {
            if (overlaps(block, other)) {
                warnings.push({
                    code: 'BLOCK_BLOCK_OVERLAP',
                    instanceKey: block.instanceKey,
                    otherInstanceKey: other.instanceKey,
                });
            }
        }
        if (!CODES[block.blockType!].warnsOnEventOverlap) {
            return;
        }
        for (const event of events) {
            if (overlaps(block, event)) {
                warnings.push({
                    code: 'BLOCK_OVERLAP',
                    instanceKey: block.instanceKey,
                    otherInstanceKey: event.instanceKey,
                });
            }
        }
    });
    return warnings;
}

/**
 * Checks one Monday-to-Sunday week. A block belongs to the week and day it starts in.
 * Blocks of a disabled type are treated as ordinary events. All-day events (a birthday, a holiday)
 * never count as overlapping a block.
 */
export function evaluateWeekBlocks(
    week: Range,
    instances: EventInstance[],
    blockTypes: BlockType[],
    opts: { workdays?: number[] } = {},
): BlockWarning[] {
    const workdays = opts.workdays ?? DEFAULT_WORKDAYS;
    const enabledTypes = blockTypes.filter((type) => type.enabled);
    const enabledKeys = new Set<BlockTypeKey>(enabledTypes.map((type) => type.key));
    const isBlock = (i: EventInstance) => i.blockType !== undefined && enabledKeys.has(i.blockType);

    const blocks = instances.filter((i) => isBlock(i) && i.start >= week.from && i.start < week.to);
    const events = instances.filter((i) => !isBlock(i) && !i.allDay);

    return [
        ...enabledTypes.flatMap((type) => {
            const ofType = blocks.filter((block) => block.blockType === type.key);
            return [...missingWarnings(type, ofType, datePart(week.from), workdays), ...lengthWarnings(type, ofType)];
        }),
        ...overlapWarnings(blocks, events),
    ];
}
