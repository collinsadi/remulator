// A laboratory rat, drawn: an albino rat of the kind most laboratories keep, white where it is furred
// and pink where it is bare, with ruby eyes. Its body is the skin of a virtual rodent over that
// rodent's skeleton, as its file has it (see tools/assets). The rest is drawn here, by rule, on the
// landmarks the file gives its skull: the fur, as shells that lie back along the body as a rat's coat
// does; the eyes and their lids; the whiskers; and, for a tethered implant, the cap of acrylic on its
// skull with the plug the cable comes down to.
//
// The rat is shown as it is told: in one of its three poses, the eyes so far open, the chest so full,
// the neck so far into a twitch. It goes from pose to pose over a moment, and its chest follows the
// breath closely. Its axes are its file's: it faces +Z, its left toward +X, and stands on Y = 0 in
// every pose. Metres.
import * as THREE from 'three/webgpu';
import {
  Fn,
  attribute,
  float,
  floor,
  fwidth,
  mix,
  normalGeometry,
  normalLocal,
  normalView,
  normalWorld,
  positionGeometry,
  positionLocal,
  smoothstep,
  step,
  tangentLocal,
  uniform,
  userData,
  vec3
} from 'three/tsl';
import { SITE } from '../lib/site';
import { descriptionReader } from './files';
import type { Tier } from './tiers';

/** The rat's poses, as its file names them: crouched awake, curled up in NREM sleep, and slumped slack in REM. */
export type RatPose = 'awake' | 'curled' | 'slack';
export const RAT_POSES: readonly RatPose[] = ['awake', 'curled', 'slack'];

/** How the rat is to be shown. */
export interface RatShown {
  pose: RatPose;
  /** How open its eyes are: 0 shut, 1 open. */
  eyes: number;
  /** How full its chest is: 0 let out, 1 as full as a breath in wake. */
  chest: number;
  /** How far its neck is into a twitch: 0 in none, and about 1 at the height of a twitch of the usual size. */
  twitch: number;
}

export interface RatFigure {
  /** What to add to the scene: the rat, standing at its origin. */
  readonly group: THREE.Group;
  /** What it is showing just now. */
  readonly shown: RatShown;
  /** Whether it is on its way from one pose to another. */
  readonly posing: boolean;
  /** Tells it how to be shown. With `now`, it is so at once; otherwise its pose and eyes go there over a moment, and its chest closely. */
  show(shown: RatShown, now?: boolean): void;
  /** Moves it on by so many seconds toward what it was told. Says whether anything of it is still on its way. */
  step(seconds: number): boolean;
  /** Puts the cap of a tethered implant on its head, or takes it off. */
  setCapped(capped: boolean): void;
  /** Where a cable meets the plug on its cap, and the way out of the plug, in the measure of the group's parent. */
  plug(at: THREE.Vector3, out: THREE.Vector3): void;
  /** How far the room's lights are on, from 0 (the red lamp alone) to 1: what the bedding sends up under the rat follows them. */
  setLight(on: number): void;
  dispose(): void;
}

/** A pose as the rat's file has it: each joint's turn from rest as an axis scaled by its angle in radians, and how far the whole is moved to stand on the floor. */
interface Pose {
  about: string;
  turns: Record<string, readonly [number, number, number]>;
  move: readonly [number, number, number];
}

/** A place on the skull, in the skull's measure, and the way out of the skin there. */
interface Landmark {
  at: readonly [number, number, number];
  facing: readonly [number, number, number];
}

/** What the file says of the skull: the joint it is, and the places on it. */
interface Head {
  joint: string;
  eyes: readonly Landmark[];
  whiskers: readonly Landmark[];
  cap: Landmark;
}

/** Where the rat's file is. */
export const RAT_FILE = `${SITE}pack/sleepers/rat/sleeper.gltf`;

/** How long the rat takes to go from one pose to the next, its eyes to open or shut, and how closely its chest follows the breath. Seconds. */
const POSE_TAKES = 1.4;
const EYES_TAKE = 0.25;
const BREATHES_IN = 0.12;

/**
 * The coat. How far a hair stands off the skin at its tip, and how far it lies back along the body,
 * as shares of its length: a rat's coat lies close. How wide the rooms are that each have a hair, in
 * metres, and how wide a hair is at its root as a share of its room. How deep the underfur is, as a
 * share of the coat, where the coat is whole.
 */
