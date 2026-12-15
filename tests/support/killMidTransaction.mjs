// Child process for TC-DP-10: opens the DB, starts a transaction, writes, says "ready", then waits to be
// killed with SIGKILL before it can commit. Plain .mjs so it runs without the TypeScript toolchain.
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(process.argv[2]);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('BEGIN IMMEDIATE;');
const insert = db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)');
for (let i = 0; i < 2000; i++) insert.run(`kill_test_${i}`, 'x'.repeat(200), '2027-01-01T00:00:00.000Z');
process.stdout.write('ready\n');
setInterval(() => {}, 1000);
