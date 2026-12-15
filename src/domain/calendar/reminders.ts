/**
 * upcomingReminders(range, now): expand instances and tasks into fire times.
 *
 * Holds: offset math (minutes before start/due), reference time for all-day events and date-only
 * tasks (default 09:00), yields (instanceKey / taskId, fireAt, offset). No scheduling here.
 *
 * Spec: CALENDAR_ENGINE §8; DATA_MODEL §3.13
 * Tests: TC-NT-04 (unit); TC-NT-02, 09 via ReminderService
 */
