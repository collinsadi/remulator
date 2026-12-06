import { existsSync, readFileSync } from 'node:fs';
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Files this checkout keeps out of the repository are not linted either.
const excluded = '.git/info/exclude';
const localOnly = existsSync(excluded)
  ? readFileSync(excluded, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => (line.endsWith('/') ? `${line}**` : line))
  : [];

export default tseslint.config(
  {
    ignores: [
      '**/dist',
      '**/node_modules',
      '**/.venv',
      'coverage',
      // Copied verbatim from its source. Never linted or changed here.
      'app/src/components/liquid-glass',
      ...localOnly
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Configuration, scripts and tests run in Node.
    files: ['*.{js,ts}', 'scripts/**/*.{js,mjs,ts}', 'tests/**/*.ts', '**/tests/**/*.ts', '**/*.config.{js,ts}'],
    languageOptions: { globals: globals.node }
  }
);
