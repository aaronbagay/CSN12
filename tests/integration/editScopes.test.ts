/**
 * Cases: TC-SCP-01..10
 * CalendarService.editEvent/deleteEvent with Series S.
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   type Scope = 'this' | 'following' | 'all'
 *   calendar.createEvent({ calendarId?, title, description?, location?, allDay?, start, end, rrule?, color?,
 *                          blockType?, cycleId?, reminders? }): Promise<{ event: EventMaster; warnings }>
 *   calendar.getInstances(range): Promise<EventInstance[]>      (sorted, across all visible calendars)
 *   calendar.previewEdit({ eventId, originalStart, scope, patch }): Promise<{ droppedOverrides: LocalDateTime[] }>
 *   calendar.editEvent({ eventId, originalStart, scope, patch }): Promise<{ droppedOverrides: LocalDateTime[] }>
 *       patch: Partial<{ title; description; location; color; start; end; allDay; rrule }>
 *       for scope 'all', patch.start/end are the new start/end of the series' FIRST instance
 *   calendar.deleteEvent({ eventId, originalStart, scope })
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/testApp';
import { C1_W1_RANGE, SERIES_S } from '../support/fixtures';

let app: TestApp;
let sId: string;

beforeEach(async () => {
  app = await createTestApp({ now: '2027-01-03T09:00' });
  sId = (await app.s.calendar.createEvent({ ...SERIES_S })).event.id;
});
afterEach(() => app?.close());

const week = () => app.s.calendar.getInstances(C1_W1_RANGE);
const summary = async () => (await week()).map((i) => `${i.start} ${i.title}`);
const at = (day: string) => `2027-01-${day}T09:00`;

describe('this event', () => {
  it('TC-SCP-01: renaming Jan 6 stores an override and marks that instance as an exception', async () => {
    await app.s.calendar.editEvent({ eventId: sId, originalStart: at('06'), scope: 'this', patch: { title: 'Renamed' } });

    const instances = await week();
    expect(instances).toHaveLength(5);
    const jan6 = instances.find((i) => i.start === at('06'))!;
    expect(jan6).toMatchObject({ title: 'Renamed', isException: true });
    expect(instances.filter((i) => i.title === 'Series S')).toHaveLength(4);

    const overrides = await app.db.select<{ original_start: string; title: string }>(
      'SELECT original_start, title FROM event_overrides WHERE event_id = $1 AND deleted_at IS NULL',
      [sId],
    );
    expect(overrides).toEqual([{ original_start: at('06'), title: 'Renamed' }]);
  });

  it('TC-SCP-02: moving Jan 6 to 14:00 keeps originalStart 09:00 and still 5 instances', async () => {
    await app.s.calendar.editEvent({
      eventId: sId,
      originalStart: at('06'),
      scope: 'this',
      patch: { start: '2027-01-06T14:00', end: '2027-01-06T15:00' },
    });
    const instances = await week();
    expect(instances).toHaveLength(5);
    expect(instances.find((i) => i.instanceKey === `${sId}@${at('06')}`)).toMatchObject({
      start: '2027-01-06T14:00',
      end: '2027-01-06T15:00',
    });
    const [o] = await app.db.select<{ original_start: string; start_local: string }>(
      'SELECT original_start, start_local FROM event_overrides WHERE event_id = $1',
      [sId],
    );
    expect(o).toEqual({ original_start: at('06'), start_local: '2027-01-06T14:00' });
  });

  it('TC-SCP-03: deleting Jan 5 leaves Jan 4, 6, 7, 8', async () => {
    await app.s.calendar.deleteEvent({ eventId: sId, originalStart: at('05'), scope: 'this' });
    expect((await week()).map((i) => i.start)).toEqual([at('04'), at('06'), at('07'), at('08')]);
  });
});

describe('this and following', () => {
  it('TC-SCP-04: renaming from Jan 6 splits the series (Jan 4-5 old, Jan 6-8 new with series_parent_id)', async () => {
    await app.s.calendar.editEvent({ eventId: sId, originalStart: at('06'), scope: 'following', patch: { title: 'New' } });

    expect(await summary()).toEqual([
      `${at('04')} Series S`,
      `${at('05')} Series S`,
      `${at('06')} New`,
      `${at('07')} New`,
      `${at('08')} New`,
    ]);
    const children = await app.db.select<{ id: string; title: string }>(
      'SELECT id, title FROM events WHERE series_parent_id = $1 AND deleted_at IS NULL',
      [sId],
    );
    expect(children).toHaveLength(1);
    expect(children[0].title).toBe('New');

    // Nothing beyond the original five instances:
    const later = await app.s.calendar.getInstances({ from: '2027-01-09T00:00', to: '2027-03-01T00:00' });
    expect(later).toEqual([]);
  });

  it('TC-SCP-05: on the first instance it behaves like "all events" (no split)', async () => {
    await app.s.calendar.editEvent({ eventId: sId, originalStart: at('04'), scope: 'following', patch: { title: 'New' } });
    expect((await week()).map((i) => i.title)).toEqual(['New', 'New', 'New', 'New', 'New']);
    const [{ n }] = await app.db.select<{ n: number }>('SELECT COUNT(*) AS n FROM events WHERE deleted_at IS NULL');
    expect(n).toBe(1);
  });

  it('TC-SCP-08: deleting from Jan 6 leaves Jan 4, 5', async () => {
    await app.s.calendar.deleteEvent({ eventId: sId, originalStart: at('06'), scope: 'following' });
    expect((await week()).map((i) => i.start)).toEqual([at('04'), at('05')]);
  });

  it('drops overrides at or after the split point', async () => {
    await app.s.calendar.editEvent({ eventId: sId, originalStart: at('07'), scope: 'this', patch: { title: 'Thu' } });
    await app.s.calendar.deleteEvent({ eventId: sId, originalStart: at('06'), scope: 'following' });
    const [{ n }] = await app.db.select<{ n: number }>(
      'SELECT COUNT(*) AS n FROM event_overrides WHERE event_id = $1 AND deleted_at IS NULL',
      [sId],
    );
    expect(n).toBe(0);
  });
});

describe('all events', () => {
  it('TC-SCP-06: moving the series to 10:00 keeps the title override on Jan 6', async () => {
    await app.s.calendar.editEvent({ eventId: sId, originalStart: at('06'), scope: 'this', patch: { title: 'Special' } });
    await app.s.calendar.editEvent({
      eventId: sId,
      originalStart: at('04'),
      scope: 'all',
      patch: { start: '2027-01-04T10:00', end: '2027-01-04T11:00' },
    });
    const instances = await week();
    expect(instances.map((i) => i.start)).toEqual([
      '2027-01-04T10:00',
      '2027-01-05T10:00',
      '2027-01-06T10:00',
      '2027-01-07T10:00',
      '2027-01-08T10:00',
    ]);
    expect(instances.find((i) => i.start === '2027-01-06T10:00')!.title).toBe('Special');
  });

  it('TC-SCP-07: changing the rule warns first about overrides it will drop, then drops them', async () => {
    await app.s.calendar.editEvent({ eventId: sId, originalStart: at('06'), scope: 'this', patch: { title: 'Wed' } });
    const edit = {
      eventId: sId,
      originalStart: at('04'),
      scope: 'all' as const,
      patch: { rrule: 'FREQ=WEEKLY;BYDAY=MO;COUNT=5' },
    };

    const preview = await app.s.calendar.previewEdit(edit);
    expect(preview.droppedOverrides).toEqual([at('06')]);
    // Preview changes nothing:
    expect((await week()).find((i) => i.start === at('06'))!.title).toBe('Wed');

    const result = await app.s.calendar.editEvent(edit);
    expect(result.droppedOverrides).toEqual([at('06')]);
    const instances = await app.s.calendar.getInstances({ from: '2027-01-01T00:00', to: '2027-03-01T00:00' });
    expect(instances.map((i) => i.start)).toEqual([
      '2027-01-04T09:00',
      '2027-01-11T09:00',
      '2027-01-18T09:00',
      '2027-01-25T09:00',
      '2027-02-01T09:00',
    ]);
    expect(instances.every((i) => i.title === 'Series S')).toBe(true);
  });

  it('TC-SCP-10: deleting the series soft-deletes master and overrides; no instances anywhere', async () => {
    await app.s.calendar.editEvent({ eventId: sId, originalStart: at('06'), scope: 'this', patch: { title: 'x' } });
    await app.s.calendar.deleteEvent({ eventId: sId, originalStart: at('04'), scope: 'all' });

    const [m] = await app.db.select<{ deleted_at: string | null }>('SELECT deleted_at FROM events WHERE id = $1', [sId]);
    expect(m.deleted_at).not.toBeNull();
    const live = await app.db.select('SELECT 1 FROM event_overrides WHERE event_id = $1 AND deleted_at IS NULL', [sId]);
    expect(live).toEqual([]);
    expect(await app.s.calendar.getInstances({ from: '2026-01-01T00:00', to: '2028-01-01T00:00' })).toEqual([]);
  });
});

describe('TC-SCP-09 cancelling every instance deletes the series', () => {
  it('a COUNT=2 series is soft-deleted after both instances are deleted one by one', async () => {
    const { event } = await app.s.calendar.createEvent({
      title: 'Pair',
      start: '2027-01-11T09:00',
      end: '2027-01-11T10:00',
      rrule: 'FREQ=DAILY;COUNT=2',
    });
    await app.s.calendar.deleteEvent({ eventId: event.id, originalStart: '2027-01-11T09:00', scope: 'this' });
    let [m] = await app.db.select<{ deleted_at: string | null }>('SELECT deleted_at FROM events WHERE id = $1', [event.id]);
    expect(m.deleted_at).toBeNull();

    await app.s.calendar.deleteEvent({ eventId: event.id, originalStart: '2027-01-12T09:00', scope: 'this' });
    [m] = await app.db.select<{ deleted_at: string | null }>('SELECT deleted_at FROM events WHERE id = $1', [event.id]);
    expect(m.deleted_at).not.toBeNull();
  });
});
