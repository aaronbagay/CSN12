/**
 * expand(master, overrides, range) -> EventInstance[]
 *
 * Holds the expansion algorithm:
 *  1. non-recurring: single instance if it intersects range
 *  2. recurring: candidate starts from RecurrenceEngine
 *  3. apply overrides by originalStart (cancelled -> drop; patched -> merge fields, isException = true)
 *  4. keep instanceStart < range.to && instanceEnd > range.from
 *  5. sort by start, then end desc, then title
 *  Also: color resolution (event color overrides calendar color).
 *
 * Spec: CALENDAR_ENGINE §4.2, §4.3 (the SQL side lives in eventRepository), §13 (memoize per range+revision)
 * Tests: TC-REC-10, 11; TC-SCP-01..03 (instances after overrides)
 */
