// Hair worn long, drawn. It is worked out as locks that hang (see hanging.ts), and what is drawn
// goes along them: a rope round each, for hair worn in locs or in braids; or, for hair worn loose,
// a sheaf of fine ribbons beside each, every ribbon a few hairs wide and turned to face the eye,
// over one broad dark ribbon that is the hair underneath.
//
// The locks' lines are kept as a picture of numbers, a row for each lock, and the points of what
// is drawn find their places from it as they are drawn. When the head is held another way the
// lines are hung again and the picture written again: nothing else changes.
import * as THREE from 'three/webgpu';
import {
  Fn,
  abs,
  attribute,
  cameraPosition,
  cross,
  dFdx,
  dFdy,
  diffuseColor,
  dot,
  float,
  floor,
  fract,
  fwidth,
  hash,
  int,
  ivec2,
  mix,
  modelViewMatrix,
  modelWorldMatrixInverse,
  mx_noise_float,
  normalView,
  normalize,
  positionGeometry,
  positionView,
  positionViewDirection,
  sign,
  sin,
  cos,
  smoothstep,
  textureLoad,
  transformNormalToView,
  vec3,
  vec4
} from 'three/tsl';
import type { Crop, Hair, Pressed } from './hair';
import { LONGEST, lightness } from './hair';
import { hangAll, locksOf, numbers, rootsOn } from './hanging';
import type { Among, Fall } from './hanging';
import { headMap } from './headmap';
import type { WornOn } from './sleeper';

/** How hair worn long is drawn. Lengths are in metres. */
export interface Long {
  /** Ropes of hair, matted as a loc is or plaited as a braid is; or hair that hangs loose. */
  kind: 'matted' | 'plaited' | 'loose';
  /** How long the hair is, and how much shorter than that the shortest of it is, as a share. */
  length: number;
  uneven: number;
  /** How far apart the locks are rooted. */
  apart: number;
  /** How the locks fall. Half a rope's thickness, or half the depth of one layer of loose hair, is in it. */
  fall: Fall;
  /** For loose hair: how many ribbons of hairs go with each lock, and how wide one is. */
  strands: number;
  wide: number;
  /** For loose hair: how far a hair strays from its lock's line as it waves, how long one wave is, and whether it winds round the line as a ringlet does. */
  wave: { far: number; long: number; winds: boolean };
  /** For loose hair: how much of the light the outside of a hair gives back as a highlight, against a hair that is all gloss. */
  gloss: number;
  /** How many sides a rope has. */
  sides: number;
  /** How dark the scalp is under the hair, against bare skin. */
  shade: number;
  /** How deep the hair lies on the scalp, for whatever is worn over it. */
  lies: number;
  /** The short hair that is on the scalp under it, where there is any to be seen: new growth between locs, and the thick of a head of loose hair. */
  under: Crop | null;
}

/** What each kind of hair does when it is worn loose and long. */
const LOOSE: Record<
  Hair['type'],
  { stiff: number; stands: number; deep: number; shorter: number; far: number; long: number; winds: boolean; gloss: number }
> = {
  straight: { stiff: 0.35, stands: 0.04, deep: 0.012, shorter: 1, far: 0.0008, long: 0.16, winds: false, gloss: 1 },
  wavy: { stiff: 0.45, stands: 0.08, deep: 0.018, shorter: 0.94, far: 0.006, long: 0.085, winds: false, gloss: 0.8 },
  curly: { stiff: 0.62, stands: 0.3, deep: 0.03, shorter: 0.78, far: 0.009, long: 0.04, winds: true, gloss: 0.5 },
  // Coily hair worn long and loose stands out from the head more than it hangs.
  coily: { stiff: 0.95, stands: 0.92, deep: 0.02, shorter: 0.28, far: 0.005, long: 0.014, winds: true, gloss: 0 }
};
/**
 * The broad ribbon under the hairs of a lock of loose hair: how wide it is to either side of the
 * lock's line, as a share of how far apart locks are rooted; how many times that it is at its
 * tip, where the lock has spread; how much of the hair's colour it has (it is the hair that is not seen hair by hair, in the
 * shade of what lies over it); where across it, from its middle (0) to its edge (1), it begins to
 * thin and where it is gone; how its edge frays: so many times in a metre, by so much; and how far
 * along the lock it begins to end, give or take so much from one place across it to the next.
 */
