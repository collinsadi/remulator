// What the page and the rat's Worker say to each other. The rat has an engine and a Worker of its own, so a page that
// makes no rat loads none of it. As with a person's night, the page asks, and the Worker answers each question once,
// under the number the question came with; a file, which takes a while, says how far it has come before it answers.

import type { SignalBlock, TimeRange } from '@remulator/engine';
import type { RatBodySource, RatMark } from '@remulator/engine/rat';

export type { RatMark };

/** What makes a rat's day: its number, the implant it is recorded through, and when the lights come on. */
export interface RatDaySetup {
  /** The day's number. The same number makes the same day. */
  seed: number;
  /** The implant, by its id. */
  implant: string;
  /** The time of day the lights come on, as "07:00". It names the hours and dates the file; the day is the same. */
  lightsOn: string;
}

/** One of the implant's channels, as a page of traces shows it. */
export interface RatTraceChannel {
  label: string;
  kind: 'eeg' | 'emg';
  /** The range the file keeps, in microvolts either way from zero. */
  range: number;
}

/** What the page keeps of a day: what to draw along the day and what the implant records. Its signals are asked for a page at a time. */
export interface RatDayView {
  /** Seconds from lights-on: a day. */
  seconds: number;
  /** Seconds in an epoch of scoring. */
  epochSeconds: number;
  /** The stage of each epoch as the day was made: 0 wake, 1 NREM, 2 REM. */
  stages: Uint8Array;
  /** The stage a laboratory's rules give each epoch from the signals, and the rule that gave it (a place in RAT_REASONS). */
  scored: Uint8Array;
  reasons: Uint8Array;
  /** 1 for an epoch that begins in the light. */
  light: Uint8Array;
  /** 1 for an epoch most of which is in a long wake: one of over five minutes. */
  longWake: Uint8Array;
  /** The implant: its name, how it reaches the amplifier, its samples a second and its channels in order. */
  implant: { id: string; name: string; link: 'tether' | 'radio'; rate: number; channels: readonly RatTraceChannel[] };
  /** How large the day's recording is as a file, in bytes: known before a byte of it is made. */
  fileBytes: number;
  /** What the page keeps to draw the rat's body at any moment: its breaths, counted, and the twitches of its neck. */
  body: RatBodySource;
}

/** The day's tables, as CSV: the stages as a laboratory writes them, what the simulator knows of each second, and the rules' stages. */
export interface RatTables {
  stages: string;
  truth: string;
  scored: string;
}

export type RatRequest =
  /** Make a day, and score it by the rules. The answer carries what the page keeps of it. */
  | { id: number; kind: 'open'; setup: RatDaySetup }
  /** What the implant records over a stretch of the day that is open, and what a reader would mark on it. */
  | { id: number; kind: 'signals'; range: TimeRange }
  /** The day that is open, as an EDF+ file. Asked of an engine kept for it alone: it is busy until the file is made. */
  | { id: number; kind: 'record' }
  /** The tables of the day that is open. */
  | { id: number; kind: 'tables' };

export type RatReply =
  | { id: number; kind: 'day'; day: RatDayView; milliseconds: number }
  | { id: number; kind: 'signals'; block: SignalBlock; marks: RatMark[] }
  /** How far a file has come: not an answer, for the question is still being answered. */
  | { id: number; kind: 'progress'; done: number; of: number }
  | { id: number; kind: 'recorded'; file: Blob; records: number }
  | ({ id: number; kind: 'tables' } & RatTables)
  /** The question could not be answered. `message` is for a person to read. */
  | { id: number; kind: 'failed'; message: string };
