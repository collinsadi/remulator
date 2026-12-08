// Packs what the asset build has made, for the site. For each sleeper that is built:
//
//   - the list of the files the stage asks for, each with its size, written beside them as
//     contents.json: the page reads it first, and so knows how much is to come;
//   - a table of what each file weighs, as built and as a host that compresses would send it,
//     against the budget for a sleeper;
//   - a lock of names, sizes and hashes, kept in the repository: by it one pack is told from another.
//
// Which files those are is read from the sleeper's own description, as the stage reads it: the
// data and pictures it names, the pictures its nodes name besides, its poses and its bed.
//
//   npm run pack              write the lists and the lock, print the table
//   npm run pack -- --check   change nothing: say whether what is built is what the lock names

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { brotliCompressSync } from 'node:zlib';

const BUILT = 'tools/assets/out/sleepers';
const LOCK = 'tools/assets/pack.lock.json';
/** What the first sleeper may weigh with the bedroom, and each one after it: megabytes sent. */
const BUDGET = { first: 30, further: 12 };
/** The sleeper the site opens with: theirs are the first files a visitor is sent. */
const FIRST = 'sam';
const MB = 1_000_000;

const { values } = parseArgs({ options: { check: { type: 'boolean', default: false } } });

/** Every name of a picture among what a description's nodes carry besides their own. */
const picturesIn = (extras, into = []) => {
  if (typeof extras === 'string') {
    if (/^[\w.-]+\.png$/.test(extras)) into.push(extras);
  } else if (extras && typeof extras === 'object') {
    for (const value of Object.values(extras)) picturesIn(value, into);
  }
  return into;
};

/** The files a description needs beside itself, in the order it names them. */
const besides = (folder, name) => {
  const told = JSON.parse(readFileSync(join(folder, name), 'utf8'));
  return [
    ...(told.buffers ?? []).map((buffer) => buffer.uri),
    ...(told.images ?? []).map((image) => image.uri),
    ...(told.nodes ?? []).flatMap((node) => picturesIn(node.extras))
  ].filter((uri) => typeof uri === 'string' && !uri.startsWith('data:'));
};

/** The files the stage asks for when it seats a sleeper: the sleeper, its poses, its bed, and what each needs. */
const filesOf = (folder) => {
  const names = ['sleeper.gltf', ...besides(folder, 'sleeper.gltf')];
  if (existsSync(join(folder, 'poses.json'))) names.push('poses.json');
  if (existsSync(join(folder, 'bed.gltf'))) names.push('bed.gltf', ...besides(folder, 'bed.gltf'));
  const once = [...new Set(names)];
  for (const name of once) if (!existsSync(join(folder, name))) throw new Error(`${folder} names ${name}, which is not there`);
  return once;
};

const sleepers = existsSync(BUILT)
  ? readdirSync(BUILT)
      .filter((name) => existsSync(join(BUILT, name, 'sleeper.gltf')))
      .sort((one, other) => (one === FIRST ? -1 : other === FIRST ? 1 : one.localeCompare(other)))
  : [];
if (!sleepers.length) {
  console.log(`No sleeper is built under ${BUILT}: nothing to pack.`);
  process.exit(values.check ? 1 : 0);
}

const lock = { sleepers: {} };
let over = false;
for (const [place, sleeper] of sleepers.entries()) {
  const folder = join(BUILT, sleeper);
  const files = filesOf(folder).map((name) => {
    const data = readFileSync(join(folder, name));
    return {
      name,
      bytes: statSync(join(folder, name)).size,
      // A picture is packed already; anything else a host sends compressed.
      sent: name.endsWith('.png') ? data.length : brotliCompressSync(data).length,
      sha256: createHash('sha256').update(data).digest('hex')
    };
  });
  const [bytes, sent] = [files.reduce((sum, file) => sum + file.bytes, 0), files.reduce((sum, file) => sum + file.sent, 0)];
  const budget = (place === 0 ? BUDGET.first : BUDGET.further) * MB;
  lock.sleepers[sleeper] = {
    bytes,
    files: Object.fromEntries(files.map(({ name, bytes: size, sha256 }) => [name, { bytes: size, sha256 }]))
  };

  console.log(`${sleeper}: ${files.length} files`);
  const wide = Math.max(...files.map((file) => file.name.length));
  for (const file of [...files].sort((a, b) => b.bytes - a.bytes))
    console.log(
      `  ${file.name.padEnd(wide)}  ${(file.bytes / MB).toFixed(2).padStart(6)} MB   sent ${(file.sent / MB).toFixed(2).padStart(6)} MB`
    );
  console.log(`  ${'in all'.padEnd(wide)}  ${(bytes / MB).toFixed(2).padStart(6)} MB   sent ${(sent / MB).toFixed(2).padStart(6)} MB`);
  const within = sent <= budget;
  over ||= !within;
  console.log(
    `  ${within ? 'PASS' : 'FAIL'}  ${(sent / MB).toFixed(1)} MB sent, of ${budget / MB} MB for ${place === 0 ? 'the first sleeper' : 'a further sleeper'}`
  );

  if (!values.check)
    writeFileSync(
      join(folder, 'contents.json'),
      `${JSON.stringify({ files: files.map(({ name, bytes: size }) => ({ name, bytes: size })) })}\n`
    );
}

const written = `${JSON.stringify(lock, null, 2)}\n`;
if (values.check) {
  const same = existsSync(LOCK) && readFileSync(LOCK, 'utf8') === written;
  console.log(
    same ? `What is built is what ${LOCK} names.` : `What is built is not what ${LOCK} names: run "npm run pack" and look at what changed.`
  );
  process.exit(same && !over ? 0 : 1);
}
writeFileSync(LOCK, written);
console.log(`Wrote ${LOCK} and a contents.json beside each sleeper.`);
process.exit(over ? 1 : 0);
