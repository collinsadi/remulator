// A night as tables a spreadsheet opens: the stage of every epoch, what a scorer would write beside
// the traces, and every event the engine made but the beats of the heart and the breaths. The text
// is the same on every machine: numbers are written as the language writes them, never by locale.

import { clockHours } from '../core/time.ts';
import { EVENT_KINDS, type EngineNight } from '../night.ts';
import { APNEA, CAUSE, HEARD, POSITIONS } from '../score/drivers.ts';
import { EYE } from '../score/eyes.ts';
import { EPOCH, REASONS, STAGE_NAMES } from '../score/labels.ts';
import type { EventKind } from '../types.ts';
import { annotationsOf } from './recording.ts';

/** A field of a CSV file: quoted where it holds a comma, a quote or a line break. */
function field(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows as a CSV file, a line each, the last one ended too. */
export const csv = (rows: readonly (readonly (string | number)[])[]): string =>
  `${rows.map((row) => row.map(field).join(',')).join('\n')}\n`;

/** A time of day from seconds after lights out, for a night that began at a time of day: "23:41:30". */
export function clockAt(bedtime: string, seconds: number): string {
  const whole = Math.round(clockHours(bedtime) * 3600 + seconds) % 86400;
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${two(Math.floor(whole / 3600))}:${two(Math.floor((whole % 3600) / 60))}:${two(whole % 60)}`;
}

/** To the thousandth: a millisecond, or finer than any number an event carries needs. Never a NaN: a value with none is left empty. */
const thousandths = (value: number): number | string => (Number.isFinite(value) ? Math.round(value * 1000) / 1000 : '');

/** The stage of every epoch of a night, with its start, its time of day and the rule that decided it. */
export function stagesCsv(night: EngineNight): string {
  const { stages, reasons } = night.score.labels;
  const bedtime = night.config.night.bedtime;
  return csv([
    ['epoch', 'start_s', 'clock', 'stage', 'rule'],
    ...Array.from(stages, (code, epoch) => [
      epoch + 1,
      epoch * EPOCH,
      clockAt(bedtime, epoch * EPOCH),
      STAGE_NAMES[code]!,
      REASONS[reasons[epoch]!]!
    ])
  ]);
}

/** What a scorer would write beside the traces of a night, as its recording would carry it: stages, arousals, positions, lights. */
export function annotationsCsv(night: EngineNight): string {
  return csv([
    ['onset_s', 'duration_s', 'text'],
    ...annotationsOf(night).map((note) => [Math.round(note.onset * 1000) / 1000, note.duration ?? '', note.text])
  ]);
}

/** Left out of the events table: a beat or a breath each, tens of thousands in a night, and each is in the signals. */
const RHYTHMS: ReadonlySet<EventKind> = new Set<EventKind>(['heartbeat', 'breath']);
const LISTED: EventKind[] = EVENT_KINDS.filter((kind) => !RHYTHMS.has(kind));
const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The words for a table of codes, each at its own number: `remEnd` is written `rem-end`. */
function wordsOf(codes: Readonly<Record<string, number>>): readonly string[] {
  const words: string[] = [];
  for (const [name, code] of Object.entries(codes)) words[code] = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  return words;
}

/** The numbers of an event that stand for something, with the word for each, as the engine names them. */
const WORDS: Partial<Record<EventKind, Readonly<Record<string, readonly string[]>>>> = {
  'eye-movement': { kind: wordsOf(EYE) },
  blink: { kind: wordsOf(EYE) },
  arousal: { cause: wordsOf(CAUSE) },
  'position-change': { from: POSITIONS, to: POSITIONS },
  movement: { from: POSITIONS, to: POSITIONS },
  cue: { outcome: wordsOf(HEARD) },
  apnea: { kind: wordsOf(APNEA) },
  hypopnea: { kind: wordsOf(APNEA) },
  'partial-arousal': { kind: ['sleepwalking', 'sleep-terror'] }
};

/** One of an event's numbers as it is written: its word, where it stands for something, or the number. */
function written(kind: EventKind, name: string, value: number): string | number {
  const word = WORDS[kind]?.[name]?.[value];
  return word ?? thousandths(value);
}

/**
 * Every event of a night in time order, but the beats of the heart and the breaths: its number,
 * its kind, its start and length in seconds, its time of day, and its numbers as `name=value`,
 * by name, with a word where a number stands for something: an eye movement's kind, an arousal's
 * cause, a position. An arousal's `scored` is 1 where it is long enough, and far enough from the
 * last, to be scored.
 */
export function eventsCsv(night: EngineNight): string {
  const bedtime = night.config.night.bedtime;
  const events = night.events({ from: 0, to: night.duration }, LISTED);
  return csv([
    ['id', 'kind', 'start_s', 'duration_s', 'clock', 'values'],
    ...events.map((event) => [
      event.id,
      event.kind,
      thousandths(event.start),
      thousandths(event.duration),
      clockAt(bedtime, event.start),
      Object.keys(event.values)
        .sort(byName)
        .map((name) => `${name}=${written(event.kind, name, event.values[name]!)}`)
        .join(' ')
    ])
  ]);
}
