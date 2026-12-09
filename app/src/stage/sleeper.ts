// A sleeper on the stage: the file the asset build writes, with everything that is drawn by
// rule put on it, and a small handle to move it by.
//
// The file holds a head, or a whole sleeper: a head on a body, dressed. What is drawn by rule is
// the hair, the brows and the lashes, the swell of each cornea under a closed lid, and the clear
// front of each eye. What moves it is a pose for the whole body, a turn of the head and of the
// eyes on top of that, and the faces the head can make.
//
// Nothing here decides what is shown. It is told, and draws that.
import * as THREE from 'three/webgpu';
import {
  float,
  materialClearcoat,
  materialRoughness,
  mix,
  normalLocal,
  normalView,
  positionGeometry,
  positionLocal,
  smoothstep,
  texture,
  uniform,
  uv,
  vec4
} from 'three/tsl';
import { arrive } from './arriving';
import type { Arrived, Arriving } from './arriving';
import { loadBed } from './bedding';
import { DRAWN_IN } from './binding';
import { letOut, swelling } from './breathing';
import type { Bed, Piece } from './bedding';
import { clothOf } from './cloth';
import { CREASED_AT, RESTS, WAIST, creased, creasedBy, unbent } from './creases';
import type { Bend, Bentness } from './creases';
import type { EyeShape } from './cornea';
import { eyesOf, lidEdges } from './eyes';
import type { EyeShade } from './eyes';
import { BROWS, cropOf, cropOn, lashesOf, lightness, noLighter, nothingPressed, reader, shadeUnder } from './hair';
import type { Crop } from './hair';
import type { Hair } from './hair';
import { longOf, longOn } from './long-hair';
import type { Long, Tresses } from './long-hair';
import { lidsOverCorneas } from './lids';
import type { LidEye } from './lids';
import { skinOf } from './skin';
import { TIERS } from './tiers';
import type { Tier } from './tiers';
import { descriptionReader, pictureOf } from './files';

const RADIANS = Math.PI / 180;
/** The materials of what a sleeper wears, by the names a sleeper's file gives them. */
const CLOTHES: readonly string[] = ['top', 'trousers'];

/**
 * The pieces of a sleeper that hold a duvet up while they turn over under it: from one joint to
 * another, and how thick the sleeper is about that line, in metres. A foot runs from its joint,
 * at the ankle, to its toes: where those are from the joint, as the sleeper stands at rest.
 */
const UNDER_DUVET: readonly (readonly [from: string, to: string, radius: number, beyond?: readonly [number, number, number]])[] = [
  ['root', 'spine03', 0.16],
  ['spine03', 'neck', 0.16],
  ['shoulder01_L', 'shoulder01_R', 0.12],
  ['upperleg01_L', 'upperleg01_R', 0.14],
  ...(['L', 'R'] as const).flatMap(
    (side) =>
      [
        [`upperleg01_${side}`, `lowerleg01_${side}`, 0.1],
        [`lowerleg01_${side}`, `foot_${side}`, 0.07],
        [`foot_${side}`, `foot_${side}`, 0.07, [0, -0.04, 0.18]],
        [`upperarm01_${side}`, `lowerarm01_${side}`, 0.075],
        [`lowerarm01_${side}`, `wrist_${side}`, 0.06],
        // A hand's fingers reach past its knuckles: it is given their length in its thickness.
        [`wrist_${side}`, `finger3-1_${side}`, 0.09]
      ] as const
  )
];
/**
 * The pieces of the body that long hair lies on and does not pass through: for each, the joints
 * at its ends and how thick it is with what is worn on it, in metres. The neck, the trunk from
 * the chest up, the shoulders from one arm to the other, and each upper arm.
 */
const UNDER_HAIR: readonly (readonly [from: string, to: string, radius: number])[] = [
  ['neck', 'head', 0.056],
  ['spine01', 'neck', 0.088],
  ['spine02', 'spine01', 0.112],
  ['upperarm01_L', 'upperarm01_R', 0.068],
  ['upperarm01_L', 'lowerarm01_L', 0.052],
  ['upperarm01_R', 'lowerarm01_R', 0.052]
];
/** Hair is hung again when the way things fall has turned by more than this against the head, or a piece of the body has moved by more than this many metres. */
const HANGS_AGAIN = 0.002;

/**
 * A limb that moves in sleep: one leg is drawn up. Its thigh goes so much of the way from where
 * it lies to where it is when the sleeper sits, and its knee bends twice as far, so that the foot
 * stays on the bed. The joints that do it, with `S` for the side (the leg that lies uppermost, or
 * the left of one who lies on their back or their front), and how many times that share each goes.
 */
const DRAWN_UP = 0.3;
const LEG = [
  ['upperleg01_S', 1],
  ['lowerleg01_S', 2]
] as const;
/** The pose a leg is drawn up toward, and the pose in which the left leg lies under the right. */
const SITS = 'upright';
const ON_THE_LEFT = 'left';
/** Over what share of a turn the duvet comes to be held up by the sleeper, and over what share at its end it settles again. */
const TAKES_UP = 0.15;

/** One of the ways a sleeper lies, as the file of poses beside the sleeper's own tells it. */
export interface Pose {
  /** For every joint that turns: an axis times an angle in radians, in the axes the joints above have left it in. */
  turns: Readonly<Record<string, readonly [number, number, number]>>;
  /** Added to where the first joint stands: it sets the sleeper down on the level of Y = 0. */
  move: readonly [number, number, number];
  /** For one who sits: how high the top of the seat is above the floor. */
  seat?: number;
}

/** Where hair grows on a head, as its file says. */
interface Grown {
  grows: string;
  colour: [number, number, number];
}

export interface SleeperOptions {
  /** False to leave the lids as the faces alone put them, without the swell of the cornea under them. */
  lids?: boolean;
  /** Told how much of the sleeper's files has come, while they come, where the pack lists them. */
  arriving?: (now: Arriving) => void;
  /** Gives up the files that have not yet come: the sleeper then does not come either. */
  signal?: AbortSignal;
  /** How finely the sleeper is drawn: as on a laptop, where nothing is said. */
  tier?: Tier;
}

/**
 * The skin over the skull of a head that is looked into: how much of it is left where it is seen
 * straight on, how much more at its outline, and how sharply the one goes over into the other;
 * and how far above the level of the brow and the ears it begins to fade, and is as faint as it
 * gets. Metres.
 */
