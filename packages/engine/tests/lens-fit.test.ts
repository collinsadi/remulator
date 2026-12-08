import { describe, expect, it } from 'vitest';
import { FOREHEAD_BAND, FRONTAL_BAND, LAB } from '../src/devices.ts';
import { siteDirection, type SiteName } from '../src/head/sites.ts';
import { scalpRadiusOf } from '../src/head/sphere.ts';
import { dot } from '../src/head/vector.ts';
import { createContact, electrodePlaces, underWhenLying } from '../src/lens/contact.ts';
import type { Device } from '../src/lens/device.ts';
import { AS_DESIGNED, fitFor, isWorn, landing, pressure, raisedMm, sizeFor } from '../src/lens/fit.ts';
import { landings } from '../src/lens/landings.ts';
import { createNight } from '../src/night.ts';
import { buildScore } from '../src/score/score.ts';
import type { FitState, Lens, SleeperProfile } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';

const HOUR = 3600;
const RADIUS = scalpRadiusOf(0.56);
const worn = (change: Partial<FitState>): FitState => ({ ...AS_DESIGNED, ...change });

describe('where a band lands', () => {
  const front = siteDirection('Fpz');
  const back = siteDirection('Oz');
  const left = siteDirection('T7');

  it('is where it was designed to, worn as designed', () => {
    for (const place of ['Fpz', 'AF7', 'TP10', 'O1'] as const) {
      const [a, b] = [landing(siteDirection(place), AS_DESIGNED, RADIUS), siteDirection(place)];
      expect(dot(a, b)).toBeCloseTo(1, 12);
    }
    expect(isWorn(FOREHEAD_BAND)).toBe(true);
    expect(isWorn(LAB)).toBe(false);
  });

  it('slides up the head by the height it is worn above its place', () => {
    for (const direction of [front, back, left]) {
      const landed = landing(direction, worn({ heightMm: 12 }), RADIUS);
      expect(raisedMm(direction, landed, RADIUS)).toBeCloseTo(12, 6);
      // Straight up: it stays over the same side of the head.
      expect(Math.sign(landed[0])).toBe(Math.sign(Math.round(direction[0] * 1e9)));
    }
    expect(raisedMm(front, landing(front, worn({ heightMm: -8 }), RADIUS), RADIUS)).toBeCloseTo(-8, 6);
  });

  it('lifts its front and lowers its back when tilted', () => {
    const tilted = worn({ tiltDeg: 10 });
    expect(raisedMm(front, landing(front, tilted, RADIUS), RADIUS)).toBeGreaterThan(10);
    expect(raisedMm(back, landing(back, tilted, RADIUS), RADIUS)).toBeLessThan(-10);
    // The sides are on the axis it tilts about, and hardly move.
    expect(Math.abs(raisedMm(left, landing(left, tilted, RADIUS), RADIUS))).toBeLessThan(2);
  });

  it('carries its front toward the left of the sleeper when turned, and keeps every electrode at its height', () => {
    const turned = landing(front, worn({ turnDeg: 20 }), RADIUS);
    expect(turned[0]).toBeGreaterThan(0.2);
    expect(turned[1]).toBeCloseTo(front[1], 12);
    expect(landing(front, worn({ turnDeg: -20 }), RADIUS)[0]).toBeCloseTo(-turned[0], 12);
    // A quarter turn puts the front of the band over the left ear.
    const quarter = landing(front, worn({ turnDeg: 90 }), RADIUS);
    expect(quarter[2]).toBeCloseTo(0, 9);
    expect(quarter[0]).toBeGreaterThan(0);
  });
});

