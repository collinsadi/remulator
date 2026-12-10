import { createNight, maskWorn, type NightView, type UserEvent } from '@remulator/engine';
import { describe, expect, it } from 'vitest';
import { ACTIONS } from '../src/actions/actions.ts';
import { doneWords } from '../src/explain/done.ts';
import { configOf, firstSetup, withCondition, withEvent, withMask, type Setup } from '../src/session/setup.ts';
import { eventOf, happeningsAt, SOUND_DB } from '../src/transport/happenings.ts';

const clock = (second: number): string => `at ${Math.round(second)}`;
const nightOf = (setup: Setup): NightView => createNight(configOf(setup));
/** A second of a night in a stage, well into the night. */
function secondIn(view: NightView, stage: string, after = 0): number {
  const { stages } = view.timeline();
  const epoch = stages.findIndex((one, index) => index * 30 >= after && one === stage && stages[index + 1] === stage);
  if (epoch < 0) throw new Error(`The night has no ${stage} after ${after}.`);
  return epoch * 30 + 10;
}

describe('what can be made to happen in a night', () => {
  it('is eight things at any moment, each an action of the page with a name and a line of its own', () => {
    const all = happeningsAt([], 100);
    expect(all.map((one) => one.kind)).toEqual([
      'sound',
      'awakening',
      'apnea',
      'leg-kick',
      'teeth-grinding',
      'sleep-talking',
      'roll-over',
      'cpap-on'
    ]);
    const ids = ACTIONS.map((action) => action.id) as string[];
    for (const one of all) {
      expect(ids, one.name).toContain(one.id);
      expect(one.name.length, one.kind).toBeGreaterThan(5);
      expect(one.does, one.kind).toMatch(/\.$/);
    }
    expect(new Set(all.map((one) => one.id)).size).toBe(all.length);
    expect(eventOf(all[0]!, 42)).toEqual({ kind: 'sound', at: 42, loudnessDb: SOUND_DB });
    expect(eventOf(all[2]!, 42)).toEqual({ kind: 'apnea', at: 42 });
  });

  it('offers the mask to be put on where it is off, and taken off where it is on', () => {
    const events: UserEvent[] = [
      { kind: 'cpap-on', at: 1000 },
      { kind: 'sound', at: 1500, loudnessDb: 65 },
      { kind: 'cpap-off', at: 2000 }
    ];
    expect([999, 1000, 1999, 2000, 9000].map((at) => maskWorn(events, at))).toEqual([false, true, true, false, false]);
    expect(happeningsAt(events, 1200).at(-1)).toMatchObject({ id: 'mask', kind: 'cpap-off', name: 'Take the mask off' });
    expect(happeningsAt(events, 2500).at(-1)).toMatchObject({ id: 'mask', kind: 'cpap-on', name: 'Put the mask on' });
    // Written down out of order, it is the same log; and of two at one instant the mask is on, as the engine has it.
    expect(maskWorn([events[2]!, events[0]!], 1500)).toBe(true);
    const [on0, off0]: UserEvent[] = [
      { kind: 'cpap-on', at: 0 },
      { kind: 'cpap-off', at: 0 }
    ];
    expect([maskWorn([on0!, off0!], 10), maskWorn([off0!, on0!], 10)]).toEqual([true, true]);
    // So the page never writes the two down: a mask taken off at the instant it went on undoes that, and one put
    // back at the instant it came off undoes that.
    const on = withEvent(firstSetup(), { kind: 'cpap-on', at: 1000 });
    expect(withEvent(on, { kind: 'cpap-off', at: 1000 }).events).toEqual([]);
    const off = withEvent(withEvent(on, { kind: 'leg-kick', at: 1500 }), { kind: 'cpap-off', at: 2000 });
    expect(withEvent(off, { kind: 'cpap-on', at: 2000 }).events).toEqual([
      { kind: 'cpap-on', at: 1000 },
      { kind: 'leg-kick', at: 1500 }
    ]);
    // At lights-out, taking off a mask that is worn all night is not wearing one.
    expect(withEvent(withMask(firstSetup(), true), { kind: 'cpap-off', at: 0 })).toMatchObject({ mask: false, events: [] });
    // A mask worn from lights-out is the first thing that happens to the night.
    const worn = configOf(withEvent(withMask(firstSetup(), true), { kind: 'leg-kick', at: 600 }));
    expect(worn.events).toEqual([
      { kind: 'cpap-on', at: 0 },
      { kind: 'leg-kick', at: 600 }
    ]);
    expect(maskWorn(worn.events, 0)).toBe(true);
  });

  it('is told as it came out, by the night itself', () => {
    const plain = nightOf(firstSetup());
    const asleep = secondIn(plain, 'N2', 3600);
    const said = (event: UserEvent, setup: Setup = firstSetup()): string => doneWords(event, nightOf(withEvent(setup, event)), clock);

    expect(said({ kind: 'sound', at: asleep, loudnessDb: 65 })).toMatch(
      new RegExp(
        `^A sound of 65 dB at at ${asleep}: (the sleeper did not stir|the sleeper answered with a K-complex and slept on|it caused an arousal|it woke the sleeper)\\.$`
      )
    );
    // Woken, the sleeper is asked what was going on, and the line says what the engine holds of it: no invented words.
    expect(said({ kind: 'awakening', at: asleep })).toMatch(
      new RegExp(
        `^Called to wake at at ${asleep}: it woke the sleeper\\. Asked, they (said there had been no dream|said there had been a dream, and could not say what it was|told a dream: (short|not long|long), (vivid|clear enough|faint), (lived through, seen and heard|more thought than seen)(, and they knew it was a dream)?(, with the cue in it)?)\\.$`
      )
    );
    expect(said({ kind: 'awakening', at: 5 })).toBe('Called to wake at at 5: the sleeper was already awake. They had been awake.');

    expect(said({ kind: 'apnea', at: asleep })).toMatch(new RegExp(`^A breath stopped at at ${asleep}, for \\d+ seconds`));
    // The throat closes on a sleeper, and not under the mask: the page does not say that it did.
    expect(said({ kind: 'apnea', at: 5 })).toMatch(/^A breath was to stop at at 5\. Nothing came of it/);
    expect(said({ kind: 'apnea', at: asleep }, withMask(firstSetup(), true))).toMatch(/Nothing came of it/);

    expect(said({ kind: 'leg-kick', at: asleep })).toMatch(new RegExp(`^A leg kicked at at ${asleep}(, with an arousal)?\\.$`));
    expect(said({ kind: 'teeth-grinding', at: asleep })).toMatch(
      new RegExp(`^The jaw ground at at ${asleep}, for \\d+ seconds?, with an arousal\\.$`)
    );
    expect(said({ kind: 'teeth-grinding', at: 5 })).toMatch(/Nothing came of it: the sleeper was awake\.$/);
    expect(said({ kind: 'sleep-talking', at: asleep })).toMatch(new RegExp(`^The sleeper talked at at ${asleep}, for \\d+ seconds?`));
    expect(said({ kind: 'sleep-talking', at: 5 })).toMatch(/Nothing came of it: they were awake\.$/);
    expect(said({ kind: 'roll-over', at: asleep })).toBe(`The sleeper turned over at at ${asleep}.`);
    expect(said({ kind: 'cpap-on', at: asleep })).toMatch(/^The mask went on at/);
    expect(said({ kind: 'cpap-off', at: asleep })).toMatch(/^The mask came off at/);
  });

  it('changes the night from its moment on, each of them, and nothing before it', () => {
    // A sleeper whose breath stops, so that the mask has something to hold open.
    const setup = withCondition(firstSetup(), 'obstructive-apnea', 2 / 3);
    const plain = nightOf(setup);
    const at = secondIn(plain, 'N2', 2 * 3600);
    const all = (view: NightView, from: number, to: number): string =>
      JSON.stringify(view.events({ from, to }).map(({ kind, start, duration }) => [kind, start, duration]));
    for (const happening of happeningsAt([], at)) {
      const with_ = nightOf(withEvent(setup, eventOf(happening, at)));
      expect([happening.kind, all(with_, 0, at - 1) === all(plain, 0, at - 1)]).toEqual([happening.kind, true]);
      expect([happening.kind, all(with_, at - 1, plain.duration) === all(plain, at - 1, plain.duration)]).toEqual([happening.kind, false]);
    }
  });
});
