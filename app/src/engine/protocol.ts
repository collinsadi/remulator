// What the page and the engine's Worker say to each other. The page asks; the Worker answers each
// question once, under the number the question came with.

import type { Lens, NightConfig, Score, SignalBlock, TimeRange, UserEvent } from '@remulator/engine';

export type Request =
  /** Make a night. The answer carries its score, for the page to keep. */
  | { id: number; kind: 'open'; config: NightConfig }
  /** The same night with one more event. The answer carries the new score. */
  | { id: number; kind: 'branch'; event: UserEvent }
  /** What a device records over a stretch of the night that is open. */
  | { id: number; kind: 'signals'; lens: Lens; range: TimeRange }
  /** The engine's fingerprint: eight characters that are the same wherever it makes the same nights. */
  | { id: number; kind: 'fingerprint' };

export type Reply =
  | { id: number; kind: 'night'; score: Score; milliseconds: number }
  | { id: number; kind: 'signals'; block: SignalBlock }
  | { id: number; kind: 'fingerprint'; fingerprint: string }
  /** The question could not be answered. `message` is for a person to read. */
  | { id: number; kind: 'failed'; message: string };

/** The buffers of a block of signals, to hand over with it instead of copying them. */
export function buffersOf(block: SignalBlock): ArrayBuffer[] {
  const buffers: ArrayBuffer[] = [];
  for (const stream of block.streams) for (const data of stream.data) buffers.push(data.buffer as ArrayBuffer);
  return buffers;
}