describe('how hard a band presses', () => {
  it('is what the wearer set, on the head the band was made for', () => {
    expect(pressure(worn({ tension: 0.3 }), 56.5)).toBeCloseTo(0.3, 12);
    expect(pressure(worn({ size: 'S', tension: 0.3 }), 54)).toBeCloseTo(0.3, 12);
    expect(pressure(worn({ size: 'L', tension: 0.3 }), 59)).toBeCloseTo(0.3, 12);
  });

  it('is more on a larger head and in a smaller size, and stays between loose and tight', () => {
    expect(pressure(AS_DESIGNED, 59)).toBeGreaterThan(pressure(AS_DESIGNED, 55));
    expect(pressure(worn({ size: 'S' }), 57)).toBeGreaterThan(pressure(worn({ size: 'M' }), 57));
    expect(pressure(worn({ size: 'M' }), 57)).toBeGreaterThan(pressure(worn({ size: 'L' }), 57));
    expect(pressure(worn({ size: 'S', tension: 1 }), 62)).toBe(1);
    expect(pressure(worn({ size: 'L', tension: 0 }), 52)).toBe(0);
  });

  it('is nearest to what was set in the size made for the nearest head', () => {
    expect([52, 54.5, 55.5, 57, 58, 61].map(sizeFor)).toEqual(['S', 'S', 'M', 'M', 'L', 'L']);
    for (const head of [53, 55, 56, 57.5, 58.5, 60]) {
      const fitted = Math.abs(pressure(fitFor(head), head) - 0.5);
      for (const size of ['S', 'M', 'L']) expect(fitted).toBeLessThanOrEqual(Math.abs(pressure(worn({ size }), head) - 0.5) + 1e-12);
    }
  });
});

