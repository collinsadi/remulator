import { describe, expect, it } from 'vitest';
import { fft, fftPlan } from '../src/core/fft.ts';
import { neck as neckParams, scoring } from '../src/params/rat.ts';
import {
  createRatSignals,
  RAT_BLOCK,
  RAT_FS,
  RAT_REASONS,
  RAT_SLOW_BAND,
  RAT_THETA_BAND,
  ratDay,
  ratEvidence,
  ratEvidenceJson,
  ratScoredCsv,
  ratStages,
  scoreRat,
  type RatEvidence
} from '../src/rat/index.ts';
import { NREM, REM, WAKE } from '../src/score/drivers.ts';

const day = ratDay(7);
const signals = createRatSignals(day);
const evidence = ratEvidence(signals);
const score = scoreRat(evidence);
const truth = ratStages(day);

describe("a rat's day scored by the rules", () => {
  it('gives every epoch a stage and the rule that decided it', () => {
    expect(score.stages.length).toBe(truth.stages.length);
    for (let e = 0; e < score.stages.length; e += 1) {
      const reason = RAT_REASONS[score.reasons[e]!]!;
      const stage = score.stages[e]!;
      expect(reason.startsWith(stage === WAKE ? 'W:' : stage === NREM ? 'NREM:' : 'REM:')).toBe(true);
    }
  });

  it('uses every rule over a day', () => {
    expect(new Set(score.reasons).size).toBe(RAT_REASONS.length);
  });

  it('agrees with the truth in nearly every epoch', () => {
    let same = 0;
    for (let e = 0; e < score.stages.length; e += 1) if (score.stages[e] === truth.stages[e]) same += 1;
    expect(same / score.stages.length).toBeGreaterThan(0.98);
    for (const state of [WAKE, NREM, REM]) {
      const share = (stages: Uint8Array): number => stages.filter((s) => s === state).length / stages.length;
      expect(Math.abs(share(score.stages) - share(truth.stages))).toBeLessThan(0.01);
    }
  });

  it('scores the stage before REM as NREM, by its own rule', () => {
    let between = 0;
    let byItsRule = 0;
    for (let e = 0; e < truth.stages.length; e += 1) {
      let all = true;
      for (let t = e * 4; t < e * 4 + 4; t += 1) if (day.intermediate[t] !== 1) all = false;
      if (!all) continue;
      between += 1;
      if (score.stages[e] === NREM && score.reasons[e] === 3) byItsRule += 1;
    }
    expect(between).toBeGreaterThan(50);
    expect(byItsRule / between).toBeGreaterThan(0.9);
  });

  it('scores each epoch from its own four seconds, never from what comes after', () => {
    const cut = 9000;
    const changed: RatEvidence = {
      ...evidence,
      tone: evidence.tone.map((v, t) => (t >= cut * 4 ? 100 : v)),
      slow: evidence.slow.map((v, t) => (t >= cut * 4 ? 0 : v)),
      theta: evidence.theta.map((v, t) => (t >= cut * 4 ? 0 : v)),
      spindleStart: evidence.spindleStart.filter((start) => start < cut * 4),
      spindleSeconds: evidence.spindleSeconds.filter((_, i) => evidence.spindleStart[i]! < cut * 4)
    };
    const again = scoreRat(changed);
    expect(Array.from(again.stages.subarray(0, cut))).toEqual(Array.from(score.stages.subarray(0, cut)));
    expect(Array.from(again.reasons.subarray(0, cut))).toEqual(Array.from(score.reasons.subarray(0, cut)));
    expect(again.stages.subarray(cut).every((stage) => stage === WAKE)).toBe(true);
  });

  it('reads the spindles in order of their start', () => {
    for (let i = 1; i < evidence.spindleStart.length; i += 1)
      expect(evidence.spindleStart[i]!).toBeGreaterThanOrEqual(evidence.spindleStart[i - 1]!);
  });

  it('counts the neck as raised and slack from its tone in NREM sleep', () => {
    expect(evidence.sleepTone).toBe(neckParams.nrem);
    expect(neckParams.quiet).toBeGreaterThan(scoring.raised * neckParams.nrem);
    expect(neckParams.rem).toBeLessThan(scoring.slack * neckParams.nrem);
  });

  it('writes the scored day and its evidence', () => {
    const rows = ratScoredCsv(score).trim().split('\n');
    expect(rows[0]).toBe('epoch,start_s,stage,rule');
    expect(rows.length).toBe(score.stages.length + 1);
    expect(rows[1]).toMatch(/^1,0,(W|NREM|REM),[0-5]$/);
    const written = JSON.parse(ratEvidenceJson(evidence, score)) as Record<string, unknown>;
    expect(written.stages).toHaveLength(score.stages.length);
    expect(written.tone).toHaveLength(day.seconds);
    expect([written.raised, written.slack, written.thetaOver]).toEqual([scoring.raised, scoring.slack, scoring.thetaOver]);
  });
});

