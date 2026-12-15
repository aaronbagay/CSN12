/**
 * Google-style recurrence presets <-> RRULE.
 *
 * Holds: Daily, Every weekday (FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR), Weekly on {day},
 *        Monthly on day {n}, Monthly on the {nth} {weekday}, Annually on {date}, Custom.
 *
 * Spec: CALENDAR_ENGINE §4.1 (last paragraph); SRS FR-CAL-04
 * Tests: TC-REC-15
 */
