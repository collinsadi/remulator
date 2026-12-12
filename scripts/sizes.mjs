// Prints the compressed size of each page's shell: its entry script and everything that loads
// with it at once. Parts that load later (the engine, the 3D, the Copilot) are listed apart.
//
//   node scripts/sizes.mjs [dist folder]

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

/** What a page's shell may weigh: the Studio's scripts, Real or Remulator's; and the first page whole, with its stylesheet and its script. */
const STUDIO = 'studio/index.html';
const REAL = 'real/index.html';
const FIRST = 'index.html';
const BUDGET_KB = { [STUDIO]: 250, [REAL]: 150, [FIRST]: 10 };
const dist = resolve(process.argv[2] ?? 'dist');
const manifest = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'));
const kb = (file) => gzipSync(readFileSync(join(dist, file))).length / 1000;
const line = (size, text) => console.log(`  ${size.toFixed(1).padStart(7)} kB  ${text}`);

const inShells = new Set();
for (const [name, entry] of Object.entries(manifest).filter(([, chunk]) => chunk.isEntry)) {
  const shell = new Set();
  (function collect(chunk) {
    if (!chunk || shell.has(chunk.file)) return;
    shell.add(chunk.file);
    for (const imported of chunk.imports ?? []) collect(manifest[imported]);
  })(entry);
  for (const file of shell) inShells.add(file);
  // The first page is small enough to be weighed whole: the page itself and its stylesheet count with its script.
  const weighed = name === FIRST ? [name, ...(entry.css ?? []), ...shell] : [...shell];
  const total = weighed.reduce((sum, file) => sum + kb(file), 0);
  const budget = BUDGET_KB[name];
  console.log(`\n${name}, gzipped`);
  for (const file of weighed) line(kb(file), file);
  line(total, budget ? `in all, against a budget of ${budget} kB${total > budget ? '  (over)' : ''}` : 'in all');
}

const later = [...new Set(Object.values(manifest).map((chunk) => chunk.file))].filter(
  (file) => file.endsWith('.js') && !inShells.has(file)
);
if (later.length) {
  console.log('\nLoaded later');
  for (const file of later) line(kb(file), file);
}
