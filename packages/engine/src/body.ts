// What the body is doing at one moment, worked out from the score alone. The 3D scene asks for
// this on every frame, so it allocates nothing but the record it returns.

import { clamp } from './core/maths.ts';
import { maskSwitches, maskWornAt, type MaskSwitch } from './model/causes.ts';
import { ACT, ASKED, POSITIONS, WAKE } from './score/drivers.ts';
import { apnea as ap } from './params/breathing.ts';
import { cueing } from './params/dreams.ts';
import { eyes as ey, muscle as mu } from './params/events.ts';
import { EPOCH, STAGE_NAMES } from './score/labels.ts';
import type { Score } from './score/score.ts';
import { firstFrom, overlapping } from './score/table.ts';
import { actAt, airflowAt, breathFullness, gazeAt, snoreAt } from './synth/body-sources.ts';
import type { BodyState } from './types.ts';

const scratch: [number, number, number] = [0, 0, 0];
/**
 * What a struggle for breath shows of itself. A breath deeper than so many usual ones, with no
 * air wanting, is the breath that ends an event: the head comes up with it by so many degrees at
 * the most, and the mouth opens so far. The brow is drawn so far by the hardest efforts.
 */
const GASP = { from: 1.45, nods: 5, opens: 0.4, brow: 0.7 };
// When the mask goes on and comes off is found once for a night: the body is asked for on every frame.
let masked: { of: Score; switches: MaskSwitch[] } | null = null;
// So is when the band's light was shone, in order of time.
let shone: { of: Score; at: number[] } | null = null;

/**
 * How brightly a band's light shines at a moment, from 0 to 1, given when each cue of light was
 * given, in order of time: for a few seconds after each, coming on and going out over a moment.
 * A cue given while the light is still on keeps it on, and it goes out once, after the last.
 */
export function lightAt(given: readonly number[], time: number): number {
  const { seconds, ramp } = cueing.light;
  let [on, out] = [0, 0];
  for (const at of given) {
    if (at > time) break;
    if (at > out) on = at;
    out = at + seconds;
  }
  return time >= out ? 0 : clamp(Math.min(time - on, out - time) / ramp, 0, 1);
}

export function bodyAt(score: Score, time: number): BodyState {
  const t = clamp(time, 0, score.seconds - 1e-6);
  const second = Math.floor(t);
  const run = score.drivers;

  const [right, up, blink] = gazeAt(score, t, scratch);

  // Where in its breath the body is. The chest and the abdomen of a healthy sleeper move together; against a closed
  // throat the belly goes out and the chest is drawn in.
  const breaths = score.breaths;
  let phase = 0;
  let depth = 0;
  let full = 0;
  let chestOut = 1;
  let snoring = 0;
  let airflow = 0;
  let struggle = 0;
  let gasp = 0;
  const breath = firstFrom(breaths, t + 1e-9) - 1;
  if (breath >= 0) {
    phase = clamp((t - breaths.columns.start[breath]!) / breaths.columns.duration[breath]!, 0, 1);
    depth = clamp(breaths.columns.depth[breath]! / 2.5, 0, 1);
    // As full as the belts read it: by the same rule, with this breath's own share of breathing in.
    full = depth * breathFullness(phase, breaths.columns.inShare[breath]!);
    chestOut = breaths.columns.chest[breath]!;
    snoring = breaths.columns.snore[breath]! * snoreAt(phase, breaths.columns.inShare[breath]!);
    // The air that moves: what the breath's work would move, through a throat that may be narrowed or closed.
    airflow =
      breaths.columns.depth[breath]! *
      breaths.columns.air[breath]! *
      airflowAt(phase, breaths.columns.duration[breath]!, breaths.columns.inShare[breath]!);
    // Against a throat that is closed or narrowed the efforts grow: how far this one has, where air is wanting. And
    // the breath that ends them is the deepest there is: how far beyond a deep breath this one is, as it is drawn.
    const work = breaths.columns.depth[breath]!;
    const wanting = breaths.columns.short[breath]!;
    struggle = wanting * clamp((work - 1) / (ap.effortGrows - 1), 0, 1);
    if (wanting === 0 && phase < 1) gasp = clamp((work - GASP.from) / (ap.gasp - GASP.from), 0, 1) * (full / (depth || 1));
  }

  // A twitch of REM shows in the face; a change of position moves the limbs.
  let twitch = 0;
  const [firstTwitch, endTwitch] = overlapping(score.twitches, t, t);
  for (let i = firstTwitch; i < endTwitch; i += 1) twitch = Math.max(twitch, clamp(score.twitches.columns.strength[i]! / 30, 0, 1));
  const [firstMove, endMove] = overlapping(run.moves, t, t);
  let moving = endMove > firstMove ? 1 : 0;

  // What the body does in sleep: a limb that moves, a jaw that closes again and again, a mouth that talks.
  let [grinds, talks] = [0, 0];
  const [firstAct, endAct] = overlapping(run.acts, t, t);
  for (let i = firstAct; i < endAct; i += 1) {
    const [kind, start, length] = [run.acts.columns.kind[i]!, run.acts.columns.start[i]!, run.acts.columns.duration[i]!];
    const share = actAt(kind, t - start, length);
    if (kind === ACT.kick) moving = Math.max(moving, share);
    else if (kind === ACT.grind) grinds = Math.max(grinds, share);
    else talks = Math.max(talks, share);
  }

  // A body roused out of deep sleep moves for as long as the episode lasts.
  const [firstRoused, endRoused] = overlapping(run.partials, t, t);
  if (endRoused > firstRoused) moving = 1;

  const awake = run.hidden[second] === WAKE;
  if (masked?.of !== score) masked = { of: score, switches: maskSwitches(score.config.events) };
  if (shone?.of !== score)
    shone = {
      of: score,
      at: score.config.events
        .filter((event) => event.kind === 'light')
        .map((event) => event.at)
        .sort((a, b) => a - b)
    };

  // The jaw, clenched on request.
  let clench = 0;
  const asked = run.asked;
  for (let i = firstFrom(asked, t - mu.clenchSeconds - ey.askedDelay); i < asked.count && asked.columns.start[i]! <= t; i += 1) {
    const since = t - asked.columns.start[i]! - ey.askedDelay;
    if (asked.columns.kind[i] === ASKED.clench && since >= 0 && since <= mu.clenchSeconds && awake) clench = 1;
  }
  return {
    stage: STAGE_NAMES[score.labels.stages[Math.min(score.labels.stages.length - 1, Math.floor(t / EPOCH))]!]!,
    eyesOpen: score.tracks.eyesOpen[second]! * (1 - blink),
    gaze: { left: [right, up], right: [right, up] },
    chest: { phase, depth: depth * Math.abs(chestOut), full: full * chestOut },
    abdomen: { phase, depth, full },
    airflow: phase < 1 ? airflow : 0,
    // A mouth that talks opens a little way, and no further; a snorer's hangs open as the air is drawn in.
    mouthOpen: Math.max(0.45 * talks, 0.35 * snoring, GASP.opens * gasp),
    snoring,
    jawClench: Math.max(clench, grinds),
    browTension: Math.max(awake ? 0.15 : run.aroused[second]! ? 0.3 : 0, GASP.brow * struggle),
    facialTwitch: twitch,
    limbMovement: moving,
    skinFlush: 0,
    mask: maskWornAt(masked.switches, t),
    cueLight: lightAt(shone.at, t),
    position: POSITIONS[run.position[second]!]!,
    // The head comes up a little with the breath that ends a struggle.
    head: [0, gasp > 0 ? -GASP.nods * gasp : 0, 0]
  };
}
