// Inside the head: the cortex as the engine models it. Fifteen patches, each under one of the
// standard sites, each a flat tint of what it is making at the moment: a slow wave's down state
// dark and its up state pale, a spindle green, the alpha rhythm amber, and at the back of the
// head the mark of a dream, in the clay of REM sleep. It is a model of patches of cortex and
// nothing finer: no cell is drawn, nothing glows, and nothing moves but the tints.
//
// The surface is made by rule from the head it lies in: under the scalp by the thickness of scalp
// and skull, in every direction above the brow and the ears; flat underneath; cleft along the
// middle; furrowed by a pattern that is worked out where it is drawn. A point of it belongs to
// the patches it lies nearest, in shares, so that a tint passes from one patch into the next.
import * as THREE from 'three/webgpu';
import { attribute, float, int, mx_noise_float, positionGeometry, smoothstep, uniformArray, vec3 } from 'three/tsl';
import type { BrainState, CortexPatch } from '@remulator/engine';
import { headMap } from './headmap';
import { relieved } from './skin';
import type { WornOn } from './sleeper';

type Vec3 = readonly [x: number, y: number, z: number];

/**
 * The cortex's shape. How far under the scalp its surface lies; how far below the level of the
 * head's middle it reaches, in degrees; how far below that level its flat underside is, at the
 * front and back and at the sides, where the temporal lobes hang lower; the cleft between its
 * halves, how deep and how wide; and how many points go round it and up it. Metres.
 */
export const CORTEX = {
  under: 0.014,
  low: -28,
  floor: { ends: 0.004, sides: 0.024 },
  cleft: { deep: 0.008, wide: 0.0035 },
  round: 96,
  up: 44
};
/** How closely a point of the cortex keeps to its nearest patches: the larger, the sharper the border between two. */
const KEEPS = 16;
/**
 * The furrows. They wind over the cortex as the lines along which an unevenness changes sign: so
 * many of its swells lie in a metre, bent out of true by a slower one of so many; a furrow is so
 * wide, as a share of a swell, so deep in metres, and so much darker than the fold beside it.
 */
const FURROWS = { across: 38, bent: 11, by: 0.55, wide: 0.16, deep: 0.0018, dark: 0.5 } as const;

/** What a patch reflects, in linear light, for each thing it can be making. */
export const TINTS = {
  rest: [0.4, 0.34, 0.32],
  down: [0.07, 0.12, 0.22],
  up: [0.78, 0.77, 0.74],
  spindle: [0.1, 0.5, 0.44],
  alpha: [0.8, 0.55, 0.16],
  sharp: [0.74, 0.66, 0.46],
  // The clay of REM sleep on the ribbon, #db8058, in linear light.
  dream: [0.708, 0.216, 0.098]
} as const;
/**
 * How large each thing is, in microvolts, when its tint is at its fullest, and how far toward its
 * tint a patch then goes. A slow wave goes toward its tint by the square root of its size: it is
 * several times larger at the very front of the head than at the back, and a tint that went by
 * its size would show two patches blinking where a wave crosses the whole head.
 */
const FULL = { slow: 90, spindle: 35, sharp: 60 };
const FAR = { spindle: 0.85, alpha: 0.7, sharp: 0.7, dream: 0.55 };

const within = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * The tint of a patch for what it is making: the slow potential of a slow wave (negative in its
 * down state), how full a spindle is, a sharp wave, all in microvolts, how strong the alpha
 * rhythm is, from 0 to 1, and how far the mark of a dream has come there, from 0 to 1. Red,
 * green and blue in linear light. The mark is laid under the rest: a slow wave still shows over it.
 */
