// The rat engine's side of the conversation: it holds the day that is open and answers questions about it. It knows
// nothing of Workers, so a test can talk to it directly.

import {
  createRatSignals,
  RAT_BLOCK,
  RAT_FS,
  ratBodySource,
  ratDay,
  ratEvidence,
  ratFile,
  ratImplantById,
  ratMarks,
  ratScoredCsv,
  ratStages,
  ratStagesCsv,
  ratTruthCsv,
  recordRat,
  scoreRat,
  type RatDay,
  type RatRecording,
  type RatScore
} from '@remulator/engine/rat';
import type { SignalBlock, TimeRange } from '@remulator/engine';
import { buffersOf } from './protocol.ts';
import type { RatDaySetup, RatDayView, RatReply, RatRequest } from './rat-protocol.ts';

export interface RatHost {
  handle(request: RatRequest): void;
}

/** Records gathered into one piece of a file before the next is begun: ten minutes of a day. */
const PIECE = 600;
/** How often a file says how far it has come: a hundred times in all. */
const TELLS = 100;
/** Seconds in a block of the rat's signals. */
const BLOCK_SECONDS = RAT_BLOCK / RAT_FS;
/** The longest stretch asked for at once, in seconds: an hour. */
const LONGEST = 3600;

interface OpenDay {
  setup: RatDaySetup;
  day: RatDay;
  recording: RatRecording;
  score: RatScore;
}

/** A time of day, as "07:00", in minutes after midnight; or null if it is not one. */
export function minutesOf(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * A day made from its setup, with what the page keeps of it. A setup that makes no day is said in words a person can
 * read. A day is 24 hours; a test may make a shorter one.
 */
export function makeRatDay(setup: RatDaySetup, hours = 24): { open: OpenDay; view: RatDayView } {
  if (!Number.isInteger(setup.seed) || setup.seed < 0 || setup.seed > 0xffffffff)
    throw new RangeError('A day’s number is a whole number from 0 to 4294967295.');
  if (minutesOf(setup.lightsOn) === null) throw new RangeError('The lights come on at a time of day, written as 07:00.');
  const implant = ratImplantById(setup.implant);
  const day = ratDay(setup.seed, { hours });
  const signals = createRatSignals(day);
  const recording = recordRat(signals, implant);
  const stages = ratStages(day);
  const score = scoreRat(ratEvidence(signals));
  const view: RatDayView = {
    seconds: day.seconds,
    epochSeconds: stages.epochSeconds,
    stages: stages.stages,
    // The page is sent copies: the day keeps its own, for its tables.
    scored: score.stages.slice(),
    reasons: score.reasons.slice(),
    light: stages.light,
    longWake: stages.longWake,
    implant: {
      id: implant.id,
      name: implant.name,
      link: implant.link,
      rate: implant.rate,
      channels: implant.channels.map(({ label, kind, range }) => ({ label, kind, range }))
    },
    fileBytes: ratFile(recording, { lightsOn: minutesOf(setup.lightsOn)! }).bytes,
    body: ratBodySource(signals.events)
  };
  return { open: { setup, day, recording, score }, view };
}

/** What the implant records over a stretch of the day, as one stream with a row for each channel. */
export function ratSignals({ recording, day }: OpenDay, range: TimeRange): SignalBlock {
  const from = Math.max(0, Math.min(range.from, day.seconds));
  const to = Math.max(from, Math.min(range.to, day.seconds, from + LONGEST));
  const rate = recording.implant.rate;
  const first = Math.floor(from / BLOCK_SECONDS);
  const last = Math.min(recording.blocks, Math.ceil(to / BLOCK_SECONDS)) - 1;
  const skip = Math.round((from - first * BLOCK_SECONDS) * rate);
  const count = Math.round((to - from) * rate);
  const data = recording.implant.channels.map(() => new Float32Array(count));
  for (let index = first; index <= last; index += 1) {
    const block = recording.block(index);
    const at = (index - first) * RAT_BLOCK - skip;
    for (let c = 0; c < data.length; c += 1) {
      const source = block[c]!;
      // The part of the block that falls in the stretch.
      const begin = Math.max(0, -at);
      const end = Math.min(RAT_BLOCK, count - at);
      if (end > begin) data[c]!.set(source.subarray(begin, end), at + begin);
    }
  }
  return {
    t0: from,
    streams: [
      { name: recording.implant.name, channels: recording.implant.channels.map((channel) => channel.label), rate, unit: 'µV', data }
    ]
  };
}

/** `post` sends an answer back, handing over the buffers listed with it. `hours` is the length of a day: 24, but in a test. */
export function createRatHost(
  post: (reply: RatReply, transfer: ArrayBuffer[]) => void,
  now: () => number = () => performance.now(),
  hours = 24
): RatHost {
  let open: OpenDay | null = null;

  function record({ recording, setup }: OpenDay, id: number): void {
    const file = ratFile(recording, { lightsOn: minutesOf(setup.lightsOn)! });
    const pieces: Blob[] = [new Blob([file.header as Uint8Array<ArrayBuffer>])];
    let parts: Uint8Array<ArrayBuffer>[] = [];
    const every = Math.max(1, Math.ceil(file.records / TELLS));
    for (let index = 0; index < file.records; index += 1) {
      parts.push(file.record(index) as Uint8Array<ArrayBuffer>);
      if (parts.length === PIECE) {
        pieces.push(new Blob(parts));
        parts = [];
      }
      const done = index + 1;
      if (done % every === 0 && done < file.records) post({ id, kind: 'progress', done, of: file.records }, []);
    }
    pieces.push(new Blob(parts));
    post({ id, kind: 'recorded', file: new Blob(pieces, { type: 'application/octet-stream' }), records: file.records }, []);
  }

  function answer(request: RatRequest): void {
    if (request.kind === 'open') {
      const began = now();
      const made = makeRatDay(request.setup, hours);
      open = made.open;
      post({ id: request.id, kind: 'day', day: made.view, milliseconds: now() - began }, []);
      return;
    }
    if (!open) throw new Error('No day is open.');
    if (request.kind === 'record') {
      record(open, request.id);
      return;
    }
    if (request.kind === 'tables') {
      const { day, score, setup } = open;
      post(
        { id: request.id, kind: 'tables', stages: ratStagesCsv(day, setup.lightsOn), truth: ratTruthCsv(day), scored: ratScoredCsv(score) },
        []
      );
      return;
    }
    const block = ratSignals(open, request.range);
    const marks = ratMarks(open.recording, block.t0, block.t0 + (block.streams[0]?.data[0]?.length ?? 0) / open.recording.implant.rate);
    post({ id: request.id, kind: 'signals', block, marks }, buffersOf(block));
  }

  return {
    handle(request) {
      try {
        answer(request);
      } catch (error) {
        post({ id: request.id, kind: 'failed', message: error instanceof Error ? error.message : String(error) }, []);
      }
    }
  };
}
