// TC-REC-01..15 from TEST_PLAN §5.2 as data + a few spike-only extras (X-xx).
import { expandInstances, validateRule, PRESETS, AppError } from '../src/common.mjs';
import { fromUtcMs, toUtcMs, displayTime } from '../src/floating.mjs';

const RESOLVED_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const WIDE = { from: '2000-01-01T00:00', to: '2100-01-01T00:00' };
const plus = (s, min) => fromUtcMs(toUtcMs(s) + min * 60000);
const withTime = (dates, time = '09:00') => dates.map((d) => (d.includes('T') ? d : `${d}T${time}`));

function same(actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  return a === e ? { pass: true } : { pass: false, detail: `expected ${e}\n         got      ${a}` };
}

// Starts-only case: rule + start (+ optional duration/range) -> expected instance starts.
function startsCase(id, desc, rule, start, expectedDates, { durationMin = 60, range = WIDE } = {}) {
  return {
    id, desc,
    run(engine) {
      const { instances } = expandInstances(engine, { rule, start, end: plus(start, durationMin) }, range);
      const time = start.slice(11);
      return same(instances.map((i) => i.start), withTime(expectedDates, time));
    },
  };
}

export const cases = [
  startsCase('TC-REC-01', 'daily COUNT=3', 'FREQ=DAILY;COUNT=3', '2027-01-04T09:00',
    ['2027-01-04', '2027-01-05', '2027-01-06']),
  startsCase('TC-REC-02', 'weekly MO,WE,FR COUNT=6', 'FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6', '2027-01-04T09:00',
    ['2027-01-04', '2027-01-06', '2027-01-08', '2027-01-11', '2027-01-13', '2027-01-15']),
  startsCase('TC-REC-03', 'every 2 weeks on TU COUNT=3', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU;COUNT=3', '2027-01-05T09:00',
    ['2027-01-05', '2027-01-19', '2027-02-02']),
  startsCase('TC-REC-04', 'monthly 2nd Tuesday COUNT=3', 'FREQ=MONTHLY;BYDAY=2TU;COUNT=3', '2027-01-12T09:00',
    ['2027-01-12', '2027-02-09', '2027-03-09']),
  startsCase('TC-REC-05', 'monthly BYMONTHDAY=31 skips short months', 'FREQ=MONTHLY;BYMONTHDAY=31;COUNT=3', '2027-01-31T09:00',
    ['2027-01-31', '2027-03-31', '2027-05-31']),
  startsCase('TC-REC-06', 'monthly last day (-1)', 'FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3', '2027-01-31T09:00',
    ['2027-01-31', '2027-02-28', '2027-03-31']),
  startsCase('TC-REC-07', 'yearly 29 Feb skips non-leap years', 'FREQ=YEARLY;COUNT=2', '2028-02-29T09:00',
    ['2028-02-29', '2032-02-29']),
  startsCase('TC-REC-08', 'monthly last weekday (BYSETPOS=-1)', 'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=3', '2027-01-29T09:00',
    ['2027-01-29', '2027-02-26', '2027-03-31']),
  startsCase('TC-REC-09', 'daily UNTIL (floating hyphenated form)', 'FREQ=DAILY;UNTIL=2027-01-06T23:59', '2027-01-04T09:00',
    ['2027-01-04', '2027-01-05', '2027-01-06']),
  startsCase('TC-REC-10', 'weekly MO unbounded, range end exclusive', 'FREQ=WEEKLY;BYDAY=MO', '2027-01-04T09:00',
    ['2027-02-01'], { range: { from: '2027-02-01T00:00', to: '2027-02-08T00:00' } }),
  startsCase('TC-REC-11', 'overnight instance overlapping range start', 'FREQ=DAILY;COUNT=2', '2027-01-04T22:00',
    ['2027-01-04'], { durationMin: 240, range: { from: '2027-01-05T00:00', to: '2027-01-05T12:00' } }),
  {
    id: 'TC-REC-12', desc: 'unbounded daily over 100 years capped at 10,000 with truncated=true',
    run(engine) {
      const { instances, truncated } = expandInstances(
        engine, { rule: 'FREQ=DAILY', start: '2027-01-01T09:00', end: '2027-01-01T10:00' },
        { from: '2027-01-01T00:00', to: '2127-01-01T00:00' });
      return instances.length === 10000 && truncated
        ? { pass: true } : { pass: false, detail: `length=${instances.length} truncated=${truncated}` };
    },
  },
  {
    id: 'TC-REC-13', desc: 'FREQ=HOURLY rejected (wrapper-level, engine-independent)',
    run() {
      try { validateRule('FREQ=HOURLY'); return { pass: false, detail: 'no error thrown' }; }
      catch (e) {
        return e instanceof AppError && e.code === 'UNSUPPORTED_RRULE' && e.message.includes('HOURLY')
          ? { pass: true } : { pass: false, detail: `${e.code} ${e.message}` };
      }
    },
  },
  {
    id: 'TC-REC-14', desc: 'wall-clock times stable across spring-forward; display shifts nonexistent 02:30',
    run(engine) {
      const { instances } = expandInstances(
        engine, { rule: 'FREQ=DAILY;COUNT=8', start: '2027-03-10T02:30', end: '2027-03-10T03:30' }, WIDE);
      const r1 = same(instances.map((i) => i.start),
        withTime(['2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15', '2027-03-16', '2027-03-17'], '02:30'));
      if (!r1.pass) return r1;
      const expectedDisplay = RESOLVED_TZ === 'America/Toronto' ? '03:30' : '02:30';
      const shown = displayTime('2027-03-14T02:30');
      return shown === expectedDisplay ? { pass: true } : { pass: false, detail: `display ${shown}, expected ${expectedDisplay} for TZ=${RESOLVED_TZ}` };
    },
  },
  {
    id: 'TC-REC-15', desc: 'preset "Every weekday" (wrapper-level, engine-independent)',
    run() { return same(PRESETS.everyWeekday, 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'); },
  },
  // ---- spike-only extras ----
  startsCase('X-01', 'monthly last Friday (-1FR)', 'FREQ=MONTHLY;BYDAY=-1FR;COUNT=3', '2027-01-29T09:00',
    ['2027-01-29', '2027-02-26', '2027-03-26']),
  startsCase('X-02', 'yearly BYMONTH=2;BYMONTHDAY=29', 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29;COUNT=2', '2028-02-29T09:00',
    ['2028-02-29', '2032-02-29']),
  startsCase('X-03', 'every 2 weeks MO,WE COUNT=4', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=4', '2027-01-04T09:00',
    ['2027-01-04', '2027-01-06', '2027-01-18', '2027-01-20']),
  startsCase('X-04', 'daily 09:00 keeps wall clock across 2027-03-14', 'FREQ=DAILY;COUNT=7', '2027-03-11T09:00',
    ['2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15', '2027-03-16', '2027-03-17']),
];

// Informational timing: a month window far from DTSTART (long-lived series), average of N runs.
export function bench(engine, runs = 20) {
  const args = [engine, { rule: 'FREQ=DAILY', start: '2027-01-01T09:00', end: '2027-01-01T10:00' },
    { from: '2037-06-01T00:00', to: '2037-07-14T00:00' }];
  const t0 = performance.now();
  let n = 0;
  for (let i = 0; i < runs; i++) n = expandInstances(args[0], args[1], args[2]).instances.length;
  return { ms: (performance.now() - t0) / runs, instances: n };
}
