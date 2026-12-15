/**
 * Cases: TC-NT-04
 * Target: src/domain/calendar/reminders.ts
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects (reminders.ts):
 *   eventFireTime(item: { start; allDay }, offsetMinutes, referenceTime = '09:00'): LocalDateTime
 *   taskFireTime(task: { dueDate; dueTime: string | null }, offsetMinutes, referenceTime = '09:00'): LocalDateTime
 *   upcomingReminders(input: {
 *       instances: EventInstance[];
 *       eventOffsets: Record<eventId, number[]>;
 *       tasks: { id; dueDate; dueTime; offsets: number[] }[];
 *       from: LocalDateTime; to: LocalDateTime;          // keep fireAt in [from, to)
 *       referenceTime?: string;
 *   }): { key; ref; fireAt; offsetMinutes }[]          // sorted by fireAt; key unique; ref = instanceKey or task id
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { eventFireTime, taskFireTime, upcomingReminders } from '../../src/domain/calendar/reminders';
import { inst } from '../support/fixtures';

describe('fire times', () => {
  it('timed event 09:00 with a 10-minute reminder fires 08:50', () => {
    expect(eventFireTime({ start: '2027-01-05T09:00', allDay: false }, 10)).toBe('2027-01-05T08:50');
  });

  it('a 1-day reminder on a timed event fires at the same time the day before', () => {
    expect(eventFireTime({ start: '2027-01-05T09:00', allDay: false }, 1440)).toBe('2027-01-04T09:00');
  });

  it('TC-NT-04: all-day Jan 5, 1 day before, reference 09:00 -> 2027-01-04T09:00', () => {
    expect(eventFireTime({ start: '2027-01-05T00:00', allDay: true }, 1440, '09:00')).toBe('2027-01-04T09:00');
  });

  it('all-day events use the configured reference time', () => {
    expect(eventFireTime({ start: '2027-01-05T00:00', allDay: true }, 0, '07:30')).toBe('2027-01-05T07:30');
  });

  it('tasks with a due time use it; date-only tasks use the reference time', () => {
    expect(taskFireTime({ dueDate: '2027-01-05', dueTime: '17:00' }, 30)).toBe('2027-01-05T16:30');
    expect(taskFireTime({ dueDate: '2027-01-05', dueTime: null }, 0)).toBe('2027-01-05T09:00');
  });
});

describe('upcoming reminders over a window', () => {
  const a = inst({ eventId: 'A', start: '2027-01-05T09:00', end: '2027-01-05T10:00' });
  const b = inst({ eventId: 'B', start: '2027-01-04T18:00', end: '2027-01-04T19:00' });

  let result: ReturnType<typeof upcomingReminders>;
  beforeAll(() => {
    result = upcomingReminders({
      instances: [a, b],
      eventOffsets: { A: [10, 1440], B: [15] },
      tasks: [{ id: 'T1', dueDate: '2027-01-06', dueTime: null, offsets: [0] }],
      from: '2027-01-04T08:00',
      to: '2027-01-06T00:00',
    });
  });

  it('lists every fire time inside the window, soonest first', () => {
    expect(result.map((r) => [r.ref, r.fireAt, r.offsetMinutes])).toEqual([
      [a.instanceKey, '2027-01-04T09:00', 1440],
      [b.instanceKey, '2027-01-04T17:45', 15],
      [a.instanceKey, '2027-01-05T08:50', 10],
    ]);
  });

  it('leaves out fire times outside [from, to) (the task fires on Jan 6)', () => {
    expect(result.some((r) => r.ref === 'T1')).toBe(false);
  });

  it('gives each reminder a unique key', () => {
    expect(new Set(result.map((r) => r.key)).size).toBe(result.length);
  });

  it('drops reminders whose fire time has already passed', () => {
    const later = upcomingReminders({
      instances: [a],
      eventOffsets: { A: [10, 1440] },
      tasks: [],
      from: '2027-01-04T10:00',
      to: '2027-01-06T00:00',
    });
    expect(later.map((r) => r.fireAt)).toEqual(['2027-01-05T08:50']);
  });
});
