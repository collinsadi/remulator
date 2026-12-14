// The fast check: types, lint and formatting, one after the other, then the unit tests. The tests of
// the two Python tools run beside all of it from the start: they wait on none of it, and the
// longest of them would otherwise be the last thing running. Each test run's output is printed
// whole once it is done, in a fixed order, and the check fails if any part does.
//
// Whatever stops the check stops its parts with it: each part runs in a group of its own, and the
// group is ended when the check is. A part left running would slow every check after it.
//
//   npm run check

import { spawn, spawnSync } from 'node:child_process';

/** The parts running side by side, by the group each leads. */
const running = new Set();

/** Ends every part still running, and all that each started. */
function endAll() {
  for (const pid of running) {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }
  running.clear();
}
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => {
    endAll();
    process.exit(128 + (signal === 'SIGINT' ? 2 : signal === 'SIGHUP' ? 1 : 15));
  });
}
process.on('exit', endAll);

/** Runs an npm script and waits for it, its output going straight through. Stops the check if it fails. */
function inTurn(script) {
  const done = spawnSync('npm', ['run', script, '--silent'], { stdio: 'inherit' });
  if (done.status !== 0) process.exit(done.status ?? 1);
}

/** Runs an npm script beside others, in a group of its own, keeping its output to print when it is done. */
function beside(script) {
  return new Promise((resolve) => {
    const child = spawn('npm', ['run', script, '--silent'], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    running.add(child.pid);
    const said = [];
    child.stdout.on('data', (chunk) => said.push(chunk));
    child.stderr.on('data', (chunk) => said.push(chunk));
    child.on('close', (code) => {
      running.delete(child.pid);
      resolve({ script, code: code ?? 1, said: Buffer.concat(said).toString() });
    });
  });
}

const python = ['test:validate', 'test:assets'].map(beside);
for (const script of ['typecheck', 'lint', 'format:check']) inTurn(script);

const done = await Promise.all([beside('test'), ...python]);
for (const { script, said } of done) process.stdout.write(`\n> ${script}\n${said}`);
const failed = done.filter(({ code }) => code !== 0).map(({ script }) => script);
if (failed.length > 0) {
  process.stderr.write(`\nThe check failed: ${failed.join(', ')}.\n`);
  process.exit(1);
}
