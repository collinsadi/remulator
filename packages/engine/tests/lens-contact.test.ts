import { describe, expect, it } from 'vitest';
import { DRY_HEADBAND, FOREHEAD_BAND, FRONTAL_BAND, LAB, PAIRED_BAND, SALINE_HEADSET } from '../src/devices.ts';
import { createContact, electrodePlaces, hairUnder } from '../src/lens/contact.ts';
import { fitFor } from '../src/lens/fit.ts';
import type { Device } from '../src/lens/device.ts';
import { createLens } from '../src/lens/lens.ts';
import { createNight } from '../src/night.ts';
import { buildScore } from '../src/score/score.ts';
import { createSources } from '../src/synth/sources.ts';
import type { FitState, SleeperProfile } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';
import { bandPower } from './measure.ts';

const HOUR = 3600;
const config = ordinaryNight(9);
const score = buildScore(config);
/** A band of the size that fits this sleeper, worn as designed. */
const AS_DESIGNED = fitFor(config.sleeper.headCircumferenceCm);
const hair = (style: SleeperProfile['hair']['style'], lengthCm = 20, density = 0.8): SleeperProfile['hair'] => ({
  type: 'curly',
  style,
  density,
  lengthCm
});
/** The same night for a sleeper with other hair. */
const withHair = (style: SleeperProfile['hair']['style'], lengthCm?: number) =>
  buildScore({ ...config, sleeper: { ...config.sleeper, hair: hair(style, lengthCm) } });
const contactOf = (device: Device, fit: FitState = AS_DESIGNED, of = score) => createContact(of, device, electrodePlaces(device), fit);
/** The middle impedance of a device's electrodes at a moment. */
const middle = (device: Device, second: number, fit?: FitState, of = score): number => {
  const contact = contactOf(device, fit, of);
  const all = contact.places.map((_, e) => contact.kohm(e, second)).sort((a, b) => a - b);
  return all[Math.floor(all.length / 2)]!;
};

describe('how a band is worn as the night goes on', () => {
  const night = createNight(config);
  const turns: number[] = [];
  const moves = night.score.drivers.moves;
  for (let m = 0; m < moves.count; m += 1)
    if (moves.columns.from[m] !== moves.columns.to[m]) turns.push(Math.floor(moves.columns.start[m]!));

  it('rides a little up or down the head each time the sleeper turns over, and not between', () => {
    expect(turns.length).toBeGreaterThan(3);
    const lens = { device: FOREHEAD_BAND.id, fit: AS_DESIGNED, room: config.night.room };
    // Until the first turn it is as it was put on: the very fit it was given.
    expect(night.wornAt(lens, 0)).toBe(lens.fit);
    expect(night.wornAt(lens, turns[0]! - 1)).toBe(lens.fit);
    const heights = turns.map((at) => night.wornAt(lens, at).heightMm - AS_DESIGNED.heightMm);
    turns.forEach((at, which) => {
      const next = turns[which + 1] ?? night.duration;
      // It has moved at the turn, by millimetres, and stays there until the next.
      expect(heights[which]).not.toBe(which === 0 ? 0 : heights[which - 1]);
      expect(Math.abs(heights[which]!)).toBeLessThan(12);
      expect(night.wornAt(lens, next - 1).heightMm - AS_DESIGNED.heightMm).toBe(heights[which]);
      // Nothing else of how it is worn changes.
      expect({ ...night.wornAt(lens, at), heightMm: 0 }).toEqual({ ...AS_DESIGNED, heightMm: 0 });
    });
    expect(Math.max(...heights.map(Math.abs))).toBeGreaterThan(0.5);
    // It is the same shift the contact is worked out with.
    const contact = contactOf(FOREHEAD_BAND);
    expect(contact.ridden(turns[1]!)).toBe(heights[1]);
  });

  it('does not move at all where the electrodes are glued on', () => {
    const lens = { device: LAB.id, fit: AS_DESIGNED, room: config.night.room };
    for (const at of [0, ...turns, night.duration - 1]) expect(night.wornAt(lens, at)).toBe(lens.fit);
  });
});

