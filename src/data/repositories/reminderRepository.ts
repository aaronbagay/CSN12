/**
 * STEP 5g - reminders on events and tasks.
 *
 * Spec: DATA_MODEL §3.13; TC-NT-02, 03
 * Test: pnpm vitest run tests/integration/sprint2/05-simpleRepositories.test.ts
 */

import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';
import { todo } from '../todo';

export type ReminderOwner = 'event' | 'task';

export interface ReminderRecord extends StdFields {
  ownerType: ReminderOwner;
  ownerId: string;
  offsetMinutes: number;
  method: 'notification';
}

export class ReminderRepository extends BaseRepository<ReminderRecord> {
  protected readonly table = 'reminders';
  protected readonly columns: ColumnMap<ReminderRecord> = {
    ownerType: 'owner_type',
    ownerId: 'owner_id',
    offsetMinutes: 'offset_minutes',
    method: 'method',
  };

  /**
   * One event's or task's reminders, ordered by offset_minutes. Two conditions joined with AND.
   */
  async listByOwner(ownerType: ReminderOwner, ownerId: string): Promise<ReminderRecord[]> {
    return todo('ReminderRepository.listByOwner', ownerType, ownerId);
  }

  /**
   * Soft-delete all of an owner's reminders (used when the event itself is deleted).
   * Get the list, then loop with for...of and await this.softDelete(reminder.id) for each. Don't write one big
   * UPDATE: it would skip write(), and the rows would miss their stamps.
   */
  async deleteByOwner(ownerType: ReminderOwner, ownerId: string): Promise<void> {
    return todo('ReminderRepository.deleteByOwner', ownerType, ownerId);
  }
}
