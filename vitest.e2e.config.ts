import { defineConfig } from 'vitest/config';

// End-to-end tests: they install real frameworks from the registry, build
// fixture apps and need Docker for the databases. Run with `pnpm test:e2e`.
export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.e2e.ts', 'tests/**/*.e2e.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 900_000,
  },
});