const UNDER = { wide: 0.65, tip: 1.15, tone: 0.62, from: 0.4, to: 0.95, frays: 90, frayed: 0.22, ends: 0.55, ragged: 0.2 };
/** How many times as wide as at its root a lock of loose hair is by its tip. */
const SPREADS = 1.9;
/** How much of the shine a smooth thing of its dullness would have a loc keeps. */
const MATTED_SHINE = 0.15;
/**
 * How locs differ. One is thicker or thinner than the rule by so much of itself, and thinner at
 * its tip by so much. Its strands are from so much darker to so much lighter than the hair's
 * colour, and wind round it so far in a metre of it, in radians. One loc is from so much darker to
 * so much lighter than the next, and hair that is as grey as hair gets is so much darker at a
 * loc's tip than at its root.
 */
export const LOC = { varies: 0.2, tapers: 0.22, strands: [0.5, 1.5], winds: 45, tones: [0.8, 1.15], wasDarker: 0.4 } as const;
/** How many points a lock has for each metre of it, and the fewest and most it has. */
const POINTS = { each: 0.011, fewest: 6, most: 34 };

/**
 * How a sleeper's hair is drawn long, or nothing where it is not long: a head with no hair, a
 * crop, and loose hair short enough to stand as a crop does. `most` is the most layers a crop is
 * drawn in at this fineness: hair worn long is drawn in fewer ribbons, and fewer sides, as that falls.
 */
export function longOf(hair: Hair, most = 28): Long | null {
  if (hair.density <= 0 || hair.lengthCm <= 0) return null;
  if (hair.style === 'short-crop' || hair.style === 'shaved' || hair.style === 'cornrows') return null;
  const length = hair.lengthCm / 100;
  const full = Math.min(1, Math.max(0, hair.density));
  const stepsFor = (long: number): number => Math.max(POINTS.fewest, Math.min(POINTS.most, Math.round(long / POINTS.each)));
  const fine = Math.min(1, most / 28);
  if (hair.style === 'loose') {
    // Hair short enough to stand is a crop, and so is coily hair worn loose at any length: it does not hang, it stands out all round.
    if (length <= LONGEST || hair.type === 'coily') return null;
    const kind = LOOSE[hair.type];
    const hangs = length * kind.shorter;
    return {
      kind: 'loose',
      length: hangs,
      uneven: 0.14,
      apart: 0.0155,
      fall: {
        steps: stepsFor(hangs),
        stiff: kind.stiff,
        thick: 0.0016,
        deep: kind.deep * (0.5 + 0.5 * full),
        stands: kind.stands,
        parted: [-0.03, 0.03],
        combed: 0.085,
        wanders: 0.03
      },
      strands: Math.max(4, Math.round((9 + 9 * full) * fine)),
      wide: 0.0011,
      wave: { far: kind.far, long: kind.long, winds: kind.winds },
      gloss: kind.gloss,
      sides: 0,
      shade: 1 - 0.8 * (0.4 + 0.6 * full),
      lies: 0.002 + 0.003 * full,
      under: { length: 0.004, layers: 4, across: 330, thick: 0.4, wind: 0.06, turns: 0.1, density: Math.min(1, 0.5 + 0.5 * full) }
    };
  }
  // A loc is as thick as a finger, or a little less; a braid is thinner, and there are more of them.
  const matted = hair.style === 'locs';
  const thick = matted ? 0.0034 + 0.0014 * full : 0.0024 + 0.0008 * full;
  return {
    kind: matted ? 'matted' : 'plaited',
    length,
    uneven: matted ? 0.16 : 0.06,
    apart: (matted ? 0.021 : 0.0165) + 0.006 * (1 - full),
    fall: {
      steps: stepsFor(length),
      stiff: matted ? 0.8 : 0.66,
      thick,
      deep: 0.011,
      stands: 0.1,
      parted: [-0.03, 0.03],
      combed: 0.07,
      wanders: matted ? 0.09 : 0.05
    },
    strands: 0,
    wide: 0,
    wave: { far: 0, long: 1, winds: false },
    gloss: 0,
    sides: most >= 28 ? 8 : most >= 16 ? 7 : 5,
    shade: 1 - (matted ? 0.7 : 0.45) * (0.4 + 0.6 * full),
    lies: 2 * thick,
    // Between locs there is new growth, short and close. A braid takes all the hair of its patch: between braids is scalp.
    under: matted ? { length: 0.002, layers: 3, across: 200, thick: 0.34, wind: 0.3, turns: 0.4, density: 0.45 + 0.4 * full } : null
  };
}

