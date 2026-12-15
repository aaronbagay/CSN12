/**
 * Calendar engine core types.
 *
 * Holds: EventMaster, EventOverride, EventInstance (instanceKey = `${eventId}@${originalStart}`),
 *        Range ([from, to) half-open), block type keys.
 *
 * Spec: CALENDAR_ENGINE §3; DATA_MODEL §3.11, §3.12
 */

import type { LocalDateTime } from '../time/localDateTime';

export type BlockTypeKey = 'strategic' | 'buffer' | 'breakout';

export interface EventMaster {
  id: string;
  calendarId: string;
  title: string;
  description?: string;
  location?: string;
  allDay: boolean;
  start: LocalDateTime;
  end: LocalDateTime;
  color?: string;
  blockType?: BlockTypeKey;
  rrule?: string;
  seriesUntil?: LocalDateTime;
}

export interface EventOverride {
  eventId: string;
  originalStart: LocalDateTime;
  cancelled: boolean;
  patch?: Partial<Pick<EventMaster, 'title' | 'description' | 'location' | 'color' | 'start' | 'end'>>;
}

export interface EventInstance {
  eventId: string;
  /** `${eventId}@${originalStart}` */
  instanceKey: string;
  title: string;
  allDay: boolean;
  start: LocalDateTime;
  end: LocalDateTime;
  calendarId: string;
  color: string;
  blockType?: BlockTypeKey;
  isRecurring: boolean;
  isException: boolean;
}

/** Half-open range [from, to). */
export interface Range {
  from: LocalDateTime;
  to: LocalDateTime;
}
