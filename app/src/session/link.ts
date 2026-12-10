// A night as a link. Everything that makes a night (the sleeper, the night's settings, its number,
// the device, and what was done to it) goes into the part of an address after the #, which a
// browser keeps to itself: opening the link sends none of it anywhere.
//
// The link holds only what differs from the sleeper of the cast it started from and from an
// ordinary night, so most links are short. It names the version of its own form, and the version
// of the model that made the night, since a later model may make another night of the same link.

import {
  castMember,
  CATALOGUE,
  CONDITION_IDS,
  fitFor,
  GROUP_IDS,
  MODEL_VERSION,
  SUBSTANCE_IDS,
  type Condition,
  type ConditionId,
  type FitState,
  type GroupId,
  type Levels,
  type NightSetup,
  type SleeperProfile,
  type Substance,
  type SubstanceId,
  type UserEvent
} from '@remulator/engine';
import { ORDINARY_NIGHT, type Setup, fitWithin } from './setup.ts';

const FORM = 1;
const PREFIX = `#night=${FORM}.`;

/** What a link holds, with short names. */
interface Packed {
  /** The version of the model. */
  m: number;
  /** The sleeper of the cast, and the traits changed from theirs. */
  s: string;
  p?: Partial<SleeperProfile>;
  /** The settings of the night that are not an ordinary night's. */
  n?: Partial<NightSetup>;
  /** The night's number. */
  k: number;
  /** The device, and how it is worn where that is not as it was designed. */
  d: string;
  f?: Partial<FitState>;
  /** What the sleeper has: each a condition and how severe it is. */
  h?: [string, number][];
  /** What the sleeper took: each a substance, how much, and the time of day. */
  x?: [string, number, string][];
  /** A mask with air under pressure, worn all night. */
  q?: 1;
  /** The groups of neurons that are not as a healthy sleeper has them: each a group and its level. */
  g?: [string, number][];
  /** What was done to the night: each a kind, a moment, and for a sound its loudness or for a question its answer. */
  e?: [string, number, number?][];
  /** The sleeper was asked to signal a lucid dream with the eyes. */
  l?: 1;
  /** Clicks aimed at the slow oscillation: at its up state, or at its trough. */
  o?: 'u' | 'd';
  /** The sleeper is woken and asked every so many minutes. */
  w?: number;
  /** Where in the night the sender was looking, in seconds, and whether the laboratory was beside the band. */
  t?: number;
  c?: 1;
}

/** How a night is being looked at: it travels with a link, and is no part of the night. */
export interface View {
  time: number;
  compare: boolean;
}

