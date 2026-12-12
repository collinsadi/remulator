import { describe, expect, it } from 'vitest';
import { checksum } from '../src/core/checksum.ts';
import { annotationsOf } from '../src/export/recording.ts';
import { createNight, type EngineNight } from '../src/night.ts';
import { HEARD, NREM, REM, WAKE } from '../src/score/drivers.ts';
import type { EventTable } from '../src/score/table.ts';
import { gazeAt } from '../src/synth/body-sources.ts';
import type { Lens, UserEvent } from '../src/types.ts';
import { ordinaryNight } from './fixtures.ts';

const config = ordinaryNight(21);
const LAB: Lens = { device: 'psg', fit: { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 }, room: config.night.room };

/** Everything a device recorded over a stretch, as one number. */
function recorded(night: EngineNight, from: number, to: number): string {
  const sum = checksum();
  for (const stream of night.signals(LAB, { from, to }).streams) for (const data of stream.data) sum.add(data);
  return sum.digest();
}

/** Every table of a night's score. */
function tablesOf(night: EngineNight): [string, EventTable][] {
  const { score } = night;
  const run = score.drivers;
  return Object.entries({
    slowWaves: score.slowWaves,
    spindles: score.spindles,
    vertexWaves: score.vertexWaves,
    sawtooth: score.sawtooth,
    eyes: score.eyes,
    twitches: score.twitches,
    breaths: score.breaths,
    heartbeats: score.heartbeats,
    arousals: run.arousals,
    moves: run.moves,
    sounds: run.sounds
  }) as [string, EventTable][];
}

/** The first second, after an hour, that begins a minute of settled sleep in one state. */
function settled(night: EngineNight, state: number, depth: [number, number] = [0, 1]): number {
  const run = night.score.drivers;
  for (let t = 3600; t < run.seconds - 600; t += 1) {
    let ok = true;
    for (let k = -20; k < 40 && ok; k += 1) {
      ok =
        run.hidden[t + k] === state &&
        !run.aroused[t + k] &&
        (state !== NREM || (run.depth[t + k]! >= depth[0] && run.depth[t + k]! <= depth[1]));
    }
    if (ok) return t;
  }
  throw new Error('no such stretch in this night');
}

