// The sleepers' files as the site is sent them, held to the lock that names each with its size
// and its hash (`tools/assets/pack.lock.json`). The site is not built from files that are
// missing, or that are not the ones the lock names: a build with one changed byte in them fails.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The lock, as the pack step writes it: for each sleeper, each of its files with its size and the SHA-256 of its bytes. */
interface Lock {
  sleepers: Record<string, { files: Record<string, { bytes: number; sha256: string }> }>;
}

/**
 * What is wrong with the packed sleepers in a folder, against the lock: a line for each file that
 * is not there or is not the file the lock names. Nothing, where all is as the lock says.
 */
export function packFaults(packed: string, lockFile: string): string[] {
  const { sleepers } = JSON.parse(readFileSync(lockFile, 'utf8')) as Lock;
  const faults: string[] = [];
  for (const [sleeper, { files }] of Object.entries(sleepers)) {
    // The list a sleeper's files are fetched by is written by the pack step beside them.
    if (!existsSync(join(packed, sleeper, 'contents.json'))) faults.push(`${sleeper}/contents.json is not there`);
    for (const [name, { bytes, sha256 }] of Object.entries(files)) {
      const path = join(packed, sleeper, name);
      if (!existsSync(path)) {
        faults.push(`${sleeper}/${name} is not there`);
        continue;
      }
      const data = readFileSync(path);
      if (data.length !== bytes || createHash('sha256').update(data).digest('hex') !== sha256) {
        faults.push(`${sleeper}/${name} is not the file the lock names`);
      }
    }
  }
  return faults;
}
