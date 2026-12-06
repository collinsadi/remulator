// How well each electrode of a device touches the head, second by second through the night.
//
// An electrode's impedance comes from what it is made of, the hair under it, how long it has been
// on, how tightly the band is worn, and how the sleeper lies. It is a plain function of the night's
// score, the device and its fit, so it can be read at any moment without the moments before, and
// the page can read it without asking the engine.
//
// What a poor contact does to a channel (more noise, more wander, more mains hum, a line gone
// flat) is the lens's work; this says only how good the contact is.

import { exp, pow } from '../core/maths.ts';
import { normal, stream, STREAM } from '../core/rng.ts';
import { siteDirection } from '../head/sites.ts';
import { contact as cp, electrodes, hairCover as cover } from '../params/contact.ts';
import type { Score } from '../score/score.ts';
import type { ContactState, FitState, SleeperProfile } from '../types.ts';
import type { Device, Place } from './device.ts';

export interface Contact {
  readonly places: readonly Place[];
  /** The input impedance of the device's amplifier, in megohms. */
  readonly inputMohm: number;
  /** The impedance of electrode `e` (its place in `places`) in a second of the night, in kΩ. */
  kohm(e: number, second: number): number;
  /** The same as a word. */
  state(e: number, second: number): ContactState;
}

/** The sites that lie on bare skin in everyone: the forehead under the hairline, and behind the ears. */
const BARE = new Set<Place>([
  'Nz',
  'Fpz',
  'Fp1',
  'Fp2',
  'E1',
  'E2',
  'M1',
  'M2',
  'TP9',
  'TP10',
  'LPA',
  'RPA',
  'T9',
  'T10',
  'F9',
  'F10',
  'FT9',
  'FT10'
]);
/** The sites at the hairline: bare in some, under the first of the hair in others. */
const HAIRLINE = new Set<Place>(['AF7', 'AF8', 'AFz', 'AF3', 'AF4', 'F7', 'F8']);

/**
 * How much hair lies between an electrode and the scalp, from 0 (bare skin) to 1 (a full, thick
 * head of hair). `raisedMm` is how far above its designed place the band sits: a band pushed up
 * the forehead carries its electrodes into the hair.
 */
export function hairUnder(place: Place, hair: SleeperProfile['hair'], raisedMm = 0): number {
  // Long hair lies over the scalp as short hair does not: a crop of a few millimetres is half bare.
  const full = cover[hair.style] * (0.4 + 0.6 * hair.density) * (hair.lengthCm >= 2 ? 1 : 0.5 + 0.25 * hair.lengthCm);
  const into = raisedMm > 0 ? Math.min(1, raisedMm / 25) : 0;
  if (BARE.has(place)) return full * into * (place === 'M1' || place === 'M2' || place === 'TP9' || place === 'TP10' ? 0 : 1);
  if (HAIRLINE.has(place)) return full * Math.min(1, 0.25 + into);
  return full;
}

/** The places on the head a device has electrodes at, in the order its channels name them. */
export function electrodePlaces(device: Device): Place[] {
  const places: Place[] = [];
  for (const channel of device.channels) {
    if (channel.kind !== 'head') continue;
    if (!channel.plus || !channel.minus) throw new RangeError(`Channel ${channel.label} needs two places on the head.`);
    for (const place of [channel.plus, channel.minus]) if (!places.includes(place)) places.push(place);
  }
  return places;
}

/** A band as it was designed to sit. */
export const AS_DESIGNED: FitState = { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 };

export function createContact(score: Score, device: Device, places: readonly Place[], fit: FitState): Contact {
  const kind = electrodes[device.electrode];
  const hair = score.config.sleeper.hair;
  const run = score.drivers;
  const last = run.seconds - 1;
  const inputMohm =
    device.inputImpedanceMohm ?? (device.electrode === 'gel-cup' || device.electrode === 'saline-felt' ? cp.inputMohmLab : cp.inputMohmDry);
  const worn = device.electrode !== 'gel-cup';

  // How tightly the band is worn: from loose, through as designed, to tight.
  const tension = fit.tension < 0 ? 0 : fit.tension > 1 ? 1 : fit.tension;
  const press = tension < 0.5 ? pow(cp.pressLoose, 1 - 2 * tension) : pow(cp.pressTight, 2 * tension - 1);

  // What is fixed for the night, for each electrode: its own quirk, and the hair under it.
  const draws = stream(score.config.seed, STREAM.contact);
  const fixed = places.map((place, e) => {
    const own = exp(cp.spread * normal(draws, e, 0));
    const over = 1 + (kind.hairTimes - 1) * hairUnder(place, hair, worn ? fit.heightMm : 0);
    return kind.settled * own * over * (worn ? press : 1);
  });
  // Where each electrode lies: to the sleeper's left, right, front or back, for what lying on it does.
  const lies = places.map((place) => (place === 'E1' || place === 'E2' ? null : siteDirection(place)));

  function kohm(e: number, second: number): number {
    const t = second < 0 ? 0 : second > last ? last : second;
    // It settles as the skin warms, and a felt dries.
    const settling = 1 + (kind.fresh / kind.settled - 1) * exp(-t / (60 * kind.settleMinutes));
    const drying = kind.dryMinutes === Infinity ? 1 : exp(t / (60 * kind.dryMinutes));
    let lying = 1;
    const direction = lies[e];
    if (worn && direction) {
      // The frame: +X toward the left ear, +Z forward. Positions: back, left, right, front, upright.
      const position = run.position[t]!;
      const under =
        position === 1 ? direction[0] : position === 2 ? -direction[0] : position === 0 ? -direction[2] : position === 3 ? direction[2] : 0;
      if (under > 0.35) lying = cp.lainOn;
      else if (under < -0.35 && position !== 0) lying = cp.lifted;
    }
    const value = fixed[e]! * settling * drying * lying;
    return value > 20000 ? 20000 : value;
  }

  return {
    places,
    inputMohm,
    kohm,
    state(e, second) {
      const share = kohm(e, second) / (inputMohm * 1000);
      return share <= cp.good ? 'good' : share <= cp.fair ? 'fair' : share <= cp.poor ? 'poor' : 'off';
    }
  };
}