const GHOST = { through: 0.05, edge: 0.55, sharp: 2.5, from: 0.012, to: 0.034, colour: 0xd9d3cb };
/** The sites that mark the level the skull's dome rises from: in front, behind, at the left and at the right. */
const DOME = ['Fpz', 'Oz', 'T7', 'T8'] as const;
/** How dark the scalp is where its hair is looked through, against bare skin. */
const SCALP_SEEN = 0.62;
/** How dark the scalp of a head shaved clean is where hair would grow, against bare skin. */
const SHAVEN = 0.9;
/** The most of the light that brows and lashes give back, whatever the hair on the head does: they go grey later than it, and less. */
const GREYS = { brows: 0.16, lashes: 0.07 };

/** What something worn on a head needs of the head. All of it is the head at rest, in the measure its skin is kept in. */
export interface WornOn {
  /** The joint the skull goes with, and the way from the skin's own measure to that joint's. */
  joint: THREE.Object3D;
  toJoint: THREE.Matrix4;
  /** The skin: its points, three numbers each; its triangles, three points each; and its points' places on its square of texture. */
  positions: ArrayLike<number>;
  index: ArrayLike<number>;
  uvs: ArrayLike<number> | null;
  /** Where the head's file has each of the standard sites. */
  sites: Readonly<Record<string, readonly [number, number, number]>>;
  /** How deep the hair is, in metres, at a place on the skin's square: as the head wears its hair now. */
  hair(uv: readonly [number, number]): number;
  /**
   * Says what lies on the hair and presses it down, or that nothing does: hair rooted no further
   * than `half` from the flat through the head whose way up is `normal`, at `height` along that
   * from `centre`, keeps `keeps` of its height.
   */
  press(
    under: {
      centre: readonly [number, number, number];
      normal: readonly [number, number, number];
      height: number;
      half: number;
      keeps: number;
    } | null
  ): void;
}

export interface Sleeper {
  /** What to add to a scene. */
  readonly scene: THREE.Group;
  /** The joints, by the names the file gives them. */
  readonly joints: ReadonlyMap<string, THREE.Object3D>;
  /** The poses the file of poses holds, by name. None for a head alone. */
  readonly poses: Readonly<Record<string, Pose>>;
  /** The faces the head can make, by name. */
  readonly faces: readonly string[];
  /** How far each face is turned up, from 0 to 1. A face not named is not made. */
  setFaces(weights: Readonly<Record<string, number>>): void;
  /**
   * Puts the sleeper in a pose, or at rest with nothing. Gives back the pose, or nothing if there
   * is none of that name. A sleeper who lies, lies in bed: the bed is shown for a pose it has a
   * shape for, and for no other. With a second pose the sleeper is put somewhere on the way from
   * the first to it: `by` is how far, from 0 to 1.
   */
  setPose(name: string | null, toward?: string, by?: number): Pose | null;
  /**
   * How full the chest is, and the abdomen, each from 0 to 1. Both swell the body and what it
   * wears, and the chest lifts the duvet over one who lies under it.
   */
  setBreath(full: number, belly?: number): void;
  /** True while the sleeper is in a pose the bed is shown for. */
  readonly inBed: boolean;
  /** The room the mattress of the sleeper's bed takes up, in the axes a lying sleeper is set down in. Nothing for a sleeper with no bed. */
  readonly mattress: THREE.Box3 | null;
  /** How light the skin of the head is: the share of the light it gives back, over the whole of its picture. Nothing for a head with no picture of its skin. */
  readonly skin: number | null;
  /**
   * Has the hair of the head looked through, from not at all (0) to altogether (1): it is thinned
   * away, and the scalp is seen. Brows and lashes stay: the face is as it was.
   */
  setThrough(share: number): void;
  /** The head, for what is worn on it. Nothing for a sleeper whose file does not say where its head's sites are. */
  readonly head: WornOn | null;
  /** Turns the head on top of the pose, in degrees: to the sleeper's left, up, and tilted toward the left shoulder. */
  setTurn(left: number, up: number, tilt?: number): void;
  /** How far the face is flushed, from 0 to 1: more blood shows where a face flushes. */
  setFlush(full: number): void;
  /** How far a limb is moved, from 0 to 1: one who lies draws a leg up, and the duvet rises over it. */
  setLimb(moved: number): void;
  /**
   * Has the head looked into, so far, from 0 to 1: the skin over the skull fades to a faint shell.
   * The face stays. The hair is another matter: see `setThrough`.
   */
  setInside(share: number): void;
  /** Turns both eyes, in degrees: to the sleeper's left, and up. */
  setGaze(left: number, up: number): void;
  /** Gives the head its hair, or none. Brows and lashes stay. */
  setHair(hair: Hair | null): void;
  /** How the head's hair is drawn now: not at all, as a crop that stands, or as hair worn long, that hangs. */
  readonly hair: 'none' | 'crop' | 'long';
  /** To be called before each frame is drawn: the lids are told where the eyes now point. */
  beforeFrame(): void;
  /** The room the sleeper takes up as it is posed. */
  reach(): THREE.Box3;
  /**
   * Where the sleeper's feet are on the floor, as it is posed: for each foot the heel and the
   * toes, as X and Z. What stands on a floor darkens it close about where it stands.
   */
  stands(): [heelX: number, heelZ: number, toeX: number, toeZ: number][];
  /**
   * Lets go of all that was made of the sleeper: its shapes, its surfaces, its pictures, its hair
   * and its bed. For a sleeper who has been taken out of the scene, and is not drawn again.
   */
  dispose(): void;
}

/** How far a body's skin may be toned toward its head's: no part of its colour is taken by less than the least of these, or by more than the most. */
const TONED = { least: 0.45, most: 1.6 };

/**
 * The colour of a skin's picture: the mean of what it gives back of red, green and blue light,
 * each as a share, counted over a small copy of it and only where there is skin (a picture's
 * unused corners are black). Nothing where there is no picture.
 */
