/**
 * Cases: TC-NT-02, 03, 09, 10
 * ReminderService.replan with a fake Notifier.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   reminders.replan(): Promise<void>
 *       schedules everything firing in [now, now + reminder_horizon_days), at most 200 (the soonest),
 *       and only sends the difference to the Notifier (cancel removed/changed keys, schedule new/changed ones)
 *   calendar.createEvent({ ..., reminders?: number[] })    undefined -> the calendar's default_reminders
 *   ScheduledReminder.ref = the instanceKey (`${eventId}@${originalStart}`) or task id
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/testApp';

let app: TestApp;
beforeEach(async () => {
  app = await createTestApp({ now: '2027-01-03T09:00' });
});
afterEach(() => app?.close());

const fireTimes = () => app.notifier.list().map((r) => r.fireAt);

describe('TC-NT-02 several reminders on one event', () => {
  it('10 minutes and 1 day before a 09:00 event give two fire times', async () => {
    const { event } = await app.s.calendar.createEvent({
      title: 'Exam',
      start: '2027-01-05T09:00',
      end: '2027-01-05T11:00',
      reminders: [10, 1440],
    });
    await app.s.reminders.replan();
    expect(fireTimes()).toEqual(['2027-01-04T09:00', '2027-01-05T08:50']);
    expect(app.notifier.list().every((r) => r.ref === `${event.id}@2027-01-05T09:00`)).toBe(true);
    expect(app.notifier.list()[0].title).toContain('Exam');
  });
});

describe('TC-NT-03 calendar default reminders', () => {
  it('an event created without reminders gets the calendar default (15 min)', async () => {
    const work = await app.s.calendar.createCalendar({ name: 'Work', color: '#aa0000', defaultReminders: [15] });
    await app.s.calendar.createEvent({ calendarId: work.id, title: 'Standup', start: '2027-01-05T09:00', end: '2027-01-05T09:15' });
    await app.s.reminders.replan();
    expect(fireTimes()).toEqual(['2027-01-05T08:45']);
  });

  it('an explicit empty list means no reminders', async () => {
    const work = await app.s.calendar.createCalendar({ name: 'Work', color: '#aa0000', defaultReminders: [15] });
    await app.s.calendar.createEvent({
      calendarId: work.id,
      title: 'Quiet',
      start: '2027-01-05T09:00',
      end: '2027-01-05T09:15',
      reminders: [],
    });
    await app.s.reminders.replan();
    expect(fireTimes()).toEqual([]);
  });
});

describe('TC-NT-09 rolling horizon and cap', () => {
  it('an unbounded daily event only schedules the next 14 days', async () => {
    await app.s.calendar.createEvent({
      title: 'Meds',
      start: '2027-01-03T09:00',
      end: '2027-01-03T09:05',
      rrule: 'FREQ=DAILY',
      reminders: [10],
    });
    await app.s.reminders.replan();
    const times = fireTimes();
    expect(times.length).toBeGreaterThanOrEqual(13);
    expect(times.length).toBeLessThanOrEqual(15);
    expect(times[0]).toBe('2027-01-04T08:50'); // today's 08:50 has already passed
    expect(times.every((t) => t < '2027-01-18T00:00')).toBe(true);
  });

  it('never schedules more than 200, keeping the soonest', async () => {
    for (let i = 0; i < 30; i++) {
      const hh = String(8 + Math.floor(i / 6)).padStart(2, '0');
      const mm = String((i % 6) * 10).padStart(2, '0');
      await app.s.calendar.createEvent({
        title: `E${i}`,
        start: `2027-01-04T${hh}:${mm}`,
        end: `2027-01-04T${hh}:${mm === '50' ? '59' : String(Number(mm) + 5).padStart(2, '0')}`,
        rrule: 'FREQ=DAILY',
        reminders: [5],
      });
    }
    await app.s.reminders.replan();
    const times = fireTimes();
    expect(times).toHaveLength(200);
    // 30 a day: the 200 soonest are Jan 4-9 (180) plus 20 on Jan 10.
    expect(times[times.length - 1] < '2027-01-11T00:00').toBe(true);
  });
});

describe('TC-NT-10 minimal rescheduling', () => {
  it('editing one event only cancels and re-adds that event’s reminders', async () => {
    const { event: a } = await app.s.calendar.createEvent({
      title: 'A',
      start: '2027-01-05T09:00',
      end: '2027-01-05T10:00',
      reminders: [10, 60],
    });
    await app.s.calendar.createEvent({ title: 'B', start: '2027-01-06T09:00', end: '2027-01-06T10:00', reminders: [10] });
    await app.s.reminders.replan();

    const refByKey = new Map([...app.notifier.scheduled.values()].map((r) => [r.key, r.ref]));
    const bKeys = [...app.notifier.scheduled.values()].filter((r) => !r.ref.startsWith(a.id)).map((r) => r.key);
    app.notifier.resetLog();

    await app.s.calendar.editEvent({ eventId: a.id, originalStart: a.start, scope: 'all', patch: { title: 'A (moved room)' } });
    await app.s.reminders.replan();

    expect(app.notifier.cancelLog.length).toBeGreaterThan(0);
    expect(app.notifier.cancelLog.every((k) => refByKey.get(k)?.startsWith(a.id))).toBe(true);
    expect(app.notifier.scheduleLog.length).toBe(2);
    expect(app.notifier.scheduleLog.every((r) => r.ref.startsWith(a.id) && r.title.includes('A (moved room)'))).toBe(true);
    for (const k of bKeys) expect(app.notifier.scheduled.has(k)).toBe(true);
  });

  it('a replan with no changes sends nothing to the notifier', async () => {
    await app.s.calendar.createEvent({ title: 'A', start: '2027-01-05T09:00', end: '2027-01-05T10:00', reminders: [10] });
    await app.s.reminders.replan();
    app.notifier.resetLog();
    await app.s.reminders.replan();
    expect(app.notifier.scheduleLog).toEqual([]);
    expect(app.notifier.cancelLog).toEqual([]);
  });

  it('a reminder that has fired drops out on the next replan', async () => {
    await app.s.calendar.createEvent({ title: 'A', start: '2027-01-05T09:00', end: '2027-01-05T10:00', reminders: [10] });
    await app.s.reminders.replan();
    app.clock.set('2027-01-05T08:55');
    await app.s.reminders.replan();
    expect(fireTimes()).toEqual([]);
  });
});
