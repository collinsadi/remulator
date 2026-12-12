// What each setting the visitor can change may be: the range of each number, and the choices of
// each choice. The sheets' controls and the Copilot's proposals read this one table, so a limit is
// written once.

import type { BodyPosition, SleeperProfile } from '@remulator/engine';

export interface Range {
  from: number;
  to: number;
  step: number;
}

export const RANGES = {
  age: { from: 18, to: 85, step: 1 },
  headCm: { from: 52, to: 62, step: 0.5 },
  bodyClockH: { from: -2, to: 2, step: 0.25 },
  sleepOwedH: { from: 0, to: 36, step: 1 },
  noiseDb: { from: 30, to: 70, step: 5 },
  lightLux: { from: 0, to: 40, step: 5 },
  warmthC: { from: 12, to: 34, step: 1 },
  nightNumber: { from: 0, to: 4294967295, step: 1 },
  /** Of what is taken on the night; of what is taken every day, half as much at most. */
  dose: { from: 0, to: 4, step: 1 },
  dailyDose: { from: 0, to: 2, step: 1 }
} as const satisfies Record<string, Range>;

export const SEXES = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' }
] as const;

export const HAIR: readonly { value: SleeperProfile['hair']['style']; label: string }[] = [
  { value: 'shaved', label: 'Shaved' },
  { value: 'short-crop', label: 'Cropped' },
  { value: 'loose', label: 'Loose' },
  { value: 'braids', label: 'Braids' },
  { value: 'cornrows', label: 'Cornrows' },
  { value: 'locs', label: 'Locs' }
];

/** How the sleeper lies down. */
export const POSITIONS: readonly { value: Exclude<BodyPosition, 'upright'>; label: string }[] = [
  { value: 'back', label: 'Back' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'front', label: 'Front' }
];

/** How often the sleeper is woken and asked, in minutes. */
export const SCHEDULES = [
  { value: 'never', label: 'Never' },
  { value: '20', label: 'Every 20 min' },
  { value: '40', label: 'Every 40 min' }
] as const;

/** Where a click is aimed, as the choice names it. */
export const LOOPS = [
  { value: 'none', label: 'None' },
  { value: 'up', label: 'In phase' },
  { value: 'down', label: 'Out of phase' }
] as const;

/** The steps the Band sheet moves each part of a fit by. How far each may go is FIT_LIMITS. */
export const FIT_STEPS = { heightMm: 1, tiltDeg: 1, turnDeg: 1, tension: 0.05 } as const;

/** A value within a range, on one of its steps. */
export function onStep(value: number, range: Range): boolean {
  if (!(value >= range.from && value <= range.to)) return false;
  const steps = (value - range.from) / range.step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}