function toneOf(material: THREE.MeshStandardMaterial): [number, number, number] | null {
  // A picture that is sent packed cannot be read here: its tone was read when it was packed, and is said with it.
  const said = (material.userData as { tone?: unknown }).tone;
  if (Array.isArray(said) && said.length === 3 && said.every((part) => typeof part === 'number')) return said as [number, number, number];
  const image = material.map?.image as CanvasImageSource | undefined;
  if (!image || (material.map as THREE.CompressedTexture).isCompressedTexture) return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) return null;
  pen.drawImage(image, 0, 0, size, size);
  const { data } = pen.getImageData(0, 0, size, size);
  // The picture is kept as the eye sees it: what a surface gives back is the square of that, or nearly.
  const lit = (value: number): number => (value <= 10.31 ? value / 3294.6 : ((value / 255 + 0.055) / 1.055) ** 2.4);
  const sum = [0, 0, 0];
  let count = 0;
  for (let at = 0; at < data.length; at += 4) {
    const [red, green, blue] = [lit(data[at]!), lit(data[at + 1]!), lit(data[at + 2]!)];
    if (0.2126 * red + 0.7152 * green + 0.0722 * blue < 0.004) continue;
    sum[0]! += red;
    sum[1]! += green;
    sum[2]! += blue;
    count += 1;
  }
  return count ? [sum[0]! / count, sum[1]! / count, sum[2]! / count] : null;
}

/**
 * Loads a sleeper, or a head alone, from the file at an address, with its picture of where hair
 * grows and its poses from beside it. A file that holds neither is given back as it is, to be looked at.
 */
export async function loadSleeper(
  address: string,
  { lids = true, arriving, signal, tier = TIERS.fine }: SleeperOptions = {}
): Promise<Sleeper> {
  const files = await arrive(address, arriving ?? (() => undefined), signal);
  try {
    return await read(address, lids, files, tier);
  } finally {
    // What has been read is kept by what read it: the bytes it was read from are let go.
    files?.dispose();
  }
}