describe('what the fit does to contact', () => {
  const config = ordinaryNight(9);
  const hairy: SleeperProfile['hair'] = { type: 'wavy', style: 'loose', density: 0.8, lengthCm: 30 };
  const shaved: SleeperProfile['hair'] = { type: 'straight', style: 'shaved', density: 0, lengthCm: 0 };
  const nightOf = (hair: SleeperProfile['hair'], headCircumferenceCm = config.sleeper.headCircumferenceCm) =>
    buildScore({ ...config, sleeper: { ...config.sleeper, hair, headCircumferenceCm } });
  const [bare, covered] = [nightOf(shaved), nightOf(hairy)];
  const contactOf = (device: Device, fit: FitState, of = bare) => createContact(of, device, electrodePlaces(device), fit);
  const at = (device: Device, place: string, second: number, fit: FitState, of = bare): number => {
    const contact = contactOf(device, fit, of);
    return contact.kohm(contact.places.indexOf(place as never), second);
  };

  it('leaves the night alone: hair and head size change what a band hears, not how the sleeper sleeps', () => {
    expect(Array.from(covered.labels.stages)).toEqual(Array.from(bare.labels.stages));
    expect(covered.spindles.count).toBe(bare.spindles.count);
  });

  it('carries the electrodes of the forehead into the hair when the band is worn high or tilted back', () => {
    for (const change of [{ heightMm: 15 }, { tiltDeg: 12 }]) {
      const [high, designed] = [
        at(FOREHEAD_BAND, 'Fpz', 4 * HOUR, worn(change), covered),
        at(FOREHEAD_BAND, 'Fpz', 4 * HOUR, AS_DESIGNED, covered)
      ];
      expect(high).toBeGreaterThan(1.5 * designed);
      // On a shaved head there is no hair to ride into.
      expect(at(FOREHEAD_BAND, 'Fpz', 4 * HOUR, worn(change))).toBeCloseTo(at(FOREHEAD_BAND, 'Fpz', 4 * HOUR, AS_DESIGNED), 9);
    }
  });

  it('is better in a size too small than in one too large', () => {
    const small = at(FOREHEAD_BAND, 'AF7', 2 * HOUR, worn({ size: 'S' }));
    const large = at(FOREHEAD_BAND, 'AF7', 2 * HOUR, worn({ size: 'L' }));
    expect(large).toBeGreaterThan(1.2 * small);
    // A laboratory's cups are glued on: nothing about a band applies.
    expect(at(LAB, 'C4', 2 * HOUR, worn({ size: 'L', tension: 0, heightMm: 20 }))).toBe(at(LAB, 'C4', 2 * HOUR, AS_DESIGNED));
  });

  it('is lain on at the side of the head that is down: on the front that is the left, the head being turned', () => {
    const way = (place: SiteName): readonly [number, number, number] => siteDirection(place);
    const [BACK, LEFT, RIGHT, FRONT, UPRIGHT] = [0, 1, 2, 3, 4];
    // On the back the back of the head is down; on a side, that side's ear.
    expect(underWhenLying(BACK, way('Oz'))).toBeGreaterThan(0.9);
    expect(underWhenLying(BACK, way('Fpz'))).toBeLessThan(-0.9);
    expect(underWhenLying(LEFT, way('T7'))).toBeGreaterThan(0.9);
    expect(underWhenLying(LEFT, way('T8'))).toBeLessThan(-0.9);
    expect(underWhenLying(RIGHT, way('T8'))).toBeGreaterThan(0.9);
    // On the front nobody lies with the face straight down. The head is turned to the right: the
    // left of the head is lain on, the forehead partly, and the right and the back are up.
    expect(underWhenLying(FRONT, way('T7'))).toBeGreaterThan(0.8);
    expect(underWhenLying(FRONT, way('TP9'))).toBeGreaterThan(0.35);
    expect(underWhenLying(FRONT, way('AF7'))).toBeGreaterThan(0.35);
    expect(underWhenLying(FRONT, way('Fpz'))).toBeGreaterThan(0.35);
    expect(underWhenLying(FRONT, way('Fpz'))).toBeLessThan(0.6);
    expect(underWhenLying(FRONT, way('TP10'))).toBeLessThan(-0.35);
    expect(underWhenLying(FRONT, way('T8'))).toBeLessThan(-0.8);
    expect(Math.abs(underWhenLying(FRONT, way('AF8')))).toBeLessThan(0.35);
    // One who sits lies on nothing.
    for (const place of ['Fpz', 'Oz', 'T7', 'T8'] as const) expect(underWhenLying(UPRIGHT, way(place))).toBe(0);
  });

  it('has some of its settling to do again each time the sleeper turns over', () => {
    const moves = bare.drivers.moves;
    // The turns of the night that are not onto the front, where the forehead itself is lain on.
    const turns: number[] = [];
    for (let m = 0; m < moves.count; m += 1) {
      const [from, to] = [moves.columns.from[m]!, moves.columns.to[m]!];
      if (from !== to && from !== 3 && to !== 3 && moves.columns.start[m]! > HOUR) turns.push(Math.floor(moves.columns.start[m]!));
    }
    expect(turns.length).toBeGreaterThan(2);
    const contact = contactOf(FOREHEAD_BAND, AS_DESIGNED);
    const fpz = contact.places.indexOf('Fpz');
    let grew = 0;
    for (const turn of turns) {
      const [before, after] = [contact.kohm(fpz, turn - 1), contact.kohm(fpz, turn)];
      expect(after).toBeGreaterThanOrEqual(before);
      grew += after / before;
      // It is never worse than when the band was first put on.
      expect(after).toBeLessThanOrEqual(contact.kohm(fpz, 0) * 1.0001);
    }
    expect(grew / turns.length).toBeGreaterThan(1.1);
    // A patch of gel on the forehead has little to settle, and loses little.
    const gel = contactOf(FRONTAL_BAND, AS_DESIGNED);
    const one = gel.places.indexOf('Fpz');
    for (const turn of turns) expect(gel.kohm(one, turn) / gel.kohm(one, turn - 1)).toBeLessThan(1.4);
  });

  it('rides up and down the head a little through the night, which only hair makes matter', () => {
    const [onHair, onSkin] = [contactOf(FRONTAL_BAND, AS_DESIGNED, covered), contactOf(FRONTAL_BAND, AS_DESIGNED, bare)];
    const fpz = onHair.places.indexOf('Fpz');
    const times: number[] = [];
    for (let second = 0; second < bare.seconds; second += 120) times.push(onHair.kohm(fpz, second) / onSkin.kohm(fpz, second));
    // The forehead is bare skin until the band rides up into the hair: never better than on a shaved head, sometimes worse.
    expect(Math.min(...times)).toBeCloseTo(1, 9);
    expect(Math.max(...times)).toBeGreaterThan(1.05);
    expect(Math.max(...times)).toBeLessThan(3);
    expect(times[0]).toBeCloseTo(1, 9);
  });
});

