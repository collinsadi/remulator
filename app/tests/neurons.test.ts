import { createNight, GROUP_IDS, GROUPS, groupsOf, type GroupId } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import { besideOf, isGiven } from '../src/session/beside.ts';
import { linkOf, openLink } from '../src/session/link.ts';
import {
  configOf,
  firstSetup,
  hoursInBed,
  withCondition,
  withEvent,
  withGiven,
  withGroup,
  withSubstance,
  type Setup
} from '../src/session/setup.ts';
import { isPreset, PRESETS } from '../src/sheets/given.ts';
import {
  boardCleared,
  FIRM_WORDS,
  isBoardPlain,
  isNeuronPreset,
  levelOf,
  NEURON_PRESETS,
  stopOf,
  STOPS,
  stripWords,
  withNeuronPreset
} from '../src/sheets/neurons.ts';

const stagesOf = (setup: Setup): string => createNight(configOf(setup)).timeline().stages.join('');
/** What the strip of a group says in the night of a setup. */
function says(setup: Setup, id: GroupId): string {
  const group = GROUPS.find((one) => one.id === id)!;
  return stripWords(group, groupsOf(configOf(setup))[id], hoursInBed(setup.night) * 3600);
}

describe('a group of neurons, set in a night', () => {
  it('is kept in the setup, and reaches the engine as a level', () => {
    const first = firstSetup();
    expect(first.groups).toEqual({});
    expect('levels' in configOf(first)).toBe(false);
    const none = withGroup(first, 'orexin', 0);
    expect(none.groups).toEqual({ orexin: 0 });
    expect(configOf(none).levels).toEqual({ orexin: 0 });
    // Set back to a healthy sleeper's, it is not set at all: the setup is the first one again.
    expect(withGroup(none, 'orexin', 1)).toEqual(first);
    // A level is kept between none and twice.
    expect(withGroup(first, 'clock', -3).groups).toEqual({ clock: 0 });
    expect(withGroup(first, 'clock', 9).groups).toEqual({ clock: 2 });
    // The groups that are set stand in the engine's order, whichever was set first.
    const one = withGroup(withGroup(first, 'clock', 0), 'orexin', 2);
    const other = withGroup(withGroup(first, 'orexin', 2), 'clock', 0);
    expect(JSON.stringify(one)).toBe(JSON.stringify(other));
    expect(Object.keys(one.groups)).toEqual(GROUP_IDS.filter((id) => id in one.groups));
    // It is another night: what was done to the last one does not carry over.
    expect(withGroup(withEvent(first, { kind: 'leg-kick', at: 3600 }), 'preoptic', 0.5).events).toEqual([]);
  });

  it('stands at one of five stops, or between two where a link put it there', () => {
    expect(STOPS.map((stop) => stop.level)).toEqual([0, 0.5, 1, 1.5, 2]);
    for (const stop of STOPS) {
      expect(stopOf(stop.level)).toBe(stop.value);
      expect(levelOf(stop.value)).toBe(stop.level);
      expect(stop['aria-label'].length).toBeGreaterThan(stop.label.length);
    }
    expect(stopOf(0.3)).toBeNull();
    expect(Object.keys(FIRM_WORDS)).toEqual(['firm', 'supported', 'unsettled']);
  });

  it('says what it does as it stands: as it is, with less of it, and with more', () => {
    const first = firstSetup();
    for (const group of GROUPS) {
      expect(says(first, group.id)).toBe(group.does);
      expect(says(withGroup(first, group.id, 0), group.id)).toBe(group.less);
      expect(says(withGroup(first, group.id, 2), group.id)).toBe(group.more);
      expect(says(withGroup(first, group.id, 0.5), group.id)).toBe(`Part of the way to this: ${group.less}`);
      expect(says(withGroup(first, group.id, 1.5), group.id)).toBe(`Part of the way to this: ${group.more}`);
    }
  });

  it('says so where a condition or a substance takes of it, and where it then stands', () => {
    const orexin = GROUPS.find((group) => group.id === 'orexin')!;
    const severe = withCondition(firstSetup(), 'narcolepsy', 1);
    expect(says(severe, 'orexin')).toBe(`With narcolepsy, none of it is left. ${orexin.less}`);
    expect(says(withCondition(firstSetup(), 'narcolepsy', 2 / 3), 'orexin')).toBe(`With narcolepsy, it is at 33 %. ${orexin.less}`);
    // Twice of none is none.
    expect(says(withGroup(severe, 'orexin', 2), 'orexin')).toBe(`With narcolepsy, none of it is left. ${orexin.less}`);
    // The other strips say what they always say.
    expect(says(severe, 'adenosine')).toBe(GROUPS.find((group) => group.id === 'adenosine')!.does);
    // Coffee an hour before bed is at its strongest at lights-out, and wears off through the night.
    const coffee = withSubstance(firstSetup(), 'caffeine', 2, '22:00');
    const said = says(coffee, 'adenosine');
    const found = /^With coffee, it is at (\d+) % at lights-out and at (\d+) % by the alarm\. /.exec(said);
    expect(found).not.toBeNull();
    expect(Number(found![1])).toBe(55);
    expect(Number(found![2])).toBeGreaterThan(70);
    expect(Number(found![2])).toBeLessThan(100);
    expect(said.endsWith(GROUPS.find((group) => group.id === 'adenosine')!.less)).toBe(true);
  });
});

