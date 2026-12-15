/**
 * Cases: TC-LAY-01..06, 08, 09
 * Target: src/domain/calendar/timedLayout.ts, allDayLayout.ts, interaction.ts
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Also: the pure parts of TC-LAY-07 (month cell "+N more"), TC-LAY-10, 11 (drag math), and conflicts.ts.
 *
 * Contract this file expects:
 *   conflicts.ts      overlaps(a, b): boolean;  findOverlapping(target, others): T[]
 *   timedLayout.ts    layoutTimed(items: { id; start; end }[]): { id; column; columnCount; left; width }[]
 *                     (left and width are fractions of the day column, 0..1)
 *   allDayLayout.ts   assignLanes(items: { id; start; end }[]): { id; lane }[]
 *                     splitByWeeks(item: { start; end }, weekStart: 1..7):
 *                         { firstDay; lastDay; continuesBefore; continuesAfter }[]   (lastDay inclusive)
 *                     monthCellOverflow(total, capacity): { shown; more }
 *                     monthGridRange(year, month, weekStart): Range        (6 weeks = 42 days)
 *   interaction.ts    snapTime(dt, snap = 15): LocalDateTime                (to the nearest step)
 *                     moveBy(ev, deltaMinutes, snap = 15): { start; end }   (duration kept)
 *                     moveTo(ev, newStart): { start; end }                  (duration kept)
 *                     resizeEnd(ev, newEnd, opts = { snap: 15, minMinutes: 15 }): { start; end }
 *                     toAllDay(ev, day): { allDay: true; start; end }
 *                     toTimed(ev, start, minutes = 60): { allDay: false; start; end }
 */

import { describe, expect, it } from 'vitest';
import { findOverlapping, overlaps } from '../../src/domain/calendar/conflicts';
import { layoutTimed } from '../../src/domain/calendar/timedLayout';
import {
  assignLanes,
  monthCellOverflow,
  monthGridRange,
  splitByWeeks,
} from '../../src/domain/calendar/allDayLayout';
import { moveBy, moveTo, resizeEnd, snapTime, toAllDay, toTimed } from '../../src/domain/calendar/interaction';

const D = '2027-01-05';
const ev = (id: string, from: string, to: string) => ({ id, start: `${D}T${from}`, end: `${D}T${to}` });
const byId = <T extends { id: string }>(xs: T[]) => Object.fromEntries(xs.map((x) => [x.id, x]));

describe('overlap rule (conflicts.ts)', () => {
  it('overlapping intervals overlap', () => {
    expect(overlaps(ev('a', '09:00', '10:00'), ev('b', '09:30', '10:30'))).toBe(true);
    expect(overlaps(ev('a', '09:00', '12:00'), ev('b', '10:00', '11:00'))).toBe(true);
  });

  it('touching intervals do not', () => {
    expect(overlaps(ev('a', '09:00', '10:00'), ev('b', '10:00', '11:00'))).toBe(false);
    expect(overlaps(ev('b', '10:00', '11:00'), ev('a', '09:00', '10:00'))).toBe(false);
  });

  it('finds the events overlapping a given one', () => {
    const target = ev('t', '09:00', '12:00');
    const others = [ev('x', '08:00', '09:00'), ev('y', '11:00', '13:00'), ev('z', '12:00', '13:00')];
    expect(findOverlapping(target, others).map((o) => o.id)).toEqual(['y']);
  });
});

