/**
 * settingsService
 *
 * Holds: Typed accessors with defaults for every settings key (week_start, score_target, max_goals, plan_grace, count_adhoc_in_score, default_calendar_id, reminder_horizon_days, time_format, workdays, snap, start-at-login, prompt times).
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §8; DATA_MODEL §3.1
 */
