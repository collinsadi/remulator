// Two devices over the same stretch of the night, measured: for each channel on the head, how
// large its signal is and how its power is shared among the bands a scorer reads. What one device
// shows and another misses is then a number the Copilot was sent, not a guess.

import { CATALOGUE, deviceById, type SignalBlock } from '@remulator/engine';
import { lensOf } from '../../session/setup.ts';
import type { ToolHandler } from '../loop.ts';
import { sightOf, type World } from '../tutor.ts';
import { EPOCH, NO_NIGHT, closed, isRecord, refuse, result, stretch } from './shape.ts';

export const LONGEST_S = 300;
/** The bands a scorer reads, in hertz: slow waves, theta, alpha, spindles, and faster. */
export const BANDS = [
  { name: 'delta', from: 0.5, to: 4 },
  { name: 'theta', from: 4, to: 8 },
  { name: 'alpha', from: 8, to: 12 },
  { name: 'sigma', from: 12, to: 16 },
  { name: 'beta', from: 16, to: 30 }
] as const;
const LISTED = 8;

/** A transform in place, radix 2: re and im have a power of two of entries. */
function transform(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k += 1) {
        const [cr, ci] = [Math.cos(step * k), Math.sin(step * k)];
        const [a, b] = [start + k, start + k + half];
        const br = re[b]! * cr - im[b]! * ci;
        const bi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - br;
        im[b] = im[a]! - bi;
        re[a] = re[a]! + br;
        im[a] = im[a]! + bi;
      }
    }
  }
}

/**
 * How large a signal is, and its power in each band as a share of all from 0.5 to 30 Hz: by
 * Welch's method, over windows of four seconds that overlap by half, each with a Hann taper.
 */
export function bandsOf(samples: Float32Array, rate: number): { rms: number; shares: number[] } {
  let mean = 0;
  for (const value of samples) mean += value;
  mean /= samples.length || 1;
  let square = 0;
  for (const value of samples) square += (value - mean) ** 2;
  const rms = Math.sqrt(square / (samples.length || 1));
  const length = Math.min(samples.length, Math.round(rate * 4));
  let n = 1;
  while (n < length) n <<= 1;
  const power = new Float64Array(n / 2);
  const hann = Float64Array.from({ length }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, length - 1)));
  for (let start = 0; start + length <= samples.length; start += Math.max(1, length >> 1)) {
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < length; i += 1) re[i] = (samples[start + i]! - mean) * hann[i]!;
    transform(re, im);
    for (let k = 0; k < n / 2; k += 1) power[k] = power[k]! + re[k]! ** 2 + im[k]! ** 2;
  }
  const band = (from: number, to: number): number => {
    let sum = 0;
    for (let k = 0; k < n / 2; k += 1) {
      const hz = (k * rate) / n;
      if (hz >= from && hz < to) sum += power[k]!;
    }
    return sum;
  };
  const all = band(0.5, 30);
  return { rms, shares: BANDS.map((one) => (all > 0 ? band(one.from, one.to) / all : 0)) };
}

/** A device's head channels over a stretch, measured, and their mean. */
function measured(block: SignalBlock, labels: ReadonlySet<string>) {
  const channels: { label: string; rms_uv: number; shares: number[] }[] = [];
  for (const stream of block.streams)
    stream.channels.forEach((label, k) => {
      if (!labels.has(label)) return;
      const { rms, shares } = bandsOf(stream.data[k]!, stream.rate);
      channels.push({ label, rms_uv: rms, shares });
    });
  const mean = (pick: (one: (typeof channels)[number]) => number): number =>
    channels.length ? channels.reduce((sum, one) => sum + pick(one), 0) / channels.length : NaN;
  return { channels, rms: mean((one) => one.rms_uv), shares: BANDS.map((_, k) => mean((one) => one.shares[k]!)) };
}

const pct = (share: number): number => Math.round(share * 100);

export function compareTool(world: World): ToolHandler {
  const ids = CATALOGUE.map((device) => device.id);
  return {
    reads: true,
    spec: {
      name: 'compare_devices',
      description: `Two devices over the same stretch of the night, measured: for each channel on the head, how large its signal is in microvolts, and how its power is shared among the bands a scorer reads (delta 0.5 to 4 Hz, theta 4 to 8, alpha 8 to 12, sigma 12 to 16, beta 16 to 30), as whole percents; then the mean of each device and the difference. The device the night is recorded with is measured as it is worn; another, as it is meant to be worn. At most ${LONGEST_S} seconds, on pages the visitor has scored.`,
      input: closed({
        lens_a: { type: 'string', enum: ids, description: 'The first device.' },
        lens_b: { type: 'string', enum: ids, description: 'The second device: not the first.' },
        from_s: { type: 'number', description: 'From this many seconds after lights out: 0 or more.' },
        to_s: {
          type: 'number',
          description: `To this many seconds after lights out: more than from_s, at most ${LONGEST_S} seconds later.`
        }
      })
    },
    async run(input) {
      const sight = sightOf(world);
      if (!sight) return NO_NIGHT;
      if (!isRecord(input) || !ids.includes(input.lens_a as string) || !ids.includes(input.lens_b as string))
        return refuse(`lens_a and lens_b must each be one of: ${ids.join(', ')}.`);
      if (input.lens_a === input.lens_b) return refuse('lens_b must be another device than lens_a.');
      const span = stretch(input, sight.view.duration, LONGEST_S);
      if (typeof span === 'string') return refuse(span);
      const { from, to } = span;
      // A spectrum says the stage as plainly as the stage's name: a page still to be scored is not measured.
      for (let epoch = Math.floor(from / EPOCH); epoch * EPOCH < to; epoch += 1)
        if (sight.stage(epoch) === 'hidden')
          return refuse('That stretch has pages the visitor has yet to score: choose one they have scored.');
      const setup = world.setup();
      const both = await Promise.all(
        [input.lens_a as string, input.lens_b as string].map(async (id) => {
          const device = deviceById(id);
          const labels = new Set(device.channels.filter((channel) => channel.kind === 'head').map((channel) => channel.label));
          return { device, ...measured(await world.signals(lensOf(setup, id), { from, to }), labels) };
        })
      );
      const [a, b] = both as [(typeof both)[number], (typeof both)[number]];
      const shown = (one: typeof a) => ({
        name: one.device.name,
        worn: one.device.id === setup.deviceId ? 'as worn on this night' : 'as meant to be worn',
        channels: one.channels.length,
        listed: Math.min(LISTED, one.channels.length),
        per_channel: one.channels.slice(0, LISTED).map((channel) => ({
          label: channel.label,
          rms_uv: Math.round(channel.rms_uv),
          ...Object.fromEntries(BANDS.map((band, k) => [`${band.name}_pct`, pct(channel.shares[k]!)]))
        })),
        mean: { rms_uv: Math.round(one.rms), ...Object.fromEntries(BANDS.map((band, k) => [`${band.name}_pct`, pct(one.shares[k]!)])) }
      });
      return result({
        seconds: to - from,
        a: shown(a),
        b: shown(b),
        a_less_b: {
          rms_uv: Math.round(a.rms) - Math.round(b.rms),
          ...Object.fromEntries(BANDS.map((band, k) => [`${band.name}_pct`, pct(a.shares[k]!) - pct(b.shares[k]!)]))
        }
      });
    }
  };
}
