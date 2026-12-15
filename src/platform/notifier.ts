/**
 * Notifier interface + ScheduledReminder type, and the factory that picks the platform implementation.
 *
 *  interface Notifier { canScheduleExact(); openExactAlarmSettings(); scheduleBatch(items); cancel(keys); cancelAll() }
 *  interface ScheduledReminder { key; fireAt: LocalDateTime; title; body; ref }
 *
 * Spec: TDD §2 (names this file), §6
 */

import type { LocalDateTime } from '../domain/time/localDateTime';

export interface ScheduledReminder {
  key: string;
  fireAt: LocalDateTime;
  title: string;
  body: string;
  /** What the reminder points at: an event instanceKey or a task id. */
  ref: string;
}

export interface Notifier {
  canScheduleExact(): Promise<boolean>;
  openExactAlarmSettings(): Promise<void>;
  scheduleBatch(items: ScheduledReminder[]): Promise<void>;
  cancel(keys: string[]): Promise<void>;
  cancelAll(): Promise<void>;
}