/** Hair worn long on a head. */
export interface Tresses {
  /** What to add to the head's joint: it goes where the skull goes. */
  readonly group: THREE.Group;
  /** How deep the hair lies on the scalp, in metres: for whatever is worn over it. */
  readonly lies: number;
  /** Half the thickness of a lock: what is worn over the hair holds a lock's middle that share of this off the skin that it lets hair keep. */
  readonly thick: number;
  /** Hangs the hair among what is round the head now. */
  hang(among: Omit<Among, 'head'>): void;
  dispose(): void;
}

/** The sites round the head's widest level: the head's middle is between them. */
const LEVEL = ['Fpz', 'Oz', 'T7', 'T8'] as const;
/** How far past the edge of what presses it hair comes back to its full depth, in metres. */
const SPRINGS_BACK = 0.006;
/** How much of what falls on it the outside of a hair gives back, seen straight on. */
const OUTSIDE = 0.046;
/**
 * A hair's two highlights: the light given back by its outside, which is the light's own colour
 * and lies a little toward the tip, and the light that has been through the hair and back, which
 * is the hair's colour and lies toward the root, broader. For each, how far along the hair it is
 * moved and how narrow it is.
 */
const LOBES = { outside: { moved: -0.08, narrow: 70, much: 0.3 }, through: { moved: 0.14, narrow: 12, much: 1.6 } };
/**
 * The foot of a rope, where the hair of its own patch of scalp is gathered into it: how wide it
 * is against the room the rope has, how flat it lies, and how far along the rope it has become
 * the rope. The last in metres.
 */
const FOOT = { wide: 0.55, flat: 0.4, long: 0.022 };

/** A lock's line at a place along it, as the points of what is drawn find it: where it is, the way it goes, and the way off what it lies on. */
function lineAt(
  points: THREE.DataTexture,
  ways: THREE.DataTexture,
  steps: number,
  rope: THREE.Node<'float'>,
  along: THREE.Node<'float'>
): { at: THREE.Node<'vec3'>; goes: THREE.Node<'vec3'>; off: THREE.Node<'vec3'> } {
  const row = int(rope);
  const place = along.clamp(0, 1).mul(steps);
  const from = floor(place).min(steps - 1);
  const share = place.sub(from);
  const pointAt = (which: THREE.Node<'float'>): THREE.Node<'vec3'> =>
    textureLoad(points, ivec2(int(which.clamp(0, steps)), row)).xyz as unknown as THREE.Node<'vec3'>;
  const wayAt = (which: THREE.Node<'float'>): THREE.Node<'vec3'> =>
    textureLoad(ways, ivec2(int(which.clamp(0, steps)), row)).xyz as unknown as THREE.Node<'vec3'>;
  // A smooth line through the points: between two of them it bends as the points before and after say.
  const [before, here, next, after] = [pointAt(from.sub(1)), pointAt(from), pointAt(from.add(1)), pointAt(from.add(2))];
  const first = next.sub(before).mul(0.5);
  const second = before.sub(here.mul(2.5)).add(next.mul(2)).sub(after.mul(0.5));
  const third = here.mul(1.5).sub(before.mul(0.5)).sub(next.mul(1.5)).add(after.mul(0.5));
  const twice = share.mul(share);
  const at = here
    .add(first.mul(share))
    .add(second.mul(twice))
    .add(third.mul(twice.mul(share)));
  const goes = normalize(
    first
      .add(second.mul(share.mul(2)))
      .add(third.mul(twice.mul(3)))
      .add(vec3(0, -1e-7, 0))
  );
  const leans = mix(wayAt(from), wayAt(from.add(1)), share);
  const off = normalize(leans.sub(goes.mul(dot(leans, goes))).add(vec3(1e-7, 0, 0)));
  return { at: at as THREE.Node<'vec3'>, goes: goes as THREE.Node<'vec3'>, off: off as THREE.Node<'vec3'> };
}

