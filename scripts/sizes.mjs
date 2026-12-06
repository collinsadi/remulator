// Prints the compressed size of the app shell: the entry script and everything it loads at once.
// Parts that load later (the engine, the 3D, the Copilot) are listed apart.
//
//   node scripts/sizes.mjs [dist folder]

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = 250;
const dist = resolve(process.argv[2] ?? 'dist');
const manifest = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'));
const kb = (file) => gzipSync(readFileSync(join(dist, file))).length / 1000;

const entry = Object.values(manifest).find((chunk) => chunk.isEntry);
const shell = new Set();
(function collect(chunk) {
  if (!chunk || shell.has(chunk.file)) return;
  shell.add(chunk.file);
  for (const name of chunk.imports ?? []) collect(manifest[name]);
})(entry);

const scripts = [...new Set(Object.values(manifest).map((chunk) => chunk.file))].filter((file) => file.endsWith('.js'));
const later = scripts.filter((file) => !shell.has(file));
const total = [...shell].reduce((sum, file) => sum + kb(file), 0);

console.log('\nApp shell, gzipped');
for (const file of shell) console.log(`  ${kb(file).toFixed(1).padStart(7)} kB  ${file}`);
console.log(`  ${total.toFixed(1).padStart(7)} kB  in all, against a budget of ${BUDGET_KB} kB${total > BUDGET_KB ? '  (over)' : ''}`);
if (later.length) {
  console.log('Loaded later');
  for (const file of later) console.log(`  ${kb(file).toFixed(1).padStart(7)} kB  ${file}`);
}