describe('the nights to start from on the board', () => {
  it('are each a board of their own, known again when it is on show', () => {
    expect(new Set(NEURON_PRESETS.map((preset) => preset.name)).size).toBe(NEURON_PRESETS.length);
    expect(NEURON_PRESETS[0]!.id).toBe('as-it-is');
    for (const preset of NEURON_PRESETS) expect(preset.about, preset.id).toMatch(/^[A-Z].*\.$/);
    expect(isNeuronPreset(firstSetup(), NEURON_PRESETS[0]!)).toBe(true);
    for (const preset of NEURON_PRESETS) {
      const setup = withNeuronPreset(firstSetup(), preset);
      expect(NEURON_PRESETS.filter((one) => isNeuronPreset(setup, one)).map((one) => one.id)).toEqual([preset.id]);
      expect(isBoardPlain(setup)).toBe(preset.id === 'as-it-is');
    }
    // A strip moved by hand is no preset's board.
    const moved = withGroup(withNeuronPreset(firstSetup(), NEURON_PRESETS[1]!), 'clock', 0.5);
    expect(NEURON_PRESETS.some((one) => isNeuronPreset(moved, one))).toBe(false);
  });

  it('each make another night than the ordinary one', () => {
    const ordinary = stagesOf(firstSetup());
    const seen = new Set([ordinary]);
    for (const preset of NEURON_PRESETS.slice(1)) {
      const stages = stagesOf(withNeuronPreset(firstSetup(), preset));
      expect([preset.id, seen.has(stages)]).toEqual([preset.id, false]);
      seen.add(stages);
    }
  });

  it('take the place of what was on the board, and leave the rest of the night as it was', () => {
    const ill = withSubstance(withCondition(withCondition(firstSetup(), 'insomnia', 2 / 3), 'narcolepsy', 1), 'alcohol', 2, '22:00');
    const coffee = withNeuronPreset(
      withGroup(ill, 'clock', 0),
      NEURON_PRESETS.find((preset) => preset.id === 'coffee')!
    );
    expect(coffee.groups).toEqual({});
    expect(coffee.conditions).toEqual([{ id: 'insomnia', severity: 2 / 3 }]);
    expect(coffee.substances).toEqual([
      { id: 'alcohol', dose: 2, takenAt: '22:00' },
      { id: 'caffeine', dose: 2, takenAt: '22:00' }
    ]);
    // With the board as it is, what else the night was given stays, and so does what was done to it.
    const done = withEvent(withGroup(ill, 'preoptic', 0), { kind: 'leg-kick', at: 3600 });
    expect(isBoardPlain(done)).toBe(false);
    const cleared = boardCleared(done);
    expect(isBoardPlain(cleared)).toBe(true);
    expect(cleared).toMatchObject({ groups: {}, conditions: [{ id: 'insomnia', severity: 2 / 3 }], events: done.events });
    expect(cleared.substances).toEqual([{ id: 'alcohol', dose: 2, takenAt: '22:00' }]);
    // Narcolepsy and coffee are on the board under another name: a night with either is not a plain board.
    expect(isBoardPlain(withCondition(firstSetup(), 'narcolepsy', 1 / 3))).toBe(false);
    expect(isBoardPlain(withSubstance(firstSetup(), 'caffeine', 1, '21:00'))).toBe(false);
    expect(isBoardPlain(withCondition(firstSetup(), 'insomnia', 1))).toBe(true);
  });
});

describe('a night with groups set', () => {
  it('travels in a link, and a link is read with care', () => {
    const set = withGroup(withGroup(firstSetup(), 'orexin', 0), 'clock', 1.5);
    expect(openLink(linkOf(set))?.setup).toEqual(set);
    // A night whose groups are as they are has a link no longer than it had.
    expect(linkOf(firstSetup()).length).toBeLessThan(linkOf(set).length);
    const pack = (value: unknown): string => `#night=1.${btoa(JSON.stringify(value)).replace(/=+$/, '')}`;
    const odd = openLink(
      pack({
        m: 0,
        s: 'sam',
        k: 7,
        d: 'forehead-4',
        g: [['clock', 0.5], ['nobody', 0], ['orexin', 5], ['adenosine', 1], ['preoptic', 'none'], 'junk', ['wake-tone', 2]]
      })
    );
    // Only what names a group, at a level a group can have, is taken; a healthy sleeper's level is not set at all.
    expect(odd?.setup.groups).toEqual({ 'wake-tone': 2, clock: 0.5 });
    expect(openLink(pack({ m: 0, s: 'sam', k: 7, d: 'forehead-4', g: 'all' }))?.setup.groups).toEqual({});
  });

  it('is no ordinary night to the Night sheet, and can be put beside the night with nothing given', () => {
    const set = withGroup(firstSetup(), 'orexin', 0);
    expect(isPreset(firstSetup(), PRESETS[0]!)).toBe(true);
    expect(isPreset(set, PRESETS[0]!)).toBe(false);
    // A night to start from, taken from the Night sheet, has every group as it is.
    expect(withGiven(set, [], [])).toEqual(firstSetup());
    expect(isGiven(set)).toBe(true);
    const beside = besideOf(set);
    expect(beside.map((one) => one.id)).toEqual(['plain']);
    expect(beside[0]!.setup).toEqual(firstSetup());
    expect(beside[0]!.about).toMatch(/every group of neurons as it is/);
  });
});