/** A surface's way out as it is lit, where it is higher by `height` than the smooth thing it is drawn on, whose way out is `out`: both as the eye sees them. */
const raised = (out: THREE.Node<'vec3'>, height: THREE.Node<'float'>): THREE.Node<'vec3'> =>
  Fn(() => {
    const across = dFdx(positionView);
    const down = dFdy(positionView);
    const first = cross(down, out);
    const second = cross(out, across);
    const area = dot(across, first);
    const slope = first
      .mul(dFdx(height))
      .add(second.mul(dFdy(height)))
      .mul(sign(area));
    return normalize(out.mul(abs(area)).sub(slope));
  })() as THREE.Node<'vec3'>;

/** How much of its depth hair keeps at a place, under what presses it: all of it where nothing does. `further` is how much further from the edge of what presses it the hair comes back to its full depth, in metres. */
const keptUnder = (pressed: Pressed, at: THREE.Node<'vec3'>, further = 0): THREE.Node<'float'> =>
  mix(
    pressed.keeps,
    float(1),
    smoothstep(pressed.half, pressed.half.add(SPRINGS_BACK + further), at.sub(pressed.centre).dot(pressed.normal).sub(pressed.height).abs())
  ) as THREE.Node<'float'>;

/**
 * How a mass of hairs gives light back. A hair is lit all round its length, so how bright it is
 * goes by the angle between the hair and the light, and not by which way a surface faces; the
 * mass of hair is brighter on the side toward the lamp; and each hair has its two highlights,
 * which lie across the hairs as bands.
 */
class HairLighting extends THREE.PhongLightingModel {
  constructor(
    private readonly goes: THREE.Node<'vec3'>,
    private readonly gloss: THREE.Node<'float'>,
    private readonly tint: THREE.Node<'vec3'>
  ) {
    super(false);
  }

  override direct({ lightDirection, lightColor, reflectedLight }: Parameters<THREE.PhongLightingModel['direct']>[0]): void {
    const toLight = lightDirection as THREE.Node<'vec3'>;
    const light = lightColor as THREE.Node<'vec3'>;
    const along = this.goes.dot(toLight);
    const round = along.mul(along).oneMinus().max(0).sqrt();
    const faces = normalView.dot(toLight).mul(0.6).add(0.4).max(0);
    const lit = light.mul(round).mul(faces);
    (reflectedLight.directDiffuse as THREE.Node<'vec3'>).addAssign(lit.mul(diffuseColor.rgb).mul(1 / Math.PI));
    const half = toLight.add(positionViewDirection).normalize();
    const lobe = (moved: number, narrow: number): THREE.Node<'float'> => {
      const leaning = this.goes.add(normalView.mul(moved)).normalize().dot(half);
      return leaning
        .mul(leaning)
        .oneMinus()
        .max(0)
        .sqrt()
        .pow(narrow)
        .mul(smoothstep(-1, 0, leaning))
        .mul((narrow / 2 + 1) / (4 * Math.PI)) as THREE.Node<'float'>;
    };
    const outside = lobe(LOBES.outside.moved, LOBES.outside.narrow).mul(OUTSIDE * LOBES.outside.much);
    const through = this.tint.mul(lobe(LOBES.through.moved, LOBES.through.narrow));
    (reflectedLight.directSpecular as THREE.Node<'vec3'>).addAssign(light.mul(faces).mul(this.gloss).mul(through.add(outside)));
  }
}

/** The material of loose hair: lit as hairs are. */
class HairMaterial extends THREE.MeshPhongNodeMaterial {
  constructor(private readonly lighting: HairLighting) {
    super();
  }

  override setupLightingModel(): THREE.PhongLightingModel {
    return this.lighting;
  }
}

/**
 * Hair worn long on a head: made for the head's skin at rest, and hung when it is told what is
 * round the head. `grows` says where hair grows on the skin's square, `colour` is what a hair
 * gives back, `pressed` is what lies on the hair, and `solid` how much of the hair is drawn, from
 * all of it (1) to none: a head that is looked through has its hair thinned away. Nothing, for a
 * head whose file does not say where its sites are, or on which no hair grows.
 */
