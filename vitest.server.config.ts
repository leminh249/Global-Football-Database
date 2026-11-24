import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['server/src/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Server test files share one database and truncate on start; they must not overlap.
    fileParallelism: false,
  },
});