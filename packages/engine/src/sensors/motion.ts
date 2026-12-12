// How the head lies and moves through the night, as a sensor of motion on a band reads it.
//
// The head's frame: x out of the forehead, y toward the left ear, z toward the crown. The room's:
// up, toward the head of the bed, and across the bed to the side that is the sleeper's left when
// they lie on their back. The head's pose is the turn that takes the one frame to the other.
//
// An accelerometer at rest reads what holds it up against gravity: 1 g straight up, along
// whichever of the head's axes points up. So the band tells how the head lies, not the body: on
// the front, with the face turned to the right, the left ear is down, much as when the sleeper
// lies on their left side. Between two positions the head turns over the turn's few seconds, and
// a gyroscope reads how fast. While the body moves the head is shaken. At rest it still moves a
// little: with each breath, and with each beat of the heart.

import { acos, clamp, cos, exp, PI, sin } from '../core/maths.ts';
import { wander } from '../core/noise.ts';
import { normal, stream, STREAM, uniform } from '../core/rng.ts';
import { motion as params } from '../params/sensors.ts';
import { POSITIONS } from '../score/drivers.ts';
import type { Score } from '../score/score.ts';
import { breathingBlock, SLOW_BLOCK, SLOW_FS } from '../synth/body-sources.ts';
import { BLOCK, FS } from '../synth/background.ts';

const DEG = PI / 180;
const SPAN = BLOCK / FS;

/** A turn in space, as a unit quaternion: w, x, y, z. */
export type Turn = readonly [number, number, number, number];
type Vec = [number, number, number];

export function times(a: Turn, b: Turn): Turn {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]
  ];
}

const undo = (a: Turn): Turn => [a[0], -a[1], -a[2], -a[3]];

/** A turn by `angle` radians about a unit axis. */
export function about(axis: readonly [number, number, number], angle: number): Turn {
  const s = sin(angle / 2);
  return [cos(angle / 2), axis[0] * s, axis[1] * s, axis[2] * s];
}

/** A vector of the head's frame, in the room's: the turn applied to it. */
export function applied(turn: Turn, v: readonly [number, number, number], out: Vec = [0, 0, 0]): Vec {
  const [w, x, y, z] = turn;
  // v + 2w (q × v) + 2 q × (q × v), with q the turn's vector part.
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  out[0] = v[0] + 2 * (w * cx + y * cz - z * cy);
  out[1] = v[1] + 2 * (w * cy + z * cx - x * cz);
  out[2] = v[2] + 2 * (w * cz + x * cy - y * cx);
  return out;
}

/** A vector of the room's frame, in the head's. */
export const inHead = (turn: Turn, v: readonly [number, number, number], out: Vec = [0, 0, 0]): Vec => applied(undo(turn), v, out);

const X: Vec = [1, 0, 0];
const Y: Vec = [0, 1, 0];
const Z: Vec = [0, 0, 1];

/** On the back, looking straight up: the forehead up, the left ear across the bed, the crown toward the head of the bed. */
const ON_BACK: Turn = [0.5, -0.5, -0.5, -0.5];

/** The pose of the head in a position, before the small differences of each time the sleeper settles. */
export function postureOf(position: number, facesRight: boolean): Turn {
  switch (POSITIONS[position]) {
    case 'left':
      return times(about(Y, PI / 2), ON_BACK);
    case 'right':
      return times(about(Y, -PI / 2), ON_BACK);
    case 'front': {
      // Face down, and turned to one side to breathe: by most of a right angle, with the face part way into the pillow.
      const turned = (PI / 2 - params.frontFaceDownDeg * DEG) * (facesRight ? -1 : 1);
      return times(times(about(Y, PI), ON_BACK), about(Z, turned));
    }
    case 'upright':
      return times(times(about(X, PI / 2), ON_BACK), about(Y, params.uprightBowDeg * DEG));
    default:
      return times(ON_BACK, about(Y, params.pillowBowDeg * DEG));
  }
}

/** The ways a head lies on the way through a half turn: on the back, on either side, and face down. */
const WAYS: readonly Turn[] = [
  postureOf(POSITIONS.indexOf('back'), false),
  postureOf(POSITIONS.indexOf('left'), false),
  postureOf(POSITIONS.indexOf('right'), false),
  times(times(about(Y, PI), ON_BACK), about(Z, 0))
];

/** The pose a half turn goes by: of those a head can lie in, the one that makes the longer of its two parts shortest. */
function wayBetween(a: Turn, b: Turn): Turn {
  let best = WAYS[0]!;
  let longest = Infinity;
  for (const way of WAYS) {
    const worst = Math.max(between(a, way), between(way, b));
    if (worst < longest - 1e-9) {
      longest = worst;
      best = way;
    }
  }
  return best;
}

/** The angle of the turn that takes one pose to the other, in radians. */
function between(a: Turn, b: Turn): number {
  const r = times(undo(a), b);
  return 2 * acos(clamp(Math.abs(r[0]), 0, 1));
}

