// What the page and the engine's Worker say to each other. The page asks; the Worker answers each
// question once, under the number the question came with. A recording, which takes a while, also
// says how far it has come, under the same number, before it answers.

import type { Lens, NightConfig, RecordingOptions, Score, SignalBlock, TimeRange, UserEvent } from '@remulator/engine';

/** The two kinds of recording file: EDF+, of 16 bits a sample, and BDF+, of 24. */
export type FileFormat = NonNullable<RecordingOptions['format']>;

/** What a file holds: its form, and whether the device's other sensors are written after its channels. */
export interface FileChoice {
  format: FileFormat;
  sensors?: boolean;
}

/** A night's tables, as CSV: the stage of every epoch, what its recording notes beside the traces, and every event. */
export interface Tables {
  hypnogram: string;
  annotations: string;
  events: string;
}

export type Request =
  /** Make a night. The answer carries its score, for the page to keep. */
  | { id: number; kind: 'open'; config: NightConfig }
  /** The same night with one more event. The answer carries the new score. */
  | { id: number; kind: 'branch'; event: UserEvent }
  /** What a device records over a stretch of the night that is open; with `sensors`, what its other sensors read too, as a stream sends them. */
  | { id: number; kind: 'signals'; lens: Lens; range: TimeRange; sensors?: boolean }
  /** The engine's fingerprint: eight characters that are the same wherever it makes the same nights. */
  | { id: number; kind: 'fingerprint' }
  /** What a device records over the whole night that is open, as a file. Asked of an engine kept for it alone: it is busy until the file is made. */
  | { id: number; kind: 'record'; lens: Lens; format: FileFormat; sensors?: boolean }
  /** The tables of the night that is open. */
  | { id: number; kind: 'tables' };

export type Reply =
  | { id: number; kind: 'night'; score: Score; milliseconds: number }
  | { id: number; kind: 'signals'; block: SignalBlock }
  | { id: number; kind: 'fingerprint'; fingerprint: string }
  /** How far a recording has come: not an answer, for the question is still being answered. */
  | { id: number; kind: 'progress'; done: number; of: number }
  | { id: number; kind: 'recorded'; file: Blob; records: number }
  | ({ id: number; kind: 'tables' } & Tables)
  /** The question could not be answered. `message` is for a person to read. */
  | { id: number; kind: 'failed'; message: string };

/** The buffers of a block of signals, to hand over with it instead of copying them. */
export function buffersOf(block: SignalBlock): ArrayBuffer[] {
  const buffers: ArrayBuffer[] = [];
  for (const stream of block.streams) for (const data of stream.data) buffers.push(data.buffer as ArrayBuffer);
  return buffers;
}
