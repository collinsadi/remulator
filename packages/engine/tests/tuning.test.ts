import { describe, expect, it } from 'vitest';
import { tuned, untuned, type Patch } from '../src/model/tuning.ts';
import { alpha, slowWave, where } from '../src/params/events.ts';
import { groups, parameters } from '../src/params/registry.ts';
import { arousal, clock, onset, position, pressure, sound } from '../src/params/structure.ts';
import '../src/params/index.ts';

const registered = (id: string): number | readonly [number, number] => parameters.find((parameter) => parameter.id === id)!.value;

describe('the groups a night is tuned through', () => {
  it('find each of their parameters by the name it is registered under', () => {
    expect(groups.size).toBeGreaterThanOrEqual(21);
    let found = 0;
    for (const [group, slots] of groups) {
      const fields = group as Record<string, number | readonly number[]>;
      for (const [id, slot] of slots) {
        const held = fields[slot.field]!;
        // What the group holds there is what the register has under that name: a number, a range, or one of a list.
        expect(slot.at === null ? held : (held as readonly number[])[slot.at], id).toEqual(registered(id));
        found += 1;
      }
    }
    // No parameter is in two groups, or twice in one.
    const names = [...groups.values()].flatMap((slots) => [...slots.keys()]);
    expect(new Set(names).size).toBe(names.length);
    expect(found).toBe(names.length);
    expect(found).toBeGreaterThan(200);
  });

  it('take a number, a range and a list alike', () => {
    expect(groups.get(pressure)!.get('pressure.rise')).toEqual({ field: 'riseHours', at: null });
    expect(groups.get(sound)!.get('sound.delay')).toEqual({ field: 'delay', at: null });
    expect(groups.get(clock)!.get('clock.harmonic_2')).toEqual({ field: 'harmonics', at: 1 });
    expect(groups.get(position)!.get('position.front')).toEqual({ field: 'preference', at: 3 });
    expect(groups.get(where)!.get('where.slow_wave.central')).toEqual({ field: 'slowWave', at: 1 });
  });

  it('leave a table of rows as it is: a curve is not named point by point', () => {
    const slots = groups.get(slowWave)!;
    expect([...slots.values()].some((slot) => slot.field === 'rateByDepth')).toBe(false);
    expect(untuned().of(slowWave).rateByDepth).toBe(slowWave.rateByDepth);
  });
});

describe("a night's parameters", () => {
  it('are the registered ones, to the bit, where nothing is changed', () => {
    const tuning = untuned();
    expect(tuning.plain).toBe(true);
    expect(tuning.varies).toBe(false);
    for (const group of groups.keys()) expect(tuning.of(group)).toEqual(group);
    // And they are a copy: nothing written into them reaches the register.
    expect(tuning.of(pressure)).not.toBe(pressure);
    for (const seconds of [0, 1, 3600, 28799]) expect(tuning.at(seconds)).toBe(false);
    for (const group of groups.keys()) expect(tuning.of(group)).toEqual(group);
  });

  it('are changed by name: multiplied, added to, or set, by as much of the change as there is', () => {
    const patch: Patch = {
      from: 'a test',
      changes: [
        { id: 'onset.minutes', times: 3 },
        { id: 'arousal.per_hour_at_25', plus: 10 },
        { id: 'pressure.fall', to: 6 },
        { id: 'sound.delay', times: 2 },
        { id: 'clock.harmonic_2', times: 0 }
      ]
    };
    const all = tuned([patch]);
    expect(all.plain).toBe(false);
    expect(all.of(onset).minutes).toBe(3 * onset.minutes);
    expect(all.of(arousal).perHourAt25).toBe(arousal.perHourAt25 + 10);
    expect(all.of(pressure).fallHours).toBe(6);
    expect(all.of(sound).delay).toEqual([2 * sound.delay[0], 2 * sound.delay[1]]);
    expect(all.of(clock).harmonics).toEqual([clock.harmonics[0], 0, ...clock.harmonics.slice(2)]);
    // Whatever is not named is as it was, and the register is untouched.
    expect(all.of(onset).noise).toBe(onset.noise);
    expect(all.of(alpha)).toEqual(alpha);
    expect(onset.minutes).toBe(registered('onset.minutes'));

    const half = tuned([{ ...patch, amount: 0.5 }]);
    expect(half.of(onset).minutes).toBe(2 * onset.minutes);
    expect(half.of(arousal).perHourAt25).toBe(arousal.perHourAt25 + 5);
    expect(half.of(pressure).fallHours).toBe((pressure.fallHours + 6) / 2);
    expect(tuned([{ ...patch, amount: 0 }]).of(onset)).toEqual(onset);
  });

  it('take one patch after another, in order', () => {
    const tuning = tuned([
      { from: 'first', changes: [{ id: 'onset.minutes', times: 2 }] },
      { from: 'second', changes: [{ id: 'onset.minutes', plus: 1 }] },
      { from: 'third', changes: [{ id: 'onset.minutes', times: 0.5 }] }
    ]);
    expect(tuning.of(onset).minutes).toBe((2 * onset.minutes + 1) * 0.5);
  });

  it('come and go with the time of night where a patch has a course, and say when they have moved', () => {
    // On from the second hour, and off again from the fourth.
    const course = (seconds: number): number => (seconds >= 3600 && seconds < 3 * 3600 ? 1 : 0);
    const tuning = tuned([
      { from: 'steady', changes: [{ id: 'pressure.fall', times: 2 }] },
      { from: 'for a while', changes: [{ id: 'onset.minutes', times: 4 }], course }
    ]);
    expect(tuning.varies).toBe(true);
    const live = tuning.of(onset);
    expect(live.minutes).toBe(onset.minutes);
    expect(tuning.at(10)).toBe(false);
    expect(tuning.at(3600)).toBe(true);
    // The copy that was handed out is the one that is kept up to date.
    expect(live.minutes).toBe(4 * onset.minutes);
    expect(tuning.at(3601)).toBe(false);
    expect(tuning.at(3 * 3600)).toBe(true);
    expect(live.minutes).toBe(onset.minutes);
    // What a parameter is at a second depends on that second alone: asked again, out of order, it is the same.
    expect(tuning.at(2 * 3600)).toBe(true);
    expect(live.minutes).toBe(4 * onset.minutes);
    // What does not vary stays as it was set.
    expect(tuning.of(pressure).fallHours).toBe(2 * pressure.fallHours);
  });

  it('refuse a change to a parameter that is not there, or that no night is tuned through', () => {
    expect(() => tuned([{ from: 'a slip', changes: [{ id: 'onset.minuets', times: 2 }] }])).toThrow(/no parameter of that name/);
    const elsewhere = parameters.find((parameter) => ![...groups.values()].some((slots) => slots.has(parameter.id)))!;
    expect(elsewhere).toBeDefined();
    expect(() => tuned([{ from: 'too far', changes: [{ id: elsewhere.id, times: 2 }] }])).toThrow(/no night is tuned through/);
    expect(() => untuned().of({})).toThrow();
  });
});
