// The implant a rat is recorded through: two stainless-steel screws through the skull to the dura,
// over the frontal and the parietal cortex, each read against a third over the cerebellum; two
// wires in the muscles of the neck; and a cable to a turning joint above the cage, which brings
// them to an amplifier that filters and samples them.
//
// Every block is filtered from rest over a lead-in of the four blocks before it, as the person's
// lens does over two, so that any block can be made on its own and agrees with playing through.
// Sixteen seconds are long enough for the slowest of the filters, at 0.1 Hz, to forget where it
// started. The amplifier's own noise is not added: what a slack neck reads in REM, the quietest of
// the signals, is the neck's own figure, and stands for all that the wires pick up then.

import { filter, highPass, lowPass, type Section } from '../lens/filters.ts';
import { implant as ip } from '../params/rat.ts';
import type { RatBlock, RatSignals } from './signals.ts';
import { RAT_BLOCK, RAT_FS } from './signals.ts';

export interface RatChannel {
  /** Its name in a file: 16 characters at most. */
  label: string;
  /** What it records: the cortex under a screw, or the neck. */
  source: keyof RatBlock;
  kind: 'eeg' | 'emg';
  /** The sensor, for a file. */
  transducer: string;
  highPassHz: number;
  lowPassHz: number;
  /** The range a file keeps, in microvolts either way from zero. */
  range: number;
}

export interface RatImplant {
  id: string;
  name: string;
  /** Samples a second. */
  rate: number;
  channels: readonly RatChannel[];
}

/** The tethered implant: frontal and parietal EEG and the neck's EMG. */
export function tetheredImplant(): RatImplant {
  // Where each screw is, in millimetres from bregma: ahead (+) or behind (-), and to the side.
  const screw = (ahead: number, side: number): string =>
    `Steel skull screw at AP ${ahead > 0 ? '+' : ''}${ahead} ML ${side} mm; reference over the cerebellum`;
  return {
    id: 'rat-tethered',
    name: 'A tethered implant',
    rate: RAT_FS,
    channels: [
      {
        label: 'EEG Frontal',
        source: 'frontal',
        kind: 'eeg',
        transducer: screw(ip.frontalAhead, ip.frontalSide),
        highPassHz: ip.eegHighPass,
        lowPassHz: ip.eegLowPass,
        range: 1000
      },
      {
        label: 'EEG Parietal',
        source: 'parietal',
        kind: 'eeg',
        transducer: screw(-ip.parietalBehind, ip.parietalSide),
        highPassHz: ip.eegHighPass,
        lowPassHz: ip.eegLowPass,
        range: 1000
      },
      {
        label: 'EMG Neck',
        source: 'neck',
        kind: 'emg',
        transducer: 'Two stainless steel wires in the neck muscles',
        highPassHz: ip.emgHighPass,
        lowPassHz: ip.emgLowPass,
        range: 500
      }
    ]
  };
}

export interface RatRecording {
  readonly implant: RatImplant;
  readonly signals: RatSignals;
  /** How many blocks the recording holds: four seconds each. */
  readonly blocks: number;
  /** Each channel over block `index`, in microvolts, as the implant's amplifier gives it. */
  block(index: number): Float32Array[];
}

/** Blocks of lead-in before a block is filtered. */
const LEAD = 4;

/** A rat's signals as an implant records them. */
export function recordRat(signals: RatSignals, implant: RatImplant = tetheredImplant()): RatRecording {
  const chains: Section[][] = implant.channels.map((channel) => [
    ...highPass(channel.highPassHz, implant.rate, channel.highPassHz < 1 ? 1 : 2),
    ...lowPass(channel.lowPassHz, implant.rate, 2)
  ]);
  const made = new Map<number, RatBlock>();
  const sourceOf = (index: number): RatBlock => {
    let block = made.get(index);
    if (!block) {
      block = signals.block(index);
      made.set(index, block);
      if (made.size > LEAD + 2) made.delete(made.keys().next().value!);
    }
    return block;
  };

  function block(index: number): Float32Array[] {
    if (!Number.isInteger(index) || index < 0 || index >= signals.blocks)
      throw new RangeError(`No block ${index} in a day of ${signals.blocks}.`);
    const first = Math.max(0, index - LEAD);
    const span = (index - first + 1) * RAT_BLOCK;
    return implant.channels.map((channel, c) => {
      const run = new Float32Array(span);
      for (let b = first; b <= index; b += 1) run.set(sourceOf(b)[channel.source], (b - first) * RAT_BLOCK);
      filter(chains[c]!, run);
      return run.slice(span - RAT_BLOCK);
    });
  }

  return { implant, signals, blocks: signals.blocks, block };
}
