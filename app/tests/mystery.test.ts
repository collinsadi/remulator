import { describe, expect, it } from 'vitest';
import { CAST, CONDITION_IDS, MODEL_VERSION, createNight } from '@remulator/engine';
import { nightName } from '../src/score/kept.ts';
import { CASES, HISTORIES, caseById, givesAway, nextCase, setupOf, showsAll, signsOf } from '../src/score/mystery.ts';
import { configOf, hoursInBed } from '../src/session/setup.ts';
import { CONDITION_WORDS } from '../src/sheets/given.ts';

/** A random number from a seed, the same each time: for draws that can be checked. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('the mystery sleepers', () => {
  it('are four of each condition, among the six sleepers, moderate and severe, each named once', () => {
    for (const id of CONDITION_IDS) {
      const cases = CASES.filter((one) => one.condition === id);
      expect(cases.length, id).toBe(4);
      expect(new Set(cases.map((one) => one.severity)), id).toEqual(new Set(['moderate', 'severe']));
    }
    expect(new Set(CASES.map((one) => one.id)).size).toBe(CASES.length);
    expect(new Set(CASES.map((one) => one.sleeper))).toEqual(new Set(CAST.map((member) => member.id)));
    for (const one of CASES) expect(caseById(one.id)).toBe(one);
    expect(caseById('no such case')).toBeUndefined();
  });

  it('each have a night in the laboratory that shows all their condition’s lesson needs, from lights out to the alarm', () => {
    for (const one of CASES) {
      const setup = setupOf(one);
      expect(setup.deviceId).toBe('psg');
      expect(setup.conditions).toEqual([{ id: one.condition, severity: one.severity === 'severe' ? 1 : 2 / 3 }]);
      expect(setup.substances).toEqual([]);
      const view = createNight(configOf(setup));
      expect(showsAll(one, view), one.id).toBe(true);
      // The stretch scored is the whole night: as many pages as the hours in bed hold.
      expect(view.timeline().stages.length, one.id).toBe(Math.round(hoursInBed(setup.night) * 120));
      const signs = signsOf(one, view);
      expect(signs.length, one.id).toBeGreaterThan(0);
      for (const sign of signs) {
        expect(sign.time, `${one.id} ${sign.id}`).toBeGreaterThanOrEqual(0);
        expect(sign.time, `${one.id} ${sign.id}`).toBeLessThan(view.duration);
        // Each is heard by the laboratory, as the night is shown.
        expect(sign.with?.device ?? 'psg', `${one.id} ${sign.id}`).toBe('psg');
      }
    }
  }, 120_000);

  it('make the same night, under the same name, whoever was on show before', () => {
    const one = caseById('narcolepsy.leo.50')!;
    const name = (setup: ReturnType<typeof setupOf>) => nightName(`${MODEL_VERSION} ${JSON.stringify(configOf(setup))}`);
    expect(name(setupOf(one))).toBe(name(setupOf(one)));
    expect(name(setupOf(one))).not.toBe(name(setupOf(caseById('narcolepsy.ada.53')!)));
  });

  it('say of each condition what fits it and one or two others, and never give a condition away', () => {
    for (const id of CONDITION_IDS) {
      const { says, fits } = HISTORIES[id];
      expect(fits[0], id).toBe(id);
      expect(fits.length, id).toBeGreaterThanOrEqual(2);
      expect(fits.length, id).toBeLessThanOrEqual(3);
      expect(new Set(fits).size, id).toBe(fits.length);
      expect(says.length, id).toBeGreaterThan(0);
      for (const line of says) expect(givesAway(line), line).toBe(false);
      // Each is said in someone's words: the sleeper's own, or with whoever says it named first.
      for (const line of says) expect(line, id).toMatch(/^(?:(?:Whoever shares the room|Their doctor): )?“[^“”]+”$/);
    }
    // Every condition's own name gives it away, as do the words it goes by.
    for (const { name } of CONDITION_WORDS) expect(givesAway(name), name).toBe(true);
    expect(givesAway('Sleep apnoea, by the look of it')).toBe(true);
    expect(givesAway('After a long flight east')).toBe(true);
    expect(givesAway('The jaw grinding at night')).toBe(true);
    expect(givesAway('RBD')).toBe(true);
    // A word that only holds one is not one.
    expect(givesAway('A centralised record; a depressing day')).toBe(false);
    expect(givesAway('I wake up tired, and I don’t know why.')).toBe(false);
  });

  it('meet a condition not met before, until every condition has been, then every case in time', () => {
    const random = seeded(7);
    const named: string[] = [];
    for (let at = 0; at < CASES.length; at += 1) {
      const next = nextCase(named, random);
      expect(named.includes(next.id), next.id).toBe(false);
      named.push(next.id);
      if (at === CONDITION_IDS.length - 1) expect(new Set(named.map((id) => caseById(id)!.condition)).size).toBe(CONDITION_IDS.length);
    }
    expect(new Set(named)).toEqual(new Set(CASES.map((one) => one.id)));
    // Once all have been named, any but the last.
    for (let times = 0; times < 20; times += 1) expect(nextCase(named, random).id).not.toBe(named.at(-1));
    // A case named that is no longer one counts for nothing.
    expect(CASES.map((one) => one.id)).toContain(nextCase(['gone.who.1'], random).id);
  });
});
