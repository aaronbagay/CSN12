-- STEP 8a - 0003_search: the full-text search index.
--
-- FTS5 is SQLite's search engine. A "virtual table" looks like a table but is stored as a word index, so
-- finding every row containing "review" is fast. It doesn't follow events and tasks by itself, so
-- triggers keep it up to date.
--
-- Metrics are deliberately NOT indexed (DATA_MODEL §3.20).
--
-- Spec: DATA_MODEL §3.11; CALENDAR_ENGINE §11
-- Test: pnpm vitest run tests/integration/sprint2/08-search.test.ts

-- Written for you, because the syntax is unusual. UNINDEXED means stored, but not searched.
-- kind is 'event' or 'task'. ref_id is that row's id.
CREATE VIRTUAL TABLE search_index USING fts5(title, description, location, kind UNINDEXED, ref_id UNINDEXED);

-- Events: three triggers.
--   events_search_insert (AFTER INSERT), only WHEN NEW.deleted_at IS NULL:
--     insert title, description, location, 'event' and the id into search_index
--   events_search_update (AFTER UPDATE), two statements:
--     1. DELETE the old index row, matching both kind = 'event' and ref_id = OLD.id
--     2. add it again, only if the event isn't deleted. An IF inside a trigger is written as
--          INSERT INTO search_index (...) SELECT NEW.title, ... WHERE NEW.deleted_at IS NULL;
--   events_search_delete (AFTER DELETE): delete the index row
-- TODO: events_search_insert, events_search_update, events_search_delete

-- Tasks: the same three. A task's notes go in the description column. It has no location, so use ''.
-- TODO: tasks_search_insert, tasks_search_update, tasks_search_delete
