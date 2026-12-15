/**
 * Db interface: the only thing services and repositories know about storage.
 *
 * Holds:
 *  interface Db {
 *    execute(sql, params?): Promise<{ rowsAffected }>
 *    select<T>(sql, params?): Promise<T[]>
 *    transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>
 *  }
 *
 * Implementations: tauriDb.ts (runtime), tests/support/nodeDb.ts (tests, real SQLite).
 * Spec: TDD §2; ARCHITECTURE AD-02, §3
 */

export interface Db {
  execute(sql: string, params?: unknown[]): Promise<{ rowsAffected: number }>;
  select<T>(sql: string, params?: unknown[]): Promise<T[]>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