/** The turn from a to b, in a's own frame: its unit axis and its angle, by the shorter way. */
function turnFrom(a: Turn, b: Turn): { axis: Vec; angle: number } {
  let r = times(undo(a), b);
  if (r[0] < 0) r = [-r[0], -r[1], -r[2], -r[3]];
  const angle = 2 * acos(clamp(r[0], -1, 1));
  const s = Math.sqrt(Math.max(0, 1 - r[0] * r[0]));
  return s < 1e-9 ? { axis: [1, 0, 0], angle: 0 } : { axis: [r[1] / s, r[2] / s, r[3] / s], angle };
}

/** A leg of a turn: from one pose to the next, over a stretch of time. */
interface Leg {
  from: Turn;
  axis: Vec;
  angle: number;
  start: number;
  end: number;
}

/** What a sensor of motion reads at one moment, in the head's frame. */
export interface MotionReading {
  /** In g: 1 g upward at rest. */
  acceleration: Vec;
  /** In degrees a second. */
  rotation: Vec;
  /** In microtesla. */
  magnetic: Vec;
}

export interface Motion {
  /** The pose of the head at a moment of the night. */
  pose(time: number): Turn;
  /** What a sensor on the head reads at a moment, without its own noise and offsets. */
  read(time: number, out: MotionReading): MotionReading;
}

/** Minimum jerk: how far through a turn that is `x` of the way through its time, and how fast it goes there, per unit of time. */
const reach = (x: number): number => x * x * x * (10 - 15 * x + 6 * x * x);
const pace = (x: number): number => 30 * x * x * (1 - x) * (1 - x);

/**
 * The head's motion over a night. Drawn from the night's moves, so the same night moves the same
 * way through every band: the head is one head.
 */
