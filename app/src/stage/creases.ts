// Creases, by rule. Cloth that is worn is pushed together where the joint under it bends:
// across the inside of an elbow, behind a knee, in the lap, under an arm, at the waist of one who
// sits, and above a foot, where a trouser leg comes to rest. Each is a run of folds across the
// limb, deepest at the joint, on the side the joint closes toward, and no deeper than the joint
// is bent at the moment.
//
// The folds are a relief on the cloth and not a change of its shape. What is worked out is how
// far the cloth stands off its own surface at each point, from where that point was when the
// garment was made: the folds go with the cloth when the wearer moves.
import * as THREE from 'three/webgpu';
import { float, fwidth, hash, mx_noise_float, positionGeometry, sin, smoothstep, uniform, vec3 } from 'three/tsl';

type Vec3 = readonly [x: number, y: number, z: number];

/** How a garment creases at one kind of joint. Lengths in metres. */
export interface Crease {
  /** How far along the limb the folds reach from the joint, each way, and how far from the limb's middle line cloth is still on it. */
  reach: number;
  thick: number;
  /** How much of each fold goes all the way round the limb: 0 none of it, 1 all. */
  round: number;
  /** How far apart the folds are, and how deep. */
  apart: number;
  deep: number;
}

/** One place where a garment creases, in the measure the garment's points are kept in. */
export interface Bend extends Crease {
  /** The joint, and the way the limb runs on from it. */
  at: Vec3;
  along: Vec3;
  /** The side of the limb the joint closes toward: the folds are there. */
  inside: Vec3;
  /** How far the joint is bent now, from 0 to 1. */
  bent: THREE.Node<'float'>;
}

/**
 * The joints a sleeper's clothes crease at. For each: the joint, the next one along the limb, the
 * side the joint closes toward in the wearer's own axes at rest (+Z in front, +Y up), and how the
 * cloth creases there. `S` in a name stands for each side in turn.
 */
export const CREASED_AT: readonly (Crease & { joint: string; next: string; inside: Vec3 })[] = [
  { joint: 'lowerarm01_S', next: 'wrist_S', inside: [0, 0, 1], reach: 0.07, thick: 0.085, round: 0.25, apart: 0.02, deep: 0.0045 },
  { joint: 'upperarm01_S', next: 'lowerarm01_S', inside: [0, -1, 0], reach: 0.09, thick: 0.13, round: 0.3, apart: 0.024, deep: 0.0045 },
  { joint: 'upperleg01_S', next: 'lowerleg01_S', inside: [0, 0, 1], reach: 0.1, thick: 0.15, round: 0.1, apart: 0.028, deep: 0.005 },
  { joint: 'lowerleg01_S', next: 'foot_S', inside: [0, 0, -1], reach: 0.08, thick: 0.1, round: 0.3, apart: 0.022, deep: 0.004 }
];
/** Where a trouser leg comes to rest: so far above the foot's joint, all the way round, whether the leg is bent or not. */
export const RESTS = { above: 0.06, reach: 0.05, thick: 0.09, round: 1, apart: 0.016, deep: 0.003 };
/** The waist of one who sits: so far above the hips' joints, mostly in front, as deep as the hips are bent. */
export const WAIST = { above: 0.1, reach: 0.12, thick: 0.24, round: 0.45, apart: 0.03, deep: 0.003 };
/** How far a joint is turned from its rest before cloth over it begins to crease, and where it is creased in full. Radians. */
export const CREASES = { from: 0.14, to: 0.87 };
/**
 * No two folds are alike. They wander, in long sweeps and in short ones: by how much of the room
 * between two of them, and how many sweeps there are to a metre. One is deeper than the next, down
 * to `least` of the deepest. And there are stretches with none: so many to a metre. Nor are they
 * evenly spaced: along the limb the room between two folds grows and shrinks, by `uneven` of
 * itself, `often` times to a metre.
 */
const WANDER = { far: 1.9, across: 5.5, near: 0.45, fine: 19, least: 0.35, patches: 6, uneven: 0.9, often: 13 };

/** How far a joint is bent, as a number that can be told again: not at all, to begin with. */
export const unbent = () => uniform(0);
export type Bentness = ReturnType<typeof unbent>;

/** How far a joint that is turned by `angle` from its rest creases the cloth over it, from 0 to 1. */
export const creasedBy = (angle: number): number => Math.min(1, Math.max(0, (angle - CREASES.from) / (CREASES.to - CREASES.from)));

/** How far a creased cloth stands off its own surface at each of its points, in metres. */
export function creased(bends: readonly Bend[]): THREE.Node<'float'> {
  // The same unevenness serves every joint: each is somewhere else on the cloth.
  const wander = mx_noise_float(positionGeometry.mul(WANDER.across))
    .mul(WANDER.far)
    .add(mx_noise_float(positionGeometry.mul(WANDER.fine).add(3.1)).mul(WANDER.near));
  const patchy = smoothstep(-0.35, 0.4, mx_noise_float(positionGeometry.mul(WANDER.patches).add(7.3)));
  let height: THREE.Node<'float'> = float(0);
  for (const bend of bends) {
    const off = positionGeometry.sub(vec3(...bend.at));
    const along = vec3(...bend.along);
    const run = off.dot(along);
    const out = off.sub(along.mul(run));
    const far = out.length();
    const side = out.div(far.max(1e-4)).dot(vec3(...bend.inside));
    const near = run.div(bend.reach);
    const where = near
      .mul(near)
      .negate()
      .exp()
      .mul(float(1).sub(smoothstep(bend.thick, bend.thick * 1.35, far)));
    const facing = smoothstep(-0.35, 0.6, side)
      .mul(1 - bend.round)
      .add(bend.round);
    // The room between two folds is not the same all the way along the limb.
    const fold = run
      .div(bend.apart)
      .add(wander)
      .add(mx_noise_float(vec3(run.mul(WANDER.often), far.mul(3), bend.at[0] * 17.3)).mul(WANDER.uneven));
    // Folds finer than the picture can show are left out by degrees.
    const shown = float(1).sub(fwidth(fold).mul(1.5).sub(0.35).clamp(0, 1));
    const depth = hash(fold.floor().add(bend.at[0] * 91.7))
      .mul(1 - WANDER.least)
      .add(WANDER.least);
    // A fold of soft cloth is as round in its valley as at its top.
    const rise = sin(fold.mul(Math.PI));
    height = height.add(rise.mul(rise).mul(depth).mul(bend.deep).mul(where).mul(facing).mul(shown).mul(bend.bent));
  }
  return height.mul(patchy);
}
