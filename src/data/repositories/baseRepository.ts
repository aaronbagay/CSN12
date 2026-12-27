/**
 * STEP 4 - BaseRepository: the one place that writes to the database.
 *
 * A repository is the only code that knows SQL for a table. The rest of the app calls methods like
 * goals.getById(id). What all repositories share lives here once, and each one `extends` this class.
 *
 * Why "one place": every write must raise `rev` and stamp `updated_at` and `device_id`. Merging two
 * devices depends on it, and one forgotten stamp means lost data. So nothing else runs INSERT or UPDATE
 * on an STD table. Merge import (Sprint 11) is the only exception.
 *
 * TWO NAMING STYLES. SQL columns are snake_case (week_no) and TypeScript fields are camelCase (weekNo).
 * Each repository has a `columns` map between them, and rowToEntity / entityToColumns do the translating.
 *
 * Read visionRepository.ts next to this file. It is a finished repository built on these methods.
 *
 * Spec: TDD §2; ARCHITECTURE §8, AD-11; DATA_MODEL §1, §5 rule 5
 * Test: pnpm vitest run tests/integration/sprint2/04-baseRepository.test.ts
 */

import type { Clock } from '../../domain/time/clock';
import type { DeviceInfo, IdGen } from '../../domain/time/ids';
import type { Db } from '../db';

// You will also need:  import { AppError } from '../../domain/errors';
import { todo } from '../todo';
import { AppError, ErrorCode } from '../../domain/errors';

// ---- Types (finished) ------------------------------------------------------------------------------

/** What every repository needs. Inside db.transaction, pass the transaction: { ...ctx, db: tx }. */
export interface RepoContext {
  db: Db;
  clock: Clock;
  ids: IdGen;
  device: DeviceInfo;
}

/** The standard fields every entity has (DATA_MODEL §1, "STD"). */
export interface StdFields {
  id: string;
  rev: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deviceId: string;
}

/** An entity's own fields, without the standard ones. `Omit<X, K>` is "type X without the keys K". */
export type OwnFields<T extends StdFields> = Omit<T, keyof StdFields>;

/** What you pass to insert(): its own fields, plus an id only if you want to choose it. */
export type NewEntity<T extends StdFields> = OwnFields<T> & { id?: string };

/** What you pass to update(): any of its own fields. `Partial<X>` makes every field optional. */
export type Patch<T extends StdFields> = Partial<OwnFields<T>>;

/** field name -> column name, for every own field. Leave one out and TypeScript reports it. */
export type ColumnMap<T extends StdFields> = { readonly [K in keyof OwnFields<T>]-?: string };

/** A raw database row: column names and values. */
export type Row = Record<string, unknown>;

const STD_COLUMNS: Record<keyof StdFields, string> = {
  id: 'id',
  rev: 'rev',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  deletedAt: 'deleted_at',
  deviceId: 'device_id',
};

// ---- Errors ----------------------------------------------------------------------------------------

/**
 * Turn a raw database error into an AppError when we recognise it. Otherwise give it back unchanged.
 *
 *   message contains 'CYCLE_OVERLAP', 'CYCLE_CLOSED', 'PLAN_LOCKED' or 'WEEK_FINALIZED'
 *                                              -> new AppError(that code)     (raised by your triggers)
 *   message contains 'UNIQUE constraint failed' -> new AppError('DUPLICATE')
 *   anything else                              -> the same error
 *
 * Steps:
 *  1. const message = String(error)     (works for an Error object and for plain text, which Tauri uses)
 *  2. Loop over an array of the four codes and return on the first one the message .includes().
 *     Give the array the type ErrorCode[] (from errors.ts), so new AppError(code) accepts its items.
 *  3. Then the UNIQUE check, then return error.
 *
 * It RETURNS the error. The caller throws it: `throw translateDbError(error)`.
 * `unknown` means "could be anything": TypeScript makes you check or convert it before using it.
 */
export function translateDbError(error: unknown): unknown {
  const message = String(error);
  const codes: ErrorCode[] = ['CYCLE_OVERLAP', 'CYCLE_CLOSED', 'PLAN_LOCKED', 'WEEK_FINALIZED'];
  for (const code of codes) {
    if (message.includes(code)) return new AppError(code);
  }
  if (message.includes('UNIQUE constraint failed')) return new AppError('DUPLICATE');
  return error;
}

// ---- The class -------------------------------------------------------------------------------------

/**
 * `T` stands for the entity a repository handles. VisionRepository says `extends BaseRepository<Vision>`,
 * so there T is Vision and getById returns a Vision.
 *
 * abstract  = "each subclass must fill this in"
 * protected = usable in this class and its subclasses, but not from outside
 */
