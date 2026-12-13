// A rat's day as a link. What makes the day (its number and the implant it is recorded through), when the lights come
// on, and where in the day the sender was looking go in the part of an address after the #. A day's link has a form of
// its own, `#day=`, so a person's links are read as they always were. It holds only what is not as a first day has
// it, and names the version of the model that made the day, since a later model may make another day of the same link.

import { MODEL_VERSION, RAT_IMPLANTS } from '@remulator/engine/rat';
import type { RatDaySetup } from '../engine/rat-protocol.ts';
import { fromLinkText, toLinkText } from '../lib/link-text.ts';

const FORM = 1;
const PREFIX = `#day=${FORM}.`;

/** The day a rat is first shown with. */
export const FIRST_DAY: RatDaySetup = { seed: 1, implant: 'rat-tethered', lightsOn: '07:00' };

/** A day in seconds. */
const DAY = 86_400;

/** What a link holds, with short names. */
interface Packed {
  /** The version of the model. */
  m: number;
  /** The sleeper: a rat. */
  s: 'rat';
  /** The day's number. */
  k: number;
  /** The implant, where it is not the tethered one. */
  i?: string;
  /** When the lights come on, where it is not 07:00. */
  l?: string;
  /** Where in the day the sender was looking, in seconds from lights-on. */
  t?: number;
}

export interface OpenedDay {
  setup: RatDaySetup;
  /** Seconds from lights-on. */
  time: number;
  /** True when the link was made by another version of the model: the day may not be the one that was shared. */
  otherModel: boolean;
}

export { isDayLink } from './is-day.ts';

/** The part of an address, from the # on, that opens this day at this moment. */
export function dayLinkOf(setup: RatDaySetup, time = 0): string {
  const packed: Packed = { m: MODEL_VERSION, s: 'rat', k: setup.seed };
  if (setup.implant !== FIRST_DAY.implant) packed.i = setup.implant;
  if (setup.lightsOn !== FIRST_DAY.lightsOn) packed.l = setup.lightsOn;
  if (time > 0) packed.t = Math.round(time);
  return PREFIX + toLinkText(packed);
}

/** The day a link opens, or null if the text is not a link to a day this version reads. A link is typed by strangers: what it holds is checked. */
export function openDayLink(fragment: string): OpenedDay | null {
  if (!fragment.startsWith(PREFIX)) return null;
  try {
    const packed = fromLinkText(fragment.slice(PREFIX.length)) as Partial<Packed>;
    if (packed.s !== 'rat' || !Number.isInteger(packed.k) || packed.k! < 0 || packed.k! > 0xffffffff) return null;
    // An implant the engine does not know, or a time that is not one, is no part of a day: the first day's stands.
    const implant = typeof packed.i === 'string' && Object.hasOwn(RAT_IMPLANTS, packed.i) ? packed.i : FIRST_DAY.implant;
    const lightsOn = typeof packed.l === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(packed.l) ? packed.l : FIRST_DAY.lightsOn;
    const time = typeof packed.t === 'number' && packed.t > 0 && packed.t <= DAY ? packed.t : 0;
    return { setup: { seed: packed.k!, implant, lightsOn }, time, otherModel: packed.m !== MODEL_VERSION };
  } catch {
    // Not a link, or one cut short on its way here.
    return null;
  }
}
