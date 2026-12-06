import { join } from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// The engine's core must give the same bits on every machine. This proves the lint rule that
// guards it, on a sample that breaks it in every way.

const root = join(import.meta.dirname, '..', '..', '..');
const eslint = new ESLint({ cwd: root });

async function complaints(code: string, file: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(root, file) });
  return result!.messages.map((message) => message.ruleId ?? 'parse error').sort();
}

const BAD = `
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
export const a = Math.sin(1) + Math.random() + 2 ** 0.5;
export const b = Date.now();
export const c = document.title;
export const d = (1.5).toLocaleString();
export const e = [THREE, readFileSync];
`;

const GOOD = `
export const half = (x: number): number => Math.sqrt(Math.abs(x)) * 0.5 + Math.floor(x) + Math.imul(3, 5);
`;

describe("the lint rule for the engine's core", () => {
  it('refuses the clock, the DOM, outside imports, Math.random and inexact maths', async () => {
    expect(await complaints(BAD, 'packages/engine/src/sample.ts')).toEqual([
      'no-restricted-globals',
      'no-restricted-globals',
      'no-restricted-imports',
      'no-restricted-imports',
      'no-restricted-properties',
      'no-restricted-properties',
      'no-restricted-syntax',
      'no-restricted-syntax'
    ]);
  });

  it('accepts exact arithmetic', async () => {
    expect(await complaints(GOOD, 'packages/engine/src/sample.ts')).toEqual([]);
  });

  it('lets the command line, and only it, use Node', async () => {
    const node = "import { readFileSync } from 'node:fs';\nexport const read = readFileSync;\n";
    expect(await complaints(node, 'packages/engine/src/cli/sample.ts')).toEqual([]);
    expect(await complaints(node, 'packages/engine/src/sample.ts')).toEqual(['no-restricted-imports']);
  });
});
