/**
 * reminderService
 *
 * Holds: replan() over a rolling horizon (reminder_horizon_days, cap 200, keep soonest), diff against the previously scheduled set (hash in settings), onDataChanged(), onBoot(); morning/week prompts.
 *
 * Orchestrates repositories + domain functions. Every method that changes more than one row runs in
 * db.transaction. Reads time only through Clock.
 * Spec / tests: TDD §6.1; ARCHITECTURE AD-09, §7; FR-NT-01, 04; TC-NT-02, 03, 09, 10, 13
 */