export function tintOf(slow: number, spindle: number, sharp: number, alpha: number, dream = 0): [number, number, number] {
  const toward = (from: readonly number[], to: readonly number[], by: number): number[] =>
    from.map((part, place) => part + (to[place]! - part) * by);
  let tint: number[] = [...TINTS.rest];
  tint = toward(tint, TINTS.dream, FAR.dream * within(dream));
  tint = toward(tint, slow < 0 ? TINTS.down : TINTS.up, Math.sqrt(within(Math.abs(slow) / FULL.slow)));
  tint = toward(tint, TINTS.alpha, FAR.alpha * within(alpha));
  tint = toward(tint, TINTS.spindle, FAR.spindle * within(spindle / FULL.spindle));
  tint = toward(tint, TINTS.sharp, FAR.sharp * within(Math.abs(sharp) / FULL.sharp));
  return [tint[0]!, tint[1]!, tint[2]!];
}

/**
 * The patches a point of the cortex belongs to: the four it lies nearest, by the way it and they
 * lie from the head's middle, and the share of it that is each. The shares add up to one.
 */
export function sharesOf(way: Vec3, patches: readonly Vec3[]): { patch: number; share: number }[] {
  const long = Math.hypot(...way) || 1;
  const near = patches
    .map((patch, place) => {
      const other = Math.hypot(...patch) || 1;
      const alike = (way[0] * patch[0] + way[1] * patch[1] + way[2] * patch[2]) / (long * other);
      return { patch: place, share: Math.exp(KEEPS * (alike - 1)) };
    })
    .sort((one, next) => next.share - one.share)
    .slice(0, 4);
  const all = near.reduce((sum, one) => sum + one.share, 0);
  return near.map(({ patch, share }) => ({ patch, share: share / all }));
}

/** The cortex in a head, to be shown when the head is looked into. */
export interface Brain {
  /** What to add to the head's joint: it goes where the skull goes. */
  readonly group: THREE.Group;
  /** Tints the patches for what each is making at a moment. */
  set(state: BrainState): void;
  dispose(): void;
}

/** The sites round the head's widest level: the head's middle is between them. */
const LEVEL = ['Fpz', 'Oz', 'T7', 'T8'] as const;

/**
 * The cortex for a head, with the engine's patches each under the site it is named for. Nothing,
 * for a head whose file does not say where its sites are.
 */
