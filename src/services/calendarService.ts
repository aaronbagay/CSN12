/**
 * calendarService
 *
 * Holds: getInstances(range), createEvent, editEvent(scope), deleteEvent(scope), search, importIcs, exportIcs, upcomingReminders, undo execution; tasks + task lists. Validates end > start and rrule subset; computes series_until.
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §3, §5.1; CALENDAR_ENGINE §4.3, §5, §10, §11, §12; FR-CAL-*; TC-SCP-*, TC-CAL-*
 */
