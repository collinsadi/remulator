// The register of parameters. A file in this folder names a number with `p` (or a range with
// `range`) and gets the number back to use; the register keeps what it is, what it does and where
// it came from, and the parameters page of the docs is written from it.

import type { Parameter, ParameterSource } from './types.ts';

const registered: Parameter[] = [];
const ids = new Set<string>();

function register(parameter: Parameter): void {
  if (ids.has(parameter.id)) throw new Error(`Two parameters are called "${parameter.id}".`);
  ids.add(parameter.id);
  registered.push(parameter);
}

/** Names a number. Returns the number. */
export function p(id: string, value: number, unit: string, does: string, source: ParameterSource): number {
  register({ id, value, unit, does, source });
  return value;
}

/** Names a range that is simulated across sleepers or across a night. Returns its two ends. */
export function range(
  id: string,
  low: number,
  high: number,
  unit: string,
  does: string,
  source: ParameterSource
): readonly [number, number] {
  const value = [low, high] as const;
  register({ id, value, unit, does, source });
  return value;
}

/** The regions of the cortex, in the order every table by region uses. */
export const REGIONS = ['frontal', 'central', 'parietal', 'occipital', 'temporal'] as const;

/** Names five numbers at once, one for each region of the cortex. Returns them in the order of `REGIONS`. */
export function byRegion(
  id: string,
  values: readonly [number, number, number, number, number],
  unit: string,
  does: string,
  source: ParameterSource
): readonly number[] {
  REGIONS.forEach((region, i) => register({ id: `${id}.${region}`, value: values[i]!, unit, does: `${does} Here: ${region}.`, source }));
  return values;
}

/** Every parameter named so far. */
export const parameters: readonly Parameter[] = registered;

/** A source that was opened and the number found in it. */
export function read(citation: string, where: string, url: string): ParameterSource {
  return { citation, where, url, read: true };
}

/** A source that is known but was not opened: the number comes from an abstract, a secondary source or memory of it. */
export function unread(citation: string, where: string, url = ''): ParameterSource {
  return { citation, where, url, read: false };
}

/**
 * A number that no source gives directly: it was set so that a measured quantity comes out in its
 * published range. `target` names that quantity and the validation row that holds it.
 */
export function tuned(target: string): ParameterSource {
  return { citation: `Set by tuning, not taken from a source: ${target}`, where: 'tools/validate/targets.json', url: '', read: false };
}
