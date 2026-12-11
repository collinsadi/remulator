// The bedroom: a bed against a wall, a bedside table with a lamp on it, and a window that lets
// in whatever is in the sky. Everything in it is built here, by rule, about the bed a sleeper
// brings: there is no file of it to fetch.
//
// Its axes are those a lying sleeper is set down in: the top of the mattress at Y = 0, the head's
// joint over the origin, the feet toward +Z, the sleeper's left toward +X. The floor is a bed's
// height below. The window is in the wall at -X, and the lamp stands on that side too, so that
// both light the sleeper from the far side as the bed is seen from +X.
//
// A wall faces into the room and is drawn from inside it alone: seen from behind it is not there,
// so the camera can stand back further than the room is wide.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  abs,
  float,
  floor,
  fract,
  fwidth,
  hash,
  luminance,
  materialColor,
  min,
  mix,
  mx_noise_float,
  normalWorld,
  positionWorld,
  smoothstep,
  uniform,
  uv,
  vec3
} from 'three/tsl';
import { CUE } from '../lib/surfaces';
import { clothOf } from './cloth';
import type { Colour, Daylight } from './daylight';
import { softEdged } from './shade';
import { TIERS } from './tiers';
import type { Tier } from './tiers';

/** How far below the top of the mattress the floor is, and how high the ceiling is above the floor. Metres. */
export const BED_HEIGHT = 0.5;
const CEILING = 2.5;
/** The walls: at the sleeper's right (with the window), at the left, behind the head, beyond the feet. */
const WALLS = { right: -1.5, left: 2.9, head: -0.53, foot: 4.3 };
/** The window: from where to where it reaches along the wall (Z) and up it (Y, from the mattress's top). */
const WINDOW = { from: 0.55, to: 1.85, sill: 0.35, top: 1.75 };
/** How far above the top of the mattress a thing hangs on the board at the bed's head: its middle. */
const HUNG = 0.34;
/** Where the lamp's bulb is: over the bedside table, beside the pillow. */
const BULB: [number, number, number] = [-1.02, 0.36, -0.27];
/** The lamp's light, and how strong its bulb is. */
const LAMP: Colour = [1, 0.6, 0.3];
const LAMP_STRENGTH = 2.6;
/**
 * What comes back of a beam through the window, as shares of it: from the far wall, from the
 * window's own side where it lands, and from all round. Together a quarter of it: a room lit by
 * the moon is a bright patch and a dark room, and not a room lit evenly.
 */
const RETURNED = { far: 0.07, near: 0.12, round: 0.05 };
/** The sky seen through the window: how bright it is overhead and at the horizon, against its mean, and how far toward grey it pales at the horizon. */
const SKY_SEEN = { overhead: 0.5, horizon: 1.7, pales: 0.6 };
/**
 * The sky's light in the room: how strong the window is as a lamp under a sky of strength 1, and
 * what share of the sky's light comes back off the far wall, off the window's own side and from
 * all round. Most of the sky's light in a room has come straight in by the window: what stands in
 * its way throws a shadow that is seen.
 */
const SKY_IN = { direct: 6.5, far: 0.4, near: 0.2, round: 0.3 };
/**
 * The dark where things meet. Where two of the room's surfaces meet, each keeps some of the light
 * from all round off the other: `dark` of the half a black one would keep off, right at the
 * corner, less with distance and half as much `reach` metres out. Where the bed or the table
 * stands, the floor under it and the wall behind it lose `under` of their light, and less out to
 * `about` metres round it. `lit` is how much of all that is taken from a lamp's light as well.
 */
