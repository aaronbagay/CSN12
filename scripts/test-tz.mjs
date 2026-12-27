// Runs the recurrence, time and expansion tests once per time zone (TEST_PLAN ENV-TZ).
// A Node script rather than a shell loop so `pnpm test:tz` works on Windows and Linux.
// Every zone runs even if an earlier one fails; the exit code is 1 if any zone failed.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const zones = ['America/Regina', 'America/Toronto', 'UTC', 'Pacific/Auckland'];
const files = ['tests/unit/recurrence.test.ts', 'tests/unit/time.test.ts', 'tests/unit/expand.test.ts'];

const root = fileURLToPath(new URL('..', import.meta.url));
const vitest = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url));

const failed = [];
for (const tz of zones) {
  console.log(`== TZ=${tz}`);
  const result = spawnSync(process.execPath, [vitest, 'run', '--project', 'unit', ...files], {
    cwd: root,
    env: { ...process.env, TZ: tz },
    stdio: 'inherit',
  });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) failed.push(tz);
}

console.log(failed.length ? `Failed in: ${failed.join(', ')}` : 'Passed in all time zones');
process.exit(failed.length ? 1 : 0);
