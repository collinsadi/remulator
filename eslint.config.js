import { existsSync, readFileSync } from 'node:fs';
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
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

// Results of these differ in the last bit between browsers and machines.
const INEXACT_MATHS = [
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
  'exp',
  'expm1',
  'log',
  'log1p',
  'log2',
  'log10',
  'pow',
  'cbrt',
  'hypot'
];
const SAME_BITS = "Not the same on every machine. Use the engine's own maths.";
const NO_HOST = 'The engine runs the same in a Worker, in Node and in tests: nothing from a browser or from Node.';
const HOST_GLOBALS = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'fetch',
  'performance',
  'crypto',
  'process',
  'require',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame'
];

export default tseslint.config(
  {
    ignores: [
      '**/dist',
      '**/node_modules',
      '**/.venv',
      // The asset build's own environment, downloads, working files and output: none of it is this project's code.
      '**/.venv-blender',
      'tools/assets/cache',
      'tools/assets/work',
      'tools/assets/out',
      'tools/assets/.bin',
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
  },
  {
    // The browser scripts run in Node and hand some of their functions to the page to run there.
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } }
  },
  {
    // The site runs in a browser.
    files: ['app/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules }
  },
  {
    // The engine's core gives the same bits on every machine, and holds no browser or Node code.
    files: ['packages/engine/src/**/*.ts'],
    ignores: ['packages/engine/src/cli/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...HOST_GLOBALS.map((name) => ({ name, message: NO_HOST })),
        { name: 'Date', message: 'The engine never reads the clock.' },
        { name: 'Intl', message: 'Formatting by locale differs between machines.' }
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Randomness comes from generators keyed by seed, stream and index.' },
        ...INEXACT_MATHS.map((property) => ({ object: 'Math', property, message: SAME_BITS }))
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "BinaryExpression[operator='**']", message: SAME_BITS },
        { selector: "AssignmentExpression[operator='**=']", message: SAME_BITS },
        { selector: 'CallExpression[callee.property.name=/^toLocale/]', message: 'Formatting by locale differs between machines.' }
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'three',
                'three/*',
                'react',
                'react/*',
                'react-dom',
                'react-dom/*',
                'node:*',
                'fs',
                'path',
                'os',
                'child_process',
                'worker_threads'
              ],
              message: NO_HOST
            }
          ]
        }
      ]
    }
  }
);
