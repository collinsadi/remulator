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

/** Where a parameter of a group is kept: the field of the group it is, and its place in that field where the field is a list. */
export interface Slot {
  field: string;
  at: number | null;
}

const grouped = new Map<object, Map<string, Slot>>();

/**
 * Marks a group of parameters as one a night may be tuned through, and gives the group back. Its
 * fields are the numbers that were named last, in the order they were named: each field one
 * number, a range, or a list of numbers named one after another. From then on each of them can be
 * found in the group by the name it is registered under, and nothing else has to say which is which.
 * A field that is a table of rows is no parameter by itself, and is left as it is.
 */
export function group<T extends Record<string, number | readonly number[] | readonly (readonly number[])[]>>(fields: T): T {
  const slots = new Map<string, Slot>();
  // From the last field back: each takes the parameters named last, of those not yet taken.
  let at = registered.length;
  for (const field of Object.keys(fields).reverse()) {
    const value = fields[field]!;
    // A table of rows is a curve drawn through points, and is not named number by number: it stays as it is.
    if (typeof value !== 'number' && value.every((row) => typeof row !== 'number')) continue;
    const last = registered[at - 1];
    if (typeof value === 'number' || last?.value === value) {
      // One number, or a range, which is registered as the pair it is.
      if (!last || last.value !== value) throw new Error(`The field "${field}" of a group is not the parameter named before it.`);
      slots.set(last.id, { field, at: null });
      at -= 1;
    } else {
      const list = value as readonly number[];
      for (let item = list.length - 1; item >= 0; item -= 1) {
        const one = registered[at - 1];
        if (!one || one.value !== list[item]) throw new Error(`The field "${field}" of a group is not the parameters named before it.`);
        slots.set(one.id, { field, at: item });
        at -= 1;
      }
    }
  }
  grouped.set(fields, slots);
  return fields;
}

/** The groups a night may be tuned through, each with where its parameters are kept in it, by name. */
export const groups: ReadonlyMap<object, ReadonlyMap<string, Slot>> = grouped;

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
