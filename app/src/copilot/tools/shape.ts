// What every tool shares: the shape of an input a provider holds a model to, the form of an
// answer and of a refusal, and the checks of a moment of the night.
//
// A shape has every field required and every object closed, and carries no numeric limit, as a
// provider's strict mode asks. The limits are checked here instead, where a refusal names the field
// and what it may be, so the model can put its input right.

import { EVENT_KINDS, PEOPLE, stageNames, type EventKind } from '@remulator/engine';
import type { ToolOutcome } from '../loop.ts';

export const EPOCH = PEOPLE.epoch;
export const STAGES = stageNames(PEOPLE.stages);

/** Events a tool may name. Breaths and heartbeats are left out: there are thousands, and they mark no moment. */
export const SEARCHABLE: readonly EventKind[] = EVENT_KINDS.filter((kind) => kind !== 'breath' && kind !== 'heartbeat');

/** An object with every one of its fields required, and no other. */
export function closed(properties: Record<string, unknown>): Record<string, unknown> {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

export const result = (value: unknown): ToolOutcome => ({ kind: 'result', content: JSON.stringify(value) });
export const refuse = (reason: string): ToolOutcome => ({ kind: 'invalid', reason });
export const NO_NIGHT: ToolOutcome = refuse(
  'No night is on show: it is still being made, or the visitor is in the fitting room. Ask again once one is on show.'
);

export function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

/** A number of seconds into the night, from 0 to its end; or why it is not one. */
export function second(input: Record<string, unknown>, field: string, duration: number): number | string {
  const value = input[field];
  if (typeof value !== 'number' || !Number.isFinite(value)) return `${field} must be a number of seconds.`;
  if (value < 0 || value > duration) return `${field} must be from 0 to ${duration} seconds: the night is ${duration} seconds long.`;
  return value;
}

/** A stretch of the night, from_s to to_s, no longer than `most` seconds; or why it is not one. */
export function stretch(input: unknown, duration: number, most: number): { from: number; to: number } | string {
  if (!isRecord(input)) return 'The input must be an object with the fields the tool lists.';
  const from = second(input, 'from_s', duration);
  if (typeof from === 'string') return from;
  const to = second(input, 'to_s', duration);
  if (typeof to === 'string') return to;
  if (to <= from) return 'to_s must be more than from_s.';
  if (to - from > most) return `The stretch may be at most ${most} seconds long.`;
  return { from, to };
}

/** Seconds to one decimal place, as a number. */
export const tenths = (seconds: number): number => Math.round(seconds * 10) / 10;
