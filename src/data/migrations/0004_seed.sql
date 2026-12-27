-- STEP 3 - 0004_seed: the rows every new database starts with.
--
-- One INSERT can add several rows:
--   INSERT INTO settings (key, value, updated_at) VALUES
--     ('week_start', '1', '2027-01-01T00:00:00.000Z'),
--     ('score_target', '85', '2027-01-01T00:00:00.000Z');
--
-- RULE: use exactly that fixed timestamp everywhere, never datetime('now') or CURRENT_TIMESTAMP.
-- Your PC and your phone each run this file, and merging expects their seeded rows to be identical.
--
-- Test: pnpm vitest run tests/integration/sprint2/03-seed.test.ts

-- 1. settings (DATA_MODEL §3.1). Values are always text, even numbers.
--    week_start 1, score_target 85, max_goals 3, plan_grace end_of_day_1, count_adhoc_in_score 0,
--    reminder_horizon_days 14, time_format 24h, metrics_checkin_prompt off.
--    Leave out device_id and default_calendar_id: each device creates those itself on first run (Sprint 5).
INSERT INTO settings (key, value, updated_at) VALUES
  ('week_start', '1', '2027-01-01T00:00:00.000Z'),
  ('score_target', '85', '2027-01-01T00:00:00.000Z'),
  ('max_goals', '3', '2027-01-01T00:00:00.000Z'),
  ('plan_grace', 'end_of_day_1', '2027-01-01T00:00:00.000Z'),
  ('count_adhoc_in_score', '0', '2027-01-01T00:00:00.000Z'),
  ('reminder_horizon_days', '14', '2027-01-01T00:00:00.000Z'),
  ('time_format', '24h', '2027-01-01T00:00:00.000Z'),
  ('metrics_checkin_prompt', 'off', '2027-01-01T00:00:00.000Z');

-- 2. block_types (DATA_MODEL §3.14). Three rows; id and key are the same word.
--    Labels, descriptions, minutes, per and days: copy them from the table in §3.14. NULL there is NULL here.
--    "week (1)" in the docs is stored as just 'week'.
--    Colors: strategic #2e7d32, buffer #f9a825, breakout #1565c0. enabled is 1.
--    Standard columns: rev 1, created_at and updated_at as above, device_id 'seed'. Leave out deleted_at.
INSERT INTO block_types (id, key, label, description, color, default_minutes, min_minutes, max_minutes, per, days, enabled, rev, created_at, updated_at, device_id) VALUES
  ('strategic', 'strategic', 'Strategic Block', 'Uninterrupted high-leverage goal work', '#2e7d32', 180, 180, NULL, 'week', 'any', 1, 1, '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 'seed'),
  ('buffer', 'buffer', 'Buffer Block', 'Low-value and reactive tasks', '#f9a825', 30, 30, 60, 'day', 'workdays', 1, 1, '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 'seed'),
  ('breakout', 'breakout', 'Breakout Block', 'Work-free time', '#1565c0', 180, NULL, 180, 'week', 'any', 1, 1, '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', 'seed');
-- 3. No metrics. The table must start empty (TC-MT-29).
