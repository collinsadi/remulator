// Short hair, drawn as shells: the scalp drawn again and again, a little further out each time,
// and each time only where a hair passes through that height. Seen together the layers are a
// crop of hair with depth to it, and the eye does not find the layers.
//
// Where hair can grow is the head's: a picture beside its file, red for the scalp and green for
// the brows. How long the hair is, how thick and of what kind is the sleeper's, and can change.
//
// A hair is a small disc in each layer. From one layer to the next the disc moves round a small
// circle, so that a hair of the coily kind winds its way up, and a straight one stands.
import * as THREE from 'three/webgpu';
import {
  Fn,
  abs,
  atan,
  cos,
  float,
  floor,
  fract,
  hash,
  length,
  mix,
  mx_noise_float,
  normalLocal,
  normalView,
  positionGeometry,
  positionLocal,
  sign,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  userData,
  uv,
  vec2,
  vec3
} from 'three/tsl';

/** A sleeper's hair, as the engine has it. */
export interface Hair {
  type: 'straight' | 'wavy' | 'curly' | 'coily';
  style: 'shaved' | 'short-crop' | 'loose' | 'braids' | 'cornrows' | 'locs';
  /** From 0 (none) to 1 (a full head of it). */
  density: number;
  lengthCm: number;
}

/** How a crop of hair is drawn. Lengths are in metres. */
export interface Crop {
  /** How far the hair stands off the skin. */
  length: number;
  /** How many times the scalp is drawn. */
  layers: number;
  /** How many hairs, or locks of them, lie side by side across the skin's square of texture. */
  across: number;
  /** How wide a hair is at its root, as a share of the room it has. */
  thick: number;
  /** How far a hair winds from its root's place by its tip, as a share of the room it has, and how many times round. */
  wind: number;
  turns: number;
  /** The share of the places a hair could grow from that one does. */
  density: number;
  /** How much of each hair lies along the scalp, in metres: hair that bends over is combed back, and from above each is a line. Nothing for hair that stands. */
  lies?: number;
}

/** The longest hair that shells can stand for, in metres: longer hair lies down, and is another kind of thing. */
export const LONGEST = 0.045;
/** Straight and wavy hair stands as far as this, in metres, and bends over past it: of each further length, only this share stands. */
export const BENDS = { from: 0.008, stands: 0.12 };
/** The longest coily hair, worn loose, that shells stand for: as a crop it stands about half as far off the head as it is long. Metres. */
export const FULLEST = 0.16;
/** How far apart the layers of a crop are, in metres, and the most of them that are drawn. */
export const LAYER = 0.0009;
export const MOST_LAYERS = 28;
/** How much each kind of hair winds: the share of its room it strays by, and the turns it makes in a centimetre of length. */
const KINDS: Record<Hair['type'], { wind: number; turnsPerCm: number; across: number; thick: number }> = {
  straight: { wind: 0.05, turnsPerCm: 0.15, across: 330, thick: 0.34 },
  wavy: { wind: 0.14, turnsPerCm: 0.5, across: 280, thick: 0.32 },
  curly: { wind: 0.26, turnsPerCm: 0.9, across: 190, thick: 0.33 },
  // Coily hair grows in locks that wind in rings two or three millimetres across, close enough together to hide the scalp.
  coily: { wind: 0.3, turnsPerCm: 1.3, across: 200, thick: 0.34 }
};
/**
 * Near the scalp the hairs of a crop are pressed together and nothing is seen between them: so
 * much of the hair's height, from the root up, is a mat. Above it the hairs stand apart. How
 * much of the mat's ground is covered goes with how full the head of hair is: this many times it.
 */
const MAT = { deep: 0.45, covers: 1.25, patches: 1.3, thins: 0.45, bevel: 0.35 };
/**
 * What the outside of a hair gives back of any light, whatever colour the hair is: it is why black
 * hair is seen to have a shape. Layers cannot carry a highlight, so the tips, which are what the
 * light reaches, are given this much of it as if it were their colour.
 */
const GLOSS = 0.02;
/**
 * A layer seen nearly along itself, at the head's outline, shows its hairs as dots with nothing
 * between them: pepper on whatever is behind the head. Single hairs are left out there, by
 * degrees, from where a layer is turned so far from the eye to where it is turned further: the
 * mat under them is the outline.
 */
