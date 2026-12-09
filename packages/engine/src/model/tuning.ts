// A night's parameters, as they are for that night.
//
// Every number that shapes a night is a parameter with a source (see ../params). Most nights use
// them as they are registered. A condition, a substance, or anything else that makes a night
// unlike a healthy sleeper's ordinary one does so in one way only: it changes parameters, by
// name, by so much, and perhaps for a part of the night. Such a list of changes is a patch, and
// this is the one place where patches reach the engine: whatever builds a night asks here what
// each parameter is at the second it is working on, and never looks at a condition or a
// substance itself.
//
// With no patch, every parameter is the number it was registered as, and the night is the same
// night to the last sample.

import { groups, parameters, type Slot } from '../params/registry.ts';

/** A change to one parameter. */
export interface Change {
  /** The parameter, by the name it is registered under. */
  id: string;
  /** At the patch's full strength the parameter is multiplied by this. */
  times?: number;
  /** And this is added to it, in its own unit. */
  plus?: number;
  /** Or it is brought to this value, whatever it was. */
  to?: number;
}

/** A list of changes with one cause. */
export interface Patch {
  /** What makes the changes: for whoever lists them. */
  from: string;
  changes: readonly Change[];
  /** How much of each change there is: none of it (0), all of it (1), or more. All of it, where nothing is said. */
  amount?: number;
  /**
   * How much of that there is at each second of the night, counted from lights-out: for a cause
   * that comes on, wears off or is switched during the night. All of it throughout, where
   * nothing is said. What it gives for a second depends on that second alone.
   */
  course?: (seconds: number) => number;
}

/** A night's parameters. */
export interface Tuning {
  /**
   * A group of parameters as this night has it: a copy of the group, with the same fields. The
   * copy is kept up to date in place, so what is read from it is the parameter as it is at the
   * second last asked about with `at`.
   */
  of<T extends object>(group: T): T;
  /**
   * Brings every parameter to what it is at a second of the night. True if any is another number
   * than it was at the second asked about before: whoever has worked something out from the
   * parameters then works it out again.
   */
  at(seconds: number): boolean;
  /** True where nothing is changed: every parameter is as it is registered, all night. */
  readonly plain: boolean;
  /** True where some change comes and goes with the time of night. */
  readonly varies: boolean;
  readonly patches: readonly Patch[];
}

interface Kept {
  /** The copy of the group it is in, the field of it, and its place in that field where the field is a list. */
  copy: Record<string, number | number[]>;
  slot: Slot;
  /** The numbers as registered: one, or the two ends of a range. */
  registered: readonly number[];
  /** What changes it, in the order of the patches: which patch, and the change. */
  by: { patch: number; change: Change }[];
  varies: boolean;
}

/** A copy of a group, to be written in: its numbers, its ranges and lists each copied. A table of rows is not changed by anything, and is shared. */
const copyOf = (group: object): Record<string, number | number[]> =>
  Object.fromEntries(
    Object.entries(group).map(([field, value]) => [
      field,
      Array.isArray(value) && value.every((item) => typeof item === 'number') ? [...(value as number[])] : (value as number)
    ])
  );

/** One number after a change of so much strength. */
function changed(value: number, { times, plus, to }: Change, strength: number): number {
  if (to !== undefined) return value + (to - value) * strength;
  return value * (1 + ((times ?? 1) - 1) * strength) + (plus ?? 0) * strength;
}

/**
 * The parameters of a night that has these patches. A change to a parameter that is not in any
 * group a night can be tuned through is refused, with its name: a patch that did nothing would
 * otherwise pass for one that did.
 */
export function tuned(patches: readonly Patch[]): Tuning {
  const copies = new Map<object, Record<string, number | number[]>>();
  const kept = new Map<string, Kept>();
  for (const [group, slots] of groups) {
    const copy = copyOf(group);
    copies.set(group, copy);
    for (const [id, slot] of slots) {
      const value = (group as Record<string, number | readonly number[]>)[slot.field]!;
      const registered = typeof value === 'number' ? [value] : slot.at === null ? [...value] : [value[slot.at]!];
      kept.set(id, { copy, slot, registered, by: [], varies: false });
    }
  }
  patches.forEach((patch, which) => {
    for (const change of patch.changes) {
      const one = kept.get(change.id);
      if (!one) {
        const known = parameters.some((parameter) => parameter.id === change.id);
        throw new Error(
          known
            ? `"${patch.from}" changes the parameter "${change.id}", which no night is tuned through yet.`
            : `"${patch.from}" changes "${change.id}", and there is no parameter of that name.`
        );
      }
      one.by.push({ patch: which, change });
      if (patch.course) one.varies = true;
    }
  });
  const moved = [...kept.values()].filter((one) => one.by.length > 0);
  const varying = moved.filter((one) => one.varies);
  const strengths = new Float64Array(patches.length);

  /** Writes a parameter into its group's copy as it is with the strengths as they stand. True if it is another number than was there. */
  const write = (one: Kept): boolean => {
    let differs = false;
    one.registered.forEach((from, end) => {
      let value = from;
      for (const { patch, change } of one.by) value = changed(value, change, strengths[patch]!);
      const { field, at } = one.slot;
      const held = one.copy[field]!;
      if (typeof held === 'number') {
        if (held !== value) differs = true;
        one.copy[field] = value;
      } else {
        // A range has its two ends in its field; a number of a list has its one place in it.
        const place = at ?? end;
        if (held[place] !== value) differs = true;
        held[place] = value;
      }
    });
    return differs;
  };
  const strengthsAt = (seconds: number): void => {
    patches.forEach((patch, which) => (strengths[which] = (patch.amount ?? 1) * (patch.course ? patch.course(seconds) : 1)));
  };
  strengthsAt(0);
  for (const one of moved) write(one);
  let last = 0;

  return {
    of<T extends object>(group: T): T {
      const copy = copies.get(group);
      if (!copy) throw new Error('A night is tuned through the groups of parameters that are marked for it, and this is not one.');
      return copy as unknown as T;
    },
    at(seconds) {
      if (varying.length === 0 || seconds === last) return false;
      last = seconds;
      // Where no patch is at another strength than it was, no parameter is another number: a cause that is
      // switched once in a night costs nothing for the rest of it.
      let moved = false;
      patches.forEach((patch, which) => {
        const strength = (patch.amount ?? 1) * (patch.course ? patch.course(seconds) : 1);
        if (strength !== strengths[which]) moved = true;
        strengths[which] = strength;
      });
      if (!moved) return false;
      let differs = false;
      for (const one of varying) if (write(one)) differs = true;
      return differs;
    },
    plain: moved.length === 0,
    varies: varying.length > 0,
    patches
  };
}

/** The parameters of a night in which nothing is changed. */
export const untuned = (): Tuning => tuned([]);
