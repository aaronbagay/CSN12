/**
 * Cases: TC-CAL-05, 06, 10, 16
 * Tasks on calendar, search, ICS dedupe, no zone fields.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   calendar.createTask({ title, notes?, dueDate?, dueTime?, parentId?, listCalendarId? }): Promise<Task>
 *   calendar.getTask(id), calendar.setTaskDone(id, done: boolean), calendar.listTasksInRange(range): Promise<Task[]>
 *   calendar.search(query): Promise<{ kind: 'event' | 'task'; refId; title; nextOccurrence: LocalDateTime | null }[]>
 *   calendar.importIcs(text, { timeZone, calendarId? }): Promise<{ inserted; duplicates; rejected: { uid?; summary?; reason }[] }>
 *   calendar.exportIcs(): Promise<string>
 *   calendar.createCalendar({ name, color, defaultReminders? }), calendar.setCalendarVisible(id, visible)
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { count, createTestApp, type TestApp } from '../support/testApp';
import { C1_W1_RANGE } from '../support/fixtures';

let app: TestApp;
beforeEach(async () => {
  app = await createTestApp({ now: '2027-01-03T09:00' });
});
afterEach(() => app?.close());

describe('TC-CAL-05 tasks with due dates and subtasks', () => {
  it('shows on the calendar by due date; completion toggles; the subtask survives', async () => {
    const parent = await app.s.calendar.createTask({ title: 'Taxes', dueDate: '2027-01-06' });
    const child = await app.s.calendar.createTask({ title: 'Find receipts', parentId: parent.id });

    expect((await app.s.calendar.listTasksInRange(C1_W1_RANGE)).map((t) => t.id)).toContain(parent.id);
    expect(
      (await app.s.calendar.listTasksInRange({ from: '2027-01-07T00:00', to: '2027-01-14T00:00' })).map((t) => t.id),
    ).not.toContain(parent.id);

    await app.s.calendar.setTaskDone(parent.id, true);
    expect(await app.s.calendar.getTask(parent.id)).toMatchObject({ status: 'done' });
    expect((await app.s.calendar.getTask(parent.id)).completedAt).not.toBeNull();

    await app.s.calendar.setTaskDone(parent.id, false);
    expect(await app.s.calendar.getTask(parent.id)).toMatchObject({ status: 'open', completedAt: null });

    expect(await app.s.calendar.getTask(child.id)).toMatchObject({ parentId: parent.id, status: 'open' });
  });

  it('a task with a due time is placed at that time', async () => {
    const t = await app.s.calendar.createTask({ title: 'Call', dueDate: '2027-01-05', dueTime: '17:00' });
    const listed = (await app.s.calendar.listTasksInRange(C1_W1_RANGE)).find((x) => x.id === t.id)!;
    expect(listed).toMatchObject({ dueDate: '2027-01-05', dueTime: '17:00' });
  });
});

describe('TC-CAL-06 search', () => {
  it('finds the event and the task; a recurring event appears once with its next occurrence', async () => {
    const { event } = await app.s.calendar.createEvent({
      title: 'Quarterly review',
      start: '2027-01-04T09:00',
      end: '2027-01-04T10:00',
      rrule: 'FREQ=WEEKLY;BYDAY=MO',
    });
    const task = await app.s.calendar.createTask({ title: 'Review notes' });
    await app.s.calendar.createEvent({ title: 'Lunch', start: '2027-01-05T12:00', end: '2027-01-05T13:00' });

    app.clock.set('2027-01-05T09:00');
    const results = await app.s.calendar.search('review');
    expect(results).toHaveLength(2);
    expect(results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'event', refId: event.id, nextOccurrence: '2027-01-11T09:00' }),
        expect.objectContaining({ kind: 'task', refId: task.id }),
      ]),
    );
  });

  it('matches description and location too, and forgets deleted events', async () => {
    const { event } = await app.s.calendar.createEvent({
      title: 'Meeting',
      description: 'budget planning',
      location: 'Room 4',
      start: '2027-01-05T12:00',
      end: '2027-01-05T13:00',
    });
    expect((await app.s.calendar.search('budget')).map((r) => r.refId)).toEqual([event.id]);
    expect((await app.s.calendar.search('Room')).map((r) => r.refId)).toEqual([event.id]);

    await app.s.calendar.deleteEvent({ eventId: event.id, originalStart: event.start, scope: 'all' });
    expect(await app.s.calendar.search('budget')).toEqual([]);
  });
});

describe('TC-CAL-10 importing the same ICS twice', () => {
  const ics =
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//test//EN',
      'BEGIN:VEVENT',
      'UID:imp-1',
      'SUMMARY:One',
      'DTSTART:20270105T090000',
      'DTEND:20270105T100000',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:imp-2',
      'SUMMARY:Two',
      'DTSTART:20270106T090000',
      'DTEND:20270106T100000',
      'RRULE:FREQ=WEEKLY;COUNT=3',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n') + '\r\n';

  it('creates no duplicates (matched by UID)', async () => {
    expect(await app.s.calendar.importIcs(ics, { timeZone: 'UTC' })).toMatchObject({ inserted: 2, duplicates: 0, rejected: [] });
    expect(await app.s.calendar.importIcs(ics, { timeZone: 'UTC' })).toMatchObject({ inserted: 0, duplicates: 2 });
    expect(await count(app, 'FROM events WHERE deleted_at IS NULL')).toBe(2);
    expect((await app.s.calendar.getInstances(C1_W1_RANGE)).map((i) => i.title)).toEqual(['One', 'Two']);
  });

  it('export then import into a fresh database gives the same instances', async () => {
    await app.s.calendar.importIcs(ics, { timeZone: 'UTC' });
    const exported = await app.s.calendar.exportIcs();
    const other = await createTestApp({ now: '2027-01-03T09:00', idPrefix: '11111111' });
    try {
      await other.s.calendar.importIcs(exported, { timeZone: 'UTC' });
      const range = { from: '2027-01-01T00:00', to: '2027-02-01T00:00' };
      const strip = (xs: Array<{ title: string; start: string; end: string }>) => xs.map(({ title, start, end }) => ({ title, start, end }));
      expect(strip(await other.s.calendar.getInstances(range))).toEqual(strip(await app.s.calendar.getInstances(range)));
    } finally {
      other.close();
    }
  });
});

describe('TC-CAL-16 no time zones anywhere', () => {
  it('events have no zone column and store start/end without offset or Z', async () => {
    const { event } = await app.s.calendar.createEvent({ title: 'x', start: '2027-01-05T09:00', end: '2027-01-05T10:00' });
    const cols = (await app.db.select<{ name: string }>("SELECT name FROM pragma_table_info('events')")).map((c) => c.name);
    expect(cols.filter((c) => /tz|zone|offset/i.test(c))).toEqual([]);
    const [row] = await app.db.select<{ start_local: string; end_local: string }>(
      'SELECT start_local, end_local FROM events WHERE id = $1',
      [event.id],
    );
    expect(row).toEqual({ start_local: '2027-01-05T09:00', end_local: '2027-01-05T10:00' });
  });
});

describe('validation and calendars', () => {
  it('rejects an event that ends before it starts, or an unsupported rule', async () => {
    await expect(app.s.calendar.createEvent({ title: 'bad', start: '2027-01-05T10:00', end: '2027-01-05T09:00' })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(
      app.s.calendar.createEvent({ title: 'bad', start: '2027-01-05T09:00', end: '2027-01-05T10:00', rrule: 'FREQ=HOURLY' }),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_RRULE' });
    expect(await count(app, 'FROM events')).toBe(0);
  });

  it('stores series_until for bounded series and NULL for unbounded ones', async () => {
    const { event: bounded } = await app.s.calendar.createEvent({
      title: 'b',
      start: '2027-01-04T09:00',
      end: '2027-01-04T10:00',
      rrule: 'FREQ=DAILY;COUNT=5',
    });
    const { event: open } = await app.s.calendar.createEvent({
      title: 'o',
      start: '2027-01-04T09:00',
      end: '2027-01-04T10:00',
      rrule: 'FREQ=DAILY',
    });
    const rows = await app.db.select<{ id: string; series_until: string | null }>('SELECT id, series_until FROM events');
    const byId = Object.fromEntries(rows.map((r) => [r.id, r.series_until]));
    expect(byId[bounded.id]).toBe('2027-01-08T09:00');
    expect(byId[open.id]).toBeNull();
  });

  it('events in a hidden calendar are left out of the views (supports TC-CAL-04)', async () => {
    const work = await app.s.calendar.createCalendar({ name: 'Work', color: '#aa0000' });
    await app.s.calendar.createEvent({ calendarId: work.id, title: 'Standup', start: '2027-01-05T09:00', end: '2027-01-05T09:15' });
    await app.s.calendar.createEvent({ title: 'Gym', start: '2027-01-05T18:00', end: '2027-01-05T19:00' });

    await app.s.calendar.setCalendarVisible(work.id, false);
    expect((await app.s.calendar.getInstances(C1_W1_RANGE)).map((i) => i.title)).toEqual(['Gym']);
    await app.s.calendar.setCalendarVisible(work.id, true);
    expect((await app.s.calendar.getInstances(C1_W1_RANGE)).map((i) => i.title)).toEqual(['Standup', 'Gym']);
  });

  it('instances carry the calendar colour unless the event has its own', async () => {
    const work = await app.s.calendar.createCalendar({ name: 'Work', color: '#aa0000' });
    await app.s.calendar.createEvent({ calendarId: work.id, title: 'a', start: '2027-01-05T09:00', end: '2027-01-05T10:00' });
    await app.s.calendar.createEvent({ calendarId: work.id, title: 'b', color: '#00ff00', start: '2027-01-05T11:00', end: '2027-01-05T12:00' });
    const colors = Object.fromEntries((await app.s.calendar.getInstances(C1_W1_RANGE)).map((i) => [i.title, i.color]));
    expect(colors).toEqual({ a: '#aa0000', b: '#00ff00' });
  });
});