const MEETS = { dark: 0.6, reach: 0.5, under: 0.7, about: 0.3, lit: 0.6 };
/** The bedside table: how wide and deep its top is, and how high above the mattress's top. Metres. */
const TABLE = { wide: 0.42, deep: 0.4, top: 0.02 };
/** A thing stood on the table: how far in from the table's edge toward the bed, and from its edge toward the foot of the bed, its middle is. Metres. */
const STOOD = { in: [0.065, 0.08] as const };
/** How thick a wall is, in metres, to the light: what a shadow takes it for. */
const THICK = 0.06;
/** How bright a night sky with a moon in it is to look at, against the sky by day. */
const MOONLIT_SKY = 0.2;
/** How long the lens stays open for the lamp. */
const LAMP_EXPOSURE = 1;
/**
 * A band's own light, for a cue: a beam from each of its two windows toward the eye under it. How
 * strong each is while on, how far it reaches, how far from where it is aimed it spreads, in
 * radians, and how much of that spread it fades over. A small lamp a few centimetres from a closed
 * eye: it lights the lid, the brow over it and the side of the nose, and little beyond.
 */
const CUE_LIGHT = { strength: 0.015, reach: 0.15, spread: 0.5, soft: 0.7 };

const linear = ([red, green, blue]: Colour): THREE.Color => new THREE.Color().setRGB(red, green, blue, THREE.LinearSRGBColorSpace);

export interface Bedroom {
  /** What to add to a scene. */
  readonly group: THREE.Group;
  /** What is seen where nothing is. */
  readonly background: THREE.Color;
  /** How long the lens is to stay open for the light the room is in. */
  readonly exposure: number;
  /** Builds the bed's frame about a mattress, as a sleeper's bed has it. */
  setBed(mattress: THREE.Box3): void;
  /**
   * Hangs a thing on the board at the head of the bed, over the pillow, as a laboratory hangs the
   * box its leads go to, or takes it down. The thing's own +Z is out from the board. It is hung
   * once there is a bed.
   */
  hang(thing: THREE.Object3D | null): void;
  /**
   * Stands a thing on the bedside table, at its corner nearest the bed and clear of the lamp, as
   * the pump of a mask stands there, or takes it away. The thing's own +Y is up and its +Z is
   * turned toward the bed.
   */
  stand(thing: THREE.Object3D | null): void;
  /** Lights the room: as the sky is, and with the bedside lamp so far on, from 0 to 1. */
  setLight(daylight: Daylight, lamp: number): void;
  /**
   * Shines a band's own light, in the cue colour, as brightly as `level` says, from 0 (out) to 1: a
   * beam from each of two points toward another, all in the scene's measure. It is always in the
   * room and out until a cue is given: nothing has to be made anew in the middle of a night.
   */
  setCue(level: number, beams: readonly (readonly [from: THREE.Vector3, toward: THREE.Vector3])[]): void;
  dispose(): void;
}

/**
 * Wood, by rule: boards of one width running along Z, each of its own shade, with a grain along
 * it. On an upright face the boards lie one above the other. What is finer than the picture can
 * show (the grain, and the lines between boards seen from across the room) is left out by
 * degrees: drawn as it is, it breaks up into dashes and dots.
 */
function wood(dark: Colour, light: Colour, board: number, long: number, dull: number): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const across = positionWorld.x.add(positionWorld.y.mul(0.83)).div(board);
  const which = floor(across);
  // Each board is in pieces, and no two boards are joined at the same place.
  const along = positionWorld.z.add(hash(which).mul(long));
  const piece = which.add(floor(along.div(long)).mul(57.31));
  const shade = hash(piece);
  const fine = fwidth(across);
  const grain = mx_noise_float(vec3(across.mul(34), along.mul(2.2), shade.mul(9))).mul(
    float(1)
      .sub(fine.mul(34 * 0.9))
      .clamp(0, 1)
  );
  const tone = shade.mul(0.55).add(grain.mul(0.25)).add(0.2);
  // Between two boards, and where two pieces meet, there is a dark line.
  const beside = abs(fract(across).sub(0.5)).mul(2);
  const ends = abs(fract(along.div(long)).sub(0.5)).mul(2);
  // A line is drawn at least a pixel and a half wide, and fainter by as much as it has been widened.
  const [lineAcross, lineAlong] = [fine.mul(1.5).max(0.025), fwidth(along.div(long)).mul(1.5).max(0.0015)];
  const joint = float(1)
    .sub(smoothstep(float(1).sub(lineAcross), float(1), beside).mul(0.75).mul(float(0.025).div(lineAcross)))
    .mul(float(1).sub(smoothstep(float(1).sub(lineAlong), float(1), ends).mul(0.6).mul(float(0.0015).div(lineAlong))));
  material.colorNode = mix(vec3(...dark), vec3(...light), tone).mul(joint);
  material.roughnessNode = float(dull).add(grain.mul(0.12));
  return material;
}