const ALONG = { from: 0.5, to: 0.2 };

/**
 * How a sleeper's hair is drawn as a crop, or nothing where it is not a crop: a shaved head has
 * none to draw, and hair worn long, in braids or in locs is not short hair. Hair worn loose is a
 * crop for as long as it is short enough to stand.
 */
export function cropOf(hair: Hair, most = MOST_LAYERS): Crop | null {
  if (hair.density <= 0 || hair.lengthCm <= 0) return null;
  // Coily hair worn loose stands out from the head at any length: it is drawn as a crop is, only deeper.
  const full = hair.style === 'loose' && hair.type === 'coily';
  const short = hair.style === 'loose' && (full || hair.lengthCm / 100 <= LONGEST);
  if (hair.style !== 'short-crop' && hair.style !== 'shaved' && !short) return null;
  // A shaved head with any length to its hair is stubble: a millimetre or two.
  const length = Math.min(full ? FULLEST : LONGEST, hair.style === 'shaved' ? Math.min(0.002, hair.lengthCm / 100) : hair.lengthCm / 100);
  const kind = KINDS[hair.type];
  // Straight and wavy hair bends over under its own weight once it is long enough to: it lies, and stands little higher for being longer.
  const bends = hair.style !== 'shaved' && (hair.type === 'straight' || hair.type === 'wavy') && length > BENDS.from;
  const upright = bends ? BENDS.from + BENDS.stands * (length - BENDS.from) : length;
  // Hair that winds stands shorter than it is long.
  const stands = upright * (1 - 0.45 * Math.min(1, kind.wind / 0.3));
  return {
    length: stands,
    // No more layers than a tier draws: the same hair, with more room between two layers of it.
    layers: Math.max(3, Math.min(most, MOST_LAYERS, Math.round(stands / LAYER))),
    across: kind.across,
    thick: kind.thick,
    wind: kind.wind,
    turns: kind.turnsPerCm * length * 100,
    density: Math.min(1, 0.35 + 0.65 * hair.density),
    // What does not stand of a hair that has bent over lies along the head.
    ...(bends ? { lies: length - upright } : {})
  };
}

/**
 * How hair that lies is combed. It runs from the front of the head to the back, in rows about
 * the line through the head from front to back: so far apart where the head is widest, in
 * metres, and that far out from the line. A hair runs so much of its room, is so thick, and by
 * its tip has strayed up to so much of a row to one side.
 */
export const COMB = { row: 0.0008, out: 0.085, runs: 0.86, thick: 0.0002, strays: 0.9 };

/**
 * How light a hair's colour is, from 0 (black, or brown) to 1 (grey, or white). Dark hair keeps
 * the light off the scalp and off its own roots; light hair lets it through.
 */
export function lightness(colour: { r: number; g: number; b: number }): number {
  const reflects = 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
  const share = Math.min(1, Math.max(0, (reflects - 0.05) / 0.35));
  return share * share * (3 - 2 * share);
}

/** How much of the shade of dark hair is left under hair that is as light as hair gets. */
const LIGHT_SHADES = 0.25;
/** How much of its colour a hair shows at its root, deep in a crop: dark hair, and hair as light as hair gets. */
const ROOTS = { dark: 0.35, light: 0.75 };

/**
 * A colour that reflects no more than `most` of the light: the same hue, darker. Brows and lashes
 * turn grey later than the head does, and less: on a head of white hair they are grey, not chalk.
 */
export function noLighter(colour: THREE.Color, most: number): THREE.Color {
  const reflects = 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
  return reflects <= most ? colour : colour.clone().multiplyScalar(most / reflects);
}

/** The brows of every sleeper: short hairs that lie close, of the hair's own kind but never long. They are drawn as hairs that lie along the brow: see LIE. */
export const BROWS: Crop = { length: 0.0025, layers: 4, across: 900, thick: 0.42, wind: 0.1, turns: 0.3, density: 0.95 };
/**
 * How a brow's hairs lie. They grow outward from the nose and a little upward, and lie almost
 * flat, so that from in front a hair is a line and not a point. The brow is ruled in rows that
 * run that way, so far apart, and each row in rooms so long: a room has one hair or none, which
 * begins somewhere near the room's inner end and runs so much of its length. All in metres but
 * the tilt, which is radians above level.
 */
