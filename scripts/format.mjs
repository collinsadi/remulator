// Formats, or with --check only checks, the files that are in the repository or could be:
// tracked files and new files that git does not ignore. Anything a checkout keeps to itself
// is left exactly as it is.
//
//   node scripts/format.mjs           write
//   node scripts/format.mjs --check   report only, exit 1 if a file needs formatting

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const check = process.argv.includes('--check');
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\0')
  .filter((file) => file && existsSync(file));

if (files.length === 0) process.exit(0);

const result = spawnSync('npx', ['prettier', check ? '--check' : '--write', '--ignore-unknown', '--log-level', 'warn', ...files], {
  stdio: 'inherit'
});
process.exit(result.status ?? 1);