const COAT = { stands: 0.42, lies: 0.9, room: 0.0006, thick: 0.48, under: 0.38 } as const;
/** The colours, in linear light: the coat, at its tips; how much darker at its roots; the bare skin; the tail; the eyes, and their middle. */
const COLOURS = {
  coat: [0.86, 0.83, 0.75],
  roots: 0.84,
  skin: [0.8, 0.42, 0.4],
  tail: [0.72, 0.52, 0.5],
  eye: [0.42, 0.025, 0.04],
  pupil: [0.16, 0.006, 0.012],
  seam: [0.28, 0.12, 0.12],
  acrylic: [0.82, 0.6, 0.57]
} as const;
/** How far apart the rings of scales on the tail are, metres. */
const TAIL_RINGS = 0.0011;
/** Where the coat stops: points whose hair is shorter than this are bare. Metres. */
const BARE_UNDER = 0.0004;
/** How far from the middle of its room a hair may be rooted, as a share of the room. */
const ROOTED = 0.85;
/** The coat's rooms are numbered from this many rooms below the rat's origin, along each axis, so that every number is above nought. */
const ROOMS_FROM = 4096;
/** The eight rooms nearest a point: its own, and along each axis the neighbour on the side it is nearer. */
const NEAREST_ROOMS = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1]
] as const;
/**
 * Where a breath shows: the middle of the swelling in the rat's measure at rest, how far it reaches
 * each way, and how far the flank comes out when the chest is as full as a breath in wake. A rat's
 * flank and belly move with its breath; its back hardly does.
 */
const BREATH = { middle: [0, 0.062, 0.014], reach: [0.034, 0.03, 0.042], rise: 0.0014 } as const;
/** The eyes: the radius of the ball, how far its middle stands out of the hollow of its socket, and the lid's radius against the ball's. A rat's eyes stand out of its head. */
const EYE = { radius: 0.003, out: 0.0024, lid: 1.1 } as const;
/**
 * The light the bedding sends back up under the rat, in linear light: while the room's lights are on,
 * and by the red lamp alone. The cage's own light from below is the dark of the room; a rat lying on
 * pale chips under a lamp is lit from them too.
 */
const BOUNCE = { lit: [0.3, 0.26, 0.19], dark: [0.05, 0.006, 0.003] } as const;
/**
 * How the lamps light the whiskers, which are lines and take no light of their own: as a share of the
 * coat's colour, while the room's lights are on and by the red lamp alone.
 */
const WHISKER_LIGHT = { lit: [1, 1, 1], dark: [0.24, 0.006, 0.0015] } as const;

/**
 * How far a point is from the root of the nearest hair, in rooms, where that is less than half a room.
 * Each room has one hair, rooted where a hash of the room's number says. No hair reaches half a room
 * from its root, so only the eight rooms nearest the point can hold one that reaches it, and only they
 * are looked in: where no root is within half a room, the distance told is no less than that.
 */
function toNearestRoot(at: THREE.Node<'vec3'>): THREE.Node<'float'> {
  return Fn(() => {
    const own = floor(at).toVar();
    const toward = step(0.5, at.sub(own)).mul(2).sub(1).toVar();
    const nearest = float(1).toVar();
    for (const [x, y, z] of NEAREST_ROOMS) {
      const room = own.add(toward.mul(vec3(x, y, z)));
      const numbered = room.add(ROOMS_FROM);
      const mixed = numbered.x.toUint().mul(73856093).bitXor(numbered.y.toUint().mul(19349663)).bitXor(numbered.z.toUint().mul(83492791));
      // A round of the PCG hash, as three.js's own hash has it; ten of its bits for each axis.
      const state = mixed.mul(747796405).add(2891336453);
      const word = state.shiftRight(state.shiftRight(28).add(4)).bitXor(state).mul(277803737);
      const bits = word.shiftRight(22).bitXor(word);
      const where = vec3(
        bits.bitAnd(1023).toFloat(),
        bits.shiftRight(10).bitAnd(1023).toFloat(),
        bits.shiftRight(20).bitAnd(1023).toFloat()
      ).div(1023);
      const off = room.add(where.sub(0.5).mul(ROOTED).add(0.5)).sub(at);
      nearest.assign(nearest.min(off.dot(off)));
    }
    return nearest.sqrt();
  })() as unknown as THREE.Node<'float'>;
}

