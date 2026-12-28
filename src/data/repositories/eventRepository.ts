/**
 * STEP 6c - events, and the changed or cancelled occurrences of repeating events (overrides).
 *
 * A repeating event is stored ONCE, with a rule in `rrule`. Sprint 3 works out its actual dates.
 * Note the two names that differ: start and end are stored as start_local and end_local.
 * Looking events up by their ICS UID is left for Sprint 4, because the data model has no UID column yet.
 *
 * Spec: DATA_MODEL §3.11, §3.12; CALENDAR_ENGINE §4.3
 * Test: pnpm vitest run tests/integration/sprint2/06-coreRepositories.test.ts
 */

import type { BlockTypeKey } from '../../domain/calendar/types';
import type { LocalDateTime } from '../../domain/time/localDateTime';
import { BaseRepository, type ColumnMap, type StdFields } from './baseRepository';


export interface EventRecord extends StdFields {
  calendarId: string;
  title: string;
  description: string;
  location: string;
  allDay: boolean;
  start: LocalDateTime;
  end: LocalDateTime;
  color: string | null;
  blockType: BlockTypeKey | null;
  rrule: string | null;
  seriesUntil: LocalDateTime | null;
  seriesParentId: string | null;
  cycleId: string | null;
}

export class EventRepository extends BaseRepository<EventRecord> {
  protected readonly table = 'events';
  protected readonly columns: ColumnMap<EventRecord> = {
    calendarId: 'calendar_id',
    title: 'title',
    description: 'description',
    location: 'location',
    allDay: 'all_day',
    start: 'start_local',
    end: 'end_local',
    color: 'color',
    blockType: 'block_type',
    rrule: 'rrule',
    seriesUntil: 'series_until',
    seriesParentId: 'series_parent_id',
    cycleId: 'cycle_id',
  };
  protected readonly booleanFields = ['allDay'] as const;

  /**
   * Non-repeating events (rrule IS NULL) that touch the range, ordered by start_local.
   * An event touches it when it starts before `to` AND ends after `from`. Use < and >, not <= and >=: an event
   * that ends at exactly 09:00 doesn't touch a range that starts at 09:00.
   */
  async listSingleInRange(from: LocalDateTime, to: LocalDateTime): Promise<EventRecord[]> {
    return await this.selectLive(`rrule IS NULL AND start_local < $2 AND end_local > $1`, [from, to], 'start_local');
  }

  /**
   * Repeating events that MIGHT have an occurrence in the range, ordered by start_local:
   * rrule IS NOT NULL, the first occurrence starts before `to`, and the series isn't over before `from`:
   *   (series_until IS NULL OR series_until >= $1)        NULL means it never ends
   */
  async listSeriesInRange(from: LocalDateTime, to: LocalDateTime): Promise<EventRecord[]> {
    return await this.selectLive(`rrule IS NOT NULL AND start_local < $2 AND (series_until IS NULL OR series_until >= $1)`, [from, to], 'start_local');
  }
}

export interface EventOverrideRecord extends StdFields {
  eventId: string;
  originalStart: LocalDateTime;
  cancelled: boolean;
  title: string | null;
  description: string | null;
  location: string | null;
  color: string | null;
  start: LocalDateTime | null;
  end: LocalDateTime | null;
}

export class EventOverrideRepository extends BaseRepository<EventOverrideRecord> {
  protected readonly table = 'event_overrides';
  protected readonly columns: ColumnMap<EventOverrideRecord> = {
    eventId: 'event_id',
    originalStart: 'original_start',
    cancelled: 'cancelled',
    title: 'title',
    description: 'description',
    location: 'location',
    color: 'color',
    start: 'start_local',
    end: 'end_local',
  };
  protected readonly booleanFields = ['cancelled'] as const;

  /**
   * The overrides of several series at once, ordered by original_start.
   * Steps:
   *  1. If eventIds is empty, return []. (`IN ()` with nothing inside is a mistake waiting to happen.)
   *  2. Make one placeholder per id, '$1, $2, $3', the way you did in BaseRepository.write.
   *  3. selectLive(`event_id IN (${placeholders})`, eventIds, ...)
   */
  async listByEvents(eventIds: string[]): Promise<EventOverrideRecord[]> {
    return await this.selectLive(`event_id IN (${eventIds.map((_, i) => '$' + (i + 1)).join(', ')})`, eventIds, 'original_start');
  }

  /**
   * The override for one occurrence of a series, or null. Match event_id and original_start.
   */
  async getForInstance(eventId: string, originalStart: LocalDateTime): Promise<EventOverrideRecord | null> {
    return await this.selectLive('event_id = $1 AND original_start = $2', [eventId, originalStart], 'original_start').then(rows => rows[0] || null);
  }
}