describe('timed layout (CALENDAR_ENGINE §7.1)', () => {
  it('TC-LAY-01: A 09-10, B 09:30-10:30, C 10-11 -> one cluster, 2 columns, 50% wide', () => {
    const out = byId(layoutTimed([ev('A', '09:00', '10:00'), ev('B', '09:30', '10:30'), ev('C', '10:00', '11:00')]));
    expect(out.A).toMatchObject({ column: 0, columnCount: 2 });
    expect(out.B).toMatchObject({ column: 1, columnCount: 2 });
    expect(out.C).toMatchObject({ column: 0, columnCount: 2 });
    for (const k of ['A', 'B', 'C']) expect(out[k].width).toBeCloseTo(0.5);
    expect(out.B.left).toBeCloseTo(0.5);
  });

  it('TC-LAY-02: touching events are separate clusters, each full width', () => {
    const out = byId(layoutTimed([ev('A', '09:00', '10:00'), ev('D', '10:00', '11:00')]));
    expect(out.A).toMatchObject({ column: 0, columnCount: 1, left: 0, width: 1 });
    expect(out.D).toMatchObject({ column: 0, columnCount: 1, left: 0, width: 1 });
  });

  it('TC-LAY-03: three identical events -> 3 columns of 33.3%', () => {
    const out = layoutTimed([ev('x', '09:00', '10:00'), ev('y', '09:00', '10:00'), ev('z', '09:00', '10:00')]);
    expect(out.map((o) => o.column).sort()).toEqual([0, 1, 2]);
    for (const o of out) {
      expect(o.columnCount).toBe(3);
      expect(o.width).toBeCloseTo(1 / 3);
    }
  });

  it('TC-LAY-04: A 09-12, B 09-10, C 11-12 -> A col 0; B and C share col 1; 50% wide', () => {
    const out = byId(layoutTimed([ev('A', '09:00', '12:00'), ev('B', '09:00', '10:00'), ev('C', '11:00', '12:00')]));
    expect(out.A.column).toBe(0);
    expect(out.B.column).toBe(1);
    expect(out.C.column).toBe(1);
    for (const k of ['A', 'B', 'C']) expect(out[k].width).toBeCloseTo(0.5);
  });

  it('puts the longer event first when two start together, whatever the input order', () => {
    const out = byId(layoutTimed([ev('short', '09:00', '10:00'), ev('long', '09:00', '11:00')]));
    expect(out.long.column).toBe(0);
    expect(out.short.column).toBe(1);
  });

  it('lets an event expand right across empty adjacent columns', () => {
    // A 09-12 col0, B 09-10 col1, C 09-10 col2; D 10:30-11 reuses col1 and col2 is free beside it.
    const out = byId(
      layoutTimed([
        ev('A', '09:00', '12:00'),
        ev('B', '09:00', '10:00'),
        ev('C', '09:00', '10:00'),
        ev('D', '10:30', '11:00'),
      ]),
    );
    expect(out.D.column).toBe(1);
    expect(out.D.columnCount).toBe(3);
    expect(out.D.left).toBeCloseTo(1 / 3);
    expect(out.D.width).toBeCloseTo(2 / 3);
    expect(out.A.width).toBeCloseTo(1 / 3);
  });

  it('returns an empty layout for no events', () => {
    expect(layoutTimed([])).toEqual([]);
  });
});

