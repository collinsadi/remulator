import { CONDITION_IDS, createNight, SUBSTANCE_IDS, type NightView } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import {
  configOf,
  firstSetup,
  ORDINARY_NIGHT,
  withCondition,
  withGiven,
  withMask,
  withNight,
  withOnly,
  withSeed,
  withSubstance,
  type Setup
} from '../src/session/setup.ts';
import {
  CONDITION_WORDS,
  doseWords,
  isPreset,
  NOT_A_DIAGNOSIS,
  owedWords,
  PRESETS,
  SEVERITIES,
  severityWord,
  SUBSTANCE_WORDS
} from '../src/sheets/given.ts';

/** What the page shows of a night: the stage of every epoch, everything that happened in it, and how the sleeper lies as it begins. */
function shown(setup: Setup): string {
  const view: NightView = createNight(configOf(setup));
  const events = view
    .events({ from: 0, to: view.duration })
    .filter((event) => event.kind !== 'breath' && event.kind !== 'heartbeat')
    .map(({ kind, start, duration }) => `${kind} ${start.toFixed(2)} ${duration.toFixed(2)}`);
  return `${view.timeline().stages.join('')} ${events.join(',')} ${view.body(30).position}`;
}
const ordinary = shown(firstSetup());

describe('what a night can be given', () => {
  it('has a name and one line for every condition and every substance the engine knows', () => {
    expect(CONDITION_WORDS.map((words) => words.id).sort()).toEqual([...CONDITION_IDS].sort());
    expect(SUBSTANCE_WORDS.map((words) => words.id).sort()).toEqual([...SUBSTANCE_IDS].sort());
    for (const words of [...CONDITION_WORDS, ...SUBSTANCE_WORDS]) {
      expect(words.name.length, words.id).toBeGreaterThan(3);
      expect(words.does, words.id).toMatch(/^[A-Z].*\.$/);
      expect(words.does.length, words.id).toBeLessThan(190);
    }
    for (const words of SUBSTANCE_WORDS) expect(words.at, words.id).toMatch(/^\d\d:\d\d$/);
    // Wherever a condition is named, the page says what it is, on one line: at 13 px a hundred
    // characters of the page's type take about 520 px of the 580 a sheet has.
    for (const said of ['simulated', 'learning and research', 'not a diagnostic tool', 'not medical advice'])
      expect(NOT_A_DIAGNOSIS).toContain(said);
    expect(NOT_A_DIAGNOSIS.length).toBeLessThanOrEqual(100);
  });

  it('says how severe and how much in words', () => {
    expect(SEVERITIES.map((one) => one.label)).toEqual(['None', 'Mild', 'Moderate', 'Severe']);
    expect([0, 0.1, 1 / 3, 0.45, 0.55, 2 / 3, 0.9, 1].map(severityWord)).toEqual([
      'none',
      'none',
      'mild',
      'mild',
      'moderate',
      'moderate',
      'severe',
      'severe'
    ]);
    const coffee = SUBSTANCE_WORDS.find((words) => words.id === 'caffeine')!;
    expect([0, 1, 3].map((dose) => doseWords(coffee, dose))).toEqual(['None', '1 cup', '3 cups']);
    expect([0, 1, 1.4].map(owedWords)).toEqual(['None', '1 hour', '1.4 hours']);
  });

  it('is set and taken away one thing at a time, and makes another night each time', () => {
    const heard = { ...firstSetup(), events: [{ kind: 'sound' as const, at: 600, loudnessDb: 65 }] };
    const ill = withCondition(heard, 'insomnia', 2 / 3);
    expect(ill).toMatchObject({ conditions: [{ id: 'insomnia', severity: 2 / 3 }], events: [] });
    const both = withCondition(ill, 'bruxism', 1);
    expect(both.conditions.map((one) => one.id)).toEqual(['insomnia', 'bruxism']);
    // One that is set again keeps its place; set to nothing, it is gone. It is never more than severe.
    expect(withCondition(both, 'insomnia', 7).conditions).toEqual([
      { id: 'insomnia', severity: 1 },
      { id: 'bruxism', severity: 1 }
    ]);
    expect(withCondition(both, 'insomnia', 0).conditions).toEqual([{ id: 'bruxism', severity: 1 }]);
    expect(withOnly(both, 'jet-lag', 1).conditions).toEqual([{ id: 'jet-lag', severity: 1 }]);
    expect(withOnly(both, null, 1).conditions).toEqual([]);

    const drunk = withSubstance(heard, 'alcohol', 2, '22:00');
    expect(drunk).toMatchObject({ substances: [{ id: 'alcohol', dose: 2, takenAt: '22:00' }], events: [] });
    expect(withSubstance(drunk, 'alcohol', 3, '21:30').substances).toEqual([{ id: 'alcohol', dose: 3, takenAt: '21:30' }]);
    expect(withSubstance(drunk, 'alcohol', 0, '22:00').substances).toEqual([]);
    expect(withSubstance(drunk, 'caffeine', 9, '20:00').substances.at(-1)).toEqual({ id: 'caffeine', dose: 6, takenAt: '20:00' });

    expect(withMask(heard, true)).toMatchObject({ mask: true, events: [] });
    expect(withGiven(withMask(both, true), [], [])).toMatchObject({ conditions: [], substances: [], mask: false });
    // The engine is given all of it.
    expect(configOf(withSubstance(both, 'melatonin', 1, '21:00'))).toMatchObject({
      conditions: both.conditions,
      substances: [{ id: 'melatonin', dose: 1, takenAt: '21:00' }]
    });
  });
});

