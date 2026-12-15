/**
 * Supported RRULE subset: parsing and validation.
 *
 * Holds:
 *  - parse an RRULE body (no DTSTART) into parts
 *  - validate against the v1 subset; reject with UNSUPPORTED_RRULE naming the offending part
 *    (BYHOUR/BYMINUTE/BYSECOND, BYWEEKNO, BYYEARDAY, SECONDLY/MINUTELY/HOURLY, RDATE)
 *  - COUNT and UNTIL are mutually exclusive; WKST comes from settings
 *
 * Spec: CALENDAR_ENGINE §4.1
 * Tests: TC-REC-13, TC-CAL-09 (tests/unit/recurrence.test.ts, tests/unit/ics.test.ts)
 */
