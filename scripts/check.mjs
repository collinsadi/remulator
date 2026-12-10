// The fast check: types, lint and formatting, one after the other, then the unit tests and the
// tests of the two Python tools side by side, since none of the three waits on another. Each one's
// output is printed whole once it is done, in a fixed order, and the check fails if any part does.
//
//   npm run check

import { spawn, spawnSync } from 'node:child_process';

/** Runs an npm script and waits for it, its output going straight through. Stops the check if it fails. */
function inTurn(script) {
  const done = spawnSync('npm', ['run', script, '--silent'], { stdio: 'inherit' });
  if (done.status !== 0) process.exit(done.status ?? 1);
}

/** Runs an npm script beside others, keeping its output to print when it is done. */
function beside(script) {
  return new Promise((resolve) => {
    const child = spawn('npm', ['run', script, '--silent'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const said = [];
    child.stdout.on('data', (chunk) => said.push(chunk));
    child.stderr.on('data', (chunk) => said.push(chunk));
    child.on('close', (code) => resolve({ script, code: code ?? 1, said: Buffer.concat(said).toString() }));
  });
}

for (const script of ['typecheck', 'lint', 'format:check']) inTurn(script);

const done = await Promise.all(['test', 'test:validate', 'test:assets'].map(beside));
for (const { script, said } of done) process.stdout.write(`\n> ${script}\n${said}`);
const failed = done.filter(({ code }) => code !== 0).map(({ script }) => script);
if (failed.length > 0) {
  process.stderr.write(`\nThe check failed: ${failed.join(', ')}.\n`);
  process.exit(1);
}
