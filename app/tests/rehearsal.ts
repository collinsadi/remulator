// A rehearsal for the stage: what a sleeper's body does over a minute in which the airway closes
// and breaths are fought for until it opens; the sleeper dreams; the limbs move; the sleeper turns
// onto a side; the head tilts, the jaw clenches, the face flushes and the mouth falls open. It is
// written out by rule, moment by moment, in the engine's own record of a body: the stage is tried
// with it, and a clip of it is what the stage is judged by. The engine's nights have few of these
// things yet. When they have them, a night takes its place.
//
// Each thing is written as a sleep laboratory sees it:
//
// - An obstructive apnoea. The effort to breathe never stops: it comes at about the rate of the
//   breaths before it and grows, the last effort the largest, with the chest and the abdomen
//   pulling against each other. It lasts over twenty seconds. It ends with the airway opening in
//   the middle of an effort: one deep breath, the mouth open, the brow drawn and the head lifted,
//   and then a few quick deep breaths that settle. Nothing shows in the skin.
// - A dream. The eyes move in jumps of a few hundredths of a second and drift back between them;
//   the face twitches for a tenth of a second or three at a time; the breaths are uneven.
// - A movement of the limbs begins all at once and lets go slowly.
import { breathFullness } from '@remulator/engine';
import type { BodyState } from '@remulator/engine';

/** How long the rehearsal lasts, in seconds. */
export const REHEARSAL_SECONDS = 60;

/** When each thing happens: from when to when, in seconds. */
export const ACTS = {
  quiet: [0, 8],
  apnoea: [8, 30],
  gasp: [30, 32.4],
  recovery: [32.4, 42],
  dream: [42, 47],
  leg: [47, 51],
  turn: [51, 54],
  side: [54, 60]
} as const;

/** The share of a breath spent breathing in, here: the engine's nights have their own for every breath. */
const IN = 0.4;

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** Up from nothing and down to nothing again, between two moments. */
const rise = (t: number, from: number, to: number): number =>
  smooth((2 * (t - from)) / (to - from)) * (1 - smooth((2 * (t - (from + to) / 2)) / (to - from)));
/** From nothing to all, between two moments, and all from then on. */
const ramp = (t: number, from: number, to: number): number => smooth((t - from) / (to - from));

/** Breaths, or efforts to breathe, one after another from a moment on: how long each lasts and how deep it is. */
interface Breaths {
  from: number;
  each: readonly (readonly [seconds: number, depth: number])[];
}
/** Where a moment is among some breaths: how far through one, and how deep that one is. Nothing before the first or after the last. */
function among(breaths: Breaths, t: number): { phase: number; depth: number } | null {
  let start = breaths.from;
  if (t < start) return null;
  for (const [seconds, depth] of breaths.each) {
    if (t < start + seconds) return { phase: (t - start) / seconds, depth };
    start += seconds;
  }
  return null;
}
const full = (at: { phase: number; depth: number } | null): number => (at ? at.depth * breathFullness(at.phase, IN) : 0);

const QUIET: Breaths = {
  from: ACTS.quiet[0],
  each: [
    [4, 0.35],
    [4, 0.35]
  ]
};
/** The abdomen's efforts against the closed airway: six in twenty-two seconds, each quicker and deeper than the last. */
const EFFORTS: Breaths = {
  from: ACTS.apnoea[0],
  each: [
    [4, 0.3],
    [3.9, 0.4],
    [3.8, 0.5],
    [3.6, 0.62],
    [3.4, 0.75],
    [3.3, 0.9]
  ]
};
/** The chest's, half an effort behind and smaller: it is drawn in as the abdomen is pushed out, and the other way about. */
const AGAINST: Breaths = {
  from: EFFORTS.from + EFFORTS.each[0]![0] / 2,
  each: EFFORTS.each.map(([seconds, depth]) => [seconds, 0.6 * depth])
};
/** After the gasp: three quick deep breaths that settle. */
const RECOVERY: Breaths = {
  from: ACTS.recovery[0],
  each: [
    [2.8, 0.8],
    [3.2, 0.6],
    [3.6, 0.45]
  ]
};
/** From the dream on: uneven breaths, as in REM, and then quiet ones. */
const LATER: Breaths = {
  from: ACTS.dream[0],
  each: [
    [3.4, 0.3],
    [4.2, 0.38],
    [3.6, 0.28],
    [3.2, 0.35],
    [3.6, 0.35]
  ]
};
/** The deep breath when the airway opens: how long it is drawn in for, in seconds. */
const DRAWN = 1;

/** The eyes' jumps in the dream: when each begins, how long it takes, and how far it carries the gaze to the right and up, in degrees. */
const JUMPS: readonly (readonly [at: number, seconds: number, right: number, up: number])[] = [
  [42.3, 0.06, 14, 3],
  [42.95, 0.05, -20, -2],
  [43.3, 0.04, 8, 4],
  [44.2, 0.07, 16, -3],
  [44.6, 0.05, -12, 1],
  [45.7, 0.04, 6, 0],
  [46.1, 0.06, -9, -2]
];
/** How long the gaze takes to drift most of the way back after a jump, in seconds. */
const DRIFTS = 0.45;
/** The face's twitches in the dream: when each begins, how long it lasts and how strong it is. */
const TWITCHES: readonly (readonly [at: number, seconds: number, strength: number])[] = [
  [43, 0.17, 0.8],
  [44.62, 0.1, 0.5],
  [45.9, 0.3, 1]
];

