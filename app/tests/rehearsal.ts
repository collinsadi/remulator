// A rehearsal for the stage: what a sleeper's body does over forty seconds in which a breath
// stops, is fought for and comes back with a gasp; the face twitches and the eyes dart under
// their lids; a leg is drawn up; the sleeper turns onto a side; the head tilts, the jaw clenches
// and the mouth falls open. It is written out by rule, moment by moment, in the engine's own
// record of a body: the stage is tried with it, and a clip of it is what the stage is judged by.
// The engine's nights have few of these things yet. When they have them, a night takes its place.
import type { BodyState } from '@remulator/engine';

/** How long the rehearsal lasts, in seconds. */
export const REHEARSAL_SECONDS = 40;

/** When each thing happens: from when to when, in seconds. */
export const ACTS = {
  quiet: [0, 8],
  pause: [8, 12],
  struggle: [12, 18],
  gasp: [18, 20],
  recovery: [20, 26],
  twitch: [26, 28],
  leg: [28, 31],
  turn: [31, 34],
  side: [34, 40]
} as const;

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** Up from nothing and down to nothing again, between two moments. */
const rise = (t: number, from: number, to: number): number =>
  smooth((2 * (t - from)) / (to - from)) * (1 - smooth((2 * (t - (from + to) / 2)) / (to - from)));
/** From nothing to all, between two moments, and all from then on. */
const ramp = (t: number, from: number, to: number): number => smooth((t - from) / (to - from));
const within = (t: number, [from, to]: readonly [number, number]): boolean => t >= from && t < to;
/** Where in a breath a moment is, for breaths so long that began at `from`. */
const phase = (t: number, from: number, period: number): number => ((((t - from) / period) % 1) + 1) % 1;

/** What the body is doing at a moment of the rehearsal, in seconds from its start. */
export function rehearsalAt(time: number): BodyState {
  const t = Math.min(REHEARSAL_SECONDS, Math.max(0, time));
  let chest = { phase: phase(t, 0, 4), depth: 0.35 };
  let abdomen = { ...chest };
  if (within(t, ACTS.pause)) {
    // The breath stops: neither the chest nor the abdomen moves.
    chest = { phase: 0, depth: 0 };
    abdomen = { phase: 0, depth: 0 };
  } else if (within(t, ACTS.struggle)) {
    // A breath is fought for against a closed airway: the chest and the abdomen pull against each
    // other, harder each time, from nothing and, when the effort fails, to nothing again.
    const [from, to] = ACTS.struggle;
    const depth = (0.3 + 0.4 * ramp(t, from, to - 1)) * ramp(t, from, from + 0.6) * (1 - ramp(t, to - 0.6, to));
    chest = { phase: phase(t, from, 2), depth };
    abdomen = { phase: phase(t, from + 1, 2), depth };
  } else if (within(t, ACTS.gasp)) {
    // The airway opens: one breath as deep as breaths go.
    chest = { phase: phase(t, ACTS.gasp[0], 2), depth: 1 };
    abdomen = { ...chest };
  } else if (within(t, ACTS.recovery)) {
    // Deep, quick breaths that settle.
    chest = { phase: phase(t, ACTS.recovery[0], 3), depth: 0.7 - 0.35 * ramp(t, ...ACTS.recovery) };
    abdomen = { ...chest };
  } else if (t >= ACTS.recovery[1]) {
    chest = { phase: phase(t, ACTS.recovery[1], 4), depth: 0.35 };
    abdomen = { ...chest };
  }
  // The eyes dart under their lids while the face twitches, as in a dream.
  const darting = within(t, [26.2, 27.4]);
  const right = darting ? 14 * Math.sin((2 * Math.PI * (t - 26.2)) / 0.6) : 0;
  const up = darting ? 5 * Math.sin((2 * Math.PI * (t - 26.2)) / 0.9) : 0;
  // The brow knits through the struggle and the gasp, and lets go after.
  const brow = t < ACTS.gasp[1] ? 0.8 * ramp(t, ACTS.struggle[0], ACTS.gasp[1]) : 0.8 * (1 - ramp(t, ACTS.gasp[1], 23));
  return {
    stage: 'N2',
    eyesOpen: 0,
    gaze: { left: [right, up], right: [right, up] },
    chest,
    abdomen,
    // The mouth opens with the gasp, and falls open at the end, on the side.
    mouthOpen: Math.max(rise(t, ACTS.gasp[0], ACTS.gasp[1] + 0.6), 0.5 * ramp(t, 38, 40)),
    snoring: 0,
    jawClench: rise(t, 36.5, 38),
    browTension: brow,
    facialTwitch: rise(t, 26, 26.6),
    // A leg is drawn up and let down, and the limbs move while the sleeper turns.
    limbMovement: Math.max(rise(t, ...ACTS.leg), rise(t, 31.4, 33.4)),
    // The face flushes with the gasp, and the flush fades.
    skinFlush: t < ACTS.gasp[1] ? 0.6 * ramp(t, ACTS.gasp[0], ACTS.gasp[1]) : 0.6 * (1 - ramp(t, ACTS.gasp[1], ACTS.recovery[1])),
    position: t < 32 ? 'back' : 'left',
    // The head comes up a little with the gasp, and lies tilted once the sleeper is on a side.
    head: [0, -6 * rise(t, ACTS.gasp[0], ACTS.gasp[1] + 1), 6 * ramp(t, 35, 37)]
  };
}