describe('the nights to start from', () => {
  it('are six, each a set of the same settings, and one of them at a time', () => {
    expect(PRESETS.map((preset) => preset.id)).toEqual(['ordinary', 'short', 'recovery', 'apnea', 'drinks', 'jet-lag']);
    for (const preset of PRESETS) {
      const given = preset.given ?? { conditions: [], substances: [] };
      const setup = withGiven(withNight(firstSetup(), preset.night), given.conditions, given.substances);
      expect(PRESETS.filter((one) => isPreset(setup, one)).map((one) => one.id)).toEqual([preset.id]);
      // A mask on top of it is no longer the preset.
      expect(PRESETS.some((one) => isPreset(withMask(setup, true), one))).toBe(false);
      expect(preset.about, preset.id).toMatch(/\.$/);
      expect(preset.about.length, preset.id).toBeLessThan(56);
    }
  });

  it('are each another night than the ordinary one', () => {
    for (const preset of PRESETS.slice(1)) {
      const given = preset.given ?? { conditions: [], substances: [] };
      expect([preset.id, shown(withGiven(withNight(firstSetup(), preset.night), given.conditions, given.substances)) !== ordinary]).toEqual(
        [preset.id, true]
      );
    }
  });
});

describe('every setting of the Night sheet', () => {
  it('shows in the night: each condition, at every severity', () => {
    for (const { id } of CONDITION_WORDS) {
      // A sleeper who walks in their sleep does not do so every night: that one is looked at over many nights, below.
      if (id === 'sleepwalking') continue;
      const seen = new Set([ordinary]);
      for (const { severity } of SEVERITIES.filter((one) => one.severity > 0)) seen.add(shown(withCondition(firstSetup(), id, severity)));
      // Mild, moderate and severe are three nights, and none of them the ordinary one.
      expect([id, seen.size]).toEqual([id, 4]);
    }
  });

  it('shows on some nights, where the sheet says so: more of them the more severe', () => {
    expect(CONDITION_WORDS.find((words) => words.id === 'sleepwalking')!.does).toMatch(/^On some nights/);
    const nights = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
    const [mild, moderate, severe] = SEVERITIES.filter((one) => one.severity > 0).map(
      ({ severity }) =>
        nights.filter((seed) => {
          const plain = withSeed(firstSetup(), seed);
          return shown(withCondition(plain, 'sleepwalking', severity)) !== shown(plain);
        }).length
    );
    expect(mild!).toBeGreaterThan(0);
    expect(moderate!).toBeGreaterThan(mild!);
    expect(severe!).toBeGreaterThan(nights.length / 2);
    expect(severe!).toBeGreaterThanOrEqual(moderate!);
  });

  it('shows in the night: each thing taken, by the unit, and when it was taken where that matters', () => {
    for (const words of SUBSTANCE_WORDS) {
      const one = shown(withSubstance(firstSetup(), words.id, 1, words.at));
      const two = shown(withSubstance(firstSetup(), words.id, 2, words.at));
      expect([words.id, one !== ordinary, two !== one]).toEqual([words.id, true, true]);
      // What is taken every day is at work all night whenever it was taken; anything else wears off.
      const earlier = shown(withSubstance(firstSetup(), words.id, 1, '14:00'));
      expect([words.id, earlier !== one]).toEqual([words.id, !words.daily]);
    }
  });

  it('shows in the night: the room, the hours, what is owed, how the sleeper lies, the number, and the mask on a breath that stops', () => {
    const room = ORDINARY_NIGHT.room;
    const changed: Record<string, Setup> = {
      noise: withNight(firstSetup(), { room: { ...room, noiseDb: 50 } }),
      light: withNight(firstSetup(), { room: { ...room, lightLux: 10 } }),
      warmth: withNight(firstSetup(), { room: { ...room, temperatureC: 29 } }),
      bedtime: withNight(firstSetup(), { bedtime: '22:00' }),
      alarm: withNight(firstSetup(), { alarm: '06:00' }),
      owed: withNight(firstSetup(), { sleepDebtHours: 8 }),
      lying: withNight(firstSetup(), { startingPosition: 'left' }),
      number: withSeed(firstSetup(), 8)
    };
    for (const [name, setup] of Object.entries(changed)) expect([name, shown(setup) !== ordinary]).toEqual([name, true]);
    // What the sheet says of the room holds: a quiet room is quiet up to 35 dB, and a cool one changes nothing.
    expect(shown(withNight(firstSetup(), { room: { ...room, noiseDb: 35 } }))).toBe(ordinary);
    expect(shown(withNight(firstSetup(), { room: { ...room, temperatureC: 12 } }))).toBe(ordinary);
    const apnea = withCondition(firstSetup(), 'obstructive-apnea', 2 / 3);
    expect(shown(withMask(apnea, true))).not.toBe(shown(apnea));
  });
});
