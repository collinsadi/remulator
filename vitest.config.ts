import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Whole nights are built in some tests, and the machine may be busy with other work: a test
    // that takes 25 s alone has been seen to take 130 s beside a browser, an indexer and a film.
    testTimeout: 300_000,
    hookTimeout: 300_000,
    include: ['tests/**/*.test.ts', 'packages/*/tests/**/*.test.ts', 'app/tests/**/*.test.ts']
  }
});