describe('a night', () => {
  const night = createNight(config);

  it('is the same night every time it is made', () => {
    const again = createNight(config);
    expect(recorded(again, 5000, 5060)).toBe(recorded(night, 5000, 5060));
    expect(again.events({ from: 0, to: night.duration }).length).toBe(night.events({ from: 0, to: night.duration }).length);
    expect(createNight({ ...config, seed: 22 }).timeline().stages).not.toEqual(night.timeline().stages);
  });

  it('gives a stage and the rule behind it for every epoch, and the slow drivers', () => {
    const timeline = night.timeline();
    expect(night.duration).toBe(8 * 3600);
    expect(timeline.stages.length).toBe(960);
    expect(timeline.rules.length).toBe(960);
    expect(new Set(timeline.stages)).toEqual(new Set(['W', 'N1', 'N2', 'N3', 'R']));
    for (const rule of timeline.rules) expect(rule.length).toBeGreaterThan(10);
    for (const name of ['depth', 'pressure', 'clock', 'cycle', 'drowsy', 'alpha', 'tone'])
      expect(timeline.drivers[name]!.length).toBe(night.duration);
  });

  it('lists the events of any stretch, in order, of the kinds asked for', () => {
    const all = night.events({ from: 3600, to: 7200 });
    expect(all.length).toBeGreaterThan(5000);
    for (let i = 1; i < all.length; i += 1) expect(all[i]!.start).toBeGreaterThanOrEqual(all[i - 1]!.start);
    expect(new Set(all.map((event) => event.id)).size).toBe(all.length);
    const spindles = night.events({ from: 3600, to: 7200 }, ['spindle']);
    expect(spindles.length).toBeGreaterThan(20);
    for (const spindle of spindles) {
      expect(spindle.kind).toBe('spindle');
      expect(spindle.values.frequency).toBeGreaterThan(9);
      expect(spindle.start + spindle.duration).toBeGreaterThan(3600);
      expect(spindle.start).toBeLessThan(7200);
    }
    const whole = night.events({ from: 0, to: night.duration });
    const kinds = new Set(whole.map((event) => event.kind));
    for (const kind of ['slow-oscillation', 'k-complex', 'spindle', 'eye-movement', 'arousal', 'awakening', 'breath', 'heartbeat']) {
      expect(kinds.has(kind as never)).toBe(true);
    }
    expect(kinds.has('cue')).toBe(false);
  });

  it('says of each arousal whether the scoring rules count it, as the recording notes it', () => {
    const arousals = night.events({ from: 0, to: night.duration }, ['arousal']);
    const scored = arousals.filter((arousal) => arousal.values.scored === 1);
    expect(scored.length).toBeGreaterThan(5);
    expect(arousals.every((arousal) => arousal.values.scored === 0 || arousal.values.scored === 1)).toBe(true);
    // A scored arousal lasts three seconds or more.
    for (const arousal of scored) expect(arousal.duration).toBeGreaterThanOrEqual(3);
    // The recording notes the scored ones, and no other.
    const noted = new Set(annotationsOf(night).flatMap((note) => (note.text === 'Arousal' ? [note.onset] : [])));
    for (const arousal of arousals) expect(noted.has(arousal.start)).toBe(arousal.values.scored === 1);
  });

  it('shows the body of any moment, with the eyes where the eye channels have them', () => {
    const { start } = night.score.eyes.columns;
    for (const time of [start[40]! + 0.03, start[200]! + 0.2, 0, 14000.5, night.duration - 0.001]) {
      const body = night.body(time);
      const [right, up] = gazeAt(night.score, Math.min(time, night.duration - 1e-6));
      expect(body.gaze.left).toEqual([right, up]);
      expect(body.gaze.right).toEqual([right, up]);
      expect(body.chest.phase).toBeGreaterThanOrEqual(0);
      expect(body.chest.phase).toBeLessThanOrEqual(1);
      expect(['back', 'left', 'right', 'front', 'upright']).toContain(body.position);
      expect(['W', 'N1', 'N2', 'N3', 'R']).toContain(body.stage);
    }
    expect(night.body(10).stage).toBe('W');
  });

  it('refuses a device it does not know', () => {
    expect(() => night.signals({ ...LAB, device: 'nothing' }, { from: 0, to: 10 })).toThrow(RangeError);
  });
});

/**
 * A sound so loud that it wakes whoever hears it, in decibels: far over what any threshold of sleep
 * comes to on its most deaf night. A sound of ordinary loudness wakes a sleeper some of the time.
 */
const SURE = 140;

