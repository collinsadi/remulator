import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ratDay, ratStages, ratStagesCsv, ratTruthCsv, RAT_EPOCH } from '../src/rat/index.ts';
import { NREM, REM, WAKE } from '../src/score/drivers.ts';
import { parameters } from '../src/params/index.ts';

const HOUR = 3600;
const day = ratDay(7);

describe('a rat’s day', () => {
  it('is the same day for the same seed, and another for another', () => {
    const again = ratDay(7);
    expect(Buffer.from(again.hidden).equals(Buffer.from(day.hidden))).toBe(true);
    expect(Buffer.from(ratDay(8).hidden).equals(Buffer.from(day.hidden))).toBe(false);
  });

  it('is a day of bouts end to end, from lights-on, with no two of a kind in a row', () => {
    expect(day.seconds).toBe(24 * HOUR);
    const { start, duration, state } = day.bouts.columns;
    expect(start[0]).toBe(0);
    for (let i = 1; i < day.bouts.count; i += 1) {
      expect(start[i]).toBe(start[i - 1]! + duration[i - 1]!);
      expect(state[i]).not.toBe(state[i - 1]);
    }
    expect(start[day.bouts.count - 1]! + duration[day.bouts.count - 1]!).toBe(day.seconds);
  });

  it('follows its rules: REM comes out of NREM and ends in wake; a long wake lasts over five minutes', () => {
    const { duration, state, long } = day.bouts.columns;
    for (let i = 1; i < day.bouts.count - 1; i += 1) {
      if (state[i] === REM) {
        expect(state[i - 1]).toBe(NREM);
        expect(state[i + 1]).toBe(WAKE);
      }
      if (long[i]) {
        expect(state[i]).toBe(WAKE);
        expect(duration[i]).toBeGreaterThan(300);
      }
      if (state[i] === WAKE && !long[i]) expect(duration[i]).toBeLessThan(300);
    }
  });

  it('sleeps mostly in the light, and dreams there mostly too', () => {
    const share = (from: number, to: number, kind: number): number => {
      let n = 0;
      for (let t = from; t < to; t += 1) if (day.hidden[t] === kind) n += 1;
      return n / (to - from);
    };
    const asleepLight = 1 - share(0, 12 * HOUR, WAKE);
    const asleepDark = 1 - share(12 * HOUR, 24 * HOUR, WAKE);
    expect(asleepLight).toBeGreaterThan(asleepDark);
    expect(share(0, 12 * HOUR, REM)).toBeGreaterThan(1.5 * share(12 * HOUR, 24 * HOUR, REM));
    for (let t = 0; t < day.seconds; t += 1) expect(day.light[t]).toBe(t < 12 * HOUR ? 1 : 0);
  });

  it('marks the seconds before REM as the intermediate stage, and only those', () => {
    const { start, state } = day.bouts.columns;
    for (let t = 0; t < day.seconds; t += 1) if (day.intermediate[t]) expect(day.hidden[t]).toBe(NREM);
    for (let i = 1; i < day.bouts.count; i += 1) if (state[i] === REM) expect(day.intermediate[start[i]! - 1]).toBe(1);
  });

  it('sleeps more deeply after the dark than at the end of the light', () => {
    const depth = (from: number, to: number): number => {
      let sum = 0;
      let n = 0;
      for (let t = from; t < to; t += 1) {
        if (day.hidden[t] !== NREM) continue;
        sum += day.depth[t]!;
        n += 1;
      }
      return sum / n;
    };
    expect(depth(0, HOUR)).toBeGreaterThan(1.2 * depth(9 * HOUR, 12 * HOUR));
    for (let t = 0; t < day.seconds; t += 1) if (day.hidden[t] !== NREM) expect(day.depth[t]).toBe(0);
  });
});

describe('a rat’s day as a laboratory scores it', () => {
  it('has an epoch of four seconds, each the state of most of it', () => {
    const scored = ratStages(day);
    expect(scored.epochSeconds).toBe(RAT_EPOCH);
    expect(scored.stages.length).toBe((24 * HOUR) / RAT_EPOCH);
    for (let e = 0; e < scored.stages.length; e += 1) {
      const counts = [0, 0, 0];
      for (let t = e * RAT_EPOCH; t < (e + 1) * RAT_EPOCH; t += 1) counts[day.hidden[t]!] += 1;
      expect(counts[scored.stages[e]!]).toBe(Math.max(...counts));
    }
  });

  it('writes a table with the time of day of each epoch', () => {
    const lines = ratStagesCsv(day, '07:00').trimEnd().split('\n');
    expect(lines[0]).toBe('epoch,start_s,clock,stage,long_wake,intermediate,light');
    expect(lines).toHaveLength(1 + (24 * HOUR) / RAT_EPOCH);
    expect(lines[1]).toMatch(/^1,0,07:00:00,(W|NREM|REM),[01],[01],1$/);
    expect(lines[(12 * HOUR) / RAT_EPOCH + 1]).toMatch(/^10801,43200,19:00:00,(W|NREM|REM),[01],[01],0$/);
  });

  it('writes what no scorer sees beside it: the pressure at each epoch’s end, and how deep its NREM was', () => {
    const lines = ratTruthCsv(day).trimEnd().split('\n');
    expect(lines[0]).toBe('epoch,start_s,pressure,depth');
    expect(lines).toHaveLength(1 + (24 * HOUR) / RAT_EPOCH);
    const scored = ratStages(day);
    for (let e = 0; e < scored.stages.length; e += 1) {
      const [epoch, start, pressure, depth] = lines[e + 1]!.split(',').map(Number);
      expect(epoch).toBe(e + 1);
      expect(start).toBe(e * RAT_EPOCH);
      expect(pressure).toBeCloseTo(day.pressure[(e + 1) * RAT_EPOCH - 1]!, 4);
      let nrem = 0;
      for (let t = e * RAT_EPOCH; t < (e + 1) * RAT_EPOCH; t += 1) if (day.hidden[t] === NREM) nrem += 1;
      if (nrem === 0) expect(depth).toBe(0);
      else expect(depth).toBeGreaterThan(0);
    }
  });

  it('is reached through its own entry, so that a page that makes no rat carries none of it', () => {
    const main = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
    const register = readFileSync(new URL('../src/params/index.ts', import.meta.url), 'utf8');
    expect(main).not.toMatch(/from '\.\/rat\//);
    expect(register).not.toMatch(/'\.\/rat\.ts'/);
    // Its numbers are named once a rat is made, as every area's are.
    expect(parameters.filter((parameter) => parameter.id.startsWith('rat.')).length).toBeGreaterThan(10);
  });
});