const painted = (colour: Colour, dull = 0.9): THREE.MeshStandardNodeMaterial =>
  new THREE.MeshStandardNodeMaterial({ color: linear(colour), roughness: dull, metalness: 0 });

/** Cloth of a colour, seen from both its sides. */
function cloth(colour: Colour, relief: boolean): THREE.MeshPhysicalNodeMaterial {
  const material = clothOf(new THREE.MeshStandardMaterial({ color: linear(colour), roughness: 0.95 }), null, relief);
  material.side = THREE.DoubleSide;
  return material;
}

/** `tier` says how fine the pictures of the lamps' shadows are, and whether cloth has its grain: as on a laptop, where nothing is said. */
export function buildBedroom(tier: Pick<Tier, 'shadows' | 'relief'> = TIERS.fine): Bedroom {
  const group = new THREE.Group();
  group.name = 'bedroom';
  const floorAt = -BED_HEIGHT;
  const ceilingAt = floorAt + CEILING;
  const disposable: { dispose(): void }[] = [];
  const kept = <T extends { dispose(): void }>(thing: T): T => {
    disposable.push(thing);
    return thing;
  };

  /** A box with edges a little round, its middle at a place: what furniture is made of. */
  const block = (size: [number, number, number], at: [number, number, number], material: THREE.Material, round = 0.006): THREE.Mesh => {
    const mesh = new THREE.Mesh(
      kept(new RoundedBoxGeometry(size[0], size[1], size[2], 3, Math.min(round, Math.min(...size) / 2.01))),
      material
    );
    mesh.position.set(...at);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  /** A flat piece of wall, floor or ceiling: its middle at a place, facing a way. Light from behind it is stopped. */
  const flat = (
    width: number,
    height: number,
    at: [number, number, number],
    facing: [number, number, number],
    material: THREE.Material
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(kept(new THREE.PlaneGeometry(width, height)), material);
    mesh.position.set(...at);
    mesh.lookAt(at[0] + facing[0], at[1] + facing[1], at[2] + facing[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    // A wall has a thickness, and a shadow knows it: a second piece a little behind the first, never
    // seen, stops the light that would otherwise find its way round the edge where two walls meet.
    const behind = new THREE.Mesh(mesh.geometry, material);
    behind.position.set(at[0] - facing[0] * THICK, at[1] - facing[1] * THICK, at[2] - facing[2] * THICK);
    behind.quaternion.copy(mesh.quaternion);
    behind.castShadow = true;
    group.add(behind);
    return mesh;
  };

  // The floor: boards, a little worn. The walls and the ceiling: paint.
  const boards = kept(wood([0.075, 0.045, 0.026], [0.24, 0.155, 0.09], 0.14, 1.6, 0.5));
  const wall = kept(painted([0.33, 0.325, 0.31]));
  wall.shadowSide = THREE.DoubleSide;
  // How open each point of the walls, the floor and the ceiling is to the room's light, from 0 to
  // 1: less where another of them is near, and where the bed or the table stands.
  const bedMiddle = uniform(new THREE.Vector3(0, -100, 0));
  const bedHalf = uniform(new THREE.Vector3());
  const facing = normalWorld.abs();
  /** A surface across the way, so far off. `own` is 1 where the point is on that surface itself. */
  const across = (far: THREE.Node<'float'>, own: THREE.Node<'float'>): THREE.Node<'float'> =>
    float(1).sub(
      float(1)
        .sub(
          far.div(
            far
              .mul(far)
              .add(MEETS.reach ** 2)
              .sqrt()
          )
        )
        .mul(0.5 * MEETS.dark)
        .mul(float(1).sub(own))
    );
  /** A thing that stands in the room: its middle, and half its size each way. */
  const stood = (middle: THREE.Node<'vec3'>, half: THREE.Node<'vec3'>): THREE.Node<'float'> => {
    const far = positionWorld.sub(middle).abs().sub(half).max(0).length();
    return float(1).sub(
      float(1)
        .sub(
          far.div(
            far
              .mul(far)
              .add(MEETS.about ** 2)
              .sqrt()
          )
        )
        .mul(MEETS.under)
    );
  };
  const within = (at: THREE.Node<'float'>, low: number, high: number): THREE.Node<'float'> => min(at.sub(low), float(high).sub(at)).max(0);
  const open = across(within(positionWorld.x, WALLS.right, WALLS.left), facing.x)
    .mul(across(within(positionWorld.y, floorAt, ceilingAt), facing.y))
    .mul(across(within(positionWorld.z, WALLS.head, WALLS.foot), facing.z))
    .mul(stood(bedMiddle, bedHalf))
    .mul(stood(vec3(BULB[0], (TABLE.top + floorAt) / 2, BULB[2]), vec3(TABLE.wide / 2, (TABLE.top - floorAt) / 2, TABLE.deep / 2)));
  const shaded = mix(float(1), open, MEETS.lit);
  wall.colorNode = materialColor.mul(shaded);
  wall.aoNode = open;
  boards.colorNode = (boards.colorNode as THREE.Node<'vec3'>).mul(shaded);
  boards.aoNode = open;
  const white = kept(painted([0.62, 0.61, 0.58], 0.6));
  const wide = WALLS.left - WALLS.right;
  const long = WALLS.foot - WALLS.head;
  const midX = (WALLS.left + WALLS.right) / 2;
  const midZ = (WALLS.foot + WALLS.head) / 2;
  const midY = (floorAt + ceilingAt) / 2;
  // Each wall, the floor and the ceiling run a little past the corners they meet at, behind what
  // they meet: no light finds a way in between two of them.
  const past = 0.04;
  flat(wide + past, long + past, [midX, floorAt, midZ], [0, 1, 0], boards);
  flat(wide + past, long + past, [midX, ceilingAt, midZ], [0, -1, 0], wall);
  flat(wide + past, CEILING + past, [midX, midY, WALLS.head], [0, 0, 1], wall);
  flat(wide + past, CEILING + past, [midX, midY, WALLS.foot], [0, 0, -1], wall);
  flat(long + past, CEILING + past, [WALLS.left, midY, midZ], [-1, 0, 0], wall);
  // The wall with the window in it, in four pieces about the opening.
  const x = WALLS.right;
  flat(long + past, WINDOW.sill - floorAt + past / 2, [x, (WINDOW.sill + floorAt) / 2 - past / 4, midZ], [1, 0, 0], wall);
  flat(long + past, ceilingAt - WINDOW.top + past / 2, [x, (WINDOW.top + ceilingAt) / 2 + past / 4, midZ], [1, 0, 0], wall);
  flat(
    WINDOW.from - WALLS.head + past / 2,
    WINDOW.top - WINDOW.sill,
    [x, (WINDOW.sill + WINDOW.top) / 2, (WALLS.head + WINDOW.from) / 2 - past / 4],
    [1, 0, 0],
    wall
  );
  flat(
    WALLS.foot - WINDOW.to + past / 2,
    WINDOW.top - WINDOW.sill,
    [x, (WINDOW.sill + WINDOW.top) / 2, (WINDOW.to + WALLS.foot) / 2 + past / 4],
    [1, 0, 0],
    wall
  );
  // A board along the foot of each wall.
  const skirt = 0.09;
  block([wide, skirt, 0.014], [midX, floorAt + skirt / 2, WALLS.head + 0.007], white, 0.003);
  block([wide, skirt, 0.014], [midX, floorAt + skirt / 2, WALLS.foot - 0.007], white, 0.003);
  block([0.014, skirt, long], [WALLS.right + 0.007, floorAt + skirt / 2, midZ], white, 0.003);
  block([0.014, skirt, long], [WALLS.left - 0.007, floorAt + skirt / 2, midZ], white, 0.003);

  // The window: a frame in the opening with a bar across it and one down it, a sill, and what is outside.
  const windowZ = (WINDOW.from + WINDOW.to) / 2;
  const windowY = (WINDOW.sill + WINDOW.top) / 2;
  const opening = [WINDOW.to - WINDOW.from, WINDOW.top - WINDOW.sill] as const;
  const bar = 0.045;
  for (const z of [WINDOW.from + bar / 2, WINDOW.to - bar / 2]) block([0.07, opening[1], bar], [x - 0.02, windowY, z], white);
  for (const y of [WINDOW.sill + bar / 2, WINDOW.top - bar / 2]) block([0.07, bar, opening[0]], [x - 0.02, y, windowZ], white);
  block([0.03, opening[1], 0.03], [x - 0.02, windowY, windowZ], white);
  block([0.03, 0.03, opening[0]], [x - 0.02, windowY + 0.12, windowZ], white);
  block([0.16, 0.03, opening[0] + 0.12], [x + 0.05, WINDOW.sill - 0.015, windowZ], white);
  // Outside there is only sky: a plane as bright as the sky is, which gives no light of its own to the room.
  const outside = uniform(new THREE.Color(0, 0, 0));
  const skyMaterial = kept(new THREE.MeshBasicNodeMaterial());
  // A sky is not one colour: it is paler and brighter toward the horizon, and deeper overhead.
  // Only the middle of the sky's own height is seen through the window: it is over that part that it pales.
  const low = smoothstep(0.22, 0.78, float(1).sub(uv().y));
  skyMaterial.colorNode = mix(outside, vec3(luminance(outside)), low.mul(SKY_SEEN.pales)).mul(
    mix(float(SKY_SEEN.overhead), float(SKY_SEEN.horizon), low)
  );
  const sky = new THREE.Mesh(kept(new THREE.PlaneGeometry(opening[0] + 1.2, opening[1] + 1.2)), skyMaterial);
  sky.position.set(x - 0.5, windowY, windowZ);
  sky.lookAt(x + 1, windowY, windowZ);
  group.add(sky);
  // A curtain at each side of it, drawn back, hanging in folds from above the window nearly to the floor.
  const curtain = kept(cloth([0.3, 0.31, 0.33], tier.relief));
  for (const [z, away] of [
    [WINDOW.from - 0.2, -1],
    [WINDOW.to + 0.2, 1]
  ] as const) {
    const hung = kept(new THREE.PlaneGeometry(0.46, WINDOW.top + 0.18 - (floorAt + 0.03), 46, 1));
    const places = hung.attributes.position!;
    for (let place = 0; place < places.count; place += 1) {
      // A fold every seven centimetres, deeper toward the side the curtain is gathered at.
      const along = places.getX(place);
      places.setZ(place, 0.022 * Math.sin((along / 0.07) * 2 * Math.PI + away) * (0.6 + 0.4 * Math.cos(along * 5)));
    }
    hung.computeVertexNormals();
    const mesh = new THREE.Mesh(hung, curtain);
    mesh.position.set(x + 0.075, (WINDOW.top + 0.18 + floorAt + 0.03) / 2, z);
    mesh.rotation.y = Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  block([0.03, 0.03, opening[0] + 1.1], [x + 0.075, WINDOW.top + 0.2, windowZ], white, 0.012);

  // The bedside table, between the bed and the window's wall, by the pillow: a top, a drawer, four legs.
  const oak = kept(wood([0.2, 0.13, 0.075], [0.42, 0.3, 0.19], 0.09, 0.9, 0.42));
  const table = { x: BULB[0], z: BULB[2], ...TABLE };
  block([table.wide, 0.024, table.deep], [table.x, table.top - 0.012, table.z], oak, 0.004);
  block([table.wide - 0.03, 0.15, table.deep - 0.03], [table.x, table.top - 0.1, table.z], oak, 0.004);
  block([0.012, 0.012, 0.11], [table.x + table.wide / 2 - 0.012, table.top - 0.1, table.z], kept(painted([0.05, 0.05, 0.05], 0.4)), 0.004);
  for (const dx of [-1, 1])
    for (const dz of [-1, 1]) {
      const leg = floorAt - (table.top - 0.175);
      block(
        [0.03, -leg, 0.03],
        [table.x + dx * (table.wide / 2 - 0.03), table.top - 0.175 + leg / 2, table.z + dz * (table.deep / 2 - 0.03)],
        oak,
        0.004
      );
    }
  // The lamp: a foot, a stem, and a shade of cloth that the bulb shows through.
  const brass = kept(new THREE.MeshStandardNodeMaterial({ color: linear([0.32, 0.24, 0.13]), roughness: 0.38, metalness: 0.9 }));
  const foot = new THREE.Mesh(
    kept(
      new THREE.LatheGeometry(
        [
          [0, 0.0],
          [0.07, 0.0],
          [0.072, 0.008],
          [0.06, 0.018],
          [0.016, 0.024],
          [0.011, 0.04],
          [0.011, BULB[1] - table.top - 0.06],
          [0, BULB[1] - table.top - 0.06]
        ].map(([radius, height]) => new THREE.Vector2(radius, height)),
        40
      )
    ),
    brass
  );
  foot.position.set(table.x, table.top, table.z);
  foot.castShadow = true;
  foot.receiveShadow = true;
  group.add(foot);
  const lit = uniform(0);
  const shadeMaterial = kept(
    new THREE.MeshStandardNodeMaterial({ color: linear([0.62, 0.55, 0.44]), roughness: 0.95, metalness: 0, side: THREE.DoubleSide })
  );
  // A lit shade is the one thing in the room that shines of itself: cloth with a bulb behind it.
  shadeMaterial.emissiveNode = vec3(...LAMP)
    .mul(lit)
    .mul(1.6);
  const shade = new THREE.Mesh(kept(new THREE.CylinderGeometry(0.085, 0.125, 0.17, 48, 1, true)), shadeMaterial);
  shade.position.set(...BULB);
  // The shade does not stand in the way of its own bulb.
  shade.castShadow = false;
  shade.receiveShadow = true;
  group.add(shade);

  // The lights. One beam for whichever of the sun and the moon is up, which throws the window's
  // shape across the room. The sky's own light, from the window inward. The lamp: one light
  // toward the bed that throws shadows, one that goes everywhere and does not. And what comes
  // back off the walls.
  const beam = new THREE.DirectionalLight(0xffffff, 0);
  beam.castShadow = true;
  beam.shadow.mapSize.set(2048 * tier.shadows, 2048 * tier.shadows);
  beam.shadow.bias = -0.0006;
  beam.shadow.normalBias = 0.012;
  // The moon is half a degree across, and a window's edge a few metres off is not sharp on a pillow.
  softEdged(beam, 5 * tier.shadows);
  Object.assign(beam.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 0.5, far: 14 });
  beam.target.position.set(0.2, 0, 1.1);
  const glow = new THREE.SpotLight(0xffffff, 0, 0, 1.25, 1, 1.4);
  glow.position.set(x - 0.6, windowY + 0.3, windowZ);
  glow.target.position.set(0.6, -0.1, 0.5);
  // The sky's light comes in by the window and by nothing else, and the sky is wide: what stands
  // in its way throws a shadow with a broad soft edge, away from the window.
  glow.castShadow = true;
  glow.shadow.mapSize.set(1024 * tier.shadows, 1024 * tier.shadows);
  glow.shadow.bias = -0.0015;
  glow.shadow.normalBias = 0.015;
  glow.shadow.camera.near = 0.3;
  glow.shadow.camera.far = 9;
  // They are worked out for the middle of its light, where the bed is, and so more finely.
  glow.shadow.focus = 0.5;
  softEdged(glow, 8 * tier.shadows);
  const toBed = new THREE.SpotLight(linear(LAMP), 0, 0, 1.1, 0.7, 2);
  toBed.position.set(...BULB);
  toBed.target.position.set(0.1, 0.05, 0.25);
  toBed.castShadow = true;
  toBed.shadow.mapSize.set(1024 * tier.shadows, 1024 * tier.shadows);
  toBed.shadow.bias = -0.0008;
  toBed.shadow.normalBias = 0.01;
  // A lampshade is a wide light: what it throws has no hard edge.
  softEdged(toBed, 4 * tier.shadows);
  toBed.shadow.camera.near = 0.15;
  toBed.shadow.camera.far = 6;
  const about = new THREE.PointLight(linear(LAMP), 0, 0, 2);
  about.position.set(...BULB);
  // What the walls give back: most of it from the wall that faces the window, which is behind
  // whoever looks at the bed from the sleeper's left, and the rest from everywhere.
  const bounce = new THREE.DirectionalLight(0xffffff, 1);
  bounce.position.set(1.9, 1.8, 1.6);
  bounce.target.position.set(0, 0.1, 0.5);
  // And some from the window's own side, low: off the floor and the sill where the beam lands. A
  // face turned to the window is turned to the brighter side of the room.
  const near = new THREE.DirectionalLight(0xffffff, 1);
  near.position.set(-1.6, 0.9, 0.9);
  near.target.position.set(0, 0.15, 0);
  const back = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  // A band's own light: out until a cue of light is given, and then where the band is.
  const cues = [0, 1].map(() => {
    const cue = new THREE.SpotLight(new THREE.Color(CUE), 0, CUE_LIGHT.reach, CUE_LIGHT.spread, CUE_LIGHT.soft, 2);
    cue.castShadow = false;
    return cue;
  });
  const aimed = new THREE.Vector3();
  group.add(beam, beam.target, glow, glow.target, toBed, toBed.target, about, bounce, bounce.target, near, near.target, back);
  for (const cue of cues) group.add(cue, cue.target);
  /**
   * The light that is given back, as shares of what the sky, the beam and the lamp each send in.
   * A beam sends in less the more it comes along the window's wall, and none from behind it.
   */
  const given = (daylight: Daylight, lamp: number, sky: number, direct: number, warm: number, into: THREE.Color): void => {
    const [a, b, c] = [sky * daylight.sky.strength, direct * daylight.beam.strength * Math.max(0, -daylight.toward[0]), warm * lamp];
    into.setRGB(
      daylight.sky.colour[0] * a + daylight.beam.colour[0] * b + LAMP[0] * c,
      daylight.sky.colour[1] * a + daylight.beam.colour[1] * b + LAMP[1] * c,
      daylight.sky.colour[2] * a + daylight.beam.colour[2] * b + LAMP[2] * c,
      THREE.LinearSRGBColorSpace
    );
  };

  const background = new THREE.Color(0x020203);
  const toward = new THREE.Vector3();
  let exposure = 1;
  let frame: THREE.Mesh[] = [];
  // What is hung on the board at the bed's head, where it hangs, and whether there is a bed yet to hang it over.
  let hung: THREE.Object3D | null = null;
  const hook = new THREE.Vector3();
  // What stands on the bedside table beside the lamp.
  let standing: THREE.Object3D | null = null;
  let bedded = false;

  return {
    group,
    background,
    get exposure() {
      return exposure;
    },
    hang(thing) {
      if (hung && hung !== thing) hung.removeFromParent();
      hung = thing;
      if (!thing) return;
      thing.position.copy(hook);
      thing.rotation.set(0, 0, 0);
      thing.visible = bedded;
      group.add(thing);
    },
    stand(thing) {
      if (standing && standing !== thing) standing.removeFromParent();
      standing = thing;
      if (!thing) return;
      thing.position.set(table.x + table.wide / 2 - STOOD.in[0], table.top, table.z + table.deep / 2 - STOOD.in[1]);
      thing.rotation.set(0, Math.PI / 2, 0);
      group.add(thing);
    },
    setBed(mattress) {
      for (const piece of frame) piece.removeFromParent();
      const size = mattress.getSize(new THREE.Vector3());
      const middle = mattress.getCenter(new THREE.Vector3());
      const under = mattress.min.y;
      const felt = kept(cloth([0.17, 0.165, 0.16], tier.relief));
      const dark = kept(wood([0.06, 0.04, 0.026], [0.15, 0.1, 0.06], 0.07, 1.2, 0.5));
      // A base no wider than the mattress, so that the duvet hangs clear of it, on four feet, and a board at the head.
      const base = 0.15;
      // The bed keeps the room's light off the floor under it and off the wall behind it.
      // What is hung on the board at the head is on its face, so far above the mattress.
      hook.set(middle.x, mattress.max.y + HUNG, mattress.min.z - 0.045 + 0.03 + 0.001);
      bedded = true;
      if (hung) {
        hung.position.copy(hook);
        hung.visible = true;
      }
      bedMiddle.value.set(middle.x, (mattress.max.y + floorAt) / 2, middle.z - 0.04);
      bedHalf.value.set(size.x / 2, (mattress.max.y - floorAt) / 2, size.z / 2 + 0.04);
      frame = [
        block([size.x - 0.03, base, size.z - 0.02], [middle.x, under - base / 2, middle.z], felt, 0.012),
        block([size.x + 0.1, 0.95, 0.06], [middle.x, floorAt + 0.475, mattress.min.z - 0.045], felt, 0.02)
      ];
      for (const dx of [-1, 1])
        for (const dz of [-1, 1]) {
          const tall = under - base - floorAt;
          frame.push(
            block(
              [0.06, tall, 0.06],
              [middle.x + dx * (size.x / 2 - 0.1), floorAt + tall / 2, middle.z + dz * (size.z / 2 - 0.12)],
              dark,
              0.008
            )
          );
        }
    },
    setLight(daylight, lamp) {
      // The beam stands off toward the sun or the moon, and looks at the middle of the room.
      beam.position.copy(beam.target.position).addScaledVector(toward.set(...daylight.toward), 7);
      beam.color.setRGB(...daylight.beam.colour, THREE.LinearSRGBColorSpace);
      beam.intensity = daylight.beam.strength;
      glow.color.setRGB(...daylight.sky.colour, THREE.LinearSRGBColorSpace);
      glow.intensity = daylight.sky.strength * SKY_IN.direct;
      // The sky that is seen through the window: as bright as what it sends in by day, and by night
      // as bright as a sky is with a moon in it, which is brighter than a room the moon lights.
      const moonlit = daylight.sun < 0 ? MOONLIT_SKY * Math.min(1, daylight.beam.strength / 2) : 0;
      outside.value
        .setRGB(...daylight.sky.colour, THREE.LinearSRGBColorSpace)
        .multiplyScalar(Math.max(daylight.sky.strength * 0.9, moonlit));
      toBed.intensity = LAMP_STRENGTH * lamp;
      about.intensity = LAMP_STRENGTH * 0.35 * lamp;
      lit.value = lamp;
      // What the walls give back is of the colour of what lights them, and a share of it.
      // Most of it comes from everywhere, and so is kept out of a crease or a fold by what stands round it.
      // Of a beam little comes back: it lights a patch as large as the window, and a room is many times that.
      given(daylight, lamp, SKY_IN.far, RETURNED.far, 0.16, bounce.color);
      given(daylight, lamp, SKY_IN.near, RETURNED.near, 0.1, near.color);
      given(daylight, lamp, SKY_IN.round, RETURNED.round, 0.25, back.color);
      back.groundColor.copy(back.color).multiplyScalar(0.45);
      exposure = daylight.exposure + (LAMP_EXPOSURE - daylight.exposure) * lamp;
    },
    setCue(level, beams) {
      cues.forEach((cue, i) => {
        const [from, toward] = beams[i] ?? [];
        cue.intensity = from && toward ? CUE_LIGHT.strength * Math.min(1, Math.max(0, level)) : 0;
        if (cue.intensity === 0 || !from || !toward) return;
        cue.position.copy(group.worldToLocal(aimed.copy(from)));
        cue.target.position.copy(group.worldToLocal(aimed.copy(toward)));
      });
    },
    dispose() {
      for (const thing of disposable) thing.dispose();
      beam.dispose();
      glow.dispose();
      toBed.dispose();
      about.dispose();
      bounce.dispose();
      near.dispose();
      back.dispose();
      for (const cue of cues) cue.dispose();
    }
  };
}
