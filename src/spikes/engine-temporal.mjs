// Adapter: rrule-temporal. Floating time via a TZID=UTC carrier (wall-clock fields read back as floating).
import { RRuleTemporal } from 'rrule-temporal';
import { toUtcMs, fromUtcMs, toRfcBasic } from './floating.mjs';

export const temporalEngine = {
  name: 'rrule-temporal',
  generate(rule, start, { from, to }) {
    const rt = new RRuleTemporal({
      rruleString: `DTSTART;TZID=UTC:${toRfcBasic(start)}\nRRULE:${rule}`,
      maxIterations: 200000, // default 10,000 outer periods is too small for long unbounded ranges
    });
    const fromMs = toUtcMs(from);
    const toMs = toUtcMs(to);
    return rt
      .between(new Date(fromMs), new Date(toMs), true)
      .map((z) => z.epochMilliseconds) // zone is UTC, so epoch ms == floating carrier ms
      .filter((ms) => ms >= fromMs && ms < toMs)
      .map(fromUtcMs);
  },
};