describe('a band moved on the head', () => {
  const config = ordinaryNight(9);
  const night = createNight(config);
  const lens = (fit: FitState, device = 'forehead-4'): Lens => ({ device, fit, room: config.night.room });
  const range = { from: 2 * HOUR, to: 2 * HOUR + 8 };

  it('changes what is recorded without the night being made again', () => {
    const { score, sources } = night;
    const designed = night.signals(lens(AS_DESIGNED), range).streams[0]!.data;
    const moved = night.signals(lens(worn({ heightMm: 15, turnDeg: 8, tension: 0.1 })), range).streams[0]!.data;
    expect(night.score).toBe(score);
    expect(night.sources).toBe(sources);
    let differing = 0;
    for (let n = 0; n < designed[0]!.length; n += 1) if (designed[0]![n] !== moved[0]![n]) differing += 1;
    expect(differing).toBeGreaterThan(designed[0]!.length / 2);
    // Put back, the band records what it did.
    const again = night.signals(lens({ ...AS_DESIGNED }), range).streams[0]!.data;
    expect(Array.from(again[0]!)).toEqual(Array.from(designed[0]!));
  });

  it('keeps recording the same after many other fits have been tried', () => {
    const first = Array.from(night.signals(lens(worn({ tension: 0.3 })), range).streams[0]!.data[1]!);
    for (let step = 0; step < 12; step += 1) night.signals(lens(worn({ heightMm: step })), { from: HOUR, to: HOUR + 4 });
    expect(Array.from(night.signals(lens(worn({ tension: 0.3 })), range).streams[0]!.data[1]!)).toEqual(first);
    expect(night.contact(lens(worn({ heightMm: 3 })), HOUR)).toEqual(night.contact(lens(worn({ heightMm: 3 })), HOUR));
  });

  it('means nothing to the electrodes of a laboratory', () => {
    const glued = Array.from(night.signals(lens(AS_DESIGNED, 'psg'), range).streams[0]!.data[0]!);
    const asked = Array.from(
      night.signals(lens(worn({ heightMm: 20, tiltDeg: 10, turnDeg: 15, tension: 0, size: 'L' }), 'psg'), range).streams[0]!.data[0]!
    );
    expect(asked).toEqual(glued);
  });
});

describe('where the electrodes of a device lie', () => {
  it('is, for a band worn as designed, where the places its channels name are', () => {
    const band = FOREHEAD_BAND;
    const lie = landings(band, AS_DESIGNED, RADIUS);
    // Each place once, in the order the channels name them: the four it listens at, and the one it measures them against.
    expect(lie.map((one) => one.place)).toEqual(['TP9', 'Fpz', 'AF7', 'AF8', 'TP10']);
    for (const one of lie) {
      expect(one.designed).toEqual(siteDirection(one.place as SiteName));
      // To the last place of a number or the one before it: a direction is made one long again as it lands.
      expect(dot(one.at, one.designed)).toBeCloseTo(1, 12);
    }
  });

  it('is where the fit has carried them, all together, for a band worn otherwise', () => {
    const band = FOREHEAD_BAND;
    const fit = worn({ heightMm: 9, tiltDeg: 4, turnDeg: -6 });
    for (const one of landings(band, fit, RADIUS)) {
      expect(one.at).toEqual(landing(one.designed, fit, RADIUS));
      expect(one.at).not.toEqual(one.designed);
    }
  });

  it("is where they were glued, for a laboratory's cups, whatever is said of a fit", () => {
    const lie = landings(LAB, worn({ heightMm: 20, turnDeg: 15 }), RADIUS);
    expect(lie.length).toBeGreaterThan(6);
    for (const one of lie) expect(one.at).toBe(one.designed);
    // Its eye electrodes are places too, though no site of the head is named for them.
    expect(lie.map((one) => one.place)).toEqual(expect.arrayContaining(['E1', 'E2']));
  });
});
