/**
 * Notifier interface + ScheduledReminder type, and the factory that picks the platform implementation.
 *
 *  interface Notifier { canScheduleExact(); openExactAlarmSettings(); scheduleBatch(items); cancel(keys); cancelAll() }
 *  interface ScheduledReminder { key; fireAt: LocalDateTime; title; body; ref }
 *
 * Spec: TDD §2 (names this file), §6
 */
