/** Controllable Clock (set/advance). Required by every test that touches time. TEST_PLAN §2. */

import type { Clock } from '../../src/domain/time/clock';
import type { LocalDate, LocalDateTime } from '../../src/domain/time/localDateTime';

/**
 * A Clock whose "now" only moves when the test says so.
 *
 *   const clock = new FakeClock('2027-01-04T09:00');
 *   clock.advanceDays(1);          // 2027-01-05T09:00
 *   clock.set('2027-01-11T00:00');
 *
 * Internally the wall time is kept as UTC fields (the "UTC carrier"), so the arithmetic here
 * never depends on the time zone the tests run in. This file deliberately does NOT use
 * src/domain/time: test helpers must not depend on the code under test.
 */
export class FakeClock implements Clock {
  private ms: number;

  constructor(start: LocalDateTime) {
    this.ms = FakeClock.parse(start);
  }

  set(local: LocalDateTime): void {
    this.ms = FakeClock.parse(local);
  }

  advanceMinutes(minutes: number): void {
    this.ms += minutes * 60_000;
  }

  advanceDays(days: number): void {
    this.ms += days * 86_400_000;
  }

  nowLocal(): LocalDateTime {
    return new Date(this.ms).toISOString().slice(0, 16);
  }

  today(): LocalDate {
    return this.nowLocal().slice(0, 10);
  }

  /** The instant whose *local* fields equal nowLocal() in the zone the process runs in. */
  now(): Date {
    const d = new Date(this.ms);
    return new Date(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate(),
      d.getUTCHours(),
      d.getUTCMinutes(),
    );
  }

  private static parse(local: string): number {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
    if (!m) throw new Error(`FakeClock expects 'YYYY-MM-DDTHH:mm', got '${local}'`);
    const [, y, mo, d, h, mi] = m.map(Number);
    return Date.UTC(y, mo - 1, d, h, mi);
  }
}
