import pkg from 'rrule';
import { RRuleTemporal } from 'rrule-temporal';
import { cases } from './cases.mjs';
import { parseLocal, toUtcMs, fromUtcMs, toRfcBasic, pad } from '../src/floating.mjs';
const { RRule } = pkg;

// Negative control: naive rrule adapter that uses LOCAL Date fields instead of the UTC carrier.
const naive = { name: 'naive-local-rrule', generate(rule, start, { from, to }) {
  const p = parseLocal(start); const opts = RRule.parseString(rule);
  opts.dtstart = new Date(p.y, p.mo - 1, p.d, p.h, p.mi);
  const f = parseLocal(from), t = parseLocal(to);
  return new RRule(opts).between(new Date(f.y, f.mo-1, f.d, f.h, f.mi), new Date(t.y, t.mo-1, t.d, t.h, t.mi), true)
    .map(d => `${pad(d.getFullYear(),4)}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
}};
let fails = [];
for (const c of cases) { let r; try { r = c.run(naive); } catch (e) { r = { pass: false }; } if (!r.pass) fails.push(c.id); }
console.log(`TZ=${process.env.TZ}: naive local-Date adapter fails ${fails.length}/${cases.length}:`, fails.join(', ') || '(none)');

// rrule-temporal default maxIterations on the 100-year unbounded daily query
const rt = new RRuleTemporal({ rruleString: 'DTSTART;TZID=UTC:20270101T090000\nRRULE:FREQ=DAILY' });
try { const n = rt.between(new Date(Date.UTC(2027,0,1)), new Date(Date.UTC(2127,0,1)), true).length; console.log('rrule-temporal default maxIterations -> returned', n); }
catch (e) { console.log('rrule-temporal default maxIterations -> threw:', e.message.slice(0,140)); }