describe('all-day lanes and month segments (CALENDAR_ENGINE §7.2)', () => {
  const allDay = (id: string, firstDay: string, dayAfterLast: string) => ({
    id,
    start: `${firstDay}T00:00`,
    end: `${dayAfterLast}T00:00`,
  });

  it('TC-LAY-05: X Jan 4-6, Y Jan 5, Z Jan 7 -> X lane 0, Y lane 1, Z lane 0', () => {
    const lanes = byId(
      assignLanes([
        allDay('Y', '2027-01-05', '2027-01-06'),
        allDay('Z', '2027-01-07', '2027-01-08'),
        allDay('X', '2027-01-04', '2027-01-07'),
      ]),
    );
    expect(lanes.X.lane).toBe(0);
    expect(lanes.Y.lane).toBe(1);
    expect(lanes.Z.lane).toBe(0);
  });

  it('TC-LAY-06: Fri Jan 8 to Tue Jan 12 splits at the Monday week boundary', () => {
    expect(splitByWeeks(allDay('E', '2027-01-08', '2027-01-13'), 1)).toEqual([
      { firstDay: '2027-01-08', lastDay: '2027-01-10', continuesBefore: false, continuesAfter: true },
      { firstDay: '2027-01-11', lastDay: '2027-01-12', continuesBefore: true, continuesAfter: false },
    ]);
  });

  it('with a Sunday week start the split moves to Sunday', () => {
    expect(splitByWeeks(allDay('E', '2027-01-08', '2027-01-13'), 7)).toEqual([
      { firstDay: '2027-01-08', lastDay: '2027-01-09', continuesBefore: false, continuesAfter: true },
      { firstDay: '2027-01-10', lastDay: '2027-01-12', continuesBefore: true, continuesAfter: false },
    ]);
  });

  it('a one-day event is a single segment', () => {
    expect(splitByWeeks(allDay('E', '2027-01-05', '2027-01-06'), 1)).toEqual([
      { firstDay: '2027-01-05', lastDay: '2027-01-05', continuesBefore: false, continuesAfter: false },
    ]);
  });

  it('TC-LAY-07 (logic): capacity 3 with 5 items shows 2 plus "+3 more"', () => {
    expect(monthCellOverflow(5, 3)).toEqual({ shown: 2, more: 3 });
    expect(monthCellOverflow(3, 3)).toEqual({ shown: 3, more: 0 });
    expect(monthCellOverflow(0, 3)).toEqual({ shown: 0, more: 0 });
  });

  it('the month grid is the 6 weeks covering the month', () => {
    // January 2027 starts on a Friday.
    expect(monthGridRange(2027, 1, 1)).toEqual({ from: '2026-12-28T00:00', to: '2027-02-08T00:00' });
    expect(monthGridRange(2027, 1, 7)).toEqual({ from: '2026-12-27T00:00', to: '2027-02-07T00:00' });
  });
});

describe('drag and resize math (CALENDAR_ENGINE §7.3)', () => {
  const nineToTen = { start: '2027-01-04T09:00', end: '2027-01-04T10:00' };

  it('TC-LAY-08: +22 min snaps to 09:15, +23 min snaps to 09:30 (15-min snap)', () => {
    expect(moveBy(nineToTen, 22)).toEqual({ start: '2027-01-04T09:15', end: '2027-01-04T10:15' });
    expect(moveBy(nineToTen, 23)).toEqual({ start: '2027-01-04T09:30', end: '2027-01-04T10:30' });
  });

  it('snaps to other step sizes from settings', () => {
    expect(snapTime('2027-01-04T09:07', 5)).toBe('2027-01-04T09:05');
    expect(snapTime('2027-01-04T09:08', 5)).toBe('2027-01-04T09:10');
    expect(snapTime('2027-01-04T09:14', 30)).toBe('2027-01-04T09:00');
    expect(snapTime('2027-01-04T23:53', 15)).toBe('2027-01-05T00:00');
  });

  it('TC-LAY-09: resizing the end to 09:05 clamps to the 15-minute minimum (09:15)', () => {
    expect(resizeEnd(nineToTen, '2027-01-04T09:05')).toEqual({ start: '2027-01-04T09:00', end: '2027-01-04T09:15' });
  });

  it('resize changes only the end', () => {
    expect(resizeEnd(nineToTen, '2027-01-04T11:20')).toEqual({ start: '2027-01-04T09:00', end: '2027-01-04T11:15' });
  });

  it('TC-LAY-11 (logic): dragging Mon 09-10 to Wed 14:00 keeps the 1-hour duration', () => {
    expect(moveTo(nineToTen, '2027-01-06T14:00')).toEqual({ start: '2027-01-06T14:00', end: '2027-01-06T15:00' });
  });

  it('moving late in the day carries the end past midnight', () => {
    expect(moveTo(nineToTen, '2027-01-04T23:30')).toEqual({ start: '2027-01-04T23:30', end: '2027-01-05T00:30' });
  });

  it('TC-LAY-10 (logic): timed -> all-day on Jan 6, and back to a timed event', () => {
    const allDay = toAllDay(nineToTen, '2027-01-06');
    expect(allDay).toEqual({ allDay: true, start: '2027-01-06T00:00', end: '2027-01-07T00:00' });
    expect(toTimed(allDay, '2027-01-06T14:00')).toEqual({
      allDay: false,
      start: '2027-01-06T14:00',
      end: '2027-01-06T15:00',
    });
  });
});
