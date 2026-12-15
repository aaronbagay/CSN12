// Browser entry: runs the same cases in a real browser and renders the result.
import { rruleEngine } from '../src/engine-rrule.mjs';
import { temporalEngine } from '../src/engine-temporal.mjs';
import { cases, bench } from './cases.mjs';

const out = {
  ua: navigator.userAgent,
  tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  nativeTemporal: typeof Temporal !== 'undefined',
  engines: [],
};
for (const engine of [rruleEngine, temporalEngine]) {
  const results = cases.map((c) => {
    try { return { id: c.id, desc: c.desc, ...c.run(engine) }; }
    catch (e) { return { id: c.id, desc: c.desc, pass: false, detail: `threw ${e.message}` }; }
  });
  let b; try { b = bench(engine); } catch (e) { b = { ms: NaN, instances: e.message }; }
  out.engines.push({ name: engine.name, passed: results.filter((r) => r.pass).length, total: results.length, bench: b, failures: results.filter((r) => !r.pass) });
}
window.__results = out;
const lines = [`${out.ua}`, `TZ=${out.tz} | native Temporal: ${out.nativeTemporal}`, ''];
for (const e of out.engines) {
  lines.push(`[${e.name}] ${e.passed}/${e.total} passed | far-window expand: ${e.bench.ms.toFixed(2)} ms`);
  for (const f of e.failures) lines.push(`  FAIL ${f.id} (${f.desc})\n       ${f.detail}`);
}
document.body.innerHTML = `<h3>CSN-12 RRULE spike (TEST_PLAN §5.2)</h3><pre>${lines.join('\n').replace(/</g, '&lt;')}</pre>`;
window.__done = true;
