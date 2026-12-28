/**
 * STEP 8b - full-text search over events and tasks. Reads the index from 0003_search.sql.
 *
 * Spec: DATA_MODEL §3.11; CALENDAR_ENGINE §11; TC-CAL-06
 * Test: pnpm vitest run tests/integration/sprint2/08-search.test.ts
 */

import type { RepoContext } from './baseRepository';

export interface SearchHit {
  kind: 'event' | 'task';
  refId: string;
  title: string;
}

/**
 * Turn what the user typed into an FTS5 query that finds rows containing ALL the words, where each word may
 * be the beginning of a longer one.
 *
 *   toFtsQuery('quarterly rev')  -> '"quarterly"* "rev"*'
 *   toFtsQuery('say "hi"')       -> '"say"* """hi"""*'
 *   toFtsQuery('   ')            -> ''
 *
 * Why the quotes: FTS5 has its own syntax, where words like AND and characters like - or ( mean something.
 * Inside double quotes everything is plain text. A " in the text itself has to be doubled.
 *
 * Steps:
 *  1. text.trim().split(/\s+/) splits on spaces. Drop empty strings with .filter((word) => word !== '')
 *  2. Turn each word into `"${word.replace(/"/g, '""')}"*`
 *  3. Join them with a space.
 */
export function toFtsQuery(text: string): string {
 return text.trim().split(/\s+/).filter((word) => word !== '').map((word) => `"${word.replace(/"/g, '""')}"*`).join(' ');
}

export class SearchRepository {
  constructor(private readonly ctx: Pick<RepoContext, 'db'>) {}

  /**
   * Events and tasks that match, best match first.
   * Steps:
   *  1. const query = toFtsQuery(text); if it is '', return [] (FTS5 refuses an empty query).
   *  2. SELECT kind, ref_id AS refId, title FROM search_index WHERE search_index MATCH $1 ORDER BY rank
   *     `AS refId` renames the column, so the rows already have the shape of SearchHit.
   */
  async search(text: string): Promise<SearchHit[]> {
    const query = toFtsQuery(text);
    if (query === '') return [];
    return await this.ctx.db.select<SearchHit>(
      'SELECT kind, ref_id AS refId, title FROM search_index WHERE search_index MATCH $1 ORDER BY rank',
      [query],
    );
  }

  /**
   * Empty the index and fill it again from events and tasks. Needed after importing a backup.
   * Three statements inside one this.ctx.db.transaction, using tx:
   *   DELETE FROM search_index
   *   INSERT INTO search_index (title, description, location, kind, ref_id)
   *     SELECT title, description, location, 'event', id FROM events WHERE deleted_at IS NULL
   *   the same for tasks (notes as the description, '' as the location)
   */
  async rebuild(): Promise<void> {
    await this.ctx.db.transaction(async (tx) => {
      await tx.execute(`DELETE FROM search_index`);
      await tx.execute(
        `INSERT INTO search_index (title, description, location, kind, ref_id)
         SELECT title, description, location, 'event', id FROM events WHERE deleted_at IS NULL`,
      );
      await tx.execute(
        `INSERT INTO search_index (title, description, location, kind, ref_id)
         SELECT title, notes AS description, '' AS location, 'task', id FROM tasks WHERE deleted_at IS NULL`,
      );
    });
  }
}