export function brainOn(head: WornOn, patches: readonly CortexPatch[]): Brain | null {
  const level = LEVEL.map((name) => head.sites[name]);
  if (level.some((site) => !site)) return null;
  const middle = [0, 1, 2].map((axis) => level.reduce((sum, site) => sum + site![axis]!, 0) / level.length) as [number, number, number];
  const scalp = headMap(head.positions, head.index, null, middle, [CORTEX.low - 6, 90]);
  // Each patch lies under its own site on this head, and by the engine's own direction where the head has no such site.
  const ways = patches.map((patch): Vec3 => {
    const site = head.sites[patch.name];
    return site ? [site[0] - middle[0], site[1] - middle[1], site[2] - middle[2]] : patch.direction;
  });

  const [round, up] = [CORTEX.round, CORTEX.up];
  const positions: number[] = [];
  const belongs: number[] = [];
  const shares: number[] = [];
  const DEGREES = Math.PI / 180;
  for (let row = 0; row <= up; row += 1) {
    const high = (CORTEX.low + ((90 - CORTEX.low) * row) / up) * DEGREES;
    for (let column = 0; column <= round; column += 1) {
      const about = (2 * Math.PI * column) / round;
      const way: Vec3 = [Math.sin(about) * Math.cos(high), Math.sin(high), Math.cos(about) * Math.cos(high)];
      let far = Math.max(0.01, scalp.outer(way) - CORTEX.under);
      // The cleft between the two halves, along the top from front to back.
      const cleft = within((high / DEGREES - 15) / 20);
      far -= CORTEX.cleft.deep * cleft * Math.exp(-(((way[0] * far) / CORTEX.cleft.wide) ** 2));
      // The underside is flat, and lower at the sides than at the ends.
      const floor = -(CORTEX.floor.ends + (CORTEX.floor.sides - CORTEX.floor.ends) * Math.sin(about) ** 2);
      if (way[1] * far < floor) far = floor / way[1];
      positions.push(middle[0] + way[0] * far, middle[1] + way[1] * far, middle[2] + way[2] * far);
      const near = sharesOf(way, ways);
      for (let one = 0; one < 4; one += 1) {
        belongs.push(near[one]?.patch ?? 0);
        shares.push(near[one]?.share ?? 0);
      }
    }
  }
  // And closed underneath, about a point below the middle.
  const under = positions.length / 3;
  positions.push(middle[0], middle[1] - (CORTEX.floor.ends + CORTEX.floor.sides) / 2, middle[2]);
  const below = sharesOf([0, -1, 0], ways);
  for (let one = 0; one < 4; one += 1) {
    belongs.push(below[one]?.patch ?? 0);
    shares.push(below[one]?.share ?? 0);
  }
  const index: number[] = [];
  const at = (row: number, column: number): number => row * (round + 1) + column;
  for (let row = 0; row < up; row += 1)
    for (let column = 0; column < round; column += 1)
      index.push(
        at(row, column),
        at(row, column + 1),
        at(row + 1, column),
        at(row, column + 1),
        at(row + 1, column + 1),
        at(row + 1, column)
      );
  for (let column = 0; column < round; column += 1) index.push(under, at(0, column + 1), at(0, column));

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  // (The shader's own language keeps `patch` for itself: the points' patches go by another name.)
  geometry.setAttribute('belongsTo', new THREE.Float32BufferAttribute(belongs, 4));
  geometry.setAttribute('portion', new THREE.Float32BufferAttribute(shares, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();

  const tints = uniformArray(
    patches.map(() => new THREE.Color().setRGB(...TINTS.rest, THREE.LinearSRGBColorSpace)),
    'color'
  );
  const [patch, share] = [attribute('belongsTo', 'vec4'), attribute('portion', 'vec4')];
  // A point's tint is its patches' tints, each by its share: worked out at the surface's points, and even between them.
  // One of the patches' tints, by its number: the renderer's own types do not say what kind of thing an element of such a list is.
  const of = (which: THREE.Node<'float'>): THREE.Node<'vec3'> => tints.element(int(which)) as unknown as THREE.Node<'vec3'>;
  const tint = of(patch.x)
    .mul(share.x)
    .add(of(patch.y).mul(share.y))
    .add(of(patch.z).mul(share.z))
    .add(of(patch.w).mul(share.w))
    .toVarying('tint');
  const bend = vec3(
    mx_noise_float(positionGeometry.mul(FURROWS.bent)),
    mx_noise_float(positionGeometry.mul(FURROWS.bent).add(5.2)),
    mx_noise_float(positionGeometry.mul(FURROWS.bent).add(9.7))
  ).mul(FURROWS.by);
  const furrow = float(1).sub(smoothstep(0, FURROWS.wide, mx_noise_float(positionGeometry.mul(FURROWS.across).add(bend)).abs()));
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 });
  material.colorNode = tint.mul(float(1).sub(furrow.mul(FURROWS.dark)));
  material.normalNode = relieved(furrow.mul(-FURROWS.deep));

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'cortex';
  const group = new THREE.Group();
  group.name = 'brain';
  group.add(mesh);
  // It is worked out in the skin's own measure, as the head is at rest, and handed to the skull's joint.
  group.matrixAutoUpdate = false;
  group.matrix.copy(head.toJoint);

  return {
    group,
    set(state) {
      for (let place = 0; place < patches.length; place += 1)
        (tints.array[place] as THREE.Color).setRGB(
          ...tintOf(
            state.slow[place] ?? 0,
            state.spindle[place] ?? 0,
            state.sharp[place] ?? 0,
            state.alpha[place] ?? 0,
            state.dream[place] ?? 0
          ),
          THREE.LinearSRGBColorSpace
        );
    },
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
    }
  };
}
