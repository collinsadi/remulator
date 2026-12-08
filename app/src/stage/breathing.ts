// Breathing, by rule. A breath is drawn where a body shows it: the front of the chest rises,
// and the abdomen rises, each as full as the engine says it is at the moment. The two have their
// own channels: in a quiet breath they go together, and in a struggle for one they go against
// each other. The swelling is of the body and of what is worn over it alike, worked out from
// where each point was at rest, so that a top rises with the chest under it.
import * as THREE from 'three/webgpu';
import { normalGeometry, positionGeometry, uniform, vec3 } from 'three/tsl';

type Vec3 = readonly [x: number, y: number, z: number];

/**
 * Where a breath shows, and how far. For the chest and for the abdomen: how far its front comes
 * out when it is as full as it gets, how far in front of the spine the middle of the swelling is,
 * and how far the swelling reaches across, up and down, and front to back. Metres.
 */
export const BREATH = {
  chest: { rise: 0.018, forward: 0.14, reach: [0.15, 0.12, 0.12] },
  belly: { rise: 0.022, forward: 0.14, reach: [0.14, 0.1, 0.12] }
} as const;

/** The spine of a wearer at rest, in the measure the body's or the garment's points are kept in: the joints the chest and the abdomen lie in front of. */
export interface Trunk {
  /** The two joints of the spine the chest lies between. */
  chest: readonly [Vec3, Vec3];
  /** The joint the abdomen lies in front of. */
  belly: Vec3;
}

/**
 * How far a point of a body, or of what is worn over it, stands out along its own way out, in
 * metres, for a chest and an abdomen that are so full, each from 0 to 1.
 */
export function swelling(trunk: Trunk, chest: THREE.Node<'float'>, belly: THREE.Node<'float'>): THREE.Node<'float'> {
  // A breath moves what faces forward most, what faces sideways a little, and the back not at all.
  const facing = normalGeometry.z.mul(0.8).add(0.45).clamp(0, 1);
  const about = (middle: Vec3, reach: Vec3): THREE.Node<'float'> => {
    const off = positionGeometry.sub(vec3(...middle)).div(vec3(...reach));
    return off.dot(off).negate().exp();
  };
  const between: Vec3 = [
    (trunk.chest[0][0] + trunk.chest[1][0]) / 2,
    (trunk.chest[0][1] + trunk.chest[1][1]) / 2,
    (trunk.chest[0][2] + trunk.chest[1][2]) / 2 + BREATH.chest.forward
  ];
  const navel: Vec3 = [trunk.belly[0], trunk.belly[1], trunk.belly[2] + BREATH.belly.forward];
  return about(between, BREATH.chest.reach)
    .mul(chest)
    .mul(BREATH.chest.rise)
    .add(about(navel, BREATH.belly.reach).mul(belly).mul(BREATH.belly.rise))
    .mul(facing);
}

/** How full a chest or an abdomen is, as a number that can be told again: let out, to begin with. */
export const letOut = () => uniform(0);
export type Fullness = ReturnType<typeof letOut>;