export const LIE = { tilt: 0.38, row: 0.0003, room: 0.0046, runs: 0.86, thick: 0.00017, strays: 0.7 };

/**
 * How dark the skin is under a full crop of hair, against bare skin: the hair's own shade lies on
 * it. `light` is how light the hair is, from 0 to 1: grey hair shades the scalp far less than black.
 */
export function shadeUnder(crop: Crop | null, light = 0): number {
  return crop ? 1 - 0.88 * crop.density * Math.min(1, crop.length / 0.006) * (1 - (1 - LIGHT_SHADES) * light) : 1;
}

/** Which of a mesh's triangles have hair on them: those with a corner where the picture says any grows. */
export function grownTriangles(index: ArrayLike<number>, uvs: ArrayLike<number>, grows: (u: number, v: number) => number): Uint32Array {
  const kept: number[] = [];
  for (let at = 0; at + 2 < index.length; at += 3) {
    const corners = [index[at]!, index[at + 1]!, index[at + 2]!];
    if (corners.some((corner) => grows(uvs[2 * corner]!, uvs[2 * corner + 1]!) > 0.03)) kept.push(...corners);
  }
  return Uint32Array.from(kept);
}

/** A picture's pixels, read once, as a function of where on its square: red or green, from 0 to 1. */
export function reader(image: CanvasImageSource & { width: number; height: number }, channel: 0 | 1): (u: number, v: number) => number {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.drawImage(image, 0, 0);
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
  return (u, v) => {
    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(u * canvas.width)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(v * canvas.height)));
    return data[4 * (y * canvas.width + x) + channel]! / 255;
  };
}

/**
 * What lies on a head's hair and presses it down: a band. Hair whose root is no further than
 * `half` from the flat through the head whose way up is `normal`, at `height` along that from
 * `centre`, keeps only `keeps` of its height. All in the measure the skin is kept in, and all
 * numbers that can be set while the hair is drawn. With `half` under nothing, no hair is pressed.
 */
export const nothingPressed = () => ({
  centre: uniform(new THREE.Vector3()),
  normal: uniform(new THREE.Vector3(0, 1, 0)),
  height: uniform(0),
  half: uniform(-1),
  keeps: uniform(1)
});
export type Pressed = ReturnType<typeof nothingPressed>;
/** How far beyond the edge of what presses it hair comes back to its full height, in metres. */
const SPRINGS_BACK = 0.006;

/**
 * A crop of hair on a head's skin: the layers, as meshes that go where the skin goes.
 *
 * `skin` is the mesh that draws the head's skin, `grows` the picture of where hair grows and
 * `channel` which of its colours to read (0 the scalp, 1 the brows), `colour` what a hair
 * reflects, and `crop` how the hair is. The layers share the skin's joints and its faces, so a
 * brow rises with the forehead under it. `pressed` is what lies on the hair, where anything can,
 * and `solid` how much of each hair is drawn, from all of it (1) to none: a head that is looked
 * through has its hair thinned away.
 */
