/**
 * Standard fixture: week start Monday; cycle "C1" starting 2027-01-04 (W1 Jan 4-10 ... W12 Mar 22-28,
 * W13 Mar 29-Apr 4); target 85; one default calendar "Personal". Plus Series S for scope tests
 * (daily 09:00, COUNT=5 from 2027-01-04).
 * Spec: TEST_PLAN §4, §5.3
 *
 * Everything in this file is plain data or small builders. Expected values are written out by hand
 * (not computed with the code under test) so a bug in src/ can't hide itself in the expectation.
 */

import type { EventInstance, EventMaster } from '../../src/domain/calendar/types';
import type { BlockType } from '../../src/domain/twelveweek/blockRules';

export const C1 = {
  name: 'C1',
  startDate: '2027-01-04',
  endDate: '2027-04-04',
  nextStartDate: '2027-04-05',
  scoreTarget: 85,
} as const;

/** [weekNo, startDate, endDate] for C1, written out by hand. */
export const C1_WEEKS: ReadonlyArray<readonly [number, string, string]> = [
  [1, '2027-01-04', '2027-01-10'],
  [2, '2027-01-11', '2027-01-17'],
  [3, '2027-01-18', '2027-01-24'],
  [4, '2027-01-25', '2027-01-31'],
  [5, '2027-02-01', '2027-02-07'],
  [6, '2027-02-08', '2027-02-14'],
  [7, '2027-02-15', '2027-02-21'],
  [8, '2027-02-22', '2027-02-28'],
  [9, '2027-03-01', '2027-03-07'],
  [10, '2027-03-08', '2027-03-14'],
  [11, '2027-03-15', '2027-03-21'],
  [12, '2027-03-22', '2027-03-28'],
  [13, '2027-03-29', '2027-04-04'],
];

/** Week 1 of C1 as a calendar range [Mon 00:00, next Mon 00:00). */
export const C1_W1_RANGE = { from: '2027-01-04T00:00', to: '2027-01-11T00:00' } as const;

/** Series S (TEST_PLAN §5.3): daily 09:00-10:00, COUNT=5, Jan 4-8 2027. */
export const SERIES_S = {
  title: 'Series S',
  start: '2027-01-04T09:00',
  end: '2027-01-04T10:00',
  rrule: 'FREQ=DAILY;COUNT=5',
} as const;

/** The seeded block types (DATA_MODEL §3.14), as the domain sees them. */
export const SEED_BLOCK_TYPES: BlockType[] = [
  {
    key: 'strategic',
    label: 'Strategic Block',
    color: '#2e7d32',
    defaultMinutes: 180,
    minMinutes: 180,
    maxMinutes: null,
    per: 'week',
    days: 'any',
    enabled: true,
  },
  {
    key: 'buffer',
    label: 'Buffer Block',
    color: '#f9a825',
    defaultMinutes: 30,
    minMinutes: 30,
    maxMinutes: 60,
    per: 'day',
    days: 'workdays',
    enabled: true,
  },
  {
    key: 'breakout',
    label: 'Breakout Block',
    color: '#1565c0',
    defaultMinutes: 180,
    minMinutes: null,
    maxMinutes: 180,
    per: 'week',
    days: 'any',
    enabled: true,
  },
];

let instanceCounter = 0;

/**
 * Build an EventInstance with sensible defaults; pass only what the test cares about.
 *   inst({ start: '2027-01-04T09:00', end: '2027-01-04T12:00', blockType: 'strategic' })
 */
export function inst(p: Partial<EventInstance> & Pick<EventInstance, 'start' | 'end'>): EventInstance {
  instanceCounter += 1;
  const eventId = p.eventId ?? `evt-${instanceCounter}`;
  return {
    eventId,
    instanceKey: p.instanceKey ?? `${eventId}@${p.start}`,
    title: 'Event',
    allDay: false,
    calendarId: 'cal-1',
    color: '#888888',
    isRecurring: false,
    isException: false,
    ...p,
  };
}

/** Build an EventMaster with defaults. */
export function master(p: Partial<EventMaster> & Pick<EventMaster, 'start' | 'end'>): EventMaster {
  instanceCounter += 1;
  return {
    id: p.id ?? `evt-${instanceCounter}`,
    calendarId: 'cal-1',
    title: 'Event',
    allDay: false,
    ...p,
  };
}

/** A week of the standard fixture that has every required block, so a test can add one problem at a time. */
export function compliantWeekW1(): EventInstance[] {
  const days = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'];
  return [
    inst({ start: '2027-01-04T09:00', end: '2027-01-04T12:00', blockType: 'strategic' }),
    inst({ start: '2027-01-09T09:00', end: '2027-01-09T12:00', blockType: 'breakout' }),
    ...days.map((d) => inst({ start: `${d}T16:00`, end: `${d}T16:30`, blockType: 'buffer' })),
  ];
}
