import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parameters } from '../src/index.ts';

// The rows of the validation suites, by id.
const targets = (
  JSON.parse(readFileSync(new URL('../../../tools/validate/targets.json', import.meta.url), 'utf8')) as { targets: { id: string }[] }
).targets.map((target) => target.id);

describe('every parameter', () => {
  it('has a unique id', () => {
    const ids = parameters.map((parameter) => parameter.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('says what it does, in what unit, and where it came from', () => {
    const incomplete = parameters.filter(
      (parameter) =>
        !parameter.does.trim() ||
        parameter.unit === undefined ||
        !parameter.source.citation.trim() ||
        typeof parameter.source.read !== 'boolean'
    );
    expect(incomplete.map((parameter) => parameter.id)).toEqual([]);
  });

  it('names no validation row that does not exist', () => {
    // A source may say which rows hold a number in its range, by name or with a star for several.
    // A row that is only planned is not named: the source says that no row holds it yet.
    const missing: string[] = [];
    for (const parameter of parameters) {
      for (const [name] of parameter.source.citation.matchAll(/\b(?:night|lens|exports|conditions)\.[a-z0-9_.*]*[a-z0-9_*]/g)) {
        const pattern = new RegExp(`^${name.replace(/[.]/g, '\\.').replace(/\*/g, '.*')}$`);
        if (!targets.some((id) => pattern.test(id))) missing.push(`${parameter.id}: ${name}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
