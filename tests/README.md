# Tests

The unit and integration tests for every case in [TEST_PLAN.md](../docs/TEST_PLAN.md) that runs in Node. They were written **before** the code, so tests for modules that aren't written yet fail. That's the starting point: you implement a module until its tests pass, then move on to the next.

## Running them

| Command | What it runs |
|---|---|
| `pnpm test` | Everything (unit + integration) |
| `pnpm test:unit` | `tests/unit` only: pure domain functions, fast |
| `pnpm test:int` | `tests/integration` only: services on a real SQLite database |
| `pnpm test:watch` | Re-runs affected tests every time you save a file |
| `pnpm vitest run tests/unit/scoring.test.ts` | One file |
| `pnpm vitest run -t "TC-SB-04"` | Only tests whose name contains `TC-SB-04` |
| `pnpm test:tz` | Recurrence and time tests under all four time zones (TEST_PLAN ENV-TZ) |
| `pnpm test:done` | What CI requires: types, tests and coverage for the finished modules, listed in `tests/tsconfig.done.json` (see [When a module is finished](#when-a-module-is-finished)) |
| `pnpm lint` | ESLint, including the rule that `src/domain` stays pure |
| `pnpm typecheck:tests` | Type-checks tests against `src/` |

## Where to start

Follow the sprint order in [IMPLEMENTATION_PLAN.md](../docs/IMPLEMENTATION_PLAN.md). Each step only needs the ones before it:

1. **S1 domain:** `time.test.ts` → `cycleMath` → `cycleStatus` → `scoring` → `lagProgress` → `weekRules` → `planGeneration` → `blockRules` (with `src/domain/calendar/conflicts.ts`)
2. **S2 persistence:** the SQL in `src/data/migrations`, `src/data/migrate.ts`, then `integration/schema.test.ts` and `persistence.test.ts`
3. **S3 recurrence:** `recurrence.test.ts` → `expand.test.ts` → `blockRulesRecurring.test.ts`
4. **S4 calendar engine:** `layout`, `reminders`, `undo`, `ics`, `mergeRules`, then `integration/editScopes.test.ts`
5. **S5 services:** the rest of `integration/`, finishing with `fullCycle.test.ts` (the M3 milestone)

## When a module is finished

CI only requires the test files listed in `tests/tsconfig.done.json`. The other tests still run there, but they can't fail the build. So when every test in a file passes, add the file to the list:

1. Open `tests/tsconfig.done.json` and add the test file to `"files"`. The path starts from `tests/`, for example:

   ```json
   "files": [
     "unit/blockRules.test.ts",
     "integration/schema.test.ts"
   ]
   ```

   It must stay plain JSON: no comments, and no comma after the last entry.
2. Run `pnpm test:done` and `pnpm lint`. Both must pass. `test:done` also type-checks the file and every helper it imports, so a file can pass its tests and still fail here.
3. Commit the list together with the module.

Only add a file when all of its tests pass. If one test needs a later sprint, move that test to its own file, as `blockRulesRecurring.test.ts` does. Don't take a file off the list to get a green build; fix the module or the test.

Two other settings change along the way:

- **Coverage:** `vitest.config.ts` only measures `src/domain`. Add the repositories in S2 and the services in S5, each with its 80% floor.
- **Time zones:** in S3, make the "Recurrence and expansion tests" step in `.github/workflows/ci.yml` required by removing its `continue-on-error`.

## What each test file tells you

The comment at the top of every test file has a **"Contract this file expects"** block: the exact function names, parameters and return shapes the tests call. Treat it as the spec for that module. If you'd rather design a function differently, change the test and the contract comment together.

Until a function exists, `pnpm typecheck:tests` reports errors like `Module has no exported member 'weekScore'`. That list is your to-do list. Errors like `Parameter 'x' implicitly has an 'any' type` disappear once the service types exist.

## Reading a test

```ts
import { describe, expect, it } from 'vitest';
import { weekScore } from '../../src/domain/twelveweek/scoring';

describe('week score', () => {                 // a group of related tests
  it('TC-SB-01: 6 of 7 is 85.7', () => {       // one test; the name says what should be true
    expect(weekScore(7, 6)).toBe(85.7);        // the check: actual value, then the expected one
  });
});
```

The matchers you'll see most:

| Matcher | Meaning |
|---|---|
| `toBe(x)` | Exactly equal (numbers, strings, booleans, `null`) |
| `toEqual(x)` | Same contents (objects and arrays, compared deeply) |
| `toMatchObject(x)` | Has at least these properties; extra ones are fine |
| `toContain(x)` | The array contains `x` |
| `toBeCloseTo(x)` | Nearly equal, for fractions like 1/3 |
| `expect.objectContaining({...})` | Inside `toEqual`: an object with at least these properties |

Other patterns:

- **`it.each([...])`**: the same test run once per row of a table. The recurrence cases are written this way.
- **`beforeEach` / `afterEach`**: run before or after every test in the file, to create and close a fresh database so tests don't affect each other.
- **`async` / `await`**: every service method returns a Promise, because the real database is asynchronous. Always `await` them.
- **`expectAppError(fn, 'CODE')`** and **`await expectAppErrorAsync(promise, 'CODE')`**: check that something fails with an `AppError` carrying that code.

## Test helpers (`tests/support/`)

| File | What it gives you |
|---|---|
| `fakeClock.ts` | `new FakeClock('2027-01-04T09:00')`, plus `.set()`, `.advanceMinutes()`, `.advanceDays()`. No test reads the real time. |
| `seqIdGen.ts` | Predictable ids: `…000000000001`, `…000000000002`, … |
| `nodeDb.ts` | The `Db` interface over Node's built-in SQLite (`node:sqlite`). Write placeholders as `$1, $2` like tauri-plugin-sql; `failNextExecute(/regex/)` makes the next matching write throw. |
| `fakeNotifier.ts` | Records what the reminder service schedules and cancels |
| `testApp.ts` | `createTestApp({ now })` runs the real migrations and `initializeApp()` and returns `app.s` (all services), `app.db`, `app.clock`. Also `createC1(app)` and `addGoalWithTactics(...)`. |
| `fixtures.ts` | The standard fixture from TEST_PLAN §4 (cycle C1, its 13 weeks, Series S, seeded block types) plus `inst()` / `master()` builders |
| `dbInspect.ts` | Per-table row counts and checksums, for the backup and merge tests |
| `expectAppError.ts` | The error-code helpers above |

Integration tests check results through the services, and use plain SQL on `app.db` when the thing being tested is *what got stored*. Column names follow [DATA_MODEL.md](../docs/DATA_MODEL.md) §3.

## Not covered here

These levels from TEST_PLAN need things that don't exist yet:

- **Component tests** (`tests/unit/ui/components.test.tsx`: TC-LAY-07, 10, TC-WP-10, 12, TC-SB-13, TC-RV-08, TC-CAL-13..15) need a DOM test library and the React views. The pure logic behind TC-LAY-07 and TC-LAY-10 is already tested in `layout.test.ts`.
- **E2E** (`tests/e2e`), **Android/device** cases (TC-NT-01, 05..08, 11..16, TC-LAY-13), **benchmarks** (TC-NFR-02, 03) and manual checks.
