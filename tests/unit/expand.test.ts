/**
 * Cases: expansion with overrides (CALENDAR_ENGINE §4.2) — supports TC-REC-10, 11 and TC-SCP-01..03
 * Target: src/domain/calendar/expand.ts
 *
 * Contract this file expects (expand.ts):
 *   expand(master: EventMaster, overrides: EventOverride[], range: Range,
 *          ctx: { engine: RecurrenceEngine; calendarColor?: string }): EventInstance[]
 *     - instanceKey = `${eventId}@${originalStart}` (the ORIGINAL start, even when an override moved it)
 *     - cancelled override -> dropped; patched override -> fields replaced, isException = true
 *     - keep instances with start < range.to && end > range.from
 *     - sort by start, then end descending, then title
 *     - color: event color if set, else calendar color
 *   sortInstances(instances): EventInstance[]   the same ordering, for merging several events' instances
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { expand, sortInstances } from '../../src/domain/calendar/expand';
import { createRecurrenceEngine, type RecurrenceEngine } from '../../src/domain/calendar/recurrenceEngine';
import type { EventOverride } from '../../src/domain/calendar/types';
import { C1_W1_RANGE, SERIES_S, master } from '../support/fixtures';

const ctx = { engine: undefined as unknown as RecurrenceEngine, calendarColor: '#3366cc' };
beforeAll(() => {
  ctx.engine = createRecurrenceEngine();
});
const seriesS = master({ id: 'S', ...SERIES_S });

describe('non-recurring events', () => {
  const e = master({ id: 'e1', title: 'Dentist', start: '2027-01-05T14:00', end: '2027-01-05T15:00' });

  it('returns the single instance when it intersects the range', () => {
    expect(expand(e, [], C1_W1_RANGE, ctx)).toEqual([
      {
        eventId: 'e1',
        instanceKey: 'e1@2027-01-05T14:00',
        title: 'Dentist',
        allDay: false,
        start: '2027-01-05T14:00',
        end: '2027-01-05T15:00',
        calendarId: 'cal-1',
        color: '#3366cc',
        isRecurring: false,
        isException: false,
      },
    ]);
  });

  it('returns nothing outside the range; touching ends do not intersect', () => {
    expect(expand(e, [], { from: '2027-01-06T00:00', to: '2027-01-07T00:00' }, ctx)).toEqual([]);
    expect(expand(e, [], { from: '2027-01-05T15:00', to: '2027-01-06T00:00' }, ctx)).toEqual([]);
    expect(expand(e, [], { from: '2027-01-05T00:00', to: '2027-01-05T14:00' }, ctx)).toEqual([]);
  });

  it('uses the event colour over the calendar colour', () => {
    const [i] = expand({ ...e, color: '#ff0000' }, [], C1_W1_RANGE, ctx);
    expect(i.color).toBe('#ff0000');
  });

  it('includes multi-day all-day events that started before the range', () => {
    const allDay = master({ id: 'ad', allDay: true, start: '2027-01-02T00:00', end: '2027-01-06T00:00' });
    const out = expand(allDay, [], C1_W1_RANGE, ctx);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ allDay: true, start: '2027-01-02T00:00', end: '2027-01-06T00:00' });
  });
});

describe('recurring series S (daily 09:00, COUNT=5, Jan 4-8)', () => {
  it('expands to five instances keyed by original start', () => {
    const out = expand(seriesS, [], C1_W1_RANGE, ctx);
    expect(out.map((i) => i.instanceKey)).toEqual([
      'S@2027-01-04T09:00',
      'S@2027-01-05T09:00',
      'S@2027-01-06T09:00',
      'S@2027-01-07T09:00',
      'S@2027-01-08T09:00',
    ]);
    expect(out.every((i) => i.isRecurring && !i.isException)).toBe(true);
    expect(out[2]).toMatchObject({ start: '2027-01-06T09:00', end: '2027-01-06T10:00' });
  });

  it('a cancelled override removes that instance (TC-SCP-03)', () => {
    const cancel: EventOverride = { eventId: 'S', originalStart: '2027-01-05T09:00', cancelled: true };
    const out = expand(seriesS, [cancel], C1_W1_RANGE, ctx);
    expect(out.map((i) => i.start.slice(0, 10))).toEqual(['2027-01-04', '2027-01-06', '2027-01-07', '2027-01-08']);
  });

  it('a patched override replaces fields and marks isException (TC-SCP-01)', () => {
    const patch: EventOverride = {
      eventId: 'S',
      originalStart: '2027-01-06T09:00',
      cancelled: false,
      patch: { title: 'Renamed' },
    };
    const out = expand(seriesS, [patch], C1_W1_RANGE, ctx);
    expect(out).toHaveLength(5);
    expect(out[2]).toMatchObject({ title: 'Renamed', isException: true, instanceKey: 'S@2027-01-06T09:00' });
    expect(out.filter((i) => i.title === 'Series S')).toHaveLength(4);
  });

  it('a moved instance keeps its key but shows the new time (TC-SCP-02)', () => {
    const moved: EventOverride = {
      eventId: 'S',
      originalStart: '2027-01-06T09:00',
      cancelled: false,
      patch: { start: '2027-01-06T14:00', end: '2027-01-06T15:00' },
    };
    const out = expand(seriesS, [moved], C1_W1_RANGE, ctx);
    expect(out).toHaveLength(5);
    const jan6 = out.find((i) => i.instanceKey === 'S@2027-01-06T09:00')!;
    expect(jan6).toMatchObject({ start: '2027-01-06T14:00', end: '2027-01-06T15:00', isException: true });
  });

  it('drops a moved instance whose new time is outside the range', () => {
    const moved: EventOverride = {
      eventId: 'S',
      originalStart: '2027-01-06T09:00',
      cancelled: false,
      patch: { start: '2027-01-06T14:00', end: '2027-01-06T15:00' },
    };
    const range = { from: '2027-01-06T08:00', to: '2027-01-06T12:00' };
    expect(expand(seriesS, [moved], range, ctx)).toEqual([]);
  });

  it('ignores overrides that belong to another event or match no instance', () => {
    const stray: EventOverride = { eventId: 'S', originalStart: '2027-01-06T10:00', cancelled: true };
    const other: EventOverride = { eventId: 'X', originalStart: '2027-01-06T09:00', cancelled: true };
    expect(expand(seriesS, [stray, other], C1_W1_RANGE, ctx)).toHaveLength(5);
  });
});

describe('sorting', () => {
  it('orders by start, then longer first, then title', () => {
    const a = master({ id: 'a', title: 'B-title', start: '2027-01-05T09:00', end: '2027-01-05T10:00' });
    const b = master({ id: 'b', title: 'A-title', start: '2027-01-05T09:00', end: '2027-01-05T10:00' });
    const c = master({ id: 'c', title: 'Long', start: '2027-01-05T09:00', end: '2027-01-05T12:00' });
    const d = master({ id: 'd', title: 'Early', start: '2027-01-05T08:00', end: '2027-01-05T08:30' });
    const out = [a, b, c, d].flatMap((m) => expand(m, [], C1_W1_RANGE, ctx));
    expect(sortInstances(out).map((i) => i.eventId)).toEqual(['d', 'c', 'b', 'a']);
  });
});
