/**
 * ICS import (parse only; persistence is CalendarService.importIcs).
 *
 * Holds: parse VEVENT/VTODO; TZID or Z times converted to device-local wall-clock at import
 * (documented limitation); unsupported RRULE parts reject that one event with a per-event report;
 * UID kept for duplicate detection.
 *
 * Spec: CALENDAR_ENGINE §10; SRS FR-CAL-12
 * Tests: TC-CAL-07, 08, 09 (unit); TC-CAL-10 (integration, duplicates)
 */
