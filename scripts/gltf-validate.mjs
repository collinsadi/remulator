// Runs the Khronos validator over glTF files and says what it found.
//
//   node scripts/gltf-validate.mjs file.glb [more.gltf ...]
//
// Errors and warnings fail the run. Hints and notes are counted and shown, and do not. A .gltf
// file's data and pictures are read from the folder it is in, and from nowhere else.
import { readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import validator from 'gltf-validator';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Give at least one .glb or .gltf file.');
  process.exit(2);
}

let failed = false;
for (const file of files) {
  const beside = async (uri) => {
    const name = decodeURIComponent(uri);
    if (name.includes('/') || name.includes('\\') || name.includes(':') || name.startsWith('.'))
      throw new Error(`${uri} is not a file beside ${file}`);
    return new Uint8Array(await readFile(join(dirname(file), name)));
  };
  const report = await validator.validateBytes(new Uint8Array(await readFile(file)), {
    uri: basename(file),
    maxIssues: 200,
    externalResourceFunction: beside
  });
  const { numErrors, numWarnings, numInfos, numHints, messages } = report.issues;
  const { totalVertexCount, totalTriangleCount, drawCallCount, materialCount, hasMorphTargets, hasSkins } = report.info;
  console.log(
    `${file}: ${numErrors} errors, ${numWarnings} warnings, ${numInfos} notes, ${numHints} hints. ` +
      `${totalVertexCount} vertices, ${totalTriangleCount} triangles, ${drawCallCount} draw calls, ${materialCount} materials` +
      `${hasMorphTargets ? ', morph targets' : ''}${hasSkins ? ', a skin' : ''}.`
  );
  // Each kind of message once, with how often it came and where it came first.
  const kinds = new Map();
  for (const message of messages) {
    const kind = kinds.get(message.code) ?? { ...message, times: 0 };
    kind.times += 1;
    kinds.set(message.code, kind);
  }
  const names = ['error', 'warning', 'note', 'hint'];
  for (const kind of kinds.values())
    console.log(`  ${names[kind.severity]}: ${kind.code} (${kind.times}×): ${kind.message} at ${kind.pointer}`);
  if (numErrors > 0 || numWarnings > 0) failed = true;
}
process.exit(failed ? 1 : 0);
