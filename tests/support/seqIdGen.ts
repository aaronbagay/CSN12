/** Deterministic IdGen (sequential, UUIDv7-shaped) so tests are reproducible. TEST_PLAN §2. */

import type { IdGen } from '../../src/domain/time/ids';

/**
 * Produces 00000000-0000-7000-8000-000000000001, ...0002, ... in order.
 * Like real UUIDv7s they sort in creation order. Pass a different `prefix` (8 hex chars) per
 * simulated device so ids from two devices never collide.
 */
export class SeqIdGen implements IdGen {
  private n = 0;
  private readonly prefix: string;

  constructor(prefix = '00000000') {
    this.prefix = prefix;
  }

  next(): string {
    this.n += 1;
    return `${this.prefix}-0000-7000-8000-${this.n.toString(16).padStart(12, '0')}`;
  }
}