export function cropOn(
  skin: THREE.SkinnedMesh,
  grows: THREE.Texture,
  channel: 0 | 1,
  colour: THREE.Color,
  crop: Crop,
  pressed?: Pressed,
  solid?: THREE.Node<'float'>
): THREE.Group {
  const from = skin.geometry;
  const read = reader(grows.image as CanvasImageSource & { width: number; height: number }, channel);
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(from.attributes)) geometry.setAttribute(name, attribute);
  geometry.morphAttributes = from.morphAttributes;
  geometry.morphTargetsRelative = from.morphTargetsRelative;
  geometry.setIndex(new THREE.BufferAttribute(grownTriangles(from.index!.array, from.attributes.uv!.array, read), 1));
  geometry.boundingSphere = from.boundingSphere;
  geometry.boundingBox = from.boundingBox;
  // How high on the head the line from its front to its back runs, about which hair that lies is combed: a
  // quarter of the way up what has hair on it. In the measure the skin is kept in.
  let [lowest, highest] = [Infinity, -Infinity];
  const places = from.attributes.position!;
  const squares = from.attributes.uv!;
  if ((crop.lies ?? 0) > 0)
    for (let at = 0; at < places.count; at++) {
      if (read(squares.getX(at), squares.getY(at)) < 0.5) continue;
      lowest = Math.min(lowest, places.getY(at));
      highest = Math.max(highest, places.getY(at));
    }
  const middle = Number.isFinite(lowest) ? lowest + 0.25 * (highest - lowest) : 0;

  // How far up the hair this layer is: 0 at the root, 1 at the tip. Each layer is told its own.
  const up = userData('up', 'float') as unknown as THREE.Node<'float'>;
  const grown = (channel === 0 ? texture(grows, uv()).r : texture(grows, uv()).g) as THREE.Node<'float'>;
  // Hair drawn in layers has no highlight of its own: a layer is not a hair's surface, and a
  // highlight worked out on it glitters where no hair would. It takes light as a dull thing does.
  const material = new THREE.MeshLambertNodeMaterial();
  material.name = channel === 0 ? 'hair' : 'brows';
  material.side = THREE.FrontSide;
  // Hair is shorter where it is only coming in, at its line, and lower under what lies on it.
  const stands = pressed
    ? mix(
        pressed.keeps,
        float(1),
        smoothstep(
          pressed.half,
          pressed.half.add(SPRINGS_BACK),
          positionGeometry.sub(pressed.centre).dot(pressed.normal).sub(pressed.height).abs()
        )
      )
    : float(1);
  material.positionNode = positionLocal.add(normalLocal.mul(up.mul(crop.length).mul(grown.mul(0.6).add(0.4)).mul(stands)));

  // The skin's square is divided into rooms, and each room has one hair or none, rooted anywhere
  // in it. Two such divisions, one set half a room off the other, so that no rows show.
  const strand = (shift: number): THREE.Node<'float'> => {
    const place = uv().mul(crop.across).add(shift);
    const room = floor(place);
    const which = room.x.add(room.y.mul(crop.across)).add(shift * 7919);
    const root = vec2(hash(which), hash(which.add(0.37)))
      .sub(0.5)
      .mul(0.7);
    const about = up.mul(crop.turns * 2 * Math.PI).add(hash(which.add(0.71)).mul(2 * Math.PI));
    const strayed = vec2(cos(about), sin(about)).mul(up.mul(0.75).add(0.25).mul(crop.wind));
    const off = length(fract(place).sub(0.5).sub(root).sub(strayed));
    // A hair tapers a little toward its tip, and fewer of them reach the full length.
    // A hair is finest at its tip, and where the hair is only coming in every hair is fine: stubble, and not locks.
    const wide = float(crop.thick)
      .mul(float(1).sub(up.mul(0.72)))
      .mul(smoothstep(0.04, 0.6, grown).mul(0.75).add(0.25));
    const reaches = step(up.mul(0.5), hash(which.add(1.13)));
    const there = step(hash(which.add(2.9)), grown.mul(crop.density));
    return float(1)
      .sub(smoothstep(wide.mul(0.6), wide, off))
      .mul(reaches)
      .mul(there);
  };
  // A brow's hairs lie along it. The brow is ruled by where the skin is on the head at rest, seen from in
  // front: outward from the nose is one way whichever side of the nose a hair is on.
  const lying = (shift: number): THREE.Node<'float'> => {
    const out = positionGeometry.x.abs();
    const along = out.mul(Math.cos(LIE.tilt)).add(positionGeometry.y.mul(Math.sin(LIE.tilt)));
    const across = positionGeometry.y
      .mul(Math.cos(LIE.tilt))
      .sub(out.mul(Math.sin(LIE.tilt)))
      .div(LIE.row)
      .add(shift);
    const row = floor(across);
    // No two rows have their rooms at the same places, and the two sides of the nose are not each other's copy.
    const side = sign(positionGeometry.x).mul(53.7);
    const run = along.div(LIE.room).add(hash(row.add(side).add(shift * 31)).mul(7));
    const which = floor(run)
      .add(row.mul(131.3))
      .add(side)
      .add(shift * 7919);
    // Where the hair is at this layer and at the one under it: it has come that much further along its room.
    const begins = hash(which).mul(0.22);
    const runs = hash(which.add(0.41)).mul(0.25).add(0.75).mul(LIE.runs);
    const here = begins.add(runs.mul(up));
    const under = begins.add(runs.mul(up.sub(1 / crop.layers).max(0)));
    const place = fract(run);
    // A hair is not quite parallel to its neighbours: by its tip it has strayed up to half a row to one side.
    const strays = hash(which.add(1.31)).sub(0.5).mul(LIE.strays).mul(place.sub(begins).div(runs).clamp(0, 1));
    const aside = fract(across)
      .sub(0.5)
      .sub(hash(which.add(0.77)).sub(0.5).mul(0.4))
      .sub(strays);
    const off = vec2(place.sub(place.clamp(under, here)).mul(LIE.room), aside.mul(LIE.row)).length();
    const wide = float(LIE.thick).mul(float(1).sub(up.mul(0.45)));
    const there = step(hash(which.add(2.9)), grown.mul(crop.density));
    return float(1)
      .sub(smoothstep(wide.mul(0.7), wide, off))
      .mul(there);
  };
  // The mat near the scalp: whole where the head of hair is full, in patches where it is thin, and
  // ragged where the hair comes in at its line.
  const matted = (): THREE.Node<'float'> => {
    const patch = mx_noise_float(vec3(uv().mul(crop.across * MAT.patches), 0.5))
      .mul(0.5)
      .add(0.5);
    // Where the hair is only coming in there is no mat: single hairs, and skin between them. And the
    // mat's edge is not a wall: each layer of it stops a little short of the one below.
    const edge = patch
      .mul(1 - MAT.thins)
      .add(MAT.thins)
      .add(up.mul(MAT.bevel));
    return smoothstep(edge.sub(0.05), edge.add(0.05), grown.mul(crop.density * MAT.covers)).mul(step(up, MAT.deep));
  };
  // Hair that has bent over is combed back, and lies: from above a hair is a line, from the front of the
  // head toward the back, rising off the scalp as it goes. The head is ruled in rows about the line through
  // it from front to back, each row in rooms as long as a hair lies, and a room has one hair or none.
  const lies = crop.lies ?? 0;
  const combed = (shift: number): THREE.Node<'float'> => {
    const from = positionGeometry.sub(vec3(0, middle, 0));
    const out = length(from.xy);
    // (Rows and rooms are counted from well below nothing: what tells one from the next is made from whole
    // numbers above nothing.)
    const across = atan(from.x, from.y)
      .mul(COMB.out / COMB.row)
      .add(shift + 1000);
    const row = floor(across);
    const run = positionGeometry.z
      .negate()
      .div(lies)
      .add(hash(row.add(shift * 31)).mul(7))
      .add(64);
    const which = floor(run)
      .add(row.mul(131.3))
      .add(shift * 7919);
    const begins = hash(which).mul(0.22);
    const runs = hash(which.add(0.41)).mul(0.25).add(0.75).mul(COMB.runs);
    const here = begins.add(runs.mul(up));
    const under = begins.add(runs.mul(up.sub(1 / crop.layers).max(0)));
    const place = fract(run);
    const strays = hash(which.add(1.31)).sub(0.5).mul(COMB.strays).mul(place.sub(begins).div(runs).clamp(0, 1));
    const aside = fract(across)
      .sub(0.5)
      .sub(hash(which.add(0.77)).sub(0.5).mul(0.5))
      .sub(strays);
    // Rows are as far apart as they are far out from the line they run about.
    const off = vec2(place.sub(place.clamp(under, here)).mul(lies), aside.mul(out.mul(COMB.row / COMB.out))).length();
    const wide = float(COMB.thick).mul(float(1).sub(up.mul(0.45)));
    const there = step(hash(which.add(2.9)), grown.mul(crop.density));
    return float(1)
      .sub(smoothstep(wide.mul(0.7), wide, off))
      .mul(there);
  };
  const facing = smoothstep(ALONG.to, ALONG.from, normalView.z.abs());
  const hairs =
    channel === 1
      ? Fn(() => lying(0).max(lying(0.37)).max(lying(0.71)))()
      : lies > 0.004
        ? Fn(() => combed(0).max(combed(0.37)).max(combed(0.71)).mul(facing).max(matted()))()
        : Fn(() => strand(0).max(strand(0.5)).mul(facing).max(matted()))();
  material.opacityNode = solid ? hairs.mul(solid) : hairs;
  material.alphaTest = 0.5;
  // The edge of each hair is smoothed by the samples the renderer takes within a pixel: a hair too
  // fine for a pixel is then a faint one, and not a row of dots.
  material.alphaToCoverage = true;
  // Deep in the hair little light arrives: the roots are darker than the tips. And the tips are
  // where the light is given back from the outside of each hair.
  // (Light hair lets the light in: its roots are not much darker than its tips.)
  material.colorNode = vec3(colour.r, colour.g, colour.b)
    .mul(mix(float(mix1(ROOTS.dark, ROOTS.light, lightness(colour))), float(1), up))
    .add(up.mul(GLOSS));

  const layers = new THREE.Group();
  layers.name = material.name;
  for (let layer = 0; layer < crop.layers; layer++) {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.bind(skin.skeleton, skin.bindMatrix);
    mesh.morphTargetInfluences = skin.morphTargetInfluences;
    mesh.morphTargetDictionary = skin.morphTargetDictionary;
    mesh.userData.up = (layer + 1) / crop.layers;
    mesh.frustumCulled = false;
    // Only the outermost layer throws the hair's shadow: one is enough to shade the brow and the ear.
    mesh.castShadow = layer === crop.layers - 1;
    mesh.receiveShadow = true;
    layers.add(mesh);
  }
  return layers;
}

