import { describe, expect, it } from 'vitest';
import { tether as tp } from '../src/params/rat.ts';
import { ratImplantFromFile } from '../src/rat/implant-file.ts';
import tethered from '../src/rat/implants/tethered.json' with { type: 'json' };
import {
  createRatSignals,
  ratDay,
  ratFile,
  ratImplantById,
  ratTugs,
  recordRat,
  RAT_BLOCK,
  RAT_FS,
  tetheredImplant
} from '../src/rat/index.ts';

const SECONDS = RAT_BLOCK / RAT_FS;
const most = (a: Float32Array, b: Float32Array): number => a.reduce((top, value, n) => Math.max(top, Math.abs(value - b[n]!)), 0);

describe('a tether’s tugs', () => {
  const day = ratDay(2);
  const signals = createRatSignals(day);
  const tugs = ratTugs(signals);
  const { start, duration, size } = tugs.columns;
  const untethered = { ...tetheredImplant(), link: 'radio' as const };

  it('come only in a long wake, at about the rate given, in order of their start', () => {
    let long = 0;
    for (let t = 0; t < day.seconds; t += 1) long += day.longWake[t]!;
    expect(tugs.count).toBeGreaterThan(100);
    for (let k = 0; k < tugs.count; k += 1) {
      expect(day.longWake[Math.floor(start[k]!)]).toBe(1);
      if (k > 0) expect(start[k]!).toBeGreaterThanOrEqual(start[k - 1]!);
    }
    const perHour = tugs.count / (long / 3600);
    expect(perHour).toBeGreaterThan(tp.perHour * 0.8);
    expect(perHour).toBeLessThan(tp.perHour * 1.2);
  });

  it('are the same for the same seed, and others for another', () => {
    const again = ratTugs(createRatSignals(ratDay(2)));
    const other = ratTugs(createRatSignals(ratDay(3)));
    expect(Array.from(again.columns.start.subarray(0, again.count))).toEqual(Array.from(start.subarray(0, tugs.count)));
    expect(Array.from(other.columns.start.subarray(0, 10))).not.toEqual(Array.from(start.subarray(0, 10)));
  });

  it('swing both screws, the largest past the amplifier’s range, and leave the neck alone', () => {
    let k = 0;
    for (let j = 1; j < tugs.count; j += 1) if (size[j]! > size[k]!) k = j;
    const index = Math.floor((start[k]! + duration[k]! / 2) / SECONDS);
    const [frontal, parietal, neck] = recordRat(signals).block(index);
    const [frontalAlone, parietalAlone, neckAlone] = recordRat(signals, untethered).block(index);
    expect(most(frontal!, frontalAlone!)).toBeGreaterThan(tetheredImplant().channels[0]!.range);
    expect(most(parietal!, parietalAlone!)).toBeGreaterThan(100);
    expect(most(neck!, neckAlone!)).toBe(0);
  });

  it('are held at the edge of the range in the file, where they go past it', () => {
    let k = 0;
    for (let j = 1; j < tugs.count; j += 1) if (size[j]! > size[k]!) k = j;
    const index = Math.floor((start[k]! + duration[k]! / 2) / SECONDS);
    const recording = recordRat(signals);
    const frontal = recording.block(index)[0]!;
    const range = tetheredImplant().channels[0]!.range;
    const n = frontal.findIndex((value) => Math.abs(value) > range);
    expect(n).toBeGreaterThanOrEqual(0);
    const bytes = ratFile(recording, { lightsOn: 7 * 60 }).record(index * SECONDS + Math.floor(n / RAT_FS));
    const digital = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getInt16(2 * (n % RAT_FS), true);
    expect(digital).toBe(frontal[n]! > 0 ? 32767 : -32768);
  });

  it('give a block made alone the samples it has when the day is played through', () => {
    // A tug that runs over the seam between two blocks.
    let k = 0;
    while (Math.floor(start[k]! / SECONDS) === Math.floor((start[k]! + duration[k]!) / SECONDS)) k += 1;
    const index = Math.floor(start[k]! / SECONDS);
    const alone = recordRat(signals).block(index + 1);
    const played = recordRat(signals);
    let last = played.block(index - 5);
    for (let b = index - 4; b <= index + 1; b += 1) last = played.block(b);
    for (let c = 0; c < alone.length; c += 1) expect(Array.from(last[c]!)).toEqual(Array.from(alone[c]!));
  });

  it('are none for an implant that is not tethered', () => {
    const radio = ratImplantFromFile({ ...structuredClone(tethered), link: 'radio' });
    expect(recordRat(signals, radio).tugs.count).toBe(0);
    expect(recordRat(signals, ratImplantById('rat-telemetered')).tugs.count).toBe(0);
    expect(recordRat(signals).tugs.count).toBe(tugs.count);
  });
});
