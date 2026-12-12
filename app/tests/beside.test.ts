import { createNight, type Score } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import { figuresOf, minutesInWords } from '../src/explain/figures.ts';
import { besideOf, isGiven } from '../src/session/beside.ts';
import {
  configOf,
  firstSetup,
  withCondition,
  withEvent,
  withMask,
  withNight,
  withSeed,
  withSubstance,
  type Setup
} from '../src/session/setup.ts';

const scoreOf = (setup: Setup): Score => createNight(configOf(setup)).score;

describe('the nights a night can be put beside', () => {
  it('are none for an ordinary night that is not made yet, and the night after once it is', () => {
    const own = firstSetup();
    expect(isGiven(own)).toBe(false);
    expect(besideOf(own)).toEqual([]);
    const after = withSeed(own, own.seed + 1);
    expect(besideOf(own, after).map((one) => one.id)).toEqual(['after']);
    expect(besideOf(own, after)[0]!.setup).toBe(after);
  });

  it('put a what-if night the visitor accepted first, under the name it was given', () => {
    const own = firstSetup();
    const after = withSeed(own, own.seed + 1);
    const whatIf = { name: 'What if: Age: 70', setup: { ...own, profile: { ...own.profile, age: 70 } } };
    const all = besideOf(own, after, whatIf);
    expect(all.map((one) => [one.id, one.name])).toEqual([
      ['what-if', 'What if: Age: 70'],
      ['after', 'The night after']
    ]);
    expect(all[0]!.setup).toBe(whatIf.setup);
  });

  it('are the night before the last thing done, the night with or without the mask, and the night with nothing given', () => {
    const apnea = withCondition(firstSetup(), 'obstructive-apnea', 2 / 3);
    expect(besideOf(apnea).map((one) => [one.id, one.name])).toEqual([
      ['mask', 'With a mask'],
      ['plain', 'With nothing given']
    ]);
    expect(besideOf(apnea)[0]!.setup).toEqual({ ...apnea, mask: true });
    expect(besideOf(apnea)[1]!.setup).toEqual(firstSetup());

    const kicked = withEvent(withEvent(withMask(apnea, true), { kind: 'leg-kick', at: 3600 }), { kind: 'roll-over', at: 7200 });
    const all = besideOf(kicked);
    expect(all.map((one) => [one.id, one.name])).toEqual([
      ['before', 'Before the last thing done'],
      ['mask', 'Without the mask'],
      ['plain', 'With nothing given']
    ]);
    // What was done to the night stays done in each of them, but for the last thing in the night before it.
    expect(all[0]!.setup.events).toEqual([{ kind: 'leg-kick', at: 3600 }]);
    expect(all[1]!.setup).toEqual({ ...kicked, mask: false });
    expect(all[2]!.setup).toMatchObject({ conditions: [], substances: [], mask: false, events: kicked.events });
    for (const one of all) expect(one.about).toMatch(/\.$/);

    // A mask changes nothing in a sleeper whose breath does not stop: it is not offered to them.
    const drinks = withSubstance(firstSetup(), 'alcohol', 2, '22:00');
    expect(besideOf(drinks).map((one) => one.id)).toEqual(['plain']);
    // A room that is not quiet, dark and cool is something given; the mains it hums at is not.
    const warm = withNight(firstSetup(), { room: { ...firstSetup().night.room, temperatureC: 30, mainsHz: 60 } });
    expect(isGiven(warm)).toBe(true);
    expect(besideOf(warm)[0]!.setup.night.room).toEqual({ ...firstSetup().night.room, mainsHz: 60 });
    expect(isGiven(withNight(firstSetup(), { room: { ...firstSetup().night.room, mainsHz: 60 } }))).toBe(false);
  });
});

describe('the figures of a night', () => {
  it('are ten, each with a name and the number as it is read', () => {
    const figures = figuresOf(scoreOf(firstSetup()));
    expect(figures.map((figure) => figure.id)).toEqual([
      'asleep',
      'onset',
      'awake',
      'awakenings',
      'arousals',
      'deep',
      'rem',
      'first-rem',
      'breathing',
      'oxygen'
    ]);
    const of = (id: string): (typeof figures)[number] => figures.find((figure) => figure.id === id)!;
    expect(of('asleep').value).toBeGreaterThan(360);
    expect(of('asleep').shown).toMatch(/^\d h( \d+ min)?$/);
    expect(of('breathing')).toMatchObject({ value: 0, shown: '0.0' });
    expect(of('oxygen').shown).toMatch(/^9\d %$/);
    expect([minutesInWords(43.4), minutesInWords(60), minutesInWords(412), minutesInWords(Number.NaN)]).toEqual([
      '43 min',
      '1 h',
      '6 h 52 min',
      'None'
    ]);
  });

  it('show what a mask does for a sleeper whose breath stops', () => {
    const apnea = withCondition(firstSetup(), 'obstructive-apnea', 2 / 3);
    const [ill, held] = [figuresOf(scoreOf(apnea)), figuresOf(scoreOf(withMask(apnea, true)))];
    const of = (figures: typeof ill, id: string): number => figures.find((figure) => figure.id === id)!.value;
    // Moderate: fifteen to thirty an hour.
    expect(of(ill, 'breathing')).toBeGreaterThan(15);
    expect(of(ill, 'breathing')).toBeLessThan(30);
    expect(of(held, 'breathing')).toBeLessThan(1);
    expect(of(held, 'arousals')).toBeLessThan(of(ill, 'arousals') - 5);
    expect(of(held, 'oxygen')).toBeGreaterThan(of(ill, 'oxygen') + 3);
    expect(of(held, 'deep')).toBeGreaterThan(of(ill, 'deep'));
  });
});