/** A colour so far from what it is in the dark to what it is in the light. */
function between(colour: THREE.Color, light: { lit: readonly number[]; dark: readonly number[] }, share: number): void {
  const at = (index: number): number => light.dark[index]! + (light.lit[index]! - light.dark[index]!) * share;
  colour.setRGB(at(0), at(1), at(2));
}
/**
 * The whiskers. On each side, so many rows from above to below and so many arcs from back to front,
 * so far apart on the pad; the longest, at the back, and the shortest, at the front; and how far
 * each bends over its length.
 */
const WHISKERS = { rows: 5, arcs: 6, apart: 0.0011, longest: 0.055, shortest: 0.015, bends: 0.16, segments: 8 } as const;
/** How far a twitch turns the head down, and the whiskers forward, in radians, for a twitch of the usual size. */
const TWITCH = { nods: 0.09, flicks: 0.14 } as const;
/**
 * The cap of a tethered implant: its radius across the head, how much longer it is along it, its height, how far it
 * sits down into the fur; and the plug on it, so wide, deep and tall. Dental acrylic over the screws covers most of
 * the crown.
 */
const CAP = { radius: 0.0068, long: 1.35, high: 0.0058, sinks: 0.002, plug: [0.0075, 0.0055, 0.005] } as const;

/** Reads the rat's file and its poses, and makes the rat. `tier` says how many layers its coat is drawn in. */
export async function loadRat(tier: Pick<Tier, 'hair'>, address = RAT_FILE): Promise<RatFigure> {
  const [description, poses] = await Promise.all([
    descriptionReader().loadAsync(address),
    fetch(address.replace(/sleeper\.gltf$/, 'poses.json')).then((answer) => {
      if (!answer.ok) throw new Error('The rat’s poses did not come.');
      return answer.json() as Promise<Record<RatPose, Pose>>;
    })
  ]);
  let skin: THREE.SkinnedMesh | null = null;
  description.scene.traverse((part) => {
    if ((part as THREE.SkinnedMesh).isSkinnedMesh) skin = part as THREE.SkinnedMesh;
  });
  if (!skin) throw new Error('The rat’s file has no skin.');
  const body: THREE.SkinnedMesh = skin;
  const head = body.userData.head as Head | undefined;
  if (!head) throw new Error('The rat’s file does not say where its eyes and whiskers are.');
  for (const name of RAT_POSES) if (!poses[name]) throw new Error(`The rat’s file has no pose “${name}”.`);

  const disposables: { dispose(): void }[] = [];
  const kept = <T extends { dispose(): void }>(thing: T): T => {
    disposables.push(thing);
    return thing;
  };

  // The joints, by name, and where each is at rest.
  const joints = new Map<string, THREE.Bone>();
  for (const bone of body.skeleton.bones) joints.set(bone.name, bone);
  const root = body.skeleton.bones[0]!;
  const rest = root.position.clone();
  const found = joints.get(head.joint);
  if (!found) throw new Error('The rat’s file has no skull.');
  const skull: THREE.Bone = found;

  // Each pose as the turn of each joint, and the move of the whole.
  const axis = new THREE.Vector3();
  const turnsOf = (pose: Pose): Map<THREE.Bone, THREE.Quaternion> => {
    const turns = new Map<THREE.Bone, THREE.Quaternion>();
    for (const [name, bone] of joints) {
      const by = pose.turns[name];
      const angle = by ? axis.set(...by).length() : 0;
      turns.set(bone, angle > 0 ? new THREE.Quaternion().setFromAxisAngle(axis.divideScalar(angle), angle) : new THREE.Quaternion());
    }
    return turns;
  };
  const posed = new Map(RAT_POSES.map((name) => [name, { turns: turnsOf(poses[name]), move: new THREE.Vector3(...poses[name].move) }]));

  // ---------------------------------------------------------------- the body and its coat

  const chest = uniform(0);
  const fur = attribute('_fur', 'float') as unknown as THREE.Node<'float'>;
  // The flank swells with the breath: most where it faces down and to the side, and not at all along the back.
  const swell = (() => {
    const off = positionGeometry.sub(vec3(...BREATH.middle)).div(vec3(...BREATH.reach));
    const facing = float(0.75).sub(normalGeometry.y.mul(0.85)).clamp(0, 1);
    return off.dot(off).negate().exp().mul(facing).mul(chest).mul(BREATH.rise);
  })();
  const breathed = positionLocal.add(normalLocal.mul(swell));
  // What the bedding sends up: all of it to what faces down, none to what faces up.
  const bounce = uniform(new THREE.Color(...BOUNCE.lit));
  const fromBelow = normalWorld.y.mul(-0.5).add(0.5).clamp(0, 1);
  const below = bounce.mul(fromBelow.mul(fromBelow));

  const skinMaterial = kept(new THREE.MeshStandardNodeMaterial());
  skinMaterial.name = 'rat-skin';
  {
    const bare = float(1).sub(smoothstep(BARE_UNDER, BARE_UNDER * 4, fur));
    const tail = smoothstep(-0.045, -0.075, positionGeometry.z);
    // The tail is ringed with scales, about a millimetre apart: a faint groove between each two, which fades
    // where the rings come closer than a few pixels, so that far off they do not crawl.
    const along = positionGeometry.z.div(TAIL_RINGS);
    const groove = smoothstep(0.7, 1, along.fract().sub(0.5).abs().mul(2));
    const seen = float(1).sub(fwidth(along).mul(3)).clamp(0, 1);
    const ringed = float(1).sub(groove.mul(seen).mul(tail).mul(0.22));
    const naked = mix(vec3(...COLOURS.skin), vec3(...COLOURS.tail), tail).mul(ringed);
    const colour = mix(vec3(...COLOURS.coat).mul(COLOURS.roots * 0.92), naked, bare);
    skinMaterial.colorNode = colour;
    skinMaterial.emissiveNode = colour.mul(below);
    skinMaterial.roughnessNode = mix(float(0.9), float(0.55), bare);
    skinMaterial.positionNode = breathed;
  }
  body.material = skinMaterial;
  body.castShadow = true;
  body.receiveShadow = true;
  body.frustumCulled = false;

  // The coat: the skin drawn again in layers, each a little further out and further back along the way the
  // hair lies, and each only where a hair passes through it. The file gives each point how long its hair is.
  const layers = Math.max(6, Math.round(tier.hair * 0.6));
  const up = userData('up', 'float') as unknown as THREE.Node<'float'>;
  // Lit as the skin is, by the lamp and by the room the cage stands in: where the lamp does not reach, the
  // room's light is all the coat has.
  const coat = kept(new THREE.MeshStandardNodeMaterial());
  coat.name = 'rat-coat';
  coat.roughness = 0.95;
  coat.metalness = 0;
  coat.positionNode = breathed.add(normalLocal.mul(up.mul(fur).mul(COAT.stands))).add(tangentLocal.mul(up.mul(up).mul(fur).mul(COAT.lies)));
  {
    const rooms = positionGeometry.div(COAT.room);
    const hair = (shift: number): THREE.Node<'float'> => {
      const off = toNearestRoot(rooms.add(shift));
      const wide = float(COAT.thick).mul(float(1).sub(up.mul(0.55)));
      return float(1).sub(smoothstep(wide.mul(0.6), wide, off));
    };
    // Seen edge on, a layer is a line: there the hairs of the outer layers thin away.
    const edgeOn = smoothstep(0.05, 0.35, normalView.z.abs());
    const hairs = hair(0)
      .max(hair(0.5))
      .mul(mix(float(1), edgeOn, up));
    const under = step(up, COAT.under);
    coat.opacityNode = hairs.max(under).mul(step(BARE_UNDER, fur));
    // A plain test: each layer's hairs are there or not. With alpha to coverage, three.js smooths the test over
    // how fast the opacity changes across a pixel, which over a whole layer is not at all, and leaves the layer's
    // alpha in the picture: in Chrome on an Apple GPU the coat came out flecked grey, pixel by pixel.
    coat.alphaTest = 0.5;
    const colour = vec3(...COLOURS.coat).mul(mix(float(COLOURS.roots), float(1), up));
    coat.colorNode = colour;
    coat.emissiveNode = colour.mul(below);
  }
  const coatLayers = new THREE.Group();
  coatLayers.name = 'rat-coat';
  for (let layer = 0; layer < layers; layer++) {
    const shell = new THREE.SkinnedMesh(body.geometry, coat);
    shell.bind(body.skeleton, body.bindMatrix);
    shell.userData.up = (layer + 1) / layers;
    shell.frustumCulled = false;
    // The lamp's shadow is coarser than the coat is deep: taken by the layers, it would fleck them with the
    // shadow of the skin under them. The skin takes it; the layers do not.
    shell.receiveShadow = false;
    coatLayers.add(shell);
  }
  body.parent!.add(coatLayers);

  // ---------------------------------------------------------------- the eyes, the whiskers and the cap

  /** The way out of a place on the skull, and the two ways along the skin there: up, and forward. */
  const frameAt = (facing: readonly [number, number, number]): { out: THREE.Vector3; up: THREE.Vector3; forward: THREE.Vector3 } => {
    const out = new THREE.Vector3(...facing).normalize();
    const upward = new THREE.Vector3(0, 1, 0).addScaledVector(out, -out.y).normalize();
    const forward = new THREE.Vector3(0, 0, 1).addScaledVector(out, -out.z).addScaledVector(upward, -upward.z).normalize();
    return { out, up: upward, forward };
  };
  /** A turn that takes X to `out` and Y to `up`. */
  const turnTo = (out: THREE.Vector3, upward: THREE.Vector3): THREE.Quaternion =>
    new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(out, upward, new THREE.Vector3().crossVectors(out, upward)));

  const open = uniform(1);
  const ball = kept(new THREE.SphereGeometry(EYE.radius, 32, 24));
  const eyeMaterial = kept(new THREE.MeshStandardNodeMaterial({ roughness: 0.04, metalness: 0 }));
  eyeMaterial.name = 'rat-eye';
  // Through an albino rat's eye the blood shows: ruby, darker where the pupil is.
  eyeMaterial.colorNode = mix(vec3(...COLOURS.eye), vec3(...COLOURS.pupil), smoothstep(0.75, 0.95, normalGeometry.x));
  const lidBall = kept(new THREE.SphereGeometry(EYE.radius * EYE.lid, 32, 24));
  const lidMaterial = kept(new THREE.MeshLambertNodeMaterial());
  lidMaterial.name = 'rat-lid';
  {
    // The lids part along the eye: what they leave open is an almond, as tall as the eyes are open.
    const n = normalGeometry;
    const tall = n.y.div(open.mul(0.7).add(0.0001));
    const long = n.z.div(0.92);
    const almond = tall.mul(tall).add(long.mul(long));
    const parted = step(0.15, n.x).mul(step(almond, 1));
    lidMaterial.opacityNode = float(1).sub(parted);
    lidMaterial.alphaTest = 0.5;
    // Shut, the lids meet in a seam.
    const seam = float(1)
      .sub(smoothstep(0.03, 0.09, n.y.abs()))
      .mul(step(0.15, n.x))
      .mul(float(1).sub(open));
    lidMaterial.colorNode = mix(vec3(...COLOURS.coat).mul(0.9), vec3(...COLOURS.seam), seam);
  }
  for (const eye of head.eyes) {
    const { out, up: upward } = frameAt(eye.facing);
    const place = new THREE.Group();
    place.name = 'rat-eye';
    place.position.set(...eye.at).addScaledVector(out, EYE.out);
    place.quaternion.copy(turnTo(out, upward));
    const eyeball = new THREE.Mesh(ball, eyeMaterial);
    const lid = new THREE.Mesh(lidBall, lidMaterial);
    place.add(eyeball, lid);
    skull.add(place);
  }

  // The whiskers, on each side: rows from above to below and arcs from back to front, the longest at the back. Each
  // fans out from the pad, bends forward and down along its length, and fades toward its fine tip.
  const whiskerMaterial = kept(new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false }));
  whiskerMaterial.name = 'rat-whiskers';
  const whiskerLight = uniform(new THREE.Color(...WHISKER_LIGHT.lit));
  whiskerMaterial.colorNode = vec3(...COLOURS.coat).mul(whiskerLight);
  whiskerMaterial.opacityNode = (attribute('fade', 'float') as unknown as THREE.Node<'float'>).mul(0.85);
  const pads: { group: THREE.Group; up: THREE.Vector3; side: number }[] = [];
  for (const pad of head.whiskers) {
    const { out, up: upward, forward } = frameAt(pad.facing);
    const points: number[] = [];
    const fades: number[] = [];
    const point = new THREE.Vector3();
    const way = new THREE.Vector3();
    const bend = new THREE.Vector3();
    for (let row = 0; row < WHISKERS.rows; row++) {
      for (let arc = 0; arc < WHISKERS.arcs; arc++) {
        const fromMiddle = (WHISKERS.rows - 1) / 2 - row;
        const base = new THREE.Vector3()
          .addScaledVector(upward, fromMiddle * WHISKERS.apart)
          .addScaledVector(forward, (arc - (WHISKERS.arcs - 1) / 2) * WHISKERS.apart);
        const round = (-25 + (arc * 70) / (WHISKERS.arcs - 1)) * (Math.PI / 180);
        const rise = (fromMiddle * 12 + 2) * (Math.PI / 180);
        way
          .copy(out)
          .multiplyScalar(Math.cos(round))
          .addScaledVector(forward, Math.sin(round))
          .multiplyScalar(Math.cos(rise))
          .addScaledVector(upward, Math.sin(rise))
          .normalize();
        bend
          .copy(forward)
          .addScaledVector(upward, -0.25)
          .addScaledVector(way, -forward.dot(way) + 0.25 * upward.dot(way))
          .normalize();
        const long =
          (WHISKERS.longest + ((WHISKERS.shortest - WHISKERS.longest) * arc) / (WHISKERS.arcs - 1)) * (1 - Math.abs(fromMiddle) * 0.1);
        const at = (s: number): THREE.Vector3 =>
          point
            .copy(base)
            .addScaledVector(way, s * long)
            .addScaledVector(bend, s * s * long * WHISKERS.bends);
        for (let piece = 0; piece < WHISKERS.segments; piece++) {
          const [from, to] = [piece / WHISKERS.segments, (piece + 1) / WHISKERS.segments];
          points.push(...at(from).toArray(), ...at(to).toArray());
          fades.push(1 - from * 0.75, 1 - to * 0.75);
        }
      }
    }
    const geometry = kept(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('fade', new THREE.Float32BufferAttribute(fades, 1));
    const lines = new THREE.LineSegments(geometry, whiskerMaterial);
    lines.frustumCulled = false;
    const group = new THREE.Group();
    group.name = 'rat-whiskers';
    group.position.set(...pad.at);
    group.add(lines);
    skull.add(group);
    pads.push({ group, up: upward, side: Math.sign(out.x) || 1 });
  }

  // The cap of a tethered implant: acrylic over the skull's screws, and on it the plug the cable comes down to.
  const cap = new THREE.Group();
  cap.name = 'rat-cap';
  {
    const { out, forward } = frameAt(head.cap.facing);
    cap.position.set(...head.cap.at);
    cap.quaternion.copy(turnTo(forward.clone().cross(out).normalize(), out));
    const [r, h, s] = [CAP.radius, CAP.high, CAP.sinks];
    const outline = [
      [0.0001, -s],
      [r, -s],
      [r * 1.02, h * 0.35],
      [r * 0.9, h * 0.8],
      [r * 0.6, h],
      [0.0001, h * 1.03]
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const acrylic = kept(new THREE.MeshStandardNodeMaterial({ roughness: 0.32, metalness: 0 }));
    acrylic.name = 'rat-cap';
    acrylic.colorNode = vec3(...COLOURS.acrylic);
    const mound = new THREE.Mesh(kept(new THREE.LatheGeometry(outline, 32)), acrylic);
    // Its Z is along the head: longer that way, over the screws in front and behind.
    mound.scale.z = CAP.long;
    mound.castShadow = true;
    const black = kept(new THREE.MeshStandardNodeMaterial({ color: 0x1c1c1e, roughness: 0.5, metalness: 0 }));
    black.name = 'rat-plug';
    const [wide, deep, tall] = CAP.plug;
    const plug = new THREE.Mesh(kept(new THREE.BoxGeometry(wide, tall, deep)), black);
    plug.position.y = h + tall / 2;
    plug.castShadow = true;
    cap.add(mound, plug);
    skull.add(cap);
  }
  const plugTop = new THREE.Object3D();
  plugTop.position.y = CAP.high + CAP.plug[2];
  cap.add(plugTop);

  // ---------------------------------------------------------------- how it is shown

  const group = new THREE.Group();
  group.name = 'rat';
  group.add(description.scene);

  let shown: RatShown = { pose: 'curled', eyes: 0, chest: 0, twitch: 0 };
  let told: RatShown = shown;
  // The pose it is going from, as each joint's turn and the move of the whole, and how far it has gone.
  const from = new Map<THREE.Bone, THREE.Quaternion>();
  for (const bone of joints.values()) from.set(bone, new THREE.Quaternion());
  const fromMove = new THREE.Vector3();
  let gone = 1;
  const nod = new THREE.Quaternion();
  const across = new THREE.Vector3(1, 0, 0);
  const moved = new THREE.Vector3();
  /** How far between the two poses the rat is: it sets off slowly and comes to rest slowly. */
  const eased = (): number => (gone >= 1 ? 1 : gone * gone * (3 - 2 * gone));

  /** Puts each joint where the poses and the share gone between them put it, and the twitch on top. */
  function pose(): void {
    const to = posed.get(shown.pose)!;
    const share = eased();
    for (const [bone, turn] of to.turns) bone.quaternion.copy(from.get(bone)!).slerp(turn, share);
    root.position.copy(rest).add(moved.copy(fromMove).lerp(to.move, share));
    // A twitch nods the head, and brings the whiskers forward.
    if (shown.twitch !== 0) skull.quaternion.multiply(nod.setFromAxisAngle(across, TWITCH.nods * shown.twitch));
    for (const pad of pads) pad.group.quaternion.setFromAxisAngle(pad.up, -TWITCH.flicks * shown.twitch * pad.side);
  }

  /** Sets off for another pose from wherever the rat is: if it was on its way to one, from part of the way there. */
  function goTo(next: RatPose): void {
    const to = posed.get(shown.pose)!;
    const share = eased();
    for (const [bone, turn] of from) turn.slerp(to.turns.get(bone)!, share);
    fromMove.lerp(to.move, share);
    shown = { ...shown, pose: next };
    gone = 0;
  }

  // At first it lies curled, at rest.
  for (const [bone, turn] of posed.get('curled')!.turns) from.set(bone, turn.clone());
  fromMove.copy(posed.get('curled')!.move);
  pose();

  return {
    group,
    get shown() {
      return shown;
    },
    get posing() {
      return gone < 1;
    },
    show(next, now = false) {
      told = next;
      if (next.pose !== shown.pose) goTo(next.pose);
      if (now) {
        const to = posed.get(next.pose)!;
        for (const [bone, turn] of to.turns) from.get(bone)!.copy(turn);
        fromMove.copy(to.move);
        gone = 1;
        shown = { ...next };
        chest.value = next.chest;
        open.value = next.eyes;
      } else shown = { ...shown, twitch: next.twitch };
      pose();
    },
    step(seconds) {
      const by = (takes: number): number => 1 - Math.exp(-Math.max(0, seconds) / takes);
      if (gone < 1) gone = Math.min(1, gone + Math.max(0, seconds) / POSE_TAKES);
      let eyes = shown.eyes + (told.eyes - shown.eyes) * by(EYES_TAKE);
      if (Math.abs(told.eyes - eyes) < 0.01) eyes = told.eyes;
      let full = shown.chest + (told.chest - shown.chest) * by(BREATHES_IN);
      if (Math.abs(told.chest - full) < 0.004) full = told.chest;
      shown = { pose: shown.pose, eyes, chest: full, twitch: told.twitch };
      chest.value = full;
      open.value = eyes;
      pose();
      return gone < 1 || eyes !== told.eyes || full !== told.chest;
    },
    setCapped(capped) {
      cap.visible = capped;
    },
    setLight(on) {
      const lit = Math.min(1, Math.max(0, on));
      between(bounce.value, BOUNCE, lit);
      between(whiskerLight.value, WHISKER_LIGHT, lit);
    },
    plug(at, out) {
      group.updateMatrixWorld(true);
      plugTop.getWorldPosition(at);
      out.set(0, 1, 0).transformDirection(plugTop.matrixWorld);
      const parent = group.parent;
      if (parent) {
        parent.worldToLocal(at);
        const turn = new THREE.Quaternion();
        parent.getWorldQuaternion(turn);
        out.applyQuaternion(turn.invert());
      }
    },
    dispose() {
      for (const thing of disposables) thing.dispose();
      body.geometry.dispose();
    }
  };
}
