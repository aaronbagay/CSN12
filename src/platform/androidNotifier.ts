/**
 * Android Notifier: bridge to the Kotlin reminder plugin (scheduleBatch, cancel, canScheduleExactAlarms,
 * openExactAlarmSettings). Exact via SCHEDULE_EXACT_ALARM, inexact fallback + persistent banner state.
 * POST_NOTIFICATIONS permission check.
 *
 * The Kotlin side (AlarmReceiver, BootReceiver, persisted payloads) lives in src-tauri/gen/android.
 * Spec: TDD §6.2; ARCHITECTURE §7, AD-10, AD-16; SRS FR-NT-02, 03
 * Tests: TC-NT-05..08, 12 (Razr+, API 31 emulator)
 */
