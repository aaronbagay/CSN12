/** In-memory Notifier that records what services schedule and cancel (TC-NT-02, 03, 09, 10). */

import type { Notifier, ScheduledReminder } from '../../src/platform/notifier';

export class FakeNotifier implements Notifier {
  /** What is currently scheduled, by key. */
  readonly scheduled = new Map<string, ScheduledReminder>();
  /** Every scheduleBatch item and every cancelled key since the last resetLog(). */
  scheduleLog: ScheduledReminder[] = [];
  cancelLog: string[] = [];
  exact = true;

  async canScheduleExact() {
    return this.exact;
  }

  async openExactAlarmSettings() {}

  async scheduleBatch(items: ScheduledReminder[]) {
    for (const item of items) {
      this.scheduled.set(item.key, item);
      this.scheduleLog.push(item);
    }
  }

  async cancel(keys: string[]) {
    for (const key of keys) {
      this.scheduled.delete(key);
      this.cancelLog.push(key);
    }
  }

  async cancelAll() {
    this.cancelLog.push(...this.scheduled.keys());
    this.scheduled.clear();
  }

  resetLog() {
    this.scheduleLog = [];
    this.cancelLog = [];
  }

  /** Scheduled reminders sorted by fire time. */
  list(): ScheduledReminder[] {
    return [...this.scheduled.values()].sort((a, b) => a.fireAt.localeCompare(b.fireAt));
  }
}
