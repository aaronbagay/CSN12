/**
 * Assert that code fails with an AppError carrying a given code.
 *
 *   expectAppError(() => cycleDates('2027-01-05'), 'CYCLE_START_INVALID');
 *   await expectAppErrorAsync(s.plan.deleteTask(id), 'PLAN_LOCKED');
 *
 * Both return the error so a test can look at `details` too.
 */

import { expect } from 'vitest';
import { AppError, type ErrorCode } from '../../src/domain/errors';

function check(err: unknown, code: ErrorCode): AppError {
  expect(err, `expected an AppError with code ${code}`).toBeInstanceOf(AppError);
  expect((err as AppError).code).toBe(code);
  return err as AppError;
}

export function expectAppError(fn: () => unknown, code: ErrorCode): AppError {
  try {
    fn();
  } catch (err) {
    return check(err, code);
  }
  throw new Error(`expected AppError ${code}, but nothing was thrown`);
}

export async function expectAppErrorAsync(promise: Promise<unknown>, code: ErrorCode): Promise<AppError> {
  try {
    await promise;
  } catch (err) {
    return check(err, code);
  }
  throw new Error(`expected AppError ${code}, but the promise resolved`);
}
