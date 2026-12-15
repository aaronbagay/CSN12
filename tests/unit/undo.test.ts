/**
 * Cases: TC-CAL-11
 * Target: src/domain/calendar/undo.ts
 * Inject Clock and IdGen; never read the real time (TEST_PLAN §2). Standard fixture: tests/support/fixtures.ts.
 *
 * Contract this file expects (undo.ts):
 *   type InverseOp =
 *     | { kind: 'deleteEvent'; eventId }                        // undoes a create
 *     | { kind: 'restoreEvent'; event: EventMaster }            // undoes an edit, move or delete
 *     | { kind: 'deleteOverride'; eventId; originalStart }
 *     | { kind: 'restoreOverride'; override: EventOverride }
 *   interface UndoEntry { label: string; ops: InverseOp[] }      // one user action = one entry
 *   class UndoStack { constructor(limit = 20); push(entry); pop(): UndoEntry | undefined; readonly size; clear() }
 *
 * Executing the ops is CalendarService's job; here a tiny in-memory "store" stands in for it.
 */

import { describe, expect, it } from 'vitest';
import { UndoStack, type InverseOp, type UndoEntry } from '../../src/domain/calendar/undo';
import type { EventMaster } from '../../src/domain/calendar/types';
import { master } from '../support/fixtures';

/** Minimal stand-in for CalendarService: applies inverse ops to a map of events. */
function apply(store: Map<string, EventMaster>, ops: InverseOp[]) {
  for (const op of ops) {
    if (op.kind === 'deleteEvent') store.delete(op.eventId);
    if (op.kind === 'restoreEvent') store.set(op.event.id, op.event);
  }
}

const entry = (label: string, ops: InverseOp[] = []): UndoEntry => ({ label, ops });

describe('TC-CAL-11 create, move, delete, then undo three times', () => {
  it('restores the original state', () => {
    const store = new Map<string, EventMaster>();
    const undo = new UndoStack();
    const before = new Map(store);

    // create
    const e = master({ id: 'e1', title: 'Plan', start: '2027-01-04T09:00', end: '2027-01-04T10:00' });
    store.set(e.id, e);
    undo.push(entry('create', [{ kind: 'deleteEvent', eventId: e.id }]));

    // move
    const moved = { ...e, start: '2027-01-06T14:00', end: '2027-01-06T15:00' };
    undo.push(entry('move', [{ kind: 'restoreEvent', event: store.get(e.id)! }]));
    store.set(e.id, moved);

    // delete
    undo.push(entry('delete', [{ kind: 'restoreEvent', event: store.get(e.id)! }]));
    store.delete(e.id);

    apply(store, undo.pop()!.ops); // undo delete
    expect(store.get('e1')).toEqual(moved);
    apply(store, undo.pop()!.ops); // undo move
    expect(store.get('e1')).toEqual(e);
    apply(store, undo.pop()!.ops); // undo create
    expect(store).toEqual(before);
    expect(undo.pop()).toBeUndefined();
  });

  it('a series split ("this and following") undoes as one unit', () => {
    const undo = new UndoStack();
    const oldMaster = master({ id: 'S', start: '2027-01-04T09:00', end: '2027-01-04T10:00', rrule: 'FREQ=DAILY;COUNT=5' });
    undo.push(
      entry('edit this and following', [
        { kind: 'deleteEvent', eventId: 'S2' }, // the new series
        { kind: 'restoreEvent', event: oldMaster }, // the old series before UNTIL was set
      ]),
    );
    expect(undo.size).toBe(1);
    expect(undo.pop()!.ops).toHaveLength(2);
    expect(undo.size).toBe(0);
  });
});

describe('bounded stack', () => {
  it('keeps the newest 20 entries by default', () => {
    const undo = new UndoStack();
    for (let i = 1; i <= 25; i++) undo.push(entry(`op ${i}`));
    expect(undo.size).toBe(20);
    expect(undo.pop()!.label).toBe('op 25');
    let last: UndoEntry | undefined;
    for (let e = undo.pop(); e; e = undo.pop()) last = e;
    expect(last!.label).toBe('op 6'); // 1-5 fell off the bottom
  });

  it('takes a custom limit and can be cleared', () => {
    const undo = new UndoStack(2);
    undo.push(entry('a'));
    undo.push(entry('b'));
    undo.push(entry('c'));
    expect(undo.size).toBe(2);
    undo.clear();
    expect(undo.size).toBe(0);
    expect(undo.pop()).toBeUndefined();
  });
});
