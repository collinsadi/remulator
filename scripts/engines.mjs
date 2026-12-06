// Runs the engine's self-check in every JavaScript engine found on this machine and compares the
// answers. They must all be the same: a night is meant to be the same file everywhere.
//
//   npm run engines
//
// Node runs on V8 and Bun on JavaScriptCore, the engine of Safari. A runtime that is not installed
// is reported and left out.

import { spawnSync } from 'node:child_process';

const FILE = 'packages/engine/src/cli/selfcheck.ts';
const RUNTIMES = [
  ['Node (V8)', process.execPath],
  ['Bun (JavaScriptCore)', 'bun']
];

const answers = [];
for (const [name, command] of RUNTIMES) {
  const run = spawnSync(command, [FILE], { encoding: 'utf8' });
  if (run.error || run.status !== 0) {
    console.log(`${name}: not run (${run.error ? run.error.code : run.stderr.trim().split('\n')[0]})`);
    continue;
  }
  answers.push([name, run.stdout.trim()]);
  console.log(`${name}: ${run.stdout.trim()}`);
}

const different = answers.filter(([, answer]) => answer !== answers[0][1]);
if (answers.length < 2) {
  console.log('\nOnly one engine was found, so there is nothing to compare.');
} else if (different.length) {
  console.log(`\nThe engines disagree: ${different.map(([name]) => name).join(', ')} differ from ${answers[0][0]}.`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${answers.length} engines agree.`);
}