/** Reads a sleeper from the file at an address. `files` is what of it has arrived already, if it was fetched ahead. */
async function read(address: string, lids: boolean, files: Arrived | null, tier: Tier): Promise<Sleeper> {
  const beside = (name: string): string => address.replace(/[^/]+$/, name);
  const manager = files?.manager;
  const file = await descriptionReader(manager).loadAsync(address);
  const scene = file.scene;

  scene.traverse((node) => {
    node.castShadow = true;
    node.receiveShadow = true;
    // Whether a mesh on joints is in view is worked out once, for the pose it is first drawn in:
    // a sleeper who then lies down would be left out where they sat. A sleeper is what is looked
    // at, and is always drawn.
    if ((node as THREE.SkinnedMesh).isSkinnedMesh) node.frustumCulled = false;
    // The clear front of an eye adds the light it throws back to what lies behind it, and nothing else:
    // it has no colour of its own to lay over the iris, and it throws no shadow.
    const front = (node as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (front?.name === 'cornea') {
      front.color.set(0x000000);
      front.opacity = 1;
      // Wet, and not a mirror: a lamp shows in it as a soft point of light, large enough to be seen.
      front.roughness = 0.14;
      front.transparent = true;
      front.depthWrite = false;
      front.blending = THREE.AdditiveBlending;
      node.castShadow = false;
    }
  });

  // The pictures that are read from beside the file, to be let go with the sleeper: a surface may read one where
  // nothing that looks through the surface afterwards can find it.
  const fromBeside: THREE.Texture[] = [];
  // The joints, from the skins themselves: a mesh and a joint may share a name.
  const joints = new Map<string, THREE.Object3D>();
  const morphed: THREE.Mesh[] = [];
  const faces: string[] = [];
  scene.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh) for (const bone of mesh.skeleton.bones) joints.set(bone.name, bone);
    if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      morphed.push(mesh);
      for (const name of Object.keys(mesh.morphTargetDictionary)) if (!faces.includes(name)) faces.push(name);
    }
  });
  const rest = new Map<THREE.Object3D, THREE.Vector3>();
  for (const joint of joints.values()) rest.set(joint, joint.position.clone());

  // How far each joint that creases a garment is bent, from 0 to 1: told again whenever the sleeper is posed.
  const bent = new Map<string, Bentness>();
  const bentAt = (name: string): Bentness => {
    const told = bent.get(name) ?? unbent();
    bent.set(name, told);
    return told;
  };
  /** Where a joint is at rest, in the measure the points of a mesh that is skinned to it are kept in. Nothing, for a joint the mesh is not skinned to. */
  const restIn = (skinned: THREE.SkinnedMesh, name: string): THREE.Vector3 | null => {
    const index = skinned.skeleton.bones.findIndex((bone) => bone.name === name);
    if (index < 0) return null;
    return new THREE.Vector3()
      .setFromMatrixPosition(new THREE.Matrix4().copy(skinned.skeleton.boneInverses[index]!).invert())
      .applyMatrix4(skinned.bindMatrixInverse);
  };
  // How full the chest and the abdomen are, from 0 to 1: told again with every breath. And how far the face is flushed.
  const [chestFull, bellyFull, flushFull] = [letOut(), letOut(), letOut()];
  /** A body, or what is worn over it, rises with the breath where the chest and the abdomen are under it. */
  const breathes = (skinned: THREE.SkinnedMesh): void => {
    if (!skinned.isSkinnedMesh) return;
    const [upper, lower, belly] = [restIn(skinned, 'spine01'), restIn(skinned, 'spine02'), restIn(skinned, 'spine04')];
    if (!upper || !lower || !belly) return;
    const trunk = { chest: [upper.toArray(), lower.toArray()] as const, belly: belly.toArray() };
    (skinned.material as THREE.NodeMaterial).positionNode = positionLocal.add(normalLocal.mul(swelling(trunk, chestFull, bellyFull)));
  };
  /** Where a garment creases: at each joint of the list that it is skinned to, in the measure its own points are kept in. */
  const bendsOf = (garment: THREE.SkinnedMesh): Bend[] => {
    if (!garment.isSkinnedMesh) return [];
    const at = (name: string): THREE.Vector3 | null => restIn(garment, name);
    /** A way across a limb: `toward`, with what of it lies along the limb taken out. */
    const acrossLimb = (toward: readonly [number, number, number], along: THREE.Vector3): THREE.Vector3 => {
      const way = new THREE.Vector3(...toward);
      return way.addScaledVector(along, -way.dot(along)).normalize();
    };
    const bends: Bend[] = [];
    const hips: THREE.Vector3[] = [];
    for (const side of ['L', 'R']) {
      for (const { joint, next, inside, ...crease } of CREASED_AT) {
        const [name, from, to] = [joint.replace('_S', `_${side}`), at(joint.replace('_S', `_${side}`)), at(next.replace('_S', `_${side}`))];
        if (!from || !to) continue;
        const along = to.clone().sub(from).normalize();
        if (joint.startsWith('upperleg')) hips.push(from);
        bends.push({
          ...crease,
          at: from.toArray(),
          along: along.toArray(),
          inside: acrossLimb(inside, along).toArray(),
          bent: bentAt(name)
        });
        // A trouser leg comes to rest above the foot, bent or not.
        if (next.startsWith('foot'))
          bends.push({
            ...RESTS,
            at: to.clone().addScaledVector(along, -RESTS.above).toArray(),
            along: along.toArray(),
            inside: acrossLimb([0, 0, 1], along).toArray(),
            bent: float(1)
          });
      }
    }
    // The waist of one who sits is creased as far as the hips are bent.
    if (hips.length === 2)
      bends.push({
        ...WAIST,
        at: hips[0]!
          .clone()
          .add(hips[1]!)
          .multiplyScalar(0.5)
          .add(new THREE.Vector3(0, WAIST.above, 0))
          .toArray(),
        along: [0, 1, 0],
        inside: [0, 0, 1],
        bent: bentAt('waist')
      });
    return bends;
  };

  // The head is the node that says how its eyes are shaped. Its skin is drawn by a material that
  // can be given steps of its own: the one the file gives it, as a node material.
  const lidEyes: [THREE.Object3D, LidEye][] = [];
  // How light the head's skin is, and of what colour, once its picture has been looked at.
  let light: number | null = null;
  let headTone: readonly [number, number, number] | null = null;
  // Which way the top of the head is, and the balls of the eyes, which are shaded by the lids over them.
  const crown = new THREE.Vector3(0, 1, 0);
  const shaded: EyeShade[] = [];
  const heads: { node: THREE.Object3D; skin: THREE.SkinnedMesh; material: THREE.MeshSSSNodeMaterial }[] = [];
  const pending: Promise<void>[] = [];
  scene.traverse((node) => {
    const shapes = (node.userData as { eyes?: Record<string, EyeShape> }).eyes;
    if (!shapes) return;
    const told: LidEye[] = [];
    for (const [side, shape] of Object.entries(shapes)) {
      const joint = joints.get(`${side}_eye`);
      if (!joint) continue;
      const eye: LidEye = { shape, centre: new THREE.Vector3(), ahead: new THREE.Vector3(0, 0, 1), straight: new THREE.Vector3(0, 0, 1) };
      told.push(eye);
      lidEyes.push([joint, eye]);
    }
    node.traverse((part) => {
      const mesh = part as THREE.Mesh;
      if (!mesh.isMesh || (mesh.material as THREE.Material | undefined)?.name !== 'eye' || !told.length) return;
      const eyes = eyesOf(mesh.material as THREE.Material, told, crown);
      mesh.material = eyes.material;
      shaded.push(eyes);
    });
    // The head says which picture beside it tells how much flesh is behind its skin, and which where its face flushes.
    // One that shows its years has a third: the lines of its skin, and how deep the deepest of them the picture can hold is.
    const { thickness, flush, relief, reliefDeep } =
      (node.userData as { skin?: { thickness?: string; flush?: string; relief?: string; reliefDeep?: number } }).skin ?? {};
    const numbers = (name: string | undefined): Promise<THREE.Texture | null> =>
      name
        ? pictureOf(beside(name), manager)
            .then((picture) => {
              // Numbers and not colours, laid out as the file's own pictures are. A packed picture says so itself.
              if (!(picture as THREE.CompressedTexture).isCompressedTexture) {
                picture.colorSpace = THREE.NoColorSpace;
                picture.flipY = false;
              }
              fromBeside.push(picture);
              return picture;
            })
            .catch(() => null)
        : Promise.resolve(null);
    node.traverse((part) => {
      const mesh = part as THREE.SkinnedMesh;
      const plain = mesh.material as THREE.Material | undefined;
      if (!mesh.isMesh || plain?.name !== 'skin') return;
      pending.push(
        Promise.all([numbers(thickness), numbers(flush), numbers(relief)]).then(([thin, flushes, lines]) => {
          const material = skinOf(
            plain,
            thin,
            undefined,
            tier,
            flushes ? { where: flushes, full: flushFull } : undefined,
            lines && reliefDeep ? { where: lines, deep: reliefDeep } : undefined
          );
          if (lids && told.length) material.positionNode = lidsOverCorneas(told);
          mesh.material = material;
          if (mesh.isSkinnedMesh) heads.push({ node, skin: mesh, material });
          headTone ??= toneOf(plain as THREE.MeshStandardMaterial);
          light ??= headTone && 0.2126 * headTone[0] + 0.7152 * headTone[1] + 0.0722 * headTone[2];
        })
      );
    });
  });
  await Promise.all(pending);
  // The hands and the feet are skin too, of the thickness of a hand. And they are the same
  // person's as the face: where the body's picture is paler than the head's, or of another
  // cast, it is toned to the head's.
  scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && (mesh.material as THREE.Material).name === 'body') {
      const own = toneOf(mesh.material as THREE.MeshStandardMaterial);
      const tone =
        headTone && own
          ? ([0, 1, 2].map((part) => Math.min(TONED.most, Math.max(TONED.least, headTone![part]! / own[part]!))) as [
              number,
              number,
              number
            ])
          : undefined;
      mesh.material = skinOf(mesh.material as THREE.Material, null, tone, tier);
      breathes(mesh as THREE.SkinnedMesh);
    }
    // And what the sleeper wears is cloth, creased where the joints under it bend.
    if (mesh.isMesh && CLOTHES.includes((mesh.material as THREE.Material).name)) {
      mesh.material = clothOf(mesh.material as THREE.Material, creased(bendsOf(mesh as THREE.SkinnedMesh)), tier.relief);
      breathes(mesh as THREE.SkinnedMesh);
    }
  });

  // Where hair grows is a picture beside the file. Under hair the skin is in the hair's shade,
  // and under a brow a little: how deep that shade is depends on the hair, so it can be changed.
  const shade = uniform(1);
  // How far the hair is looked through, and how much of each hair is drawn then.
  const through = uniform(0);
  const solid = float(1).sub(through);
  // What lies on the hair, if anything does: nothing, until something is put on the head.
  const pressed = nothingPressed();
  const haired: { skin: THREE.SkinnedMesh; grows: THREE.Texture; colour: THREE.Color; crop: THREE.Object3D | null }[] = [];
  // How far the head is looked into, from 0 to 1. The skin over the skull then gives way, and
  // in its place is a faint shell of the same shape, plainest at its outline, where it is seen
  // along itself: the cortex is seen through it, and the head is still a head. The face is left
  // as it is: behind it are teeth and eyes, and not the brain. The skin itself is drawn as it
  // always is, and is only left out over the skull: the shell is a thing of its own.
  const insideFull = letOut();
  // Where the skull's dome begins, on the head at rest: a point at the level of the brow and the ears, and the way up from it.
  const domeAt = uniform(new THREE.Vector3());
  const domeUp = uniform(new THREE.Vector3());
  const shells: THREE.SkinnedMesh[] = [];
  // The skin of a head that is looked into is the same skin with a part left out. It is a second
  // material, made the first time the head is looked into and worn only while it is: a skin that
  // can be left out in part costs the GPU nearly twice what a whole one does, where a face fills
  // the picture, and a head that is not looked into is not to pay for it.
  const opened: {
    skin: THREE.SkinnedMesh;
    whole: THREE.MeshSSSNodeMaterial;
    open: THREE.MeshSSSNodeMaterial | null;
    over: THREE.Node<'float'>;
  }[] = [];
  for (const { skin, material } of heads) {
    const over = smoothstep(GHOST.from, GHOST.to, positionGeometry.sub(domeAt).dot(domeUp)) as THREE.Node<'float'>;
    opened.push({ skin, whole: material, open: null, over });
    const glass = new THREE.MeshStandardNodeMaterial({
      color: GHOST.colour,
      roughness: 0.4,
      metalness: 0,
      transparent: true,
      depthWrite: false
    });
    const along = float(1).sub(normalView.z.abs()).pow(GHOST.sharp);
    glass.opacityNode = along.mul(GHOST.edge).add(GHOST.through).mul(insideFull).mul(over);
    // The shell goes where the skin goes: it has the skin's points, its joints and its faces.
    const shell = new THREE.SkinnedMesh(skin.geometry, glass);
    shell.name = 'skull';
    shell.bind(skin.skeleton, skin.bindMatrix);
    if (skin.morphTargetInfluences) shell.morphTargetInfluences = skin.morphTargetInfluences;
    if (skin.morphTargetDictionary) shell.morphTargetDictionary = skin.morphTargetDictionary;
    shell.frustumCulled = false;
    shell.visible = false;
    skin.parent?.add(shell);
    shells.push(shell);
  }
  for (const { node, skin, material } of heads) {
    const grown = (node.userData as { hair?: Grown }).hair;
    if (!grown) continue;
    const grows = await new THREE.TextureLoader(manager).loadAsync(beside(grown.grows));
    // Numbers and not colours, laid out as the file's own pictures are.
    grows.colorSpace = THREE.NoColorSpace;
    grows.flipY = false;
    const colour = new THREE.Color().setRGB(...grown.colour, THREE.LinearSRGBColorSpace);
    const where = texture(grows, uv());
    const bare = (material.colorNode as THREE.Node<'vec4'> | null) ?? (material.map ? texture(material.map, uv()) : null);
    // A scalp whose hair is looked through is still a scalp that has hair: darker than bare skin, and not as dark as under it.
    const under = mix(shade, shade.max(SCALP_SEEN), through);
    // Only the colour is shaded. The skin is whole wherever it is not looked into: were its
    // wholeness shaded with its colour, the skin under hair would be cut away with what is cut
    // away over the skull, and whatever lies behind the head would show along the hairline.
    if (bare) material.colorNode = vec4(bare.rgb.mul(where.r.mul(under.sub(1)).add(1).mul(where.g.mul(-0.6).add(1))), 1);
    // Skin under hair does not shine: what would show between the hairs is a scalp, dull and in shade.
    const covered = where.r.mul(shade.oneMinus());
    material.roughnessNode = mix((material.roughnessNode as THREE.Node<'float'> | null) ?? materialRoughness, float(0.95), covered);
    material.clearcoatNode = materialClearcoat.mul(covered.oneMinus());
    // Brows and lashes go grey later than the head does, and less: on a head of white hair they are grey and dark.
    skin.parent?.add(cropOn(skin, grows, 1, noLighter(colour, GREYS.brows), BROWS));
    // The lashes are of the hair's colour, and are there whatever the hair on the head is.
    node.traverse((part) => {
      const mesh = part as THREE.Mesh;
      if (mesh.isMesh && (mesh.material as THREE.Material).name === 'lashes') {
        // How high the eyes are on the head at rest, where the lashes are measured: a lash rooted below them is a lower lid's.
        const { skeleton } = mesh as unknown as THREE.SkinnedMesh;
        const eye = skeleton?.bones.findIndex((bone) => bone === joints.get('left_eye')) ?? -1;
        const height = eye < 0 ? null : new THREE.Matrix4().copy(skeleton.boneInverses[eye]!).invert().elements[13]!;
        mesh.material = lashesOf(noLighter(colour, GREYS.lashes), height);
        mesh.castShadow = false;
      }
    });
    haired.push({ skin, grows, colour, crop: null });
  }

  // What is worn on the head is told where the head is: its skin at rest, its sites, and its hair as it is now.
  let worn: Crop | null = null;
  let wornOn: WornOn | null = null;
  // Hair worn long, if it is: where it grows on the head's skin and what colour it is, and the hair itself.
  let scalp: { grows: (u: number, v: number) => number; colour: THREE.Color } | null = null;
  let tresses: Tresses | null = null;
  // What the hair was last hung among, as numbers: it is hung again only when they have changed.
  let hung: number[] = [];
  let hangs: () => void = () => undefined;
  for (const { node, skin } of heads) {
    const sites = (node.userData as { frame?: { sites?: WornOn['sites'] } }).frame?.sites;
    const joint = joints.get('head');
    const bone = joint ? skin.skeleton.bones.indexOf(joint as THREE.Bone) : -1;
    if (!sites || !joint || bone < 0) continue;
    // The skull's dome is what lies above the level of the brow, the ears and the back of the head: of the four sites that mark it.
    const level = DOME.map((name) => sites[name]);
    if (level.every(Boolean)) {
      const [front, back, left, right] = level.map((site) => new THREE.Vector3(...site!));
      domeAt.value.copy(front!).add(back!).add(left!).add(right!).multiplyScalar(0.25);
      // Up is across both the line from back to front and the line from right to left.
      domeUp.value.crossVectors(front!.clone().sub(back!), left!.clone().sub(right!)).normalize();
      if (domeUp.value.y < 0) domeUp.value.negate();
    }
    const grown = haired.find((one) => one.skin === skin);
    const grows = grown ? reader(grown.grows.image as CanvasImageSource & { width: number; height: number }, 0) : null;
    scalp = grown && grows ? { grows, colour: grown.colour } : null;
    wornOn = {
      joint,
      toJoint: skin.skeleton.boneInverses[bone]!.clone(),
      positions: skin.geometry.attributes.position!.array,
      index: skin.geometry.index!.array,
      uvs: skin.geometry.attributes.uv?.array ?? null,
      sites,
      // Hair stands as far off the skin as its layers are drawn, and is shorter where it is only coming in.
      hair: ([u, v]) => {
        const much = grows ? grows(u, v) : 0;
        // Hair worn long lies on the scalp so deep, wherever it grows.
        if (tresses) return much > 0.03 ? tresses.lies * Math.min(1, much / 0.3) : 0;
        return worn && much > 0.03 ? worn.length * (0.4 + 0.6 * much) * Math.min(1, much / 0.3) : 0;
      },
      press(under) {
        pressed.half.value = under ? under.half : -1;
        if (under) {
          pressed.centre.value.set(...under.centre);
          pressed.normal.value.set(...under.normal);
          pressed.height.value = under.height;
          pressed.keeps.value = under.keeps;
        }
        // Long hair is held to the head under what is worn on it: it hangs otherwise from there on.
        hangs();
      }
    };
    break;
  }

  // A whole sleeper comes with its poses in a file beside its own. A head alone has none.
  let poses: Record<string, Pose> = {};
  if (joints.has('root')) {
    try {
      const answer = await fetch(files?.kept(beside('poses.json')) ?? beside('poses.json'));
      if (answer.ok) poses = (await answer.json()) as Record<string, Pose>;
    } catch {
      // No poses: the sleeper stays as it stands at rest.
    }
  }

  // And with its bed, in the axes a lying pose sets the sleeper down in.
  let bed: Bed | null = null;
  if (joints.has('root')) {
    bed = await loadBed(beside('bed.gltf'), manager, tier.relief).catch(() => null);
    if (bed) {
      bed.scene.visible = false;
      scene.add(bed.scene);
    }
  }

  let pose: Pose | null = null;
  // The name of the pose, and how far a leg is drawn up in it, from 0 to 1.
  let lying: string | null = null;
  let limb = 0;
  let limbSide: '_L' | '_R' = '_L';
  // A second pose, and how far the sleeper is on the way to it.
  let other: Pose | null = null;
  let share = 0;
  let breath = 0;
  let turn: readonly [number, number, number] = [0, 0, 0];
  let gaze: readonly [number, number] = [0, 0];
  const axis = new THREE.Vector3();
  const further = new THREE.Quaternion();
  const place = new THREE.Vector3();
  /** The turn a pose gives a joint: none, for a joint it does not name. */
  const turnOf = (of: Pose, name: string, into: THREE.Quaternion): THREE.Quaternion => {
    const by = of.turns[name];
    const angle = by ? axis.set(...by).length() : 0;
    return angle > 0 ? into.setFromAxisAngle(axis.divideScalar(angle), angle) : into.identity();
  };
  const names = new Map<THREE.Object3D, string>();
  for (const [name, joint] of joints) names.set(joint, name);
  // A turn asked of the head or of an eye: about Y to the sleeper's left, about X downward, in the axes the joint is left in.
  const onTop = (name: string, [left, up, tilt = 0]: readonly [number, number, number?]): void => {
    // About the way the face looks, a turn that lifts the left side tilts the head to the right: a tilt to the left is the other way.
    joints.get(name)?.quaternion.multiply(further.setFromEuler(new THREE.Euler(-up * RADIANS, left * RADIANS, -tilt * RADIANS, 'YXZ')));
  };
  // A joint at rest has no turn of its own in the file, so what a pose says of it is its whole turn.
  const stand = (): void => {
    for (const [joint, place] of rest) {
      joint.quaternion.identity();
      joint.position.copy(place);
    }
    if (pose) {
      for (const [joint, name] of names) {
        turnOf(pose, name, joint.quaternion);
        // On the way to a second pose each joint is turned part of the way, by the shortest turn.
        if (other && share > 0) joint.quaternion.slerp(turnOf(other, name, further), share);
      }
      place.set(...pose.move);
      if (other && share > 0) place.lerp(axis.set(...other.move), share);
      joints.get('root')?.position.add(place);
      // A limb that moves: the uppermost leg is drawn up, part of the way to where it is when the sleeper sits.
      const sits = poses[SITS];
      if (limb > 0 && sits && pose !== sits)
        for (const [part, times] of LEG) {
          const name = part.replace('_S', limbSide);
          joints.get(name)?.quaternion.slerp(turnOf(sits, name, further), Math.min(1, times * DRAWN_UP * limb));
        }
    }
    // What is worn creases as far as each joint under it is now turned from its rest.
    for (const [name, told] of bent) {
      const joint = joints.get(name);
      if (joint) told.value = creasedBy(2 * Math.acos(Math.min(1, Math.abs(joint.quaternion.w))));
    }
    const waist = bent.get('waist');
    if (waist) waist.value = ((bent.get('upperleg01_L')?.value ?? 0) + (bent.get('upperleg01_R')?.value ?? 0)) / 2;
    onTop('head', turn);
    onTop('left_eye', gaze);
    onTop('right_eye', gaze);
    lift();
    hangs();
  };
  // The pieces of the sleeper a duvet is held up by, where the file has the joints of each.
  const pieces: (Piece & { ends: [THREE.Object3D, THREE.Object3D]; beyond: readonly [number, number, number]; of: string })[] = [];
  const NO_FURTHER = [0, 0, 0] as const;
  for (const [from, to, radius, beyond = NO_FURTHER] of UNDER_DUVET) {
    const [one, next] = [joints.get(from), joints.get(to)];
    if (one && next) pieces.push({ from: new THREE.Vector3(), to: new THREE.Vector3(), radius, ends: [one, next], beyond, of: from });
  }
  /** The duvet is lifted over the chest, wherever the pose has put it, and held up by a sleeper who is on the way from one pose to another. */
  const lift = (): void => {
    const chest = joints.get('spine02');
    if (!bed?.scene.visible || !chest) return;
    scene.updateMatrixWorld(true);
    chest.getWorldPosition(place);
    bed.scene.worldToLocal(place);
    // And over the abdomen, wherever that is: it has its own part of a breath, and the duvet shows it.
    const low = joints.get('spine04') ?? chest;
    bed.scene.worldToLocal(low.getWorldPosition(axis));
    bed.setBreath(breath, [place.x, place.z], bellyFull.value, [axis.x, axis.z]);
    // Lying still, the duvet has the shape that was made for the pose. On the way between two it has neither.
    const turning = other ? Math.max(0, Math.min(1, share / TAKES_UP, (1 - share) / TAKES_UP)) : 0;
    // And where a leg is drawn up under it, the duvet lies over that leg as it now is, and keeps its shape everywhere else.
    const stirring = Math.min(1, 2 * limb);
    const leg = limbSide;
    const over = turning > 0 ? pieces : stirring > 0 ? pieces.filter((piece) => /leg|foot/.test(piece.of) && piece.of.endsWith(leg)) : [];
    for (const piece of over) {
      bed.scene.worldToLocal(piece.ends[0].getWorldPosition(piece.from));
      // A joint has no turn at rest: what lies beyond it at rest lies beyond it wherever it has turned to.
      bed.scene.worldToLocal(piece.ends[1].localToWorld(piece.to.set(...piece.beyond)));
    }
    bed.setUnder(over, Math.max(turning, stirring));
  };

  // Long hair hangs among the head, the body and the bed as they now are. It is told of them in
  // the skin's own measure, as the head is at rest: the way things fall, the pieces of the body,
  // how high the bed's top is, and what is worn round the head.
  const [toSkin, fromSkin, toBed] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
  const [falls, end] = [new THREE.Vector3(), new THREE.Vector3()];
  hangs = (): void => {
    if (!tresses || !wornOn) return;
    scene.updateMatrixWorld(true);
    fromSkin.multiplyMatrices(wornOn.joint.matrixWorld, wornOn.toJoint);
    toSkin.copy(fromSkin).invert();
    falls.set(0, -1, 0).transformDirection(toSkin);
    const solids = UNDER_HAIR.flatMap(([from, to, radius]) => {
      const [one, next] = [joints.get(from), joints.get(to)];
      if (!one || !next) return [];
      const [a, b] = [one.getWorldPosition(end).applyMatrix4(toSkin).toArray(), next.getWorldPosition(end).applyMatrix4(toSkin).toArray()];
      return [{ from: a, to: b, radius }];
    });
    const lain = bed?.scene.visible ? bed : null;
    const held = pressed.half.value >= 0;
    const among = [
      falls.x,
      falls.y,
      falls.z,
      ...solids.flatMap((solid) => [...solid.from, ...solid.to]),
      lain ? 1 : 0,
      share,
      held ? pressed.height.value : -1,
      held ? pressed.half.value : -1,
      ...(held ? pressed.normal.value.toArray() : [0, 0, 0])
    ];
    if (among.length === hung.length && among.every((value, place) => Math.abs(value - hung[place]!) < HANGS_AGAIN)) return;
    hung = among;
    let over: ((x: number, y: number, z: number) => number) | null = null;
    if (lain) {
      const at = toBed.copy(lain.scene.matrixWorld).invert().multiply(fromSkin).elements;
      over = (x, y, z) =>
        at[1]! * x +
        at[5]! * y +
        at[9]! * z +
        at[13]! -
        lain.top(at[0]! * x + at[4]! * y + at[8]! * z + at[12]!, at[2]! * x + at[6]! * y + at[10]! * z + at[14]!);
    }
    tresses.hang({
      down: [falls.x, falls.y, falls.z],
      solids,
      over,
      held: held
        ? {
            centre: pressed.centre.value.toArray(),
            normal: pressed.normal.value.toArray(),
            height: pressed.height.value,
            half: pressed.half.value,
            within: tresses.thick * pressed.keeps.value
          }
        : null
    });
  };

  return {
    scene,
    joints,
    poses,
    faces,
    setFaces(weights) {
      for (const mesh of morphed)
        for (const [name, place] of Object.entries(mesh.morphTargetDictionary!)) mesh.morphTargetInfluences![place] = weights[name] ?? 0;
      // The lids' shade on the eyes goes where the lids go.
      const edges = lidEdges(weights.eyes_closed ?? 0, weights.lids_up ?? 0, weights.lids_down ?? 0);
      for (const eyes of shaded) eyes.setLids(edges);
    },
    setPose(name, toward, by = 0) {
      pose = name ? (poses[name] ?? null) : null;
      lying = pose ? name : null;
      other = pose && toward ? (poses[toward] ?? null) : null;
      share = other ? Math.min(1, Math.max(0, by)) : 0;
      if (bed) bed.scene.visible = pose !== null && name !== null && bed.setPose(name, other ? toward : name, share);
      stand();
      return pose;
    },
    setBreath(full, belly = 0) {
      breath = Math.min(1, Math.max(DRAWN_IN, full));
      chestFull.value = breath;
      bellyFull.value = Math.min(1, Math.max(0, belly));
      lift();
    },
    get inBed() {
      return bed?.scene.visible ?? false;
    },
    mattress: bed?.mattress ?? null,
    skin: light,
    head: wornOn,
    setThrough(share) {
      through.value = Math.min(1, Math.max(0, share));
      // Hair of which nothing is left is not drawn at all.
      for (const head of haired) if (head.crop) head.crop.visible = through.value < 0.99;
      if (tresses) tresses.group.visible = through.value < 0.99;
    },
    setTurn(left, up, tilt = 0) {
      turn = [left, up, tilt];
      stand();
    },
    setFlush(full) {
      flushFull.value = Math.min(1, Math.max(0, full));
    },
    setLimb(moved) {
      const now = Math.min(1, Math.max(0, moved));
      // The leg that moves is the uppermost as the movement begins, and the same leg until it is over, however the sleeper turns meanwhile.
      if (limb === 0 && now > 0) limbSide = lying === ON_THE_LEFT ? '_R' : '_L';
      limb = now;
      stand();
    },
    setInside(share) {
      insideFull.value = Math.min(1, Math.max(0, share));
      for (const shell of shells) shell.visible = insideFull.value > 0.01;
      for (const head of opened) {
        if (insideFull.value > 0 && !head.open) {
          // As the skin is by now, with all that was done to it since it was made: and left out over the skull.
          // Every part of it is taken over as it stands: a copy made by the material itself leaves out how light goes through flesh.
          const open = new THREE.MeshSSSNodeMaterial();
          for (const key in head.whole) {
            if (key !== 'type' && key !== 'uuid' && key !== 'id')
              (open as unknown as Record<string, unknown>)[key] = (head.whole as unknown as Record<string, unknown>)[key];
          }
          head.open = open;
          head.open.opacityNode = float(1).sub(insideFull.mul(head.over));
          head.open.alphaTest = 0.5;
          head.open.alphaToCoverage = true;
        }
        const worn = insideFull.value > 0 && head.open ? head.open : head.whole;
        if (head.skin.material !== worn) head.skin.material = worn;
      }
    },
    setGaze(left, up) {
      gaze = [left, up];
      stand();
    },
    setHair(hair) {
      const crop = hair ? cropOf(hair, tier.hair) : null;
      // Hair that is no crop is worn long, if it is hair at all: it hangs.
      const long: Long | null = hair && !crop ? longOf(hair, tier.hair) : null;
      worn = crop;
      tresses?.dispose();
      tresses = long && wornOn && scalp ? longOn(wornOn, scalp.grows, scalp.colour, long, pressed, solid) : null;
      if (tresses && wornOn) {
        tresses.group.visible = through.value < 0.99;
        wornOn.joint.add(tresses.group);
        hung = [];
        hangs();
      }
      // A head that is shaved clean still shows where its hair would grow: the roots under the skin are a faint shadow.
      const shaven = hair?.style === 'shaved' && !crop;
      shade.value = tresses && long ? long.shade : shaven ? SHAVEN : shadeUnder(crop, scalp ? lightness(scalp.colour) : 0);
      // Under hair worn long the scalp has short hair on it, where any is to be seen: it is drawn as a crop is.
      const short = crop ?? (tresses && long ? long.under : null);
      for (const head of haired) {
        head.crop?.removeFromParent();
        head.crop = short ? cropOn(head.skin, head.grows, 0, head.colour, short, pressed, solid) : null;
        if (head.crop) {
          head.crop.visible = through.value < 0.99;
          head.skin.parent?.add(head.crop);
        }
      }
    },
    get hair() {
      return tresses ? 'long' : worn ? 'crop' : 'none';
    },
    beforeFrame() {
      for (const [joint, eye] of lidEyes) {
        joint.getWorldPosition(eye.centre);
        eye.ahead.set(0, 0, 1).transformDirection(joint.matrixWorld);
        // Straight ahead is the way the joint above the eye faces: the head's.
        eye.straight.set(0, 0, 1).transformDirection((joint.parent ?? joint).matrixWorld);
        crown.set(0, 1, 0).transformDirection((joint.parent ?? joint).matrixWorld);
      }
    },
    stands() {
      scene.updateMatrixWorld(true);
      return ['foot_L', 'foot_R'].flatMap((name) => {
        const foot = joints.get(name);
        if (!foot) return [];
        // A foot's own axes: its sole is a little under its joint, its heel a little behind and its toes well in front.
        const [heel, toes] = [foot.localToWorld(new THREE.Vector3(0, -0.04, -0.045)), foot.localToWorld(new THREE.Vector3(0, -0.04, 0.17))];
        return [[heel.x, heel.z, toes.x, toes.z] as [number, number, number, number]];
      });
    },
    reach() {
      scene.updateMatrixWorld(true);
      const box = new THREE.Box3();
      let skinned = false;
      scene.traverse((node) => {
        const mesh = node as THREE.SkinnedMesh;
        // The hair's layers lie where the skin lies: they add nothing to the room it takes up.
        if (!mesh.isSkinnedMesh || mesh.userData.up !== undefined) return;
        if (!mesh.visible) return;
        mesh.skeleton.update();
        mesh.computeBoundingBox();
        if (mesh.boundingBox) box.union(mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
        skinned = true;
      });
      return skinned ? box : box.setFromObject(scene);
    },
    dispose() {
      tresses?.dispose();
      tresses = null;
      // Each thing is let go once, however many meshes share it.
      const gone = new Set<object>();
      const free = (thing: { dispose(): void } | null | undefined): void => {
        if (!thing || gone.has(thing)) return;
        gone.add(thing);
        thing.dispose();
      };
      // A surface holds its pictures by name, or reads them through its nodes: each node is looked into once, however
      // many of a surface's nodes it is part of.
      const looked = new Set<object>();
      type Looked = { isTextureNode?: boolean; value?: unknown; getChildren?(): Iterable<Looked> };
      const lookInto = (node: Looked): void => {
        if (looked.has(node)) return;
        looked.add(node);
        if (node.isTextureNode && (node.value as THREE.Texture | null)?.isTexture) free(node.value as THREE.Texture);
        for (const part of node.getChildren?.() ?? []) lookInto(part);
      };
      const freeSurface = (material: THREE.Material): void => {
        for (const held of Object.values(material)) {
          if ((held as THREE.Texture | null)?.isTexture) free(held as THREE.Texture);
          else if ((held as { isNode?: boolean } | null)?.isNode) lookInto(held as Looked);
        }
        free(material);
      };
      // The sleeper's own scene holds its body, what it wears, its hair, its eyes and its bed.
      scene.traverse((node) => {
        const mesh = node as THREE.SkinnedMesh;
        free(mesh.geometry as THREE.BufferGeometry | undefined);
        const surface = mesh.material as THREE.Material | THREE.Material[] | undefined;
        for (const one of Array.isArray(surface) ? surface : surface ? [surface] : []) freeSurface(one);
        if (mesh.isSkinnedMesh) free(mesh.skeleton);
      });
      // A head's two skins, of which one is worn at a time; the pictures of where hair grows; and the file's own pictures,
      // which the surfaces read through their nodes.
      for (const head of opened) for (const skin of [head.whole, head.open]) if (skin) freeSurface(skin);
      for (const head of haired) free(head.grows);
      for (const picture of fromBeside) free(picture);
      for (const made of file.parser.associations.keys()) if ((made as THREE.Texture).isTexture) free(made as THREE.Texture);
    }
  };
}
