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
  cos,
  float,
  floor,
  fract,
  hash,
  length,
  mix,
  normalLocal,
  positionLocal,
  sin,
  smoothstep,
  step,
  texture,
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
}

/** The longest hair that shells can stand for, in metres: longer hair lies down, and is another kind of thing. */
export const LONGEST = 0.045;
/** How far apart the layers of a crop are, in metres, and the most of them that are drawn. */
export const LAYER = 0.0009;
export const MOST_LAYERS = 28;
/** How much each kind of hair winds: the share of its room it strays by, and the turns it makes in a centimetre of length. */
const KINDS: Record<Hair['type'], { wind: number; turnsPerCm: number; across: number; thick: number }> = {
  straight: { wind: 0.05, turnsPerCm: 0.15, across: 330, thick: 0.34 },
  wavy: { wind: 0.14, turnsPerCm: 0.5, across: 280, thick: 0.32 },
  curly: { wind: 0.26, turnsPerCm: 0.9, across: 190, thick: 0.33 },
  // Coily hair grows in locks that wind in rings a few millimetres across, close enough together to hide the scalp.
  coily: { wind: 0.3, turnsPerCm: 1.3, across: 135, thick: 0.34 }
};

/**
 * How a sleeper's hair is drawn as a crop, or nothing where it is not a crop: a shaved head has
 * none to draw, and hair worn long, in braids or in locs is not short hair.
 */
export function cropOf(hair: Hair): Crop | null {
  if (hair.density <= 0 || hair.lengthCm <= 0) return null;
  if (hair.style !== 'short-crop' && hair.style !== 'shaved') return null;
  // A shaved head with any length to its hair is stubble: a millimetre or two.
  const length = Math.min(LONGEST, hair.style === 'shaved' ? Math.min(0.002, hair.lengthCm / 100) : hair.lengthCm / 100);
  const kind = KINDS[hair.type];
  // Hair that winds stands shorter than it is long.
  const stands = length * (1 - 0.45 * Math.min(1, kind.wind / 0.3));
  return {
    length: stands,
    layers: Math.max(3, Math.min(MOST_LAYERS, Math.round(stands / LAYER))),
    across: kind.across,
    thick: kind.thick,
    wind: kind.wind,
    turns: kind.turnsPerCm * length * 100,
    density: Math.min(1, 0.35 + 0.65 * hair.density)
  };
}

/** The brows of every sleeper: short hairs that lie close, of the hair's own kind but never long. */
export const BROWS: Crop = { length: 0.004, layers: 5, across: 900, thick: 0.42, wind: 0.1, turns: 0.3, density: 0.95 };

/** How dark the skin is under a full crop of hair, against bare skin: the hair's own shade lies on it. */
export function shadeUnder(crop: Crop | null): number {
  return crop ? 1 - 0.88 * crop.density * Math.min(1, crop.length / 0.006) : 1;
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
 * A crop of hair on a head's skin: the layers, as meshes that go where the skin goes.
 *
 * `skin` is the mesh that draws the head's skin, `grows` the picture of where hair grows and
 * `channel` which of its colours to read (0 the scalp, 1 the brows), `colour` what a hair
 * reflects, and `crop` how the hair is. The layers share the skin's joints and its faces, so a
 * brow rises with the forehead under it.
 */
export function cropOn(skin: THREE.SkinnedMesh, grows: THREE.Texture, channel: 0 | 1, colour: THREE.Color, crop: Crop): THREE.Group {
  const from = skin.geometry;
  const read = reader(grows.image as CanvasImageSource & { width: number; height: number }, channel);
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(from.attributes)) geometry.setAttribute(name, attribute);
  geometry.morphAttributes = from.morphAttributes;
  geometry.morphTargetsRelative = from.morphTargetsRelative;
  geometry.setIndex(new THREE.BufferAttribute(grownTriangles(from.index!.array, from.attributes.uv!.array, read), 1));
  geometry.boundingSphere = from.boundingSphere;
  geometry.boundingBox = from.boundingBox;

  // How far up the hair this layer is: 0 at the root, 1 at the tip. Each layer is told its own.
  const up = userData('up', 'float') as unknown as THREE.Node<'float'>;
  const grown = (channel === 0 ? texture(grows, uv()).r : texture(grows, uv()).g) as THREE.Node<'float'>;
  // Hair drawn in layers has no highlight of its own: a layer is not a hair's surface, and a
  // highlight worked out on it glitters where no hair would. It takes light as a dull thing does.
  const material = new THREE.MeshLambertNodeMaterial();
  material.name = channel === 0 ? 'hair' : 'brows';
  material.side = THREE.FrontSide;
  // Hair is shorter where it is only coming in, at its line.
  material.positionNode = positionLocal.add(normalLocal.mul(up.mul(crop.length).mul(grown.mul(0.6).add(0.4))));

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
    const wide = float(crop.thick).mul(float(1).sub(up.mul(0.35)));
    const reaches = step(up.mul(0.5), hash(which.add(1.13)));
    const there = step(hash(which.add(2.9)), grown.mul(crop.density));
    return float(1)
      .sub(smoothstep(wide.mul(0.6), wide, off))
      .mul(reaches)
      .mul(there);
  };
  material.opacityNode = Fn(() => strand(0).max(strand(0.5)))();
  material.alphaTest = 0.5;
  // Deep in the hair little light arrives: the roots are darker than the tips.
  material.colorNode = vec3(colour.r, colour.g, colour.b).mul(mix(float(0.35), float(1), up));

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

/** How many lashes a lid has. */
export const LASHES = 64;

/**
 * The material that draws lashes on the band a head's file has along each lid: fine lines from
 * the lid's edge to the band's far side, each a little different in length and in lean, and
 * tapering to nothing. Across the band its square of texture runs from the nose outward, and
 * along it from a lash's root to its tip.
 */
export function lashesOf(colour: THREE.Color): THREE.MeshLambertNodeMaterial {
  // A lash is a hair: dark, and with no highlight that a band it is drawn on could carry.
  const material = new THREE.MeshLambertNodeMaterial();
  material.name = 'lashes';
  material.side = THREE.DoubleSide;
  material.colorNode = vec3(colour.r, colour.g, colour.b).mul(0.7);
  material.opacityNode = Fn(() => {
    const along = uv().y;
    const place = uv().x.mul(LASHES);
    const which = floor(place);
    // No two lashes are alike: each stands a little to one side of its place, leans its own way as it goes, is
    // of its own thickness and its own length, and one in eight is missing.
    const stands = hash(which.add(0.23)).sub(0.5).mul(0.6);
    const lean = hash(which).sub(0.5).mul(0.9).mul(along);
    const off = abs(fract(place).sub(0.5).sub(stands).sub(lean));
    const wide = mix(float(0.42), float(0.05), along).mul(hash(which.add(0.61)).mul(0.5).add(0.75));
    const reaches = float(1).sub(smoothstep(float(0.55), float(1), along.div(hash(which.add(0.5)).mul(0.5).add(0.5))));
    const there = step(0.125, hash(which.add(0.87)));
    return float(1)
      .sub(smoothstep(wide.mul(0.5), wide, off))
      .mul(reaches)
      .mul(there);
  })();
  material.alphaTest = 0.4;
  return material;
}
