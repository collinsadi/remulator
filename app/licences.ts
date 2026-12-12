// The licences of what the site is made with, as one text. The site serves it, so that every
// copy of what came from elsewhere goes with its notice, as each licence asks. It is put together
// when the site is built: from each package's own licence file, from the notices kept in
// `licences/` for what has no file of its own here, and from the credits (`src/lib/credits.ts`).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CREDITS } from './src/lib/credits.ts';

/** One thing and its notice. */
interface Part {
  title: string;
  text: string;
}

/** The packages whose code or files are in what the site sends: each has its own licence file. */
const PACKAGES = [
  'three',
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@ui-sdk/core',
  '@ui-sdk/react',
  '@fontsource-variable/inter-tight',
  'tailwindcss',
  '@anthropic-ai/sdk',
  '@opentelemetry/api'
] as const;

/** What the site sends that has no licence file of its own in a package: the notice is kept in `licences/`. */
const KEPT: readonly { file: string; title: string; says?: string }[] = [
  {
    file: 'liquid-glass-ui.txt',
    title: 'Liquid Glass UI, the glass controls (github.com/bilalgursen/liquid-glass), copied into the site’s own code',
    says: 'The kit says in its own files that it carries the work of others, each under the MIT License: Glisse (github.com/0kzh/glisse); Glass HQ’s liquid-glass 0.0.2 (github.com/Glass-HQ/liquid-glass); Liquid Glass Studio; glimm (glimm.dev), by Noman Ijaz; and Distortion Waves (libraries.dev/waves), Copyright (c) 2026 Jakub Antalik.'
  },
  { file: 'meshoptimizer.txt', title: 'meshoptimizer’s decoder, as three carries it (examples/jsm/libs/meshopt_decoder.module.js)' },
  { file: 'ktx-parse.txt', title: 'ktx-parse, as three carries it (examples/jsm/libs/ktx-parse.module.js)' },
  { file: 'zstddec.txt', title: 'zstddec, as three carries it (examples/jsm/libs/zstddec.module.js)' }
];

/** The title the Apache License's own text is given under. */
const APACHE_TEXT = 'Apache License, Version 2.0';

/** What is under the Apache License 2.0 and has no file of its own here: its text is kept in `licences/`, and given once. */
const APACHE: readonly Part[] = [
  {
    title: 'Basis Universal’s transcoder, as three carries it (examples/jsm/libs/basis)',
    text: 'Apache License 2.0, Binomial LLC. Changed when the site is built: two makers in its glue that write functions out as text are replaced by ordinary functions, so that the page runs no text as script.'
  },
  {
    title: 'The sleepers’ heads',
    text: 'Built from GNM Head 3.0, Copyright 2026 Google LLC, under the Apache License 2.0. Changed: the model is read by this project’s own code and built into heads by script; each head is the model’s template and a weighted sum of its directions, with joints, faces and a skin of this project’s making.'
  },
  {
    title: 'The numbers of each sleeper’s head',
    text: 'Worked out from the sampler that comes with GNM Head, Copyright 2026 Google LLC, as the genome add-on carries its weights, Copyright 2026 The Genome Authors, both under the Apache License 2.0. Changed: the weights are read and worked out by this project’s own code; none of the add-on’s code is run or copied.'
  }
];

const RULE = '-'.repeat(78);
const section = ({ title, text }: Part): string => `${RULE}\n${title}\n${RULE}\n\n${text.trim()}\n`;

/**
 * A package of `node_modules`: its name, its version, and its own licence file, whole. A package
 * that changed its licence keeps the old one beside the new, for what was given to it before: that
 * is carried too.
 */
function packaged(root: string, name: string): Part {
  const folder = join(root, 'node_modules', name);
  const { version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { version: string };
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].map((one) => join(folder, one)).find((one) => existsSync(one));
  // Without its notice a package is not sent: the build stops here, and says which.
  if (!file) throw new Error(`${name} has no licence file in node_modules: the site is not built without its notice.`);
  const before = join(folder, 'LICENSE-MIT');
  const text = readFileSync(file, 'utf8') + (existsSync(before) ? `\n\n${readFileSync(before, 'utf8')}` : '');
  return { title: `${name} ${version}`, text };
}

/**
 * The whole text: what the site is made with and the credit each is owed, then the licences in
 * full. `root` is the repository's folder, where `node_modules` and the project's own licence are.
 */
export function licenceTexts(root: string): string {
  const kept = join(root, 'app', 'licences');
  const parts: Part[] = [
    ...PACKAGES.map((name) => packaged(root, name)),
    ...KEPT.map(({ file, title, says }) => ({
      title,
      text: `${readFileSync(join(kept, file), 'utf8').trim()}${says ? `\n\n${says}` : ''}`
    })),
    { title: APACHE_TEXT, text: readFileSync(join(kept, 'apache-2.0.txt'), 'utf8') },
    ...APACHE.map(({ title, text }) => ({ title, text: `${text} The licence’s text is given above, under “${APACHE_TEXT}”.` })),
    { title: 'Remulator', text: readFileSync(join(root, 'LICENSE'), 'utf8') }
  ];
  const credits = CREDITS.map(({ what, licence, credit }) => `  - ${what}. ${licence}. ${credit.replace(/\.$/, '')}.`);
  return [
    'Remulator: what it is made with',
    '',
    'Remulator’s own code is under the MIT License, given at the end of this file. What came from',
    'elsewhere is listed here, each with its licence and the credit it is owed. The licences in full',
    'follow the list.',
    '',
    ...credits,
    '',
    ...parts.map(section)
  ].join('\n');
}
