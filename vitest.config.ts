import { defineConfig } from 'vitest/config';

// Two projects so unit and integration tests can run separately:
//   pnpm test:unit   pnpm test:int   pnpm test (both)
// Component tests (tests/unit/ui/*.tsx) need a DOM environment and are not wired up yet.
export default defineConfig({
  test: {
    // Used with --coverage (pnpm test:done). Files that hold only a header comment have no lines
    // to cover, so unwritten modules don't count.
    coverage: {
      provider: 'v8',
      include: ['src/domain/**/*.ts', 'src/data/migrate.ts', 'src/data/repositories/**/*.ts', 'src/data/tauriDb.ts'],
      reporter: ['text'],
      thresholds: {
          'src/domain/**/*.ts': { lines: 90 },
          'src/data/repositories/**/*.ts': { lines: 80 },
      },
    },
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
        },
      },
    ],
  },
});