export function longOn(
  head: WornOn,
  grows: (u: number, v: number) => number,
  colour: THREE.Color,
  long: Long,
  pressed: Pressed,
  solid?: THREE.Node<'float'>
): Tresses | null {
  const level = LEVEL.map((name) => head.sites[name]);
  if (!head.uvs || level.some((site) => !site)) return null;
  const middle = [0, 1, 2].map((axis) => level.reduce((sum, site) => sum + site![axis]!, 0) / level.length) as [number, number, number];
  const map = headMap(head.positions, head.index, head.uvs, middle, [-60, 90]);
  const roots = rootsOn({ positions: head.positions, index: head.index, uvs: head.uvs }, grows, middle, long.apart, 11);
  if (!roots.length) return null;
  const locks = locksOf(roots, long.length, long.uneven);
  const { steps } = long.fall;
  const lines = { points: new Float32Array(4 * (steps + 1) * locks.length), ways: new Float32Array(4 * (steps + 1) * locks.length) };
  const pictureOf = (numbers: Float32Array): THREE.DataTexture => {
    const picture = new THREE.DataTexture(numbers, steps + 1, locks.length, THREE.RGBAFormat, THREE.FloatType);
    picture.minFilter = THREE.NearestFilter;
    picture.magFilter = THREE.NearestFilter;
    picture.generateMipmaps = false;
    picture.needsUpdate = true;
    return picture;
  };
  const [points, ways] = [pictureOf(lines.points), pictureOf(lines.ways)];

  // What is drawn has no places of its own: each of its points says which lock it goes with, how
  // far along it, and a number of its own, in the room a place would take.
  const [rope, along, own] = [positionGeometry.x, positionGeometry.y, positionGeometry.z] as [
    THREE.Node<'float'>,
    THREE.Node<'float'>,
    THREE.Node<'float'>
  ];
  const line = lineAt(points, ways, steps, rope, along);
  const aside = cross(line.goes, line.off);
  // A rope is as thick as a finger: it comes back to its full thickness further from the edge of what presses it
  // than a hair does, by its own thickness and half as much again. One that did not would stand through that edge.
  const kept = keptUnder(pressed, line.at, long.kind === 'loose' ? 0 : 3 * long.fall.thick);
  const tone = vec3(colour.r, colour.g, colour.b);
  const group = new THREE.Group();
  group.name = 'long hair';
  // It is worked out in the skin's own measure, as the head is at rest, and handed to the skull's joint.
  group.matrixAutoUpdate = false;
  group.matrix.copy(head.toJoint);
  const made: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, casts: boolean): void => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    group.add(mesh);
    made.push({ geometry, material });
  };
  const next = numbers(29);

  if (long.kind === 'loose') {
    // Beside each lock: how far to one side of its line a ribbon lies, how far off what the lock lies on, and which of its two edges a point is.
    const beside = attribute('beside', 'vec3') as THREE.Node<'vec3'>;
    const sheaf = (
      ribbons: { rope: number; aside: number; off: number; own: number; reach: number }[],
      rings: number
    ): THREE.BufferGeometry => {
      const places: number[] = [];
      const besides: number[] = [];
      const index: number[] = [];
      for (const ribbon of ribbons) {
        const from = places.length / 3;
        for (let ring = 0; ring <= rings; ring += 1)
          for (const edge of [-1, 1]) {
            places.push(ribbon.rope, (ring / rings) * ribbon.reach, ribbon.own);
            besides.push(ribbon.aside, ribbon.off, edge);
          }
        for (let ring = 0; ring < rings; ring += 1) {
          const at = from + 2 * ring;
          index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
      geometry.setAttribute('beside', new THREE.Float32BufferAttribute(besides, 3));
      geometry.setIndex(index);
      return geometry;
    };
    // Hairs of one lock wave together, and each a little out of step with the next.
    const turn = along
      .mul((long.length / long.wave.long) * 2 * Math.PI)
      .add(hash(rope.add(0.37)).mul(2 * Math.PI))
      .add(own.mul(0.6));
    // Under what is worn over it the hair is pressed flat, and its waves with it.
    const swell = smoothstep(0.02, 0.3, along).mul(long.wave.far).mul(kept.mul(kept));
    const lifted = long.wave.winds ? cos(turn).mul(0.5).add(0.5).mul(swell) : float(0);
    const middleOf = (wide: THREE.Node<'float'>): THREE.Node<'vec3'> =>
      line.at
        .add(aside.mul(beside.x.mul(wide).add(sin(turn).mul(swell))))
        .add(line.off.mul(beside.y.mul(kept).add(lifted))) as THREE.Node<'vec3'>;
    const out = (transformNormalToView(line.off) as THREE.Node<'vec3'>).toVarying('hairOut').normalize() as THREE.Node<'vec3'>;
    const goes = (modelViewMatrix.mul(vec4(line.goes, 0)).xyz as THREE.Node<'vec3'>)
      .toVarying('hairGoes')
      .normalize() as THREE.Node<'vec3'>;
    const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz as THREE.Node<'vec3'>;

    // Underneath: the hair that is not seen hair by hair. One broad ribbon for each lock, lying flat on what the lock lies on.
    const under = new THREE.MeshLambertNodeMaterial();
    under.name = 'hair underneath';
    under.side = THREE.DoubleSide;
    // It keeps to the lock's own line, and is as much wider toward the lock's tip as the lock has spread.
    under.positionNode = line.at.add(
      aside.mul(beside.z.mul(long.apart * UNDER.wide).mul(mix(float(1), float(UNDER.tip), smoothstep(0.55, 1, along))))
    );
    under.normalNode = out;
    under.colorNode = tone.mul(UNDER.tone);
    // It has no cut edge: it thins to nothing at either side, unevenly, where it begins at the scalp and
    // toward its tip. A broad ribbon with straight edges is a strip of card.
    const frayed = mx_noise_float(vec3(along.mul(long.length * UNDER.frays), rope.mul(3.1), own.mul(7))).mul(UNDER.frayed);
    // Nor is its end cut square: across it the ribbon stops sooner in one place and later in another.
    const ends = mx_noise_float(vec3(beside.z.mul(2.3), rope.mul(5.7), own.mul(3))).mul(UNDER.ragged);
    const whole = float(1)
      .sub(smoothstep(float(UNDER.from).add(frayed), float(UNDER.to).add(frayed), beside.z.abs()))
      .mul(smoothstep(0, 0.05, along))
      .mul(float(1).sub(smoothstep(float(UNDER.ends).add(ends), float(0.97).add(ends), along)));
    under.opacityNode = solid ? whole.mul(solid) : whole;
    under.alphaTest = 0.12;
    under.alphaToCoverage = true;
    add(
      sheaf(
        locks.map((lock, place) => ({ rope: place, aside: 0, off: 0, own: lock.seed, reach: 1 })),
        steps
      ),
      under,
      true
    );

    // Over it: the hairs that are seen, a few to a ribbon, each ribbon turned to face the eye.
    const hairs = new HairMaterial(new HairLighting(goes, float(long.gloss), tone.mul(LOBES.through.much).add(0.002)));
    hairs.name = 'hair';
    hairs.side = THREE.DoubleSide;
    // Hairs of a lock that is not bound spread as they go: by its tip a lock is as wide again as at its root,
    // and lies among its neighbours. Locks that kept their width would hang, and lie on a pillow, as ropes.
    const centre = middleOf(mix(float(1), float(SPREADS), smoothstep(0.05, 1, along)));
    hairs.positionNode = centre.add(normalize(cross(line.goes, eye.sub(centre))).mul(beside.z.mul(long.wide / 2)));
    hairs.normalNode = out;
    // No two hairs are quite the same colour, and hair is darker near its root, where less light reaches.
    hairs.colorNode = tone.mul(hash(own.mul(91.7)).mul(0.5).add(0.75)).mul(mix(float(0.5), float(1), smoothstep(0, 0.12, along)));
    // A ribbon is fullest along its middle and thins to nothing at its edges and at its tip.
    const full = float(1)
      .sub(smoothstep(0.35, 1, beside.z.abs()))
      .mul(float(1).sub(smoothstep(0.9, 1, along.div(own.mul(0.12).add(0.88)))));
    hairs.opacityNode = solid ? full.mul(solid) : full;
    hairs.alphaTest = 0.3;
    hairs.alphaToCoverage = true;
    const ribbons: Parameters<typeof sheaf>[0] = [];
    locks.forEach((_, place) => {
      for (let strand = 0; strand < long.strands; strand += 1)
        ribbons.push({
          rope: place,
          aside: (next() * 2 - 1) * long.apart * 0.8,
          off: next() * 0.9 * long.lies,
          own: next(),
          reach: 1 - 0.3 * next() * next()
        });
    });
    add(sheaf(ribbons, steps), hairs, false);
  } else {
    // Round each lock: a rope. A point of it says how far round the rope it is, as the two parts
    // of a turn; and how many times the rope's own thickness it is from the rope's line there, to
    // the side and off what the rope lies on. Along its length that is once. At its foot the hair
    // of its own patch of scalp is gathered into it: there it is as wide as the patch, lies flat,
    // and reaches as far behind its root as to either side of it.
    const round = attribute('round', 'vec4') as THREE.Node<'vec4'>;
    const rings = 2 * steps;
    const footWide = (FOOT.wide * long.apart) / long.fall.thick;
    const behind = FOOT.wide * long.apart;
    const eased = (from: number, to: number, value: number): number => {
      const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
      return share * share * (3 - 2 * share);
    };
    // The rings of a rope: how far along it each is, as a share of its length. Three of them lie behind its root.
    const alongs = [-1, -0.7, -0.35].map((share) => (share * behind) / long.length);
    for (let ring = 0; ring <= rings; ring += 1) alongs.push(ring / rings);
    const places: number[] = [];
    const rounds: number[] = [];
    const index: number[] = [];
    locks.forEach((lock, place) => {
      const from = places.length / 3;
      for (const share of alongs) {
        const run = share * long.length;
        const foot = 1 - eased(0.35 * FOOT.long, FOOT.long, run);
        const wide = run < 0 ? footWide * Math.sqrt(Math.max(0, 1 - (run / behind) ** 2)) : 1 + (footWide - 1) * foot;
        const flat = run < 0 ? FOOT.flat : 1 + (FOOT.flat - 1) * foot;
        for (let side = 0; side < long.sides; side += 1) {
          const about = (2 * Math.PI * side) / long.sides;
          places.push(place, share, lock.seed);
          rounds.push(Math.cos(about), Math.sin(about), wide, wide * flat);
        }
      }
      // Its tip is closed by one point on its line.
      places.push(place, 1, lock.seed);
      rounds.push(0, 0, 0, 0);
      const last = alongs.length - 1;
      const at = (ring: number, side: number): number => from + ring * long.sides + (side % long.sides);
      for (let ring = 0; ring < last; ring += 1)
        for (let side = 0; side < long.sides; side += 1)
          index.push(
            at(ring, side),
            at(ring, side + 1),
            at(ring + 1, side),
            at(ring, side + 1),
            at(ring + 1, side + 1),
            at(ring + 1, side)
          );
      const tip = from + alongs.length * long.sides;
      for (let side = 0; side < long.sides; side += 1) index.push(at(last, side), at(last, side + 1), tip);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
    geometry.setAttribute('round', new THREE.Float32BufferAttribute(rounds, 4));
    geometry.setIndex(index);

    // How far along the rope a point is, in metres, and how thick the rope is there: uneven along its length, and drawn in at its tip.
    const run = along.max(0).mul(long.length);
    const matted = long.kind === 'matted';
    const lumps = matted ? 0.4 : 0.1;
    // No two locs are of one thickness, and a loc is thinner toward its tip, where it is oldest and most worn. Braids are plaited alike.
    const itsOwn = matted ? mix(float(1 - LOC.varies), float(1 + LOC.varies), hash(own.mul(977).add(3))) : float(1);
    const thick = float(long.fall.thick)
      .mul(itsOwn)
      .mul(
        mx_noise_float(vec3(run.mul(55), own.mul(37), 0.5))
          .mul(lumps)
          .add(1)
      )
      .mul(float(1).sub(smoothstep(0.12, 1, along).mul(matted ? LOC.tapers : 0)))
      .mul(float(1).sub(smoothstep(0.94, 1, along).mul(matted ? 0.45 : 0.7)));
    // Pressed under what is worn over it, a rope is flatter, and no wider.
    const ring = line.off.mul(round.x.mul(round.w).mul(kept)).add(aside.mul(round.y.mul(round.z)));
    // Behind its root the foot lies back along the way the rope sets out.
    // A rope begins a rope's half thickness off the scalp. Under what is worn over it its foot is pressed
    // down with the rest of it: by as much as its thickness is lost there, at its root, and by less along its foot.
    const pressedDown = float(1)
      .sub(kept)
      .mul(float(1).sub(smoothstep(0, FOOT.long / long.length, along)))
      .mul(long.fall.thick);
    const middle = line.at.sub(line.goes.mul(along.min(0).negate().mul(long.length))).sub(line.off.mul(pressedDown));
    // Matted hair is dull all over: it gives back almost none of a lamp's light as a shine, even from a lamp behind
    // it, where a smoother thing shows a bright edge. A braid's strands keep a little of theirs.
    const material = new THREE.MeshPhysicalNodeMaterial({
      roughness: long.kind === 'matted' ? 0.95 : 0.72,
      metalness: 0,
      specularIntensity: long.kind === 'matted' ? MATTED_SHINE : 1
    });
    material.name = 'hair';
    material.positionNode = middle.add(ring.mul(thick));
    const out = (
      transformNormalToView(
        normalize(
          line.off
            .mul(round.x)
            .add(aside.mul(round.y))
            .add(vec3(0, 1e-7, 0))
        )
      ) as THREE.Node<'vec3'>
    )
      .toVarying('ropeOut')
      .normalize() as THREE.Node<'vec3'>;
    if (long.kind === 'matted') {
      // A loc is hair matted together: its surface is rough with it, finely and in lumps.
      const fine = mx_noise_float(vec3(round.x.mul(2.6), round.y.mul(2.6), run.mul(900)));
      const coarse = mx_noise_float(vec3(round.x.mul(1.4).add(own.mul(17)), round.y.mul(1.4), run.mul(190)));
      material.normalNode = raised(out, fine.mul(0.00028).add(coarse.mul(0.0007)));
      // The hairs matted into a loc are not of one colour, and least of all in hair that is going grey: there are
      // strands of the darker and of the lighter down its length. One loc is darker than the next. And hair that
      // has gone grey was darker when its tips grew.
      // A strand winds round its loc as it goes down it, and is as wide on a loc's broad foot as along its length.
      const turn = run.mul(LOC.winds);
      const [wide, deep] = [round.x.mul(round.z), round.y.mul(round.w)];
      const about = vec3(wide.mul(cos(turn)).sub(deep.mul(sin(turn))), wide.mul(sin(turn)).add(deep.mul(cos(turn))), run);
      // Strands finer than the picture can show are left out by degrees: the loc is then of its one colour.
      const seen = (place: THREE.Node<'vec3'>): THREE.Node<'float'> => float(1).sub(fwidth(place).length().mul(0.9)).clamp(0, 1);
      const [clumps, hairs] = [
        about.mul(vec3(4.5, 4.5, 70)).add(vec3(own.mul(31), 0, 0)),
        about.mul(vec3(12, 12, 170)).add(vec3(0, own.mul(13), 0))
      ];
      const strands = mx_noise_float(clumps)
        .mul(seen(clumps))
        .add(mx_noise_float(hairs).mul(0.6).mul(seen(hairs)));
      const strand = mix(float(LOC.strands[0]), float(LOC.strands[1]), smoothstep(-0.5, 0.6, strands));
      const loc = mix(float(LOC.tones[0]), float(LOC.tones[1]), hash(own.mul(613).add(7)));
      const grown = float(1).sub(smoothstep(0.3, 1, along).mul(LOC.wasDarker * Math.min(1, 4 * lightness(colour))));
      material.colorNode = tone
        .mul(coarse.mul(0.25).add(1))
        .mul(strand)
        .mul(loc)
        .mul(grown)
        .add(0.012)
        .mul(mix(float(0.55), float(1), smoothstep(0, 0.1, along)));
    } else {
      // A braid is three strands laid over one another: seen from any side, a column of arrowheads, each a strand as it crosses.
      const pitch = long.fall.thick * 2.4;
      const crossing = fract(run.div(pitch).add(float(1).sub(round.x.abs()).mul(0.5)).add(own.mul(7)));
      const strand = sin(crossing.mul(Math.PI)).max(0).pow(0.6);
      material.normalNode = raised(out, strand.mul(long.fall.thick * 0.32));
      material.colorNode = tone
        .add(0.01)
        .mul(strand.mul(0.6).add(0.4))
        .mul(mix(float(0.6), float(1), smoothstep(0, 0.1, along)));
    }
    if (solid) {
      material.opacityNode = solid;
      material.alphaTest = 0.5;
      material.alphaToCoverage = true;
    }
    add(geometry, material, true);
  }

  return {
    group,
    lies: long.lies,
    thick: long.fall.thick,
    hang(among) {
      hangAll(locks, { ...among, head: map }, long.fall, lines);
      points.needsUpdate = true;
      ways.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      for (const { geometry, material } of made) {
        geometry.dispose();
        material.dispose();
      }
      points.dispose();
      ways.dispose();
    }
  };
}
