// Library-independent part of the RecurrenceEngine wrapper (CALENDAR_ENGINE §4.4).
import { toUtcMs, fromUtcMs, toRfcBasic } from './floating.mjs';

export const MAX_INSTANCES = 10000;
const SUPPORTED_FREQ = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const UNSUPPORTED_PARTS = ['BYHOUR', 'BYMINUTE', 'BYSECOND', 'BYWEEKNO', 'BYYEARDAY', 'RDATE', 'BYEASTER'];

export class AppError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export const PRESETS = {
  daily: 'FREQ=DAILY',
  everyWeekday: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
};

export function parseRule(rule) {
  const parts = {};
  for (const seg of rule.split(';')) {
    const [k, v] = seg.split('=');
    parts[k.toUpperCase()] = v;
  }
  return parts;
}

// Enforces the supported subset (CALENDAR_ENGINE §4.1). Same for every engine.
export function validateRule(rule) {
  const p = parseRule(rule);
  if (!SUPPORTED_FREQ.includes(p.FREQ)) throw new AppError('UNSUPPORTED_RRULE', `FREQ=${p.FREQ} is not supported`);
  for (const k of UNSUPPORTED_PARTS) if (k in p) throw new AppError('UNSUPPORTED_RRULE', `${k} is not supported`);
  if ('COUNT' in p && 'UNTIL' in p) throw new AppError('UNSUPPORTED_RRULE', 'COUNT and UNTIL together');
  return p;
}

// Our stored UNTIL is floating ('YYYY-MM-DDTHH:mm' or 'YYYY-MM-DD'). Engines run on a UTC carrier,
// so convert it to RFC basic format with 'Z'.
export function normalizeForEngine(rule) {
  return rule.split(';').map((seg) => {
    const [k, v] = seg.split('=');
    if (k === 'UNTIL' && v.includes('-')) return `UNTIL=${toRfcBasic(v.length === 10 ? `${v}T23:59` : v, 'Z')}`;
    return seg;
  }).join(';');
}

// engine.generate(rule, start, {from, to}) -> floating starts in [from, to), ascending.
// Instance expansion: an instance is kept when start < range.to and end > range.from (CALENDAR_ENGINE §4.2).
export function expandInstances(engine, { rule, start, end }, range, { cap = MAX_INSTANCES } = {}) {
  validateRule(rule);
  const durationMs = toUtcMs(end) - toUtcMs(start);
  const searchFrom = fromUtcMs(toUtcMs(range.from) - durationMs);
  const starts = engine.generate(normalizeForEngine(rule), start, { from: searchFrom, to: range.to });
  let list = starts;
  let truncated = false;
  if (list.length > cap) { list = list.slice(0, cap); truncated = true; }
  const fromMs = toUtcMs(range.from);
  const toMs = toUtcMs(range.to);
  const instances = list
    .map((s) => ({ start: s, end: fromUtcMs(toUtcMs(s) + durationMs) }))
    .filter((i) => toUtcMs(i.start) < toMs && toUtcMs(i.end) > fromMs);
  return { instances, truncated };
}
