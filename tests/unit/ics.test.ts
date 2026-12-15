/**
 * Cases: TC-CAL-07, 08, 09
 * Target: src/domain/calendar/ics/*
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects:
 *   ics/lines.ts
 *     foldLine(line): string                 split at 75 octets (UTF-8), continuation lines start with one space, CRLF
 *     unfoldLines(text): string[]            the reverse; accepts CRLF or LF
 *     escapeText(s) / unescapeText(s)        RFC 5545 TEXT: \\ \; \, \n
 *     parseContentLine(line): { name; params: Record<string, string>; value }
 *   ics/exportIcs.ts
 *     exportIcs({ events: { master: EventMaster; overrides: EventOverride[]; reminders: number[] }[];
 *                 tasks?: { id; title; notes?; dueDate; dueTime; status: 'open' | 'done' }[] }): string
 *     UID = event / task id
 *   ics/importIcs.ts
 *     importIcs(text, { timeZone }): {
 *       events: { uid; title; description?; location?; allDay; start; end; rrule?; blockType?; color?;
 *                 overrides: { originalStart; cancelled; patch? }[]; reminders: number[] }[];
 *       tasks:  { uid; title; notes?; dueDate; dueTime; status }[];
 *       rejected: { uid?; summary?; reason: string }[];
 *     }
 *     timeZone is the device zone, used to turn Z / TZID times into local wall-clock (documented limitation)
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { exportIcs } from '../../src/domain/calendar/ics/exportIcs';
import { importIcs } from '../../src/domain/calendar/ics/importIcs';
import {
  escapeText,
  foldLine,
  parseContentLine,
  unescapeText,
  unfoldLines,
} from '../../src/domain/calendar/ics/lines';
import type { EventOverride } from '../../src/domain/calendar/types';
import { master } from '../support/fixtures';

const CRLF = '\r\n';
const ics = (...lines: string[]) => lines.join(CRLF) + CRLF;
const octets = (s: string) => new TextEncoder().encode(s).length;

describe('line handling (lines.ts)', () => {
  it('folds long lines at 75 octets and unfolds them back', () => {
    const line = `SUMMARY:${'Réunion stratégique '.repeat(8)}`;
    const folded = foldLine(line);
    const physical = folded.split(CRLF).filter(Boolean);
    expect(physical.length).toBeGreaterThan(1);
    for (const p of physical) expect(octets(p)).toBeLessThanOrEqual(75);
    for (const p of physical.slice(1)) expect(p.startsWith(' ')).toBe(true);
    expect(unfoldLines(folded)).toEqual([line]);
  });

  it('never splits a multi-byte character', () => {
    const line = `SUMMARY:${'é'.repeat(100)}`;
    expect(unfoldLines(foldLine(line))).toEqual([line]);
    expect(foldLine(line)).not.toContain('�');
  });

  it('short lines are left alone', () => {
    expect(unfoldLines(foldLine('SUMMARY:Hi'))).toEqual(['SUMMARY:Hi']);
  });

  it('escapes and unescapes TEXT values', () => {
    const raw = 'a, b; c\\d\nnext';
    expect(escapeText(raw)).toBe('a\\, b\\; c\\\\d\\nnext');
    expect(unescapeText(escapeText(raw))).toBe(raw);
  });

  it('parses name, params and value', () => {
    expect(parseContentLine('DTSTART;TZID=America/Toronto:20270104T110000')).toEqual({
      name: 'DTSTART',
      params: { TZID: 'America/Toronto' },
      value: '20270104T110000',
    });
    expect(parseContentLine('DTSTART;VALUE=DATE:20270105')).toMatchObject({ params: { VALUE: 'DATE' } });
  });
});

describe('TC-CAL-07 export then import is lossless', () => {
  const allDay = master({
    id: 'ev-allday',
    title: 'Holiday',
    allDay: true,
    start: '2027-01-05T00:00',
    end: '2027-01-07T00:00',
  });
  const recurring = master({
    id: 'ev-rec',
    title: 'Standup',
    start: '2027-01-04T09:00',
    end: '2027-01-04T09:15',
    rrule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6',
  });
  const overrides: EventOverride[] = [
    { eventId: 'ev-rec', originalStart: '2027-01-06T09:00', cancelled: true },
    {
      eventId: 'ev-rec',
      originalStart: '2027-01-08T09:00',
      cancelled: false,
      patch: { title: 'Standup (moved)', start: '2027-01-08T10:00', end: '2027-01-08T10:15' },
    },
  ];
  const withText = master({
    id: 'ev-rem',
    title: 'Dentist; bring card, forms',
    description: 'Line 1\nLine 2',
    location: 'Main St, Suite 4',
    start: '2027-01-07T14:00',
    end: '2027-01-07T15:00',
  });
  const block = master({
    id: 'ev-block',
    title: 'Deep work',
    start: '2027-01-05T09:00',
    end: '2027-01-05T12:00',
    blockType: 'strategic',
    rrule: 'FREQ=WEEKLY;BYDAY=TU',
  });

  let text: string;
  beforeAll(() => {
    text = exportIcs({
      events: [
        { master: allDay, overrides: [], reminders: [] },
        { master: recurring, overrides, reminders: [10] },
        { master: withText, overrides: [], reminders: [10, 1440] },
        { master: block, overrides: [], reminders: [] },
      ],
      tasks: [{ id: 'task-1', title: 'Review notes', dueDate: '2027-01-08', dueTime: '17:00', status: 'open' }],
    });
  });

  it('writes a valid VCALENDAR with CRLF line endings and folded lines', () => {
    expect(text.startsWith(`BEGIN:VCALENDAR${CRLF}`)).toBe(true);
    expect(text.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect(text.replace(/\r\n/g, '')).not.toContain('\n');
    for (const physical of text.split(CRLF)) expect(octets(physical)).toBeLessThanOrEqual(75);
  });

  it('writes floating times (no Z, no TZID) and all-day dates as VALUE=DATE', () => {
    const lines = unfoldLines(text);
    expect(lines).toContain('DTSTART:20270104T090000');
    expect(lines).toContain('DTSTART;VALUE=DATE:20270105');
    expect(lines).toContain('DTEND;VALUE=DATE:20270107');
    expect(lines.some((l) => /^DT(START|END)/.test(l) && (l.endsWith('Z') || l.includes('TZID')))).toBe(false);
  });

  it('writes EXDATE, RECURRENCE-ID, VALARM, VTODO and X-CSN12-BLOCK-TYPE', () => {
    const lines = unfoldLines(text);
    expect(lines).toContain('EXDATE:20270106T090000');
    expect(lines).toContain('RECURRENCE-ID:20270108T090000');
    expect(lines).toContain('BEGIN:VALARM');
    expect(lines).toContain('TRIGGER:-PT10M');
    expect(lines).toContain('BEGIN:VTODO');
    expect(lines).toContain('X-CSN12-BLOCK-TYPE:strategic');
  });

  it('imports back to the same events, rules, exceptions and reminders', () => {
    const result = importIcs(text, { timeZone: 'America/Toronto' });
    expect(result.rejected).toEqual([]);
    const byUid = Object.fromEntries(result.events.map((e) => [e.uid, e]));
    expect(Object.keys(byUid).sort()).toEqual(['ev-allday', 'ev-block', 'ev-rec', 'ev-rem']);

    expect(byUid['ev-allday']).toMatchObject({
      title: 'Holiday',
      allDay: true,
      start: '2027-01-05T00:00',
      end: '2027-01-07T00:00',
      reminders: [],
    });

    expect(byUid['ev-rec']).toMatchObject({
      title: 'Standup',
      allDay: false,
      start: '2027-01-04T09:00',
      end: '2027-01-04T09:15',
      rrule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6',
      reminders: [10],
    });
    const recOverrides = [...byUid['ev-rec'].overrides].sort((a, b) => a.originalStart.localeCompare(b.originalStart));
    expect(recOverrides).toEqual([
      { originalStart: '2027-01-06T09:00', cancelled: true },
      {
        originalStart: '2027-01-08T09:00',
        cancelled: false,
        patch: expect.objectContaining({ title: 'Standup (moved)', start: '2027-01-08T10:00', end: '2027-01-08T10:15' }),
      },
    ]);

    expect(byUid['ev-rem']).toMatchObject({
      title: 'Dentist; bring card, forms',
      description: 'Line 1\nLine 2',
      location: 'Main St, Suite 4',
      start: '2027-01-07T14:00',
      end: '2027-01-07T15:00',
    });
    expect([...byUid['ev-rem'].reminders].sort((a, b) => a - b)).toEqual([10, 1440]);

    expect(byUid['ev-block']).toMatchObject({ blockType: 'strategic', rrule: 'FREQ=WEEKLY;BYDAY=TU' });

    expect(result.tasks).toEqual([
      expect.objectContaining({ uid: 'task-1', title: 'Review notes', dueDate: '2027-01-08', dueTime: '17:00', status: 'open' }),
    ]);
  });

  it('gives the same result whatever the device zone (floating times are not converted)', () => {
    const a = importIcs(text, { timeZone: 'Pacific/Auckland' });
    const b = importIcs(text, { timeZone: 'America/Regina' });
    expect(a.events).toEqual(b.events);
  });
});

describe('TC-CAL-08 zoned times become device wall-clock time on import', () => {
  it('DTSTART 15:00Z on a UTC-6 device is stored as 09:00', () => {
    const text = ics(
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//test//EN',
      'BEGIN:VEVENT',
      'UID:utc-1',
      'SUMMARY:Call',
      'DTSTART:20270104T150000Z',
      'DTEND:20270104T160000Z',
      'END:VEVENT',
      'END:VCALENDAR',
    );
    const [e] = importIcs(text, { timeZone: 'America/Regina' }).events;
    expect(e).toMatchObject({ uid: 'utc-1', start: '2027-01-04T09:00', end: '2027-01-04T10:00' });
  });

  it('a TZID time is converted the same way', () => {
    const text = ics(
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//test//EN',
      'BEGIN:VEVENT',
      'UID:tz-1',
      'SUMMARY:Call',
      'DTSTART;TZID=America/Toronto:20270104T110000',
      'DTEND;TZID=America/Toronto:20270104T120000',
      'END:VEVENT',
      'END:VCALENDAR',
    );
    const [e] = importIcs(text, { timeZone: 'America/Regina' }).events;
    expect(e).toMatchObject({ start: '2027-01-04T10:00', end: '2027-01-04T11:00' });
  });
});

describe('TC-CAL-09 unsupported rule parts reject only that event', () => {
  const text = ics(
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//test//EN',
    'BEGIN:VEVENT',
    'UID:bad-1',
    'SUMMARY:Hourly thing',
    'DTSTART:20270104T090000',
    'DTEND:20270104T091500',
    'RRULE:FREQ=DAILY;BYHOUR=9,15',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:good-1',
    'SUMMARY:Fine',
    'DTSTART:20270105T090000',
    'DTEND:20270105T100000',
    'RRULE:FREQ=WEEKLY;BYDAY=TU',
    'END:VEVENT',
    'END:VCALENDAR',
  );

  it('reports the bad event with the part named, imports the other', () => {
    const result = importIcs(text, { timeZone: 'UTC' });
    expect(result.events.map((e) => e.uid)).toEqual(['good-1']);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]).toMatchObject({ uid: 'bad-1', summary: 'Hourly thing' });
    expect(result.rejected[0].reason).toContain('BYHOUR');
  });
});
