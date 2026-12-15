// Adapter: rrule (rrule.js). Floating time via the UTC-carrier convention.
import * as ns from 'rrule';
import { toUtcMs, fromUtcMs } from './floating.mjs';

const RRule = ns.RRule ?? ns.default?.RRule;

export const rruleEngine = {
  name: 'rrule',
  generate(rule, start, { from, to }) {
    const opts = RRule.parseString(rule);
    opts.dtstart = new Date(toUtcMs(start)); // wall-clock fields carried in UTC
    const r = new RRule(opts);
    const fromMs = toUtcMs(from);
    const toMs = toUtcMs(to);
    return r
      .between(new Date(fromMs), new Date(toMs), true)
      .map((d) => d.getTime())
      .filter((ms) => ms >= fromMs && ms < toMs) // [from, to)
      .map(fromUtcMs);
  },
};