export function createMotion(score: Score): Motion {
  const run = score.drivers;
  const moves = run.moves;
  const draws = stream(score.config.seed, STREAM.sensors);
  const settle = params.settleDeg * DEG;

  /** The pose the head settles in after move `i`, or at lights-out for -1. */
  function settled(i: number, position: number): Turn {
    const facesRight = uniform(draws, i + 1, 0) < 0.5;
    let pose = postureOf(position, facesRight);
    // No two times a sleeper settles are quite alike.
    pose = times(pose, about(X, settle * normal(draws, i + 1, 1)));
    pose = times(pose, about(Y, settle * normal(draws, i + 1, 2)));
    pose = times(pose, about(Z, settle * normal(draws, i + 1, 3)));
    return pose;
  }

  const first = settled(-1, run.position[0] ?? 0);
  const legs: Leg[] = [];
  const after: Turn[] = [];
  let before = first;
  for (let i = 0; i < moves.count; i += 1) {
    const start = moves.columns.start[i]!;
    const duration = moves.columns.duration[i]!;
    const to = moves.columns.to[i]!;
    const next = settled(i, to);
    // A half turn goes by way of a quarter: from one side to the other over the back, from the
    // back to the front over the side the face will be turned to. Of the ways the head can lie,
    // the one taken is the one that leaves the shorter of the two turns longest.
    const stops: Turn[] = [];
    if (between(before, next) > (2 * PI) / 3) stops.push(wayBetween(before, next));
    stops.push(next);
    let at = before;
    stops.forEach((stop, k) => {
      const { axis, angle } = turnFrom(at, stop);
      const share = duration / stops.length;
      legs.push({ from: at, axis, angle, start: start + k * share, end: start + (k + 1) * share });
      at = stop;
    });
    after.push(next);
    before = next;
  }

  /** The last leg that has begun by `time`, by halving. */
  function legAt(time: number): number {
    let low = 0;
    let high = legs.length - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (legs[mid]!.start <= time) {
        found = mid;
        low = mid + 1;
      } else high = mid - 1;
    }
    return found;
  }

  /** The move whose time holds `time`, or -1. */
  function moveAt(time: number): number {
    let low = 0;
    let high = moves.count - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (moves.columns.start[mid]! <= time) {
        found = mid;
        low = mid + 1;
      } else high = mid - 1;
    }
    return found >= 0 && time < moves.columns.start[found]! + moves.columns.duration[found]! ? found : -1;
  }

  // The breath, read from the night's breaths four seconds at a time.
  let breathAt = -1;
  let fullness: Float32Array = new Float32Array(SLOW_BLOCK + 1);
  function breathing(time: number): [number, number] {
    const index = Math.floor(time / SPAN);
    if (index !== breathAt) {
      breathAt = index;
      const own = breathingBlock(score, index).volume;
      const next = (index + 1) * SPAN < score.seconds ? breathingBlock(score, index + 1).volume[0]! : own[SLOW_BLOCK - 1]!;
      fullness = new Float32Array(SLOW_BLOCK + 1);
      fullness.set(own);
      fullness[SLOW_BLOCK] = next;
    }
    const at = (time - index * SPAN) * SLOW_FS;
    const n = Math.min(SLOW_BLOCK - 1, Math.floor(at));
    const w = at - n;
    const a = fullness[n]!;
    const b = fullness[n + 1]!;
    return [a + (b - a) * w, (b - a) * SLOW_FS];
  }

  /** The beats of the heart: the last that has come by `time`, by halving. */
  const beats = score.heartbeats.columns.start;
  function lastBeat(time: number): number {
    let low = 0;
    let high = score.heartbeats.count - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (beats[mid]! <= time) {
        found = mid;
        low = mid + 1;
      } else high = mid - 1;
    }
    return found;
  }
  /** The jolt of one heartbeat at the head, `since` seconds after its R wave, as a share of its largest. */
  function jolt(since: number): number {
    let sum = 0;
    for (const [when, width, height] of params.beatWaves) {
      const x = (since - when) / width;
      if (x > -4 && x < 4) sum += height * exp(-0.5 * x * x);
    }
    return sum;
  }

  const field = params.fieldMicrotesla;
  const dip = params.fieldDipDeg * DEG;
  const heading = 2 * PI * uniform(draws, 0, 4);
  // The Earth's field in the room: toward magnetic north, and down into the ground at its dip.
  const earth: Vec = [-sin(heading) * cos(dip) * field, cos(heading) * cos(dip) * field, -sin(dip) * field];

  function pose(time: number): Turn {
    const i = legAt(time);
    if (i < 0) return first;
    const leg = legs[i]!;
    if (time >= leg.end) {
      // Settled: the pose the leg ends in.
      return times(leg.from, about(leg.axis, leg.angle));
    }
    const x = (time - leg.start) / (leg.end - leg.start);
    return times(leg.from, about(leg.axis, leg.angle * reach(x)));
  }

  const up: Vec = [0, 0, 0];
  const north: Vec = [0, 0, 0];
  function read(time: number, out: MotionReading): MotionReading {
    const i = legAt(time);
    const leg = i >= 0 ? legs[i]! : null;
    let now: Turn;
    const turning: Vec = [0, 0, 0];
    if (!leg) now = first;
    else if (time >= leg.end) now = times(leg.from, about(leg.axis, leg.angle));
    else {
      const length = leg.end - leg.start;
      const x = (time - leg.start) / length;
      now = times(leg.from, about(leg.axis, leg.angle * reach(x)));
      // A turn about a fixed axis of the head: the gyroscope reads it along that axis.
      const speed = (leg.angle * pace(x)) / length / DEG;
      turning[0] = leg.axis[0] * speed;
      turning[1] = leg.axis[1] * speed;
      turning[2] = leg.axis[2] * speed;
    }
    inHead(now, Z, up);
    inHead(now, earth, north);

    // The breath rocks the head a little: on the back it nods, on a side it rolls.
    const [full, filling] = breathing(time);
    const position = run.position[clamp(Math.floor(time), 0, score.seconds - 1)]!;
    const side = POSITIONS[position] === 'left' || POSITIONS[position] === 'right';
    const rock = params.breathRockDeg * DEG;
    const tilt = rock * full;
    const along: Vec = side ? [1, 0, 0] : [0, 1, 0];
    // A small turn about `along` moves up by tilt × (along × up).
    const cross: Vec = [along[1] * up[2] - along[2] * up[1], along[2] * up[0] - along[0] * up[2], along[0] * up[1] - along[1] * up[0]];

    // Each beat of the heart: a jolt along the body, and a slight nod.
    const b = lastBeat(time);
    let beat = 0;
    for (let k = Math.max(0, b - 1); k <= b && k >= 0; k += 1) beat += jolt(time - beats[k]!);

    // A body that moves shakes the head it carries.
    const m = moveAt(time);
    let shake = 0;
    if (m >= 0) {
      const x = (time - moves.columns.start[m]!) / moves.columns.duration[m]!;
      shake = sin(PI * x);
    }
    const shaken = params.moveShakeG * shake;
    const spun = params.moveSpinDps * shake;
    const fast = params.shakeSeconds;

    out.acceleration[0] = up[0] + tilt * cross[0] + shaken * (shake > 0 ? wander(draws, time, fast, 10) : 0);
    out.acceleration[1] = up[1] + tilt * cross[1] + shaken * (shake > 0 ? wander(draws, time, fast, 11) : 0);
    out.acceleration[2] = up[2] + tilt * cross[2] + shaken * (shake > 0 ? wander(draws, time, fast, 12) : 0) + params.beatG * beat;
    const rocking = (rock * filling) / DEG;
    out.rotation[0] = turning[0] + along[0] * rocking + spun * (shake > 0 ? wander(draws, time, fast, 13) : 0);
    out.rotation[1] = turning[1] + along[1] * rocking + spun * (shake > 0 ? wander(draws, time, fast, 14) : 0) + params.beatNodDps * beat;
    out.rotation[2] = turning[2] + along[2] * rocking + spun * (shake > 0 ? wander(draws, time, fast, 15) : 0);
    out.magnetic[0] = north[0];
    out.magnetic[1] = north[1];
    out.magnetic[2] = north[2];
    return out;
  }

  return { pose, read };
}
