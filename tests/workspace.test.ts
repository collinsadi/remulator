import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The rules every package in the workspace keeps: exact dependency versions, and one Node version.

const root = join(import.meta.dirname, '..');

interface Manifest {
  name: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: { node?: string };
  volta?: { node?: string };
}

const read = (path: string): Manifest => JSON.parse(readFileSync(path, 'utf8')) as Manifest;

function manifests(): [string, Manifest][] {
  const found: [string, Manifest][] = [['package.json', read(join(root, 'package.json'))]];
  for (const folder of ['packages', '.']) {
    if (!existsSync(join(root, folder))) continue;
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const path = join(root, folder, entry.name, 'package.json');
      try {
        found.push([join(folder, entry.name, 'package.json'), read(path)]);
      } catch {
        // A folder without a manifest is not a package.
      }
    }
  }
  return found;
}

const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

describe('the workspace', () => {
  it('pins every outside dependency to an exact version', () => {
    const own = new Set(manifests().map(([, manifest]) => manifest.name));
    const loose: string[] = [];
    for (const [file, manifest] of manifests()) {
      for (const [name, version] of Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })) {
        if (own.has(name)) continue;
        if (!EXACT.test(version)) loose.push(`${file}: ${name}@${version}`);
      }
    }
    expect(loose).toEqual([]);
  });

  it('names one Node version in every place that names one', () => {
    const manifest = read(join(root, 'package.json'));
    const pinned = readFileSync(join(root, '.node-version'), 'utf8').trim();
    expect(manifest.volta?.node).toBe(pinned);
    // What may build it goes from the oldest Node that can to the pinned line and no further: a host that reads
    // this field then builds with the line the project is made on, and not with whichever is newest that year.
    const line = Number(pinned.split('.')[0]);
    expect(manifest.engines?.node).toMatch(new RegExp(`^>=\\d+\\.\\d+\\.\\d+ <${line + 1}$`));
  });
});
