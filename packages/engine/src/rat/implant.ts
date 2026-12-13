// The implant a rat is recorded through, as its file describes it (`implants/`): screws through the
// skull to the dura, each read against another screw, and wires in the muscles of the neck, brought
// to an amplifier that filters and samples them. A tethered implant's cable is tugged at times while
// the rat is up and about (`tether.ts`).
//
// Every block is filtered from rest over a lead-in of the four blocks before it, as the person's
// lens does over two, so that any block can be made on its own and agrees with playing through.
// Sixteen seconds are long enough for the slowest of the filters, at 0.1 Hz, to forget where it
// started. The amplifier's own noise is not added: what a slack neck reads in REM, the quietest of
// the signals, is the neck's own figure, and stands for all that the wires pick up then.

import type { DeviceFact } from '../lens/device-file.ts';
import { filter, highPass, lowPass, type Section } from '../lens/filters.ts';
import { ratImplantFromFile } from './implant-file.ts';
import telemetered from './implants/telemetered.json' with { type: 'json' };
import tethered from './implants/tethered.json' with { type: 'json' };
import type { RatBlock, RatSignals } from './signals.ts';
import { addTugs, ratTugs, type RatTugs } from './tether.ts';
import { RAT_BLOCK } from './signals.ts';

export interface RatChannel {
  /** Its name in a file: 16 characters at most. */
  label: string;
  /** What it records: the cortex under a screw, or the neck. */
  source: keyof RatBlock;
  /** For a screw read against another screw rather than the reference: the cortex under that one, taken away. */
  minus?: 'frontal' | 'parietal';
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
  /** What it is, in a line. */
  about: string;
  /** How it reaches the amplifier: by a cable, or by radio. */
  link: 'tether' | 'radio';
  /** Samples a second. */
  rate: number;
  channels: readonly RatChannel[];
  /** Where each of its figures was found. */
  facts: readonly DeviceFact[];
}

/** The implants the engine knows, by id: each a file of data in `implants/`. */
export const RAT_IMPLANTS: Readonly<Record<string, RatImplant>> = Object.fromEntries(
  [tethered, telemetered].map((file) => {
    const implant = ratImplantFromFile(file);
    return [implant.id, implant] as const;
  })
);

/** An implant the engine knows, by its id. */
export function ratImplantById(id: string): RatImplant {
  const implant = RAT_IMPLANTS[id];
  if (!implant) throw new RangeError(`No implant "${id}". The implants are ${Object.keys(RAT_IMPLANTS).join(' and ')}.`);
  return implant;
}

/** The tethered implant: frontal and parietal EEG and the neck's EMG. */
export function tetheredImplant(): RatImplant {
  return ratImplantById('rat-tethered');
}

export interface RatRecording {
  readonly implant: RatImplant;
  readonly signals: RatSignals;
  /** The tether's tugs, which the screws' signals hold: none for an implant that is not tethered. */
  readonly tugs: RatTugs;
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
  const tugs = ratTugs(signals, implant.link === 'tether');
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
      for (let b = first; b <= index; b += 1) {
        const at = (b - first) * RAT_BLOCK;
        run.set(sourceOf(b)[channel.source], at);
        // A screw read against another screw: the cortex under that one is taken away.
        if (channel.minus !== undefined) {
          const minus = sourceOf(b)[channel.minus];
          for (let n = 0; n < RAT_BLOCK; n += 1) run[at + n] = run[at + n]! - minus[n]!;
        }
      }
      filter(chains[c]!, run);
      const out = run.slice(span - RAT_BLOCK);
      if (channel.kind === 'eeg') addTugs(out, index, tugs, channel.source, channel.minus);
      return out;
    });
  }

  return { implant, signals, tugs, blocks: signals.blocks, block };
}
