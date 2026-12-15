import { defineConfig } from 'vitest/config';

// Two projects so unit and integration tests can run separately:
//   pnpm test:unit   pnpm test:int   pnpm test (both)
// Component tests (tests/unit/ui/*.tsx) need a DOM environment and are not wired up yet.
export default defineConfig({
  test: {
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
