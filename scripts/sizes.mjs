// Prints the compressed size of each page's shell: its entry script and everything that loads
// with it at once. Parts that load later (the engine, the 3D, the Copilot) are listed apart.
//
//   node scripts/sizes.mjs [dist folder]

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = 250;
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
  const total = [...shell].reduce((sum, file) => sum + kb(file), 0);
  const isSite = name === 'index.html';
  console.log(`\n${name}, gzipped`);
  for (const file of shell) line(kb(file), file);
  line(total, isSite ? `in all, against a budget of ${BUDGET_KB} kB${total > BUDGET_KB ? '  (over)' : ''}` : 'in all');
  for (const file of shell) inShells.add(file);
}

const later = [...new Set(Object.values(manifest).map((chunk) => chunk.file))].filter(
  (file) => file.endsWith('.js') && !inShells.has(file)
);
if (later.length) {
  console.log('\nLoaded later');
  for (const file of later) line(kb(file), file);
}