/** The fields of one object that differ from another's, compared as written out. */
function changed<T extends object>(value: T, from: T): Partial<T> | undefined {
  const out: Partial<T> = {};
  for (const key of Object.keys(value) as (keyof T)[]) {
    if (JSON.stringify(value[key]) !== JSON.stringify(from[key])) out[key] = value[key];
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * The fields of a link's object that the thing it changes really has, with values of the same
 * kind as those they replace. A link is typed by strangers: anything else in it is dropped.
 */
function known<T extends object>(given: unknown, like: T): Partial<T> {
  const out: Partial<T> = {};
  if (typeof given !== 'object' || given === null) return out;
  for (const key of Object.keys(like) as (keyof T)[]) {
    const value = (given as Record<string, unknown>)[key as string];
    if (value === undefined || typeof value !== typeof like[key]) continue;
    if (typeof value === 'number' && !Number.isFinite(value)) continue;
    if (
      typeof value === 'object' &&
      JSON.stringify(Object.keys(value as object).sort()) !== JSON.stringify(Object.keys(like[key] as object).sort())
    )
      continue;
    out[key] = value as T[keyof T];
  }
  return out;
}

const toText = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromText = (text: string): Uint8Array => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** The part of an address, from the # on, that opens this night, looked at this way. */
export function linkOf(setup: Setup, view: Partial<View> = {}): string {
  const packed: Packed = { m: MODEL_VERSION, s: setup.sleeperId, k: setup.seed, d: setup.deviceId };
  const profile = changed(setup.profile, castMember(setup.sleeperId).profile);
  const night = changed(setup.night, ORDINARY_NIGHT);
  const fit = changed(setup.fit, fitFor(setup.profile.headCircumferenceCm));
  if (fit) packed.f = fit;
  if (profile) packed.p = profile;
  if (night) packed.n = night;
  if (setup.conditions.length) packed.h = setup.conditions.map(({ id, severity }) => [id, severity]);
  if (setup.substances.length) packed.x = setup.substances.map(({ id, dose, takenAt }) => [id, dose, takenAt]);
  if (setup.mask) packed.q = 1;
  if (Object.keys(setup.groups).length) packed.g = Object.entries(setup.groups);
  if (setup.signal) packed.l = 1;
  if (setup.loop) packed.o = setup.loop === 'up' ? 'u' : 'd';
  if (setup.wakeEvery) packed.w = setup.wakeEvery;
  if (setup.events.length) {
    packed.e = setup.events.map((event) =>
      event.kind === 'question'
        ? [event.kind, event.at, event.answer ?? 1]
        : event.loudnessDb === undefined
          ? [event.kind, event.at]
          : [event.kind, event.at, event.loudnessDb]
    );
  }
  if (view.time !== undefined && view.time > 0) packed.t = Math.round(view.time);
  if (view.compare) packed.c = 1;
  return PREFIX + toText(new TextEncoder().encode(JSON.stringify(packed)));
}

export interface Opened {
  setup: Setup;
  view: View;
  /** True when the link was made by another version of the model: the night may not be the one that was shared. */
  otherModel: boolean;
}

/** The night a link opens, or null if the text is not a link this version reads. */
export function openLink(fragment: string): Opened | null {
  if (!fragment.startsWith(PREFIX)) return null;
  try {
    const packed = JSON.parse(new TextDecoder().decode(fromText(fragment.slice(PREFIX.length)))) as Packed;
    const member = castMember(packed.s);
    if (!Number.isInteger(packed.k) || packed.k < 0 || packed.k > 0xffffffff) return null;
    if (!CATALOGUE.some((device) => device.id === packed.d)) return null;
    const events: UserEvent[] = (packed.e ?? []).map(([kind, at, third]) => {
      if (typeof kind !== 'string' || !(at >= 0)) throw new RangeError('An event of the link is not one.');
      // A question carries its answer, from 1 to 4; a sound its loudness.
      if (kind === 'question') return { kind, at, answer: Math.min(4, Math.max(1, Math.round(Number(third) || 1))) };
      return third === undefined ? { kind: kind as UserEvent['kind'], at } : { kind: kind as UserEvent['kind'], at, loudnessDb: third };
    });
    // A condition or a substance the engine does not know, or one out of its range, is no part of a night.
    const conditions: Condition[] = (packed.h ?? []).flatMap(([id, severity]) =>
      CONDITION_IDS.includes(id as ConditionId) && typeof severity === 'number' && severity > 0 && severity <= 1
        ? [{ id: id as ConditionId, severity }]
        : []
    );
    const substances: Substance[] = (packed.x ?? []).flatMap(([id, dose, takenAt]) =>
      SUBSTANCE_IDS.includes(id as SubstanceId) &&
      typeof dose === 'number' &&
      dose > 0 &&
      dose <= 6 &&
      /^\d{2}:\d{2}$/.test(String(takenAt))
        ? [{ id: id as SubstanceId, dose, takenAt }]
        : []
    );
    // A group the engine does not know, or a level out of its range, is no part of a night; one at a healthy
    // sleeper's level is not set at all. They are kept in the engine's own order.
    const groups: Levels = {};
    const set: unknown[] = Array.isArray(packed.g) ? packed.g : [];
    for (const group of GROUP_IDS) {
      const level = set.find((one): one is [string, unknown] => Array.isArray(one) && one[0] === group)?.[1];
      if (typeof level === 'number' && level >= 0 && level <= 2 && level !== 1) groups[group satisfies GroupId] = level;
    }
    const profile = { ...member.profile, ...known(packed.p, member.profile) };
    // The band as the link wore it, or in the size that fits and as designed where it says nothing.
    const fitted = fitFor(profile.headCircumferenceCm);
    return {
      setup: {
        sleeperId: member.id,
        profile,
        night: { ...ORDINARY_NIGHT, ...known(packed.n, ORDINARY_NIGHT) },
        seed: packed.k,
        deviceId: packed.d,
        fit: fitWithin({ ...fitted, ...known(packed.f, fitted) }),
        conditions,
        substances,
        mask: packed.q === 1,
        groups,
        events,
        ...(packed.l === 1 ? { signal: true } : {}),
        ...(packed.o === 'u' ? { loop: 'up' as const } : packed.o === 'd' ? { loop: 'down' as const } : {}),
        // A schedule the page does not offer is no part of a night.
        ...(packed.w === 20 || packed.w === 40 ? { wakeEvery: packed.w } : {})
      },
      view: { time: typeof packed.t === 'number' && packed.t > 0 ? packed.t : 0, compare: packed.c === 1 },
      otherModel: packed.m !== MODEL_VERSION
    };
  } catch {
    // Not a link, or one cut short on its way here.
    return null;
  }
}