describe('what the rules read, against the signals', () => {
  const plan = fftPlan(RAT_BLOCK);
  const HZ = RAT_FS / RAT_BLOCK;
  const hann = Float64Array.from({ length: RAT_BLOCK }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / RAT_BLOCK));
  const hannPower = hann.reduce((sum, w) => sum + w * w, 0) / RAT_BLOCK;
  /** The power of a block in a band, from its periodogram under a Hann window. */
  function bandPower(x: Float32Array, [lo, hi]: readonly [number, number]): number {
    const re = Float64Array.from(x, (v, n) => v * hann[n]!);
    const im = new Float64Array(RAT_BLOCK);
    fft(plan, re, im);
    let power = 0;
    for (let k = Math.ceil(lo / HZ); k < hi / HZ; k += 1)
      power += (2 * (re[k]! * re[k]! + im[k]! * im[k]!)) / (RAT_BLOCK * RAT_FS * hannPower);
    return power * HZ;
  }

  // Blocks of one state throughout, away from the stage before REM, over the first six hours.
  const kinds = new Map<number, number[]>();
  for (let block = 0; block < 5400; block += 1) {
    const s = block * 4;
    const states = new Set<number>();
    let between = false;
    for (let t = s - 1; t < s + 5; t += 1) {
      states.add(day.hidden[Math.max(0, t)]!);
      if (day.intermediate[Math.max(0, t)]) between = true;
    }
    if (states.size !== 1 || between) continue;
    const state = [...states][0]!;
    kinds.set(state, [...(kinds.get(state) ?? []), block]);
  }

  for (const [name, state] of [
    ['wake', WAKE],
    ['NREM', NREM],
    ['REM', REM]
  ] as const) {
    it(`gives the power the parietal screw shows in ${name}, in each band`, () => {
      const blocks = (kinds.get(state) ?? []).slice(0, 200);
      expect(blocks.length).toBeGreaterThan(50);
      for (const band of [RAT_SLOW_BAND, RAT_THETA_BAND]) {
        let seen = 0;
        let read = 0;
        for (const block of blocks) {
          seen += bandPower(signals.block(block).parietal, band);
          for (let t = block * 4; t < block * 4 + 4; t += 1) read += (band === RAT_SLOW_BAND ? evidence.slow[t]! : evidence.theta[t]!) / 4;
        }
        expect(seen / read).toBeGreaterThan(0.85);
        expect(seen / read).toBeLessThan(1.15);
      }
    });
  }

  it("gives the neck's tone that its signal shows, in quiet wake and NREM", () => {
    for (const state of [WAKE, NREM]) {
      let seen = 0;
      let read = 0;
      let n = 0;
      const quiet = (kinds.get(state) ?? []).filter((block) => state !== WAKE || day.longWake[block * 4] !== 1);
      for (const block of quiet.slice(0, 200)) {
        const s = block * 4;
        const neck = signals.block(block).neck;
        let sum = 0;
        for (const v of neck) sum += v * v;
        seen += Math.sqrt(sum / neck.length);
        for (let t = s; t < s + 4; t += 1) read += evidence.tone[t]! / 4;
        n += 1;
      }
      expect(n).toBeGreaterThan(20);
      // The heartbeat adds to what the wires show; it is not the tone.
      expect(seen / read).toBeGreaterThan(0.95);
      expect(seen / read).toBeLessThan(1.25);
    }
  });
});
