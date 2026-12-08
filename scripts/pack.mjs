// Packs what the asset build has made, for the site. For each sleeper that is built:
//
//   - its files as the site is sent them, written to a folder of their own: the meshes packed with
//     nothing rounded and nothing left out, the pictures as the table of pictures says, and
//     everything else as it was built;
//   - the list of those files, each with its size, written beside them as contents.json: the page
//     reads it first, and so knows how much is to come;
//   - a table of what each file weighs, as built and as a host that compresses would send it,
//     against the budget for a sleeper;
//   - a lock, kept in the repository: the name, size and hash of every file that is sent, and the
//     hash of every built file it was packed from. By it one pack is told from another.
//
// Which files those are is read from the sleeper's own description, as the stage reads it: the
// data and pictures it names, the pictures its nodes name besides, its poses and its bed.
//
//   npm run pack              pack, write the lists and the lock, print the table
//   npm run pack -- --check   change nothing: say whether what is built and packed is what the lock names

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { brotliCompressSync } from 'node:zlib';
import { packed } from './packing/meshes.ts';

const BUILT = 'tools/assets/out/sleepers';
const SENT = 'tools/assets/out/packed';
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
    if (/^[\w.-]+\.(png|ktx2)$/.test(extras)) into.push(extras);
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

const hashOf = (data) => createHash('sha256').update(data).digest('hex');

/** Writes a sleeper's files as the site is sent them, into a folder of their own. */
async function pack(from, into) {
  rmSync(into, { recursive: true, force: true });
  mkdirSync(into, { recursive: true });
  const descriptions = ['sleeper.gltf', 'bed.gltf'].filter((name) => existsSync(join(from, name)));
  const done = new Set();
  for (const name of descriptions) {
    const description = JSON.parse(readFileSync(join(from, name), 'utf8'));
    const data = description.buffers[0].uri;
    // The meshes: packed, and unpacked again to see that every number is what it was.
    const made = await packed(description, new Uint8Array(readFileSync(join(from, data))));
    writeFileSync(join(into, data), made.bytes);
    writeFileSync(join(into, name), JSON.stringify(made.description));
    done.add(name).add(data);
  }
  // Everything else goes as it was built.
  for (const name of filesOf(from)) if (!done.has(name)) copyFileSync(join(from, name), join(into, name));
}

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
  const [from, into] = [join(BUILT, sleeper), join(SENT, sleeper)];
  const built = Object.fromEntries(filesOf(from).map((name) => [name, hashOf(readFileSync(join(from, name)))]));
  if (!values.check) await pack(from, into);
  if (!existsSync(join(into, 'sleeper.gltf'))) {
    console.log(`${sleeper} is built and not packed: run "npm run pack".`);
    process.exit(1);
  }
  const files = filesOf(into).map((name) => {
    const data = readFileSync(join(into, name));
    return {
      name,
      bytes: statSync(join(into, name)).size,
      // A picture is packed already; anything else a host sends compressed.
      sent: /\.(png|ktx2)$/.test(name) ? data.length : brotliCompressSync(data).length,
      sha256: hashOf(data)
    };
  });
  const [bytes, sent] = [files.reduce((sum, file) => sum + file.bytes, 0), files.reduce((sum, file) => sum + file.sent, 0)];
  const budget = (place === 0 ? BUDGET.first : BUDGET.further) * MB;
  lock.sleepers[sleeper] = {
    bytes,
    files: Object.fromEntries(files.map(({ name, bytes: size, sha256 }) => [name, { bytes: size, sha256 }])),
    // What it was packed from: a built file that has changed since is a pack that is out of date.
    built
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
      join(into, 'contents.json'),
      `${JSON.stringify({ files: files.map(({ name, bytes: size }) => ({ name, bytes: size })) })}\n`
    );
}

const written = `${JSON.stringify(lock, null, 2)}\n`;
if (values.check) {
  const same = existsSync(LOCK) && readFileSync(LOCK, 'utf8') === written;
  console.log(
    same
      ? `What is built and packed is what ${LOCK} names.`
      : `What is built and packed is not what ${LOCK} names: run "npm run pack" and look at what changed.`
  );
  process.exit(same && !over ? 0 : 1);
}
writeFileSync(LOCK, written);
console.log(`Wrote ${LOCK}, and each sleeper's files as they are sent under ${SENT}.`);
process.exit(over ? 1 : 0);
