import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Whole nights are built in some tests, and the machine may be busy with other work.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    include: ['tests/**/*.test.ts', 'packages/*/tests/**/*.test.ts', 'app/tests/**/*.test.ts']
  }
});