describe('how well an electrode touches the head', () => {
  it('is low and flat all night for the gel cups of a laboratory', () => {
    const contact = contactOf(LAB);
    for (let e = 0; e < contact.places.length; e += 1) {
      const [early, late] = [contact.kohm(e, 600), contact.kohm(e, 7.5 * HOUR)];
      expect(early).toBeLessThan(10);
      expect(early).toBeGreaterThan(1.5);
      expect(Math.abs(late / early - 1)).toBeLessThan(0.02);
      expect(contact.state(e, 4 * HOUR)).toBe('good');
    }
    expect(middle(LAB, 600)).toBeLessThan(5.5);
  });

  it('is a hundred kilohms or more for a dry electrode, and better once the skin has warmed', () => {
    for (const device of [FOREHEAD_BAND, DRY_HEADBAND]) {
      const [fresh, settled] = [middle(device, 0), middle(device, HOUR)];
      expect(settled).toBeGreaterThan(60);
      expect(settled).toBeLessThan(700);
      expect(fresh).toBeGreaterThan(2 * settled);
    }
    expect(middle(FRONTAL_BAND, HOUR)).toBeLessThan(40);
  });

  it('is no longer good within the hour as a saline felt dries, and is gone before morning', () => {
    const contact = contactOf(SALINE_HEADSET);
    const e = contact.places.indexOf('F3');
    const at = (minutes: number): number => contact.kohm(e, minutes * 60);
    expect(at(5)).toBeLessThan(60);
    expect(at(60)).toBeGreaterThan(1.7 * at(5));
    expect(at(120)).toBeGreaterThan(1.7 * at(60));
    const states = [5, 75, 240, 420].map((minutes) => contact.state(e, minutes * 60));
    expect(states[0]).toBe('good');
    expect(states[1]).not.toBe('good');
    expect(states[3]).toBe('off');
    // Worse is never followed by better: a felt does not wet itself.
    const order = ['good', 'fair', 'poor', 'off'];
    for (let i = 1; i < states.length; i += 1) expect(order.indexOf(states[i]!)).toBeGreaterThanOrEqual(order.indexOf(states[i - 1]!));
  });

  it('is worse over hair, far more for fabric than for pins, and not at all on the forehead', () => {
    expect(hairUnder('O1', hair('shaved'))).toBe(0);
    expect(hairUnder('O1', hair('loose'))).toBeGreaterThan(hairUnder('O1', hair('cornrows')));
    expect(hairUnder('O1', hair('loose'))).toBeGreaterThan(hairUnder('O1', hair('short-crop', 1)));
    expect(hairUnder('Fpz', hair('loose'))).toBe(0);
    expect(hairUnder('TP9', hair('loose'))).toBe(0);
    expect(hairUnder('AF7', hair('loose'))).toBeGreaterThan(0);
    expect(hairUnder('AF7', hair('loose'))).toBeLessThan(hairUnder('O1', hair('loose')));
    // A band pushed up the forehead carries its electrodes into the hair.
    expect(hairUnder('Fpz', hair('loose'), 20)).toBeGreaterThan(0.3);

    const back = (device: Device, of: typeof score): number => {
      const contact = contactOf(device, AS_DESIGNED, of);
      return contact.kohm(contact.places.indexOf('O1'), HOUR);
    };
    const [bare, covered] = [withHair('shaved'), withHair('loose')];
    const pins = back(DRY_HEADBAND, covered) / back(DRY_HEADBAND, bare);
    const fabric: Device = { ...DRY_HEADBAND, id: 'fabric', electrode: 'dry-fabric' };
    const cloth = back(fabric, covered) / back(fabric, bare);
    expect(pins).toBeGreaterThan(1.3);
    expect(cloth).toBeGreaterThan(2 * pins);
    // The forehead band's electrodes sit under the hairline and behind the ears: hair changes little.
    expect(middle(FOREHEAD_BAND, HOUR, AS_DESIGNED, covered) / middle(FOREHEAD_BAND, HOUR, AS_DESIGNED, bare)).toBeLessThan(1.6);
  });

  it('is worse for a loose band and a little better for a tight one', () => {
    const fit = (tension: number): FitState => ({ ...AS_DESIGNED, tension });
    expect(middle(FOREHEAD_BAND, HOUR, fit(0))).toBeGreaterThan(2 * middle(FOREHEAD_BAND, HOUR, fit(0.5)));
    expect(middle(FOREHEAD_BAND, HOUR, fit(1))).toBeLessThan(middle(FOREHEAD_BAND, HOUR, fit(0.5)));
    // Gel cups are glued on: how a band is worn means nothing to them.
    expect(middle(LAB, HOUR, fit(0))).toBe(middle(LAB, HOUR, fit(0.5)));
  });

  it('is the same whenever it is asked, and is told to a view of the night without a signal being made', () => {
    const night = createNight(config);
    const lens = { device: 'forehead-4', fit: AS_DESIGNED, room: config.night.room };
    const told = night.contact(lens, HOUR);
    expect(told.map((one) => one.place)).toEqual(['TP9', 'Fpz', 'AF7', 'AF8', 'TP10']);
    expect(night.contact(lens, HOUR)).toEqual(told);
    const direct = contactOf(FOREHEAD_BAND);
    expect(told[2]).toEqual({ place: 'AF7', kohm: direct.kohm(2, HOUR), state: direct.state(2, HOUR) });
  });
});