export abstract class BaseRepository<T extends StdFields> {
  /** The SQL table, e.g. 'visions'. */
  protected abstract readonly table: string;
  /** Own fields -> columns, e.g. { weekNo: 'week_no' }. */
  protected abstract readonly columns: ColumnMap<T>;
  /** Fields that are true/false here but 0/1 in SQLite. */
  protected readonly booleanFields: readonly (keyof OwnFields<T>)[] = [];
  /** Fields that are lists or objects here but JSON text in SQLite. */
  protected readonly jsonFields: readonly (keyof OwnFields<T>)[] = [];

  /** `protected readonly ctx` here also creates this.ctx, so you can use this.ctx.db and so on. */
  constructor(protected readonly ctx: RepoContext) {}

  /** Finished helper: own fields and standard fields in one map of field name -> column name. */
  protected allColumns(): Record<string, string> {
    return { ...STD_COLUMNS, ...(this.columns as Record<string, string>) };
  }

  /**
   * Database row -> entity.
   * Example: { id: 'v1', scope: 'one_year', deleted_at: null, ... } -> { id: 'v1', scope: 'one_year', deletedAt: null, ... }
   *
   * Steps:
   *  1. Start with an empty object: const entity: Row = {}
   *  2. For each [field, column] in Object.entries(this.allColumns()), read row[column] and store it
   *     under entity[field], converting:
   *       - field is in this.booleanFields: 1 -> true, 0 -> false     (value === 1)
   *       - field is in this.jsonFields and the value isn't null: JSON.parse(String(value))
   *       - otherwise: as is
   *  3. return entity as unknown as T
   *     That tells TypeScript "trust me, this is a T", which it can't work out from a loop.
   *
   * TypeScript note: `field` is a string here, so write
   *   (this.booleanFields as readonly string[]).includes(field)
   */
  protected rowToEntity(row: Row): T {
    const entity: Row = {};
    for (const [field, column] of Object.entries(this.allColumns())) {
      let value = row[column];
      if ((this.booleanFields as readonly string[]).includes(field)) {
        value = value === 1;
      } else if ((this.jsonFields as readonly string[]).includes(field) && value !== null) {
        value = JSON.parse(String(value));
      }
      entity[field] = value;
    }
    return entity as unknown as T;
  }

