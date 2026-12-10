// What the Dreams sheet says, worked out apart from how it is drawn: what the sleeper is living
// through now, which of a band's channels lie where a dream leaves its mark, and what a simple
// rule on those channels makes of a stretch of the recording.

import type { Answer, Device, DreamState, SignalBlock } from '@remulator/engine';

/** What the sleeper is living through now, in a sentence. */
export function nowWords(state: DreamState | null): string {
  if (!state || state.experience === null) return 'Awake: there is no dream now.';
  if (state.experience === 'recalled') {
    return state.lucid ? 'Dreaming, lucidly: they know it is a dream.' : 'Dreaming: a dream they could tell if woken now.';
  }
  if (state.experience === 'unrecalled') return 'Dreaming: a dream they could not tell if woken now.';
  return 'Asleep, and not dreaming.';
}

/** Sites at the back of the head, where a dream leaves its mark: occipital, parieto-occipital and parietal. */
const BACK = /^(O|PO|P)(\d+|z)$/;
/** Sites at the front of the head. */
const FRONT = /^(Fp|AF|F)(\d+|z)$/;

/** The channels of a device a simple rule reads: those that reach the back of the head, and those at the front alone. */
export interface Reading {
  back: string[];
  front: string[];
}

/** Which of a device's channels lie where a dream leaves its mark. A device with none at the back cannot tell. */
export function readingOf(device: Device): Reading {
  const back: string[] = [];
  const front: string[] = [];
  for (const channel of device.channels) {
    if (channel.kind !== 'head' || !channel.plus) continue;
    const sites = [channel.plus, channel.minus].filter((site): site is NonNullable<typeof site> => site !== undefined);
    if (sites.some((site) => BACK.test(site))) back.push(channel.label);
    else if (FRONT.test(channel.plus)) front.push(channel.label);
  }
  return { back, front };
}

/** The power from 1 to 4 Hz of a stretch of samples, by a plain transform of its bins. */
export function slowPower(samples: Float32Array, rate: number): number {
  const n = samples.length;
  if (n < rate * 4) return Number.NaN;
  let mean = 0;
  for (let i = 0; i < n; i += 1) mean += samples[i]!;
  mean /= n;
  const seconds = n / rate;
  let total = 0;
  for (let bin = Math.ceil(1 * seconds); bin <= Math.floor(4 * seconds); bin += 1) {
    let [re, im] = [0, 0];
    const step = (2 * Math.PI * bin) / n;
    for (let i = 0; i < n; i += 1) {
      const value = samples[i]! - mean;
      re += value * Math.cos(step * i);
      im -= value * Math.sin(step * i);
    }
    total += re * re + im * im;
  }
  return total / (n * n);
}

/**
 * The rule: slow power at the back of the head over that at the front, in a stretch a device recorded.
 * Lower while something is being lived. NaN where the device has nothing to read it with.
 */
export function ratioOf(block: SignalBlock, reading: Reading): number {
  const power = (labels: readonly string[]): number => {
    const found: number[] = [];
    for (const stream of block.streams) {
      stream.channels.forEach((label, i) => {
        if (labels.includes(label)) found.push(slowPower(stream.data[i]!, stream.rate));
      });
    }
    return found.length ? found.reduce((sum, value) => sum + value, 0) / found.length : Number.NaN;
  };
  return power(reading.back) / power(reading.front);
}

/** What a simple rule makes of a stretch, against the same rule over this night's sleep: in a sentence. */
export function ruleWords(ratio: number, usual: number): string {
  if (!Number.isFinite(ratio) || !Number.isFinite(usual)) return 'Reading the band…';
  const against = ratio / usual;
  if (against < 0.8) return 'Slow waves at the back of the head are low against the front, as when a dream is under way.';
  if (against > 1.25) return 'Slow waves at the back of the head are high against the front, as when there is no dream.';
  return 'Slow waves at the back of the head are as usual for this night: the rule cannot tell.';
}

/** What came of a question, in a few words. */
export function answerWords(answer: Answer): string {
  switch (answer.outcome) {
    case 'correct':
      return `answered ${answer.given}, rightly`;
    case 'incorrect':
      return `answered ${answer.given}, wrongly`;
    case 'unclear':
      return 'moved the eyes, but the answer cannot be read';
    default:
      return 'no answer';
  }
}
