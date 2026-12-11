import { describe, expect, it } from 'vitest';
import { createNight } from '../src/night.ts';
import { cueing, experience } from '../src/params/dreams.ts';
import { LIVED, N1, N2, N3, R, sharesOf } from '../src/score/dreams.ts';
import { WAKE } from '../src/score/drivers.ts';
import type { NightConfig } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';

/** An ordinary night of a sleeper of thirty, who recalls a dream as readily as is said. */
function config(seed: number, recall = 0.5): NightConfig {
  const night = ordinaryNight(seed, 30, seed % 2 ? 'female' : 'male');
  return { ...night, sleeper: { ...night.sleeper, dreamRecall: recall } };
}

// What the sleeper is living through is hidden from every recording: these hold it to its own rules.
describe('what a sleeper is living through', () => {
  it('is one of three things in sleep, and nothing while awake', () => {
    const { drivers, dreams } = createNight(config(11)).score;
    let asleep = 0;
    for (let t = 0; t < drivers.seconds; t += 1) {
      const lived = dreams.lived[t]!;
      expect([LIVED.none, LIVED.unrecalled, LIVED.recalled]).toContain(lived);
      if (drivers.hidden[t] === WAKE) expect(lived).toBe(LIVED.none);
      else asleep += 1;
      expect(dreams.trace[t]).toBeGreaterThanOrEqual(0);
      expect(dreams.trace[t]).toBeLessThanOrEqual(1);
    }
    expect(asleep).toBeGreaterThan(20000);
  });

  it('is the same each time the night is made, and another night has another', () => {
    const [one, again, other] = [
      createNight(config(12)).score.dreams,
      createNight(config(12)).score.dreams,
      createNight(config(13)).score.dreams
    ];
    expect(Array.from(one.lived)).toEqual(Array.from(again.lived));
    expect(Array.from(one.trace)).toEqual(Array.from(again.trace));
    expect(Array.from(one.lived)).not.toEqual(Array.from(other.lived));
  });

  it('holds, by the stage a scorer gives, the shares of the reports it is drawn from', () => {
    // Over many nights, asked every few minutes: what is lived, by the scored stage of the moment. A moment the
    // scorer calls sleep at which the sleeper is in truth awake is reported as a waking moment, with something in it.
    const seen = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ];
    for (let seed = 1; seed <= 24; seed += 1) {
      const { drivers, dreams, labels } = createNight(config(100 + seed)).score;
      for (let t = 1800; t < drivers.seconds - 60; t += 300) {
        const stage = labels.stages[Math.floor(t / 30)]!;
        if (stage === 0) continue;
        seen[stage - 1]![drivers.hidden[t] === WAKE ? LIVED.recalled : dreams.lived[t]!]! += 1;
      }
    }
    const share = (stage: number, which: number): number => seen[stage]![which]! / (seen[stage]![0]! + seen[stage]![1]! + seen[stage]![2]!);
    // Inside the intervals the table itself is known to: its share, and twice its standard error to either side.
    expect(share(N1, LIVED.recalled)).toBeGreaterThan(0.78);
    expect(share(N2, LIVED.recalled)).toBeGreaterThan(0.5);
    expect(share(N2, LIVED.recalled)).toBeLessThan(0.62);
    expect(share(N3, LIVED.recalled)).toBeGreaterThan(0.36);
    expect(share(N3, LIVED.recalled)).toBeLessThan(0.6);
    expect(share(R, LIVED.recalled)).toBeGreaterThan(0.74);
    expect(share(R, LIVED.recalled)).toBeLessThan(0.88);
    expect(share(N3, LIVED.none)).toBeGreaterThan(share(R, LIVED.none));
    expect(share(N3, LIVED.unrecalled)).toBeGreaterThan(share(R, LIVED.unrecalled));
  });

  it('is recalled more by a sleeper who recalls dreams readily, later in the night in N2 and N3, and at any hour alike in N1 and REM', () => {
    const at = (stage: number, hours: number, recall: number): number => sharesOf(experience, stage, hours, recall)[0];
    expect(at(N2, 4.2, 0.9)).toBeGreaterThan(at(N2, 4.2, 0.5));
    expect(at(N2, 4.2, 0.1)).toBeLessThan(at(N2, 4.2, 0.5));
    expect(at(N2, 7, 0.5)).toBeGreaterThan(at(N2, 1, 0.5));
    expect(at(N3, 4, 0.5)).toBeGreaterThan(at(N3, 1, 0.5));
    expect(at(R, 7, 0.5)).toBe(at(R, 1, 0.5));
    expect(at(N1, 7, 0.5)).toBe(at(N1, 1, 0.5));
    // At the hour a stage has its own shares, a sleeper of the usual readiness has exactly those.
    expect(at(N2, experience.middles[0]!, 0.5)).toBeCloseTo(experience.recalled[N2]!, 12);
    expect(at(N3, experience.middles[1]!, 0.5)).toBeCloseTo(experience.recalled[N3]!, 12);
    expect(at(R, 3, 0.5)).toBeCloseTo(experience.recalled[R]!, 12);
    expect(at(N1, 3, 0.5)).toBeCloseTo(experience.recalled[N1]!, 12);
    // The three shares of a moment never pass the whole.
    for (const recall of [0, 0.5, 1]) {
      for (const hours of [0, 4, 8]) {
        for (const stage of [N1, N2, N3, R]) {
          const [recalled, unrecalled] = sharesOf(experience, stage, hours, recall);
          expect(recalled + unrecalled).toBeLessThanOrEqual(1);
          expect(unrecalled).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('is fixed before the moment a night is changed, and the night is slept the same with it', () => {
    const night = createNight(config(14));
    const woken = night.branch({ kind: 'awakening', at: 4 * 3600 });
    const [before, after] = [night.score.dreams, woken.score.dreams];
    for (let t = 0; t < 4 * 3600; t += 1) {
      expect(after.lived[t]).toBe(before.lived[t]);
      expect(after.trace[t]).toBe(before.trace[t]);
    }
    expect(Array.from(after.lived)).not.toEqual(Array.from(before.lived));
  });

  it('answers by the moment: nothing to say of one who is awake', () => {
    const night = createNight(config(15));
    expect(night.dream(0)).toEqual({ experience: null, lucid: false, cued: false, trace: 0 });
    const asleep = night.score.drivers.hidden.findIndex((hidden, t) => hidden !== WAKE && night.score.dreams.lived[t] === LIVED.recalled);
    expect(night.dream(asleep).experience).toBe('recalled');
  });

  it('is told by a sleeper woken by a call, as it was as the call took effect, and the same each time', () => {
    const asleep = createNight(config(16));
    const { drivers, dreams } = asleep.score;
    // A moment of REM sleep five minutes into a dream that would be recalled, which goes on for a while after it.
    const { start, duration, lived } = dreams.experiences.columns;
    let at = -1;
    for (let i = 0; i < dreams.experiences.count && at < 0; i += 1) {
      const moment = start[i]! + 300;
      if (lived[i] === LIVED.recalled && duration[i]! > 360 && drivers.hidden[moment] === 2) at = moment;
    }
    expect(at).toBeGreaterThan(0);
    const woken = asleep.branch({ kind: 'awakening', at });
    const told = woken.reports();
    expect(told).toHaveLength(1);
    const [one] = told;
    expect(one!.at).toBeGreaterThan(at);
    expect(one!.stage).toBe('R');
    expect(one!.experience).toBe('recalled');
    expect(['medium', 'long']).toContain(one!.length);
    expect(one!.vivid).toBeGreaterThanOrEqual(0);
    expect(one!.vivid).toBeLessThanOrEqual(1);
    expect(typeof one!.story).toBe('boolean');
    expect(asleep.branch({ kind: 'awakening', at }).reports()).toEqual(told);
    // Called while awake, they say they were awake; a night with no call has nothing to tell.
    expect(asleep.branch({ kind: 'awakening', at: 5 }).reports()).toEqual([
      expect.objectContaining({ stage: 'W', experience: 'awake', length: null, vivid: null, story: null })
    ]);
    expect(asleep.reports()).toEqual([]);
  });

  it('turns lucid only in a dream of REM, and a sleeper asked to signal it moves the eyes left, right, left, right', () => {
    const lucidNight = (signal: boolean): NightConfig => {
      const night = config(17);
      return {
        ...night,
        sleeper: { ...night.sleeper, lucidFrequency: 1 },
        ...(signal ? { protocol: { cues: [], awakenings: [], signal } } : {})
      };
    };
    const [quiet, signalled] = [createNight(lucidNight(false)).score, createNight(lucidNight(true)).score];
    expect(quiet.dreams.lucidity.count).toBeGreaterThan(0);
    for (let t = 0; t < quiet.drivers.seconds; t += 1) {
      if (!quiet.dreams.lucid[t]) continue;
      expect(quiet.drivers.hidden[t]).toBe(2);
      expect(quiet.dreams.lived[t]).toBe(LIVED.recalled);
    }
    // Asked or not, the same dreams turn lucid: asking changes only what the eyes do.
    expect(Array.from(signalled.dreams.lucid)).toEqual(Array.from(quiet.dreams.lucid));
    expect(quiet.dreams.signals).toEqual([]);
    const given = Array.from({ length: signalled.dreams.lucidity.count }, (_, i) => signalled.dreams.lucidity.columns.signal[i]!).filter(
      (at) => at >= 0
    );
    expect(given.length).toBeGreaterThan(0);
    expect(signalled.dreams.signals).toHaveLength(5 * given.length);
    expect(signalled.dreams.signals.slice(0, 5).map((one) => Math.sign(one.dx))).toEqual([-1, 1, -1, 1, -1]);
    expect(signalled.eyes.count).toBe(quiet.eyes.count + signalled.dreams.signals.length);
  });

  it('leaves a night of a sleeper who was not asked to signal as it was: no movement of the eyes is added', () => {
    const plain = createNight(config(18)).score;
    expect(plain.dreams.signals).toEqual([]);
  });

  it('answers a question only while the dream is lucid, with as many movements of the eyes as the answer, and changes nothing else', () => {
    // The first night of a sleeper as given to lucid dreams as can be that holds one.
    const lucidConfig = (seed: number): NightConfig => {
      const night = config(seed);
      return { ...night, sleeper: { ...night.sleeper, lucidFrequency: 1 } };
    };
    let seed = 19;
    while (createNight(lucidConfig(seed)).score.dreams.lucidity.count === 0) seed += 1;
    const plain = createNight(lucidConfig(seed)).score;
    const { lucidity } = plain.dreams;
    expect(lucidity.count).toBeGreaterThan(0);
    const during = lucidity.columns.start[0]! + 15;
    const asleepNotLucid = plain.drivers.hidden.findIndex((hidden, t) => hidden !== 0 && t > 3600 && !plain.dreams.lucid[t]);
    const asked = createNight({
      ...lucidConfig(seed),
      events: [
        { kind: 'question', at: asleepNotLucid, answer: 3 },
        { kind: 'question', at: during, answer: 3 }
      ]
    });
    const [outside, inside] = asked.answers();
    expect(outside).toEqual({ at: asleepNotLucid, asked: 3, outcome: 'none', given: null, start: null });
    expect(inside!.at).toBe(during);
    if (inside!.outcome === 'correct') expect(inside!.given).toBe(3);
    if (inside!.outcome === 'incorrect') expect(inside!.given).not.toBe(3);
    // The night is the same night: the same stages and the same dreams, and the eyes have only the answer's movements more.
    expect(Array.from(asked.score.labels.stages)).toEqual(Array.from(plain.labels.stages));
    expect(Array.from(asked.score.dreams.lived)).toEqual(Array.from(plain.dreams.lived));
    expect(asked.score.eyes.count - plain.eyes.count).toBe(asked.score.dreams.signals.length - plain.dreams.signals.length);
  });

  it('shows its mark in the view into the head at the back and not at the front, and none while awake', () => {
    const night = createNight(config(20));
    const { dreams, drivers } = night.score;
    const full = dreams.trace.findIndex((trace, t) => trace === 1 && drivers.hidden[t] !== 0);
    const brain = night.brain(full + 0.5);
    const regionOf = (name: string): number => night.patches.findIndex((patch) => patch.name === name);
    expect(brain.dream[regionOf('O2')]).toBeCloseTo(1, 1);
    expect(brain.dream[regionOf('F3')]).toBe(0);
    expect(Array.from(night.brain(0).dream).every((value) => value === 0)).toBe(true);
  });

  it('takes a cue into a dream now and then, and a dream that holds one says so when told', () => {
    // Lights every half minute through the REM sleep of a night: some are taken into the dream they fall in.
    const plain = createNight(config(21)).score;
    const lights = [];
    for (let t = 3600; t < plain.drivers.seconds - 60; t += 30)
      if (plain.drivers.hidden[t] === 2) lights.push({ kind: 'light' as const, at: t });
    const lit = createNight({ ...config(21), events: lights }).score;
    expect(lit.dreams.cued.some((value) => value === 1)).toBe(true);
    // A light changes nothing of how the night is slept.
    expect(Array.from(lit.labels.stages)).toEqual(Array.from(plain.labels.stages));
    for (let t = 0; t < lit.drivers.seconds; t += 1) if (lit.dreams.cued[t]) expect(lit.dreams.lived[t]).not.toBe(LIVED.none);
    // The night says so of each moment a dream holds one.
    const night = createNight({ ...config(21), events: lights });
    const held = lit.dreams.cued.indexOf(1);
    expect([night.dream(held).cued, night.dream(lights[0]!.at - 1).cued]).toEqual([true, false]);
  });

  it('has the band’s light shine on the closed eyes for a few seconds after a cue of light, and at no other time', () => {
    const { seconds, ramp } = cueing.light;
    const plain = createNight(config(21));
    const at = 4 * 3600 + 0.5;
    const lit = createNight({
      ...config(21),
      events: [
        { kind: 'light', at },
        { kind: 'sound', at: at + 60, loudnessDb: 40 }
      ]
    });
    const shining = (t: number): number => lit.body(t).cueLight;
    expect([shining(at - 1), shining(at), shining(at + 2 * ramp), shining(at + seconds / 2)]).toEqual([0, 0, 1, 1]);
    expect(shining(at + ramp / 2)).toBeCloseTo(0.5);
    expect(shining(at + seconds - ramp / 4)).toBeCloseTo(0.25);
    expect([shining(at + seconds), shining(at + 60.5), shining(at + 61)]).toEqual([0, 0, 0]);
    // A night with no light has none: a sound is no light.
    for (let t = 0; t < plain.score.seconds; t += 97) expect(plain.body(t).cueLight).toBe(0);
    // A second cue while the light is still on keeps it on, and it goes out once, after the second.
    const twice = createNight({
      ...config(21),
      events: [
        { kind: 'light', at },
        { kind: 'light', at: at + seconds - ramp / 2 }
      ]
    });
    expect(twice.body(at + seconds - ramp / 4).cueLight).toBe(1);
    expect(twice.body(at + 2 * seconds).cueLight).toBe(0);
    expect(twice.body(at + 2 * seconds - ramp).cueLight).toBeCloseTo(0.5);
  });

  it('makes a lucid dream more likely for a while after a cue in REM sleep', () => {
    let [without, withCues] = [0, 0];
    for (let seed = 30; seed < 50; seed += 1) {
      const base = config(seed);
      const ready = { ...base, sleeper: { ...base.sleeper, lucidFrequency: 0.3 } };
      const plain = createNight(ready).score;
      const cues = [];
      for (let t = 3600; t < plain.drivers.seconds - 60; t += 120)
        if (plain.drivers.hidden[t] === 2) cues.push({ kind: 'light' as const, at: t });
      without += plain.dreams.lucidity.count;
      withCues += createNight({ ...ready, events: cues }).score.dreams.lucidity.count;
    }
    expect(withCues).toBeGreaterThan(1.5 * without);
  });

  it('aims a click at each slow oscillation of deep sleep: in phase it calls up more of them, out of phase it does not', () => {
    const count = (closedLoop?: 'up' | 'down'): [number, number, number] => {
      let [waves, spindles, clicks] = [0, 0, 0];
      for (let seed = 60; seed < 66; seed += 1) {
        const score = createNight({ ...config(seed), ...(closedLoop ? { protocol: { cues: [], awakenings: [], closedLoop } } : {}) }).score;
        waves += score.slowWaves.count;
        spindles += score.spindles.count;
        clicks += score.clicks.length;
      }
      return [waves, spindles, clicks];
    };
    const [none, up, down] = [count(), count('up'), count('down')];
    expect(none[2]).toBe(0);
    expect(up[2]).toBeGreaterThan(1000);
    expect(down[2]).toBeGreaterThan(1000);
    expect(up[0]).toBeGreaterThan(1.1 * none[0]);
    expect(up[1]).toBeGreaterThan(none[1]);
    // Out of phase the night is the night it was: its slow waves and spindles are the same.
    expect(down[0]).toBe(none[0]);
    expect(down[1]).toBe(none[1]);
  });

  it('wakes the sleeper on a schedule, as a call by hand would, and has them asked each time', () => {
    const times = [3600, 7200, 10800, 14400];
    const scheduled = createNight({ ...config(22), protocol: { cues: [], awakenings: times } });
    const byHand = createNight({ ...config(22), events: times.map((at) => ({ kind: 'awakening' as const, at })) });
    expect(scheduled.reports()).toHaveLength(4);
    expect(scheduled.reports()).toEqual(byHand.reports());
    expect(Array.from(scheduled.score.labels.stages)).toEqual(Array.from(byHand.score.labels.stages));
  });
});