  /**
   * The opposite: fields -> columns, for the fields that were given.
   * Example: { weekNo: 3, visible: true } -> { week_no: 3, visible: 1 }
   *
   * Steps, for each [field, value] in Object.entries(fields):
   *  1. Skip it when value is undefined ("not given"). Do NOT skip null, which means "make it empty".
   *  2. Look up the column in this.columns (cast it like allColumns() does). If there is none, throw
   *     new Error(...) naming the field, so a typo can't be lost silently.
   *  3. Convert: boolean fields true/false -> 1/0; JSON fields that aren't null -> JSON.stringify(value).
   */
  protected entityToColumns(fields: object): Row {
    const columns: Row = {};
    for (const [field, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      const column = this.allColumns()[field];
      if (!column) throw new Error(`Unknown field ${field} in entityToColumns`);
      if ((this.booleanFields as readonly string[]).includes(field)) {
        columns[column] = value ? 1 : 0;
      } else if ((this.jsonFields as readonly string[]).includes(field) && value !== null) {
        columns[column] = JSON.stringify(value);
      } else {
        columns[column] = value;
      }
    }
    return columns;
  }

  // ---- Reading ----

  /**
   * All non-deleted rows that match. Every list method in the other repositories calls this one.
   *
   * Example: this.selectLive('goal_id = $1', [goalId], 'position') runs
   *   SELECT * FROM lag_indicators WHERE deleted_at IS NULL AND (goal_id = $1) ORDER BY position
   *
   * Steps:
   *  1. Build the SQL with a template string: `SELECT * FROM ${this.table} WHERE ...`
   *     Keep the ( ) around `where`. Without them, an OR inside it would let deleted rows through.
   *  2. Run this.ctx.db.select<Row>(sql, params).
   *  3. Turn each row into an entity: rows.map((row) => this.rowToEntity(row))
   *
   * SAFETY: only table names, column names and conditions written in our own code go into the SQL text.
   * Values (ids, titles, dates) always go in `params` as $1, $2, ... so odd text can't break the query.
   *
   * `where = '1 = 1'` is a default value: a condition that is always true, for "give me all of them".
   */
 protected async selectLive(where = '1 = 1', params: unknown[] = [], orderBy = 'id'): Promise<T[]> {
  const rows = await this.ctx.db.select<Row>(
    `SELECT * FROM ${this.table} WHERE deleted_at IS NULL AND (${where}) ORDER BY ${orderBy}`,
    params,
  );
  return rows.map((row) => this.rowToEntity(row));
}

  /** The row with this id even if it was deleted, or null. Merging needs this. Don't use selectLive here. */
  async getByIdIncludingDeleted(id: string): Promise<T | null> {
    const rows = await this.ctx.db.select<Row>(`SELECT * FROM ${this.table} WHERE id = $1`, [id]);
    return rows.length === 0 ? null : this.rowToEntity(rows[0]);
  }

  /** The row with this id, or null when there is none or it was deleted. One line, using selectLive. */
  async getById(id: string): Promise<T | null> {
    const rows = await this.selectLive('id = $1', [id]);
    return rows.length === 0 ? null : rows[0];
  }

  /** Like getById, but throws new AppError('NOT_FOUND', { table, id }) instead of returning null. */
  async requireById(id: string): Promise<T> {
    const entity = await this.getById(id);
    if (!entity) throw new AppError('NOT_FOUND', { table: this.table, id });
    return entity;
  }

  // ---- Writing ----

  /**
   * THE choke point: every insert and update in the app ends up here. The most important function of
   * the sprint, so take your time. `values` uses column names.
   *
   * Steps:
   *  1. const now = this.ctx.clock.now().toISOString()       (UTC, ends in Z. Never new Date().)
   *  2. For 'insert', build one object with all columns, stamps last so nobody can override them:
   *       { ...values, id, rev: 1, created_at: now, updated_at: now, device_id: this.ctx.device.deviceId }
   *     Object.keys(row) gives the column names and Object.values(row) the parameters, in the same order.
   *     Join them into: INSERT INTO visions (scope, body, id, ...) VALUES ($1, $2, $3, ...)
   *     Placeholders: keys.map((_, i) => `$${i + 1}`).join(', ')        (_ = "I don't use this one")
   *  3. For 'update', the object is { ...values, updated_at: now, device_id: ... }.
   *     Join it into: UPDATE visions SET scope = $1, updated_at = $2, device_id = $3, rev = rev + 1 WHERE id = $4
   *     `rev = rev + 1` is written in the SQL, not sent as a value, so the database does the counting.
   *     The id is one extra parameter at the end: $${keys.length + 1}
   *  4. Run it with this.ctx.db.execute inside try/catch; in catch: throw translateDbError(error)
   *
   * Don't write to change_log. The triggers do that (step 7).
   */
  protected async write(op: 'insert' | 'update', id: string, values: Row): Promise<void> {
    const now = this.ctx.clock.now().toISOString();
    let sql: string;
    let params: unknown[];
    if (op === 'insert') {
      const row = { ...values, id, rev: 1, created_at: now, updated_at: now, device_id: this.ctx.device.deviceId };
      const keys = Object.keys(row);
      sql = `INSERT INTO ${this.table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`;
      params = Object.values(row);
    } else {
      const row = { ...values, updated_at: now, device_id: this.ctx.device.deviceId };
      const keys = Object.keys(row);
      sql = `UPDATE ${this.table} SET ${keys.map((key, i) => `${key} = $${i + 1}`).join(', ')}, rev = rev + 1 WHERE id = $${keys.length + 1}`;
      params = [...Object.values(row), id];
    }
    try {
      await this.ctx.db.execute(sql, params);
    } catch (error) {
      throw translateDbError(error);
    }
  }

  /**
   * Add a new row and return it as stored.
   *
   * Steps:
   *  1. Split the id from the rest: const { id = this.ctx.ids.next(), ...fields } = data;
   *     (Takes `id` out of data, uses a new id if it's missing, and puts what remains in `fields`.)
   *  2. await this.write('insert', id, this.entityToColumns(fields))
   *  3. Return this.requireById(id), so the caller also gets rev, createdAt and column defaults.
   */
  async insert(data: NewEntity<T>): Promise<T> {
    const { id = this.ctx.ids.next(), ...fields } = data;
    await this.write('insert', id, this.entityToColumns(fields));
    return this.requireById(id);
  }

  /**
   * Change some fields and return the updated row. Fields missing from `patch` keep their value.
   * First call requireById(id), so a missing or deleted row gives NOT_FOUND. Then write, then read it back.
   */
  async update(id: string, patch: Patch<T>): Promise<T> {
    await this.requireById(id);
    await this.write('update', id, this.entityToColumns(patch));
    return this.requireById(id);
  }

  /**
   * Mark a row as deleted. The row stays, with deleted_at set to the current time (same format as in
   * write). That mark is called a tombstone, and it tells your other devices to delete the row too.
   * Missing or already deleted: NOT_FOUND. This is an update, so go through write().
   */
  async softDelete(id: string): Promise<void> {
    await this.requireById(id);
    await this.write('update', id, { deleted_at: this.ctx.clock.now().toISOString() });
  }

  /**
   * Really remove rows whose deleted_at is at or before `cutoff` (e.g. '2027-01-01T00:00:00.000Z'),
   * and return how many. This is the only real DELETE in the app.
   *
   * `deleted_at <= $1` is enough: comparing NULL is never true, so live rows are safe. These timestamps
   * all have the same format, so comparing them as text also puts them in time order.
   * execute() returns { rowsAffected }.
   */
  async purgeTombstones(cutoff: string): Promise<number> {
    const { rowsAffected } = await this.ctx.db.execute(`DELETE FROM ${this.table} WHERE deleted_at <= $1`, [cutoff]);
    return rowsAffected;
  }
}
