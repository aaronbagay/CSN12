// Usage: TZ=America/Toronto node test/run.mjs [rrule|rrule-temporal]
import { rruleEngine } from '../src/engine-rrule.mjs';
import { temporalEngine } from '../src/engine-temporal.mjs';
import { cases, bench } from './cases.mjs';

const all = [rruleEngine, temporalEngine];
const pick = process.argv[2];
const engines = pick ? all.filter((e) => e.name === pick) : all;

console.log(`node ${process.version} | TZ=${process.env.TZ ?? '(unset)'} | resolved=${Intl.DateTimeFormat().resolvedOptions().timeZone} | native Temporal: ${typeof Temporal !== 'undefined'}`);
let failures = 0;
for (const engine of engines) {
  let passed = 0;
  const lines = [];
  for (const c of cases) {
    let r;
    try { r = c.run(engine); } catch (e) { r = { pass: false, detail: `threw ${e.constructor.name}: ${e.message}` }; }
    if (r.pass) passed++; else { failures++; lines.push(`  FAIL ${c.id} (${c.desc})\n       ${r.detail}`); }
  }
  const b = (() => { try { return bench(engine); } catch (e) { return { ms: NaN, instances: `threw: ${e.message}` }; } })();
  console.log(`\n[${engine.name}] ${passed}/${cases.length} passed | far-window expand (${b.instances} instances): ${b.ms.toFixed(2)} ms avg`);
  for (const l of lines) console.log(l);
}
process.exit(failures ? 1 : 0);
