/**
 * Identity interfaces.
 *
 * Holds:
 *  - interface IdGen { next(): string }  // UUIDv7, generated on device
 *  - interface DeviceInfo { deviceId: string }
 *
 * Spec: TDD §2; DATA_MODEL §1 (primary keys); ARCHITECTURE AD-11, §8 (stable identity)
 * Tests: tests/support/seqIdGen.ts gives deterministic ids
 */

export interface IdGen {
  next(): string;
}

export interface DeviceInfo {
  deviceId: string;
}