describe('a sound in the night', () => {
  const night = createNight(config);
  const light = settled(night, NREM, [0.3, 0.55]);
  const sound = (at: number, loudnessDb: number): UserEvent => ({ kind: 'sound', at, loudnessDb });
  const outcome = (branch: EngineNight): number => branch.score.drivers.sounds.columns.outcome[branch.score.drivers.sounds.count - 1]!;

  it('does nothing when it is faint, and wakes the sleeper when it is loud', () => {
    const faint = night.branch(sound(light + 0.5, 15));
    expect(outcome(faint)).toBe(HEARD.nothing);
    expect(faint.timeline().stages).toEqual(night.timeline().stages);

    const loud = night.branch(sound(light + 0.5, SURE));
    expect(outcome(loud)).toBe(HEARD.awakening);
    expect(loud.score.drivers.hidden[light + 3]).toBe(WAKE);
    expect(night.score.drivers.hidden[light + 3]).toBe(NREM);
    expect(loud.events({ from: light, to: light + 5 }, ['cue']).length).toBe(1);
  });

  it('calls up a K-complex when it is too soft to arouse', () => {
    // Over many moments of light sleep, a soft sound brings a K-complex at some and not at others.
    let called = 0;
    let tried = 0;
    const troughs: number[] = [];
    const run = night.score.drivers;
    for (let t = 3600; t < run.seconds - 600 && tried < 40; t += 61) {
      if (run.hidden[t] !== NREM || run.depth[t]! > 0.55 || run.depth[t]! < 0.25 || run.aroused[t]) continue;
      tried += 1;
      const branch = night.branch(sound(t + 0.25, 60));
      if (outcome(branch) !== HEARD.kComplex) continue;
      called += 1;
      const made = t + 0.25;
      // The wave it calls up starts a quarter of a second or so after the sound, or as soon as a
      // wave already under way has passed.
      const waves = branch.events({ from: made, to: made + 3 }, ['k-complex', 'slow-oscillation']);
      const wave = waves.find((one) => one.values.evoked === 1)!;
      expect(wave).toBeDefined();
      expect(wave.start - made).toBeGreaterThan(0.249);
      // Its trough, a fifth of the way into it, is what a recording shows about half a second after the sound.
      if (wave.start - made < 0.401) troughs.push(wave.start + 0.21 * wave.duration - made);
    }
    expect(tried).toBe(40);
    expect(called).toBeGreaterThan(8);
    troughs.sort((a, b) => a - b);
    expect(troughs.length).toBeGreaterThan(6);
    expect(troughs[0]).toBeGreaterThan(0.35);
    expect(troughs[troughs.length - 1]).toBeLessThan(0.85);
    const middle = troughs[Math.floor(troughs.length / 2)]!;
    expect(middle).toBeGreaterThan(0.45);
    expect(middle).toBeLessThan(0.65);
  });

  it('is heard less in deep sleep than in light sleep', () => {
    const woken = (from: [number, number], loudnessDb: number): number => {
      let count = 0;
      let tried = 0;
      const run = night.score.drivers;
      for (let t = 1800; t < run.seconds - 600 && tried < 150; t += 13) {
        if (run.hidden[t] !== NREM || run.depth[t]! < from[0] || run.depth[t]! > from[1] || run.aroused[t]) continue;
        tried += 1;
        const result = outcome(night.branch(sound(t + 0.5, loudnessDb)));
        if (result === HEARD.arousal || result === HEARD.awakening) count += 1;
      }
      expect(tried).toBe(150);
      return count / tried;
    };
    // Deep sleep about halves the odds: a sound of 80 dB arouses most light sleepers and under half the deep ones.
    const [lightly, deeply] = [woken([0.25, 0.45], 80), woken([0.8, 1], 80)];
    expect(lightly).toBeGreaterThan(0.5);
    expect(deeply).toBeLessThan(lightly - 0.08);
    expect(deeply).toBeGreaterThan(0.2);
  });

  it('is only noted while the sleeper is awake', () => {
    const awake = night.branch(sound(30, 80));
    expect(outcome(awake)).toBe(HEARD.awake);
  });
});

