// An eye in its socket. The ball of an eye is lit like anything else, but it sits under a lid
// and a brow, and is never seen as bright as it is painted: the lid above it keeps the light off
// its upper part, the lid below a little off its lower, and the corners are deep. Without that
// shade the white of an eye stands out of a face like a lamp.
//
// The shade is laid on the ball by where a point of it is, seen from the eye's own middle: how
// far up or down from straight ahead, as the head is turned, and how far to either side. Where
// the lids' edges are is told: they come down as the eye closes and go with the eye when it
// looks up or down.
import * as THREE from 'three/webgpu';
import { cross, dot, float, length, normalize, positionLocal, smoothstep, step, texture, uniform, uv } from 'three/tsl';
import type { LidEye } from './lids';

/**
 * Where the edges of the lids lie on an eye that is open and looks straight ahead: the upper and
 * the lower, each as the sine of how far up from straight ahead it is, seen from the eye's middle.
 * Read off the head model's own lids: an eye at rest shows more of itself below its middle than above.
 */
export const OPEN = { upper: 0.14, lower: -0.5 };
/** Where the upper lid's edge has come down to when the eye is closed. */
const SHUT = -0.44;
/** How far a lid goes with an eye that looks all the way up or down, and how far the lower one comes up as the eye closes. */
const FOLLOWS = { up: 0.2, down: 0.16, rises: 0.06 };
/** How far below the upper lid's edge its shade reaches, how far above the lower lid's, and how much of the light each keeps off at the edge. */
const UPPER = { reach: 0.34, keeps: 0.8 };
const LOWER = { reach: 0.12, keeps: 0.3 };
/** How far to either side of straight ahead the corners begin to be deep, and how much of the light they keep off. */
const CORNERS = { from: 0.5, to: 0.9, keeps: 0.45 };
/** What the socket as a whole keeps off the eye, wherever on it: an eye lies back from the face. */
const SOCKET = 0.16;

/** Where the lids' edges are on an eye, for how far it is closed and how far its lids have gone up or down with it: each from 0 to 1. */
export function lidEdges(closed: number, up: number, down: number): { upper: number; lower: number } {
  const follows = FOLLOWS.up * up - FOLLOWS.down * down;
  return {
    upper: OPEN.upper + (SHUT - OPEN.upper) * closed + follows * (1 - closed),
    lower: OPEN.lower + FOLLOWS.rises * closed + follows * 0.5 * (1 - closed)
  };
}

export interface EyeShade {
  /** The material that draws the balls of the eyes. */
  readonly material: THREE.MeshPhysicalNodeMaterial;
  /** Tells it where the lids' edges now are: see `lidEdges`. */
  setLids(edges: { upper: number; lower: number }): void;
}

/**
 * The material for the balls of a head's eyes, from the plain one its file gives them. `eyes`
 * are the eyes as the lids are told of them: where each is and which way the head faces. `up` is
 * which way the top of the head is, kept current by whoever keeps the eyes current.
 */
export function eyesOf(plain: THREE.Material, eyes: readonly LidEye[], up: THREE.Vector3): EyeShade {
  const from = plain as THREE.MeshStandardMaterial;
  const material = new THREE.MeshPhysicalNodeMaterial({ roughness: from.roughness, metalness: 0 });
  material.name = from.name;
  material.map = from.map;
  const upper = uniform(OPEN.upper);
  const lower = uniform(OPEN.lower);
  const top = uniform(up);
  // A point of the mesh belongs to the eye whose middle it is nearer: its shade is worked out from that eye.
  let shade: THREE.Node<'float'> = float(1);
  let nearest: THREE.Node<'float'> = float(1e3);
  for (const eye of eyes) {
    const centre = uniform(eye.centre);
    const straight = uniform(eye.straight);
    const away = positionLocal.sub(centre);
    const far = length(away);
    const direction = away.div(far);
    const high = dot(direction, top);
    const aside = dot(direction, normalize(cross(top, straight))).abs();
    const kept = smoothstep(upper.sub(UPPER.reach), upper, high)
      .mul(UPPER.keeps)
      .add(smoothstep(lower.add(LOWER.reach), lower, high).mul(LOWER.keeps))
      .add(smoothstep(CORNERS.from, CORNERS.to, aside).mul(CORNERS.keeps))
      .add(SOCKET)
      .clamp(0, 0.9);
    const mine = step(far, nearest);
    shade = shade.mul(float(1).sub(mine)).add(float(1).sub(kept).mul(mine));
    nearest = nearest.min(far);
  }
  if (from.map) material.colorNode = texture(from.map, uv()).mul(shade);
  // What is kept off the eye is kept off its shine too: no lamp glints from under a lid.
  material.specularIntensityNode = shade;
  return {
    material,
    setLids(edges) {
      upper.value = edges.upper;
      lower.value = edges.lower;
    }
  };
}
