import type { Clock } from '../domain/time/clock';
import type { LocalDate, LocalDateTime } from '../domain/time/localDateTime';

const pad = (n: number) => String(n).padStart(2, '0');

export class SystemClock implements Clock {
  /** `source` exists only so tests can supply a fixed Date; the app uses the default. */
  constructor(private readonly source: () => Date = () => new Date()) {}

  now(): Date {
    return this.source();
  }

  nowLocal(): LocalDateTime {
    const d = this.source();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
      `T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  today(): LocalDate {
    return this.nowLocal().slice(0, 10);
  }
}