describe('what a poor contact does to a channel', () => {
  const sources = createSources(score);
  const room = config.night.room;
  const at = Math.floor((1.5 * HOUR) / 4);
  const fast = (signal: Float32Array, rate = 256): number => bandPower(signal, rate, 70, 110);
  const mains = (signal: Float32Array, rate = 256): number => bandPower(signal, rate, 49.5, 50.5);

  it('adds noise and mains hum when the band is loose', () => {
    const [snug, loose] = [
      createLens(sources, FOREHEAD_BAND, room, AS_DESIGNED),
      createLens(sources, FOREHEAD_BAND, room, { ...AS_DESIGNED, tension: 0 })
    ];
    // Over half a minute, so that it is the level that is compared and not one stretch of noise.
    const over = (lens: typeof snug, measure: (signal: Float32Array) => number): number => {
      let sum = 0;
      for (let k = 0; k < 8; k += 1) sum += measure(lens.block(at + k)[1]!);
      return sum;
    };
    // The muscles of the forehead are in that band too, and do not change: the electrodes' own noise is what grows.
    expect(over(loose, fast)).toBeGreaterThan(1.1 * over(snug, fast));
    expect(over(loose, mains)).toBeGreaterThan(2 * over(snug, mains));
  });

  it('shows nothing of the head once an electrode has come off', () => {
    const lens = createLens(sources, SALINE_HEADSET, room);
    const early = lens.block(Math.floor(600 / 4));
    const late = lens.block(Math.floor((7.5 * HOUR) / 4));
    expect(Math.max(...early[2]!.map(Math.abs))).toBeGreaterThan(1);
    for (const signal of late) expect(Math.max(...signal.map(Math.abs))).toBe(0);
    // A device that rails shows the end of its range.
    const dried: Device = { ...SALINE_HEADSET, id: 'railing', whenOff: 'rail' };
    expect(createLens(sources, dried, room).block(Math.floor((7.5 * HOUR) / 4))[0]![10]).toBeCloseTo(4200, 0);
  });

  it('throws the channels of a laboratory about too, for as long as the sleeper moves', () => {
    const moves = score.drivers.moves;
    const lab = createLens(sources, LAB, room);
    const spread = (from: number, to: number): number => {
      const [first, last] = [Math.floor(from / 4), Math.floor(to / 4)];
      const all: number[] = [];
      for (let index = first; index <= last; index += 1) {
        const block = lab.block(index)[0]!;
        for (let n = 0; n < block.length; n += 1) {
          const at = index * 4 + n / 256;
          if (at >= from && at < to) all.push(block[n]!);
        }
      }
      return Math.max(...all) - Math.min(...all);
    };
    let [during, before] = [0, 0];
    let counted = 0;
    for (let m = 0; m < moves.count; m += 1) {
      const [start, length] = [moves.columns.start[m]!, moves.columns.duration[m]!];
      if (start < 120 || start > score.seconds - 120) continue;
      during += spread(start, start + length + 2);
      before += spread(start - 60, start - 60 + length + 2);
      counted += 1;
    }
    expect(counted).toBeGreaterThan(5);
    // The leads are pulled and the electrodes shifted: the trace swings far wider than a minute before.
    expect(during / counted).toBeGreaterThan(1.6 * (before / counted));
    expect(during / counted).toBeGreaterThan(80);
  });

  it('wanders under a dry electrode, slowly: under 1 Hz and not above', () => {
    // The same band with cups of gel for electrodes: what the dry ones add is what differs.
    const dry = createLens(sources, PAIRED_BAND, room);
    const gel = createLens(sources, { ...PAIRED_BAND, electrode: 'gel-cup' } as Device, room);
    const moves = score.drivers.moves;
    const still = (index: number): boolean => {
      for (let m = 0; m < moves.count; m += 1) if (Math.abs(moves.columns.start[m]! - index * 4) < 40) return false;
      return true;
    };
    let [slowDry, slowGel, fastDry, fastGel, counted] = [0, 0, 0, 0, 0];
    for (let index = 1200; index < 1500; index += 1) {
      if (!still(index)) continue;
      const [a, b] = [dry.block(index)[0]!, gel.block(index)[0]!];
      slowDry += bandPower(a, 256, 0.5, 1);
      slowGel += bandPower(b, 256, 0.5, 1);
      fastDry += bandPower(a, 256, 1.5, 4);
      fastGel += bandPower(b, 256, 1.5, 4);
      counted += 1;
    }
    expect(counted).toBeGreaterThan(150);
    // Tens of square microvolts from 0.5 to 1 Hz, as a dry band shows of its own on real nights.
    expect((slowDry - slowGel) / counted).toBeGreaterThan(10);
    expect((slowDry - slowGel) / counted).toBeLessThan(400);
    // And next to nothing from 1.5 Hz up.
    expect(Math.abs(fastDry - fastGel) / fastGel).toBeLessThan(0.1);
  });

  it('wanders more over one spot of skin than over another', () => {
    const contact = contactOf(FOREHEAD_BAND);
    const all = contact.places.map((_, e) => contact.restless(e));
    for (const one of all) {
      expect(one).toBeGreaterThan(0.1);
      expect(one).toBeLessThan(10);
    }
    expect(new Set(all).size).toBe(all.length);
    // The skin is the sleeper's: another night of another sleeper has other skin.
    const other = createContact(buildScore(ordinaryNight(10)), FOREHEAD_BAND, electrodePlaces(FOREHEAD_BAND), AS_DESIGNED);
    expect(other.restless(0)).not.toBe(contact.restless(0));
  });

  it('knocks every electrode of a worn device when the sleeper moves', () => {
    const moves = score.drivers.moves;
    expect(moves.count).toBeGreaterThan(0);
    const when = moves.columns.start[Math.floor(moves.count / 2)]!;
    const index = Math.floor((when + 0.5) / 4);
    const band = createLens(sources, FRONTAL_BAND, room);
    const swing = (block: Float32Array[]): number => Math.max(...block[0]!) - Math.min(...block[0]!);
    const still = Math.min(swing(band.block(index - 20)), swing(band.block(index + 20)));
    expect(swing(band.block(index)) + swing(band.block(index + 1))).toBeGreaterThan(still);
  });
});
