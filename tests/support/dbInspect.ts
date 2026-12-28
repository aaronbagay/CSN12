/**
 * Compare two databases table by table (backup and merge tests: "row counts and per-table checksums equal").
 */

import { createHash } from 'node:crypto';
import type { Db } from '../../src/data/db';

/** Every table that is exported in a backup (DATA_MODEL §7.1), i.e. all STD tables plus block_types. */
export const EXPORTED_TABLES = [
  'visions',
  'cycles',
  'weeks',
  'goals',
  'lag_indicators',
  'lag_measurements',
  'tactics',
  'tasks',
  'calendars',
  'events',
  'event_overrides',
  'reminders',
  'block_types',
  'review_records',
  'metrics',
  'metric_entries'
] as const;

export interface TableDigest {
  rows: number;
  checksum: string;
}

/** Row count and a SHA-256 over all rows (sorted by id) for each exported table. */
export async function tableDigests(db: Db): Promise<Record<string, TableDigest>> {
  const out: Record<string, TableDigest> = {};
  for (const table of EXPORTED_TABLES) {
    const rows = await db.select<Record<string, unknown>>(`SELECT * FROM ${table} ORDER BY id`);
    const canonical = rows.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]])));
    out[table] = {
      rows: rows.length,
      checksum: createHash('sha256').update(canonical.join('\n')).digest('hex'),
    };
  }
  return out;
}