/** What the body is doing at a moment of the rehearsal, in seconds from its start. */
export function rehearsalAt(time: number): BodyState {
  const t = Math.min(REHEARSAL_SECONDS, Math.max(0, time));
  const [apnoea, gasp] = [ACTS.apnoea, ACTS.gasp];

  // The breath. In the apnoea the two pull against each other; everywhere else they go together.
  let [chest, abdomen] = [among(QUIET, t), among(QUIET, t)];
  let [chestFull, abdomenFull] = [full(chest), full(abdomen)];
  if (t >= apnoea[0] && t < apnoea[1]) {
    [chest, abdomen] = [among(AGAINST, t), among(EFFORTS, t)];
    [chestFull, abdomenFull] = [full(chest), full(abdomen)];
  } else if (t >= gasp[0] && t < gasp[1]) {
    // The airway opens in the middle of an effort. From wherever each was, both fill as far as they go, and empty.
    const was = full(among(AGAINST, gasp[0] - 1e-6));
    const drawn = smooth((t - gasp[0]) / DRAWN);
    const out = t < gasp[0] + DRAWN ? 1 : breathFullness(IN + ((1 - IN) * (t - gasp[0] - DRAWN)) / (gasp[1] - gasp[0] - DRAWN), IN);
    chestFull = t < gasp[0] + DRAWN ? was + (1 - was) * drawn : out;
    abdomenFull = t < gasp[0] + DRAWN ? drawn : out;
    const phase = (t - gasp[0]) / (gasp[1] - gasp[0]);
    [chest, abdomen] = [
      { phase, depth: 1 },
      { phase, depth: 1 }
    ];
  } else if (t >= gasp[1]) {
    chest = among(RECOVERY, t) ?? among(LATER, t);
    abdomen = chest;
    [chestFull, abdomenFull] = [full(chest), full(abdomen)];
  }

  // The dream: the eyes jump and drift back, and the face twitches.
  let [right, up] = [0, 0];
  for (const [at, seconds, toRight, toUp] of JUMPS) {
    if (t < at) continue;
    const carried = smooth((t - at) / seconds) * Math.exp(-Math.max(0, t - at - seconds) / DRIFTS);
    right += toRight * carried;
    up += toUp * carried;
  }
  let twitch = 0;
  for (const [at, seconds, strength] of TWITCHES) twitch = Math.max(twitch, strength * rise(t, at, at + seconds));

  // The brow is drawn as the efforts grow, stays so through the gasp, and lets go after.
  const brow = t < gasp[1] ? 0.8 * ramp(t, apnoea[0] + 14, apnoea[1]) : 0.8 * (1 - ramp(t, gasp[1], 36));
  // The limbs: a movement that begins all at once and lets go slowly; and they move while the sleeper turns.
  const [leg, turn] = [ACTS.leg, ACTS.turn];
  const moved = Math.max(
    ramp(t, leg[0] + 0.2, leg[0] + 0.35) * (1 - ramp(t, leg[0] + 1.6, leg[0] + 3.6)),
    ramp(t, turn[0] + 0.2, turn[0] + 0.3) * (1 - ramp(t, turn[1] - 0.7, turn[1] - 0.4))
  );
  const side = ACTS.side;
  return {
    stage: t >= ACTS.dream[0] && t < ACTS.dream[1] ? 'R' : 'N2',
    eyesOpen: 0,
    gaze: { left: [right, up], right: [right, up] },
    chest: { phase: chest?.phase ?? 0, depth: chest?.depth ?? 0, full: chestFull },
    abdomen: { phase: abdomen?.phase ?? 0, depth: abdomen?.depth ?? 0, full: abdomenFull },
    // The rehearsal is for the eye: what it would sound like is not said.
    airflow: 0,
    // The mouth opens with the deep breath, and falls open at the end, on the side.
    mouthOpen: Math.max(rise(t, gasp[0], gasp[1] + 0.6), 0.5 * ramp(t, 58, 60)),
    snoring: 0,
    jawClench: rise(t, 56.5, 58),
    browTension: brow,
    facialTwitch: twitch,
    limbMovement: moved,
    // A flush that comes over the face and clears, by itself: not with the apnoea, which shows nothing in the skin.
    skinFlush: 0.6 * rise(t, side[0], side[1] - 0.5),
    cueLight: 0,
    mask: false,
    position: t < turn[0] + 1 ? 'back' : 'left',
    // The head comes up a little with the deep breath, and lies tilted once the sleeper is on a side.
    head: [0, -6 * rise(t, gasp[0], gasp[1] + 1), 6 * ramp(t, 55, 57)]
  };
}
