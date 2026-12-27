// The checks CI requires: type-checks and runs the test files whose modules are finished, with the
// coverage floors from vitest.config.ts. The list is "files" in tests/tsconfig.done.json; add a
// test file there when its module is done.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const { files } = JSON.parse(readFileSync(at('tests/tsconfig.done.json'), 'utf8'));

function run(args) {
  const result = spawnSync(process.execPath, args, { cwd: at('.'), stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(1);
}

run([at('node_modules/typescript/bin/tsc'), '-p', 'tests/tsconfig.done.json', '--noEmit']);
run([at('node_modules/vitest/vitest.mjs'), 'run', '--coverage', ...files.map((file) => `tests/${file}`)]);