describe('a branch of a night', () => {
  const night = createNight(config);
  const moments: [string, number][] = [
    ['light sleep', settled(night, NREM, [0.3, 0.55]) + 1.37],
    ['deep sleep', settled(night, NREM, [0.75, 1]) + 2.5],
    ['REM', settled(night, REM) + 0.02],
    ['the middle of a block', settled(night, NREM, [0.3, 0.9]) + 3.999]
  ];

  it.each(moments)('leaves everything before the event as it was: %s', (_, at) => {
    const branch = night.branch({ kind: 'sound', at, loudnessDb: SURE });
    const cut = Math.floor(at);

    // The score: every event that began before the event's own second, and every second and epoch before it.
    const before = tablesOf(night);
    const after = tablesOf(branch);
    before.forEach(([name, table], k) => {
      const other = after[k]![1];
      let count = 0;
      while (count < table.count && table.columns.start![count]! < cut) count += 1;
      let otherCount = 0;
      while (otherCount < other.count && other.columns.start![otherCount]! < cut) otherCount += 1;
      expect([name, otherCount]).toEqual([name, count]);
      for (const column of table.names) {
        // How long a stretch of wake or sleep lasts is only known when it ends, so a length that
        // was still open at the event is free to change.
        if (column === 'duration' && (name === 'arousals' || name === 'moves')) continue;
        expect([name, column, Array.from(other.columns[column]!.subarray(0, count))]).toEqual([
          name,
          column,
          Array.from(table.columns[column]!.subarray(0, count))
        ]);
      }
    });
    for (const name of ['alpha', 'tone'] as const) {
      expect(Array.from(branch.score.tracks[name].subarray(0, cut))).toEqual(Array.from(night.score.tracks[name].subarray(0, cut)));
    }
    expect(Array.from(branch.score.drivers.hidden.subarray(0, cut))).toEqual(Array.from(night.score.drivers.hidden.subarray(0, cut)));
    const epochs = Math.floor(cut / 30);
    expect(branch.timeline().stages.slice(0, epochs - 1)).toEqual(night.timeline().stages.slice(0, epochs - 1));

    // The signals: every sample of every channel up to the event's second.
    expect(recorded(branch, cut - 90, cut)).toBe(recorded(night, cut - 90, cut));
    expect(recorded(branch, 0, 64)).toBe(recorded(night, 0, 64));
    // And what follows is another night.
    expect(recorded(branch, cut, cut + 30)).not.toBe(recorded(night, cut, cut + 30));
    expect(branch.score.drivers.hidden[cut + 3]).toBe(WAKE);
  });

  it('changes no stage before its own epoch, but for REM that no eye movement had yet confirmed', () => {
    // The rule for the start of REM reaches back from the first epoch with a rapid eye movement
    // over the quiet epochs just before it. A sleeper woken before that movement comes was never
    // seen in REM, so a scorer does not call those epochs REM. That is all of the past a sound
    // may change, however late in the night it is made.
    const R = 4;
    const REACHED_BACK = 9;
    let [branches, undone] = [0, 0];
    const sounds = (whole: EngineNight, from: number, to: number, every: number): void => {
      const { stages, reasons } = whole.score.labels;
      for (let at = from; at < to; at += every) {
        const other = whole.branch({ kind: 'sound', at, loudnessDb: SURE }).score.labels;
        const epoch = Math.floor(at / 30);
        branches += 1;
        for (let e = 0; e < epoch; e += 1) {
          if (other.stages[e] === stages[e]) continue;
          // It was REM by the reach back, in a run of REM that lasts up to the sound.
          expect([at, e, reasons[e]]).toEqual([at, e, REACHED_BACK]);
          for (let later = e; later < epoch; later += 1) expect([at, later, stages[later]]).toEqual([at, later, R]);
          undone += 1;
        }
      }
    };
    sounds(night, 1500.4, night.score.drivers.seconds - 300, 865);
    sounds(night, 24163.4, 25400, 173);
    sounds(createNight(ordinaryNight(58, 44, 'male')), 1500.4, 27000, 865);
    expect(branches).toBeGreaterThan(60);
    // The case does turn up among these.
    expect(undone).toBeGreaterThan(1);
  });

  it('comes out the same whichever order its events were added in, or all at once', () => {
    const first: UserEvent = { kind: 'sound', at: moments[0]![1], loudnessDb: SURE };
    const second: UserEvent = { kind: 'awakening', at: moments[2]![1] + 900 };
    const third: UserEvent = { kind: 'sound', at: 20000.4, loudnessDb: 55 };
    const together = createNight({ ...config, events: [first, second, third].sort((a, b) => a.at - b.at) });
    const oneWay = night.branch(first).branch(second).branch(third);
    const another = night.branch(third).branch(first).branch(second);
    for (const built of [oneWay, another]) {
      expect(built.timeline().stages).toEqual(together.timeline().stages);
      for (const [from, to] of [
        [moments[0]![1] - 20, moments[0]![1] + 40],
        [20000 - 20, 20000 + 40],
        [27000, 27030]
      ] as const) {
        expect(recorded(built, from, to)).toBe(recorded(together, from, to));
      }
      expect(built.events({ from: 0, to: night.duration }, ['cue']).length).toBe(3);
    }
    expect(together.config.events.length).toBe(3);
  });

  it('comes out the same whichever way round two events at one instant were written down', () => {
    // A quiet sound, a loud one and a wake-up call, all at the same moment of deep sleep.
    const at = moments[1]![1];
    const three: UserEvent[] = [
      { kind: 'sound', at, loudnessDb: 45 },
      { kind: 'sound', at, loudnessDb: 95 },
      { kind: 'awakening', at }
    ];
    const one = createNight({ ...config, events: three });
    for (const order of [
      [2, 1, 0],
      [1, 0, 2],
      [0, 2, 1]
    ]) {
      const other = createNight({ ...config, events: order.map((k) => three[k]!) });
      expect(Array.from(other.score.labels.stages)).toEqual(Array.from(one.score.labels.stages));
      expect(recorded(other, at - 10, at + 50)).toBe(recorded(one, at - 10, at + 50));
      const added = order.reduce((built, k) => built.branch(three[k]!), night);
      expect(added.config.events).toEqual(one.branch({ kind: 'sound', at: 1, loudnessDb: 0 }).config.events.slice(1));
      expect(recorded(added, at - 10, at + 50)).toBe(recorded(one, at - 10, at + 50));
    }
  });
});
