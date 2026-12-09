// How well each electrode of a device touches the head, second by second through the night.
//
// An electrode's impedance comes from what it is made of, the skin and the hair under it, how long
// it has been on, how the band sits and how hard it presses, and how the sleeper lies. It is a
// plain function of the night's score, the device and its fit, so it can be read at any moment
// without the moments before, and the page can read it without asking the engine.
//
// What a poor contact does to a channel (more noise, more wander, more mains hum, a line gone
// flat) is the lens's work; this says only how good the contact is.

import { cos, exp, pow, sin, TAU } from '../core/maths.ts';
import { normal, stream, STREAM, uniform } from '../core/rng.ts';
import { SITE_NAMES, siteDirection } from '../head/sites.ts';
import { scalpRadiusOf } from '../head/sphere.ts';
import { contact as cp, electrodes, fit as fp, hairCover as cover, hairLift as lift } from '../params/contact.ts';
import type { Score } from '../score/score.ts';
import type { ContactState, FitState, SleeperProfile } from '../types.ts';
import { numberOf, type Device, type Place } from './device.ts';
import { isWorn, landing, pressure, raisedMm } from './fit.ts';

export interface Contact {
  readonly places: readonly Place[];
  /** The input impedance of the device's amplifier, in megohms. */
  readonly inputMohm: number;
  /** What an electrode of the device's kind settles to on bare skin, in kΩ: the contact its own figures for noise are given at. */
  readonly settledKohm: number;
  /** The impedance of electrode `e` (its place in `places`) in a second of the night, in kΩ. */
  kohm(e: number, second: number): number;
  /** How much the skin under electrode `e` makes its potential wander on this night, against the usual. */
  restless(e: number): number;
  /** The same as a word. */
  state(e: number, second: number): ContactState;
  /** How far up the head (or, below nothing, down it) the sleeper's turns have carried a worn device by a second of the night, in millimetres. */
  ridden(second: number): number;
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

/** A number for each spot an electrode can lie on: what is drawn for the skin there is drawn by it. */
function spotOf(place: Place): number {
  return place === 'E1' ? SITE_NAMES.length : place === 'E2' ? SITE_NAMES.length + 1 : SITE_NAMES.indexOf(place);
}

/** How one who lies on the front has the head turned, as the two parts of the way down in the head's own axes: toward its left, and toward its front. */
const PRONE_ASIDE = sin((cp.proneTurn * TAU) / 360);
const PRONE_AHEAD = cos((cp.proneTurn * TAU) / 360);

/**
 * How far a place on the head is toward what the sleeper lies on, from straight up (-1) to
 * straight down (1), for a way of lying: on the back (0), the left side (1), the right side (2)
 * or the front (3). `direction` is the way to the place from the middle of the head: the left
 * ear at +X, the face at +Z. On the front the head lies turned to the right, so that what is
 * under the sleeper is the left of the head, and a little of its front. One who sits (4) lies
 * on nothing.
 */
export function underWhenLying(position: number, direction: readonly [number, number, number]): number {
  if (position === 0) return -direction[2];
  if (position === 1) return direction[0];
  if (position === 2) return -direction[0];
  if (position === 3) return PRONE_ASIDE * direction[0] + PRONE_AHEAD * direction[2];
  return 0;
}

/**
 * How much hair lies between an electrode and the scalp, from 0 (bare skin) to 1 (a full, thick
 * head of hair). `raised` is how far above its designed place the electrode sits, in millimetres:
 * a band pushed up the forehead carries its electrodes into the hair.
 */
export function hairUnder(place: Place, hair: SleeperProfile['hair'], raised = 0): number {
  // Long hair lies over the scalp as short hair does not: a crop of a few millimetres is half bare.
  const lying = hair.lengthCm >= 2 ? 1 : 0.5 + 0.25 * hair.lengthCm;
  const full = Math.min(1, cover[hair.style] * lift[hair.type] * (0.4 + 0.6 * hair.density) * lying);
  const into = raised > 0 ? Math.min(1, raised / fp.hairlineMm) : 0;
  if (BARE.has(place)) return full * into;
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

export function createContact(score: Score, device: Device, places: readonly Place[], fit: FitState): Contact {
  const kind = electrodes[device.electrode];
  const sleeper = score.config.sleeper;
  const run = score.drivers;
  const last = run.seconds - 1;
  const inputMohm =
    device.inputImpedanceMohm ?? (device.electrode === 'gel-cup' || device.electrode === 'saline-felt' ? cp.inputMohmLab : cp.inputMohmDry);
  const worn = isWorn(device);
  const radius = scalpRadiusOf(sleeper.headCircumferenceCm / 100);

  // How hard the band presses: from loose, through as designed, to tight.
  const pressed = worn ? pressure(fit, sleeper.headCircumferenceCm) : 0.5;
  const press = pressed < 0.5 ? pow(cp.pressLoose, 1 - 2 * pressed) : pow(cp.pressTight, 2 * pressed - 1);

  // What is fixed for the night at each electrode: the skin of the spot it lies on, and how far
  // up the head the fit has carried it.
  const skin = stream(score.config.seed, STREAM.contact, 0);
  const spots = places.map(spotOf);
  const own = spots.map((spot) => exp(cp.spread * normal(skin, spot, 0)));
  const restless = spots.map((spot) => exp(cp.quickSpread * normal(skin, spot, 1)));
  const designed = places.map((place) => (place === 'E1' || place === 'E2' ? null : siteDirection(place)));
  const raised = designed.map((direction) => (worn && direction ? raisedMm(direction, landing(direction, fit, radius), radius) : 0));

  // Each time the sleeper turns over, a worn device shifts: it rides a little up or down the head,
  // and its electrodes have some of their settling to do again.
  const shifts = stream(score.config.seed, STREAM.contact, 2, numberOf(device));
  const turns: number[] = [];
  const ridden: number[] = [];
  if (worn) {
    const { count, columns } = run.moves;
    let riding = 0;
    for (let m = 0; m < count; m += 1) {
      if (columns.from[m] === columns.to[m]) continue;
      const at = Math.floor(columns.start[m]!);
      riding = fp.slipKept * riding + fp.slipMm * normal(shifts, at, 0);
      turns.push(at);
      ridden.push(riding);
    }
  }
  /** How many turns have begun by a second of the night. */
  function turnsBy(second: number): number {
    let low = 0;
    let high = turns.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (turns[middle]! <= second) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  const settleSeconds = 60 * kind.settleMinutes;
  const freshTimes = kind.fresh / kind.settled - 1;

  function kohm(e: number, second: number): number {
    const t = second < 0 ? 0 : second > last ? last : second;
    const turned = turnsBy(t);
    // It settles as the skin warms under it, and has some of that to do again after each turn.
    let unsettled = exp(-t / settleSeconds);
    for (let i = turned - 1; i >= 0; i -= 1) {
      const since = t - turns[i]!;
      if (since > 8 * settleSeconds) break;
      unsettled += cp.reseat * uniform(shifts, turns[i]!, 1 + spots[e]!) * exp(-since / settleSeconds);
    }
    const settling = 1 + freshTimes * (unsettled > 1 ? 1 : unsettled);
    // A felt dries.
    const drying = kind.dryMinutes === Infinity ? 1 : exp(t / (60 * kind.dryMinutes));
    // The hair under it, where the band has ridden to.
    const over = 1 + (kind.hairTimes - 1) * hairUnder(places[e]!, sleeper.hair, raised[e]! + (turned > 0 ? ridden[turned - 1]! : 0));
    // An electrode the sleeper lies on is pressed to the head, and the band pulls away from the side that is up.
    let lying = 1;
    const direction = designed[e];
    if (worn && direction) {
      const position = run.position[t]!;
      const under = underWhenLying(position, direction);
      if (under > 0.35) lying = cp.lainOn;
      else if (under < -0.35 && position !== 0) lying = cp.lifted;
    }
    const value = kind.settled * own[e]! * press * over * settling * drying * lying;
    return value > 20000 ? 20000 : value;
  }

  return {
    places,
    inputMohm,
    settledKohm: kind.settled,
    kohm,
    restless: (e) => restless[e]!,
    state(e, second) {
      const share = kohm(e, second) / (inputMohm * 1000);
      return share <= cp.good ? 'good' : share <= cp.fair ? 'fair' : share <= cp.poor ? 'poor' : 'off';
    },
    ridden(second) {
      const turned = turnsBy(second < 0 ? 0 : second > last ? last : second);
      return turned > 0 ? ridden[turned - 1]! : 0;
    }
  };
}