/** A number between two others. */
const mix1 = (from: number, to: number, share: number): number => from + (to - from) * share;

/** How many lashes a lid has. */
export const LASHES = 64;
/**
 * A lower lid's lashes against an upper lid's: so much as wide, so much of the band's length at
 * the most, and so many of them missing. They are fewer, finer and shorter, and a row of them
 * drawn as an upper lid's are is a comb under the eye.
 */
const LOWER_LASHES = { wide: 0.42, long: 0.7, missing: 0.62 };
/** How far below the middle of the eye, in metres, a lash has to be rooted to be a lower lid's. */
const LOWER_FROM = 0.002;

/**
 * The material that draws lashes on the band a head's file has along each lid: fine lines from
 * the lid's edge to the band's far side, each a little different in length and in lean, and
 * tapering to nothing. Across the band its square of texture runs from the nose outward, and
 * along it from a lash's root to its tip. `eyeHeight` is how high the middle of the eyes is on the
 * head at rest, in the band's own measure: what is rooted below it is a lower lid's.
 */
export function lashesOf(colour: THREE.Color, eyeHeight: number | null = null): THREE.MeshLambertNodeMaterial {
  // A lash is a hair: dark, and with no highlight that a band it is drawn on could carry.
  const material = new THREE.MeshLambertNodeMaterial();
  material.name = 'lashes';
  material.side = THREE.DoubleSide;
  material.colorNode = vec3(colour.r, colour.g, colour.b).mul(0.7);
  material.opacityNode = Fn(() => {
    const along = uv().y;
    const place = uv().x.mul(LASHES);
    const which = floor(place);
    const lower = eyeHeight === null ? float(0) : step(positionGeometry.y, eyeHeight - LOWER_FROM);
    // No two lashes are alike: each stands a little to one side of its place, leans its own way as it goes, is
    // of its own thickness and its own length, and one in eight is missing.
    const stands = hash(which.add(0.23)).sub(0.5).mul(0.6);
    const lean = hash(which).sub(0.5).mul(0.9).mul(along);
    const off = abs(fract(place).sub(0.5).sub(stands).sub(lean));
    const wide = mix(float(0.42), float(0.05), along)
      .mul(hash(which.add(0.61)).mul(0.5).add(0.75))
      .mul(mix(float(1), float(LOWER_LASHES.wide), lower));
    const long = hash(which.add(0.5))
      .mul(0.5)
      .add(0.5)
      .mul(mix(float(1), float(LOWER_LASHES.long), lower));
    const reaches = float(1).sub(smoothstep(float(0.55), float(1), along.div(long)));
    const there = step(mix(float(0.125), float(LOWER_LASHES.missing), lower), hash(which.add(0.87)));
    return float(1)
      .sub(smoothstep(wide.mul(0.5), wide, off))
      .mul(reaches)
      .mul(there);
  })();
  material.alphaTest = 0.4;
  material.alphaToCoverage = true;
  return material;
}
