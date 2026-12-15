/**
 * ICS export.
 *
 * Holds: VCALENDAR with VEVENT (floating DTSTART/DTEND: no TZID, no Z; all-day as VALUE=DATE), RRULE,
 * EXDATE for cancelled overrides, RECURRENCE-ID components for patched overrides, VALARM for reminders,
 * VTODO for tasks, X-CSN12-BLOCK-TYPE for block types.
 *
 * Spec: CALENDAR_ENGINE §10; SRS FR-CAL-12
 * Tests: TC-CAL-07 (round trip)
 */
