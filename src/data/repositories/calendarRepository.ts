/**
 * STEP 5c - calendars.
 *
 * defaultReminders is a number[] here and JSON text in the database; jsonFields handles that.
 *
 * Spec: DATA_MODEL §3.10; TC-CAL-04, TC-NT-03
 * Test: pnpm vitest run tests/integration/sprint2/05-simpleRepositories.test.ts
 */

import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';


export interface CalendarRecord extends StdFields {
  name: string;
  color: string;
  visible: boolean;
  isDefault: boolean;
  defaultReminders: number[];
}

export class CalendarRepository extends BaseRepository<CalendarRecord> {
  protected readonly table = 'calendars';
  protected readonly columns: ColumnMap<CalendarRecord> = {
    name: 'name',
    color: 'color',
    visible: 'visible',
    isDefault: 'is_default',
    defaultReminders: 'default_reminders',
  };
  protected readonly booleanFields = ['visible', 'isDefault'] as const;
  protected readonly jsonFields = ['defaultReminders'] as const;

  /**
   * All calendars, ordered by name.
   */
  async list(): Promise<CalendarRecord[]> {
    const rows = await this.selectLive(undefined, undefined, 'name');
    return rows;
  }

  /**
   * The calendar with is_default = 1, or null.
   */
  async getDefault(): Promise<CalendarRecord | null> {
    const rows = await this.selectLive('is_default = 1');
    return rows.length === 0 ? null : rows[0];
  }
}
