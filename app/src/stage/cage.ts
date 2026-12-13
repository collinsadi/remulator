// A laboratory rat's cage: a clear tub on a steel shelf, a wire lid with a hopper of food and a
// bottle of water, and bedding of pale wood chips. For a rat with a tethered implant, a cable comes
// down through the lid from a swivel on an arm above, which turns as the rat does. For one with a
// telemetered implant, the cage stands on a flat receiver that hears the implant's radio. All of it
// is built here, by rule, to the size a rat's cage is: there is no file of it to fetch, and it is no
// maker's cage in particular.
//
// The room is dark and plain, as the fitting room is: the cage is lit by one soft lamp from the upper
// left, and a lamp behind it draws its clear edges. While the day's lights are off, a dim red lamp
// lights it instead, as a laboratory looks in on its rats at night.
//
// Its axes: the floor of the tub at Y = 0 with its middle over the origin, its length along X, and
// its front toward +Z, where the camera stands. Metres.
import * as THREE from 'three/webgpu';
import { dFdx, dFdy, float, materialColor, mix, mx_noise_float, normalView, positionWorld, smoothstep, vec3 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { softEdged } from './shade';
import { TIERS } from './tiers';
import type { Tier } from './tiers';

/**
 * The tub: its length, width and height inside, the radius of its upright corners, how much wider
 * it is at the top than at the floor on each side, and how far its lip stands out round the top.
 */
export const TUB = { long: 0.46, wide: 0.3, high: 0.21, corner: 0.035, flare: 0.012, lip: 0.014 } as const;
/** How deep the bedding lies, away from the walls, and how far in from the walls it stops. */
export const BEDDING = { deep: 0.025, inset: 0.004 } as const;
/** The lid's wires: their radius, how far apart they are, and the radius of the frame they are held in. */
const LID = { wire: 0.0016, apart: 0.0095, frame: 0.0032 } as const;
/** The hopper: where it begins and ends along the length, how deep it hangs into the cage, and how wide its floor is. */
const HOPPER = { from: 0.05, to: 0.21, deep: 0.095, floor: 0.035 } as const;
/** The bottle: its radius and length, how steeply it lies, and where its base is, along the length and toward the back. */
const BOTTLE = { radius: 0.032, long: 0.15, slope: 0.5, base: 0.012, back: -0.07 } as const;
/** The swivel the cable turns in: how high above the lid it hangs, its radius and its height. */
const SWIVEL = { above: 0.13, radius: 0.013, high: 0.05 } as const;
/** The receiver a telemetered implant is heard by: a flat plate the cage stands on, so long, wide and thick. */
export const RECEIVER = { long: 0.56, wide: 0.4, thick: 0.018 } as const;
/** The colour of the room's floor and its far wall: the fitting room's. */
const ROOM = 0x3a3a3e;
/** How far the floor is below the shelf, and the wall behind it. Metres. */
const FLOOR_BELOW = 0.9;
const WALL_BEHIND = 1.8;
/**
 * How strong each lamp is, in candelas. The soft lamp is some two metres from the cage: at this
 * strength the cage is lit as the fitting room lights a face. The lamp behind is nearer, and
 * weaker; the wash lights the far wall, and the red lamp of the dark is dim.
 */
const LAMPS = { key: 16, edge: 9, wash: 40, fill: 0.45, red: 2.2 } as const;
/** How much light the room's bright parts give back to what shines: the clear tub, the steel. */
const GIVES_BACK = 0.6;
/** How long the lens stays open: in the room's light, and in the red lamp's. */
const EXPOSURE = { light: 1, dark: 2.2 } as const;

export interface Cage {
  /** What to add to a scene. */
  readonly group: THREE.Group;
  /** What is seen where nothing is. */
  readonly background: THREE.Color;
  /** How long the lens is to stay open for the light the cage is in just now. */
  readonly exposure: number;
  /** How much the room's bright parts are seen in what shines, for the light the cage is in just now: for the scene's environment. */
  readonly givesBack: number;
  /** Sets how far the room's lights are on, from 0 (off: the red lamp alone) to 1. */
  setLight(on: number): void;
  /** Hangs the cable and its swivel over the cage, for a tethered implant; or stands the cage on its receiver, for a telemetered one. */
  setTethered(tethered: boolean): void;
  /** What stands in the tub is put here: in the tub's measure, its floor at Y = 0, and raised with it onto a receiver. */
  readonly inside: THREE.Group;
  /**
   * Hangs the cable from the swivel down to a plug at `end`, which it leaves the way `out` says; or,
   * with nothing, lets its end lie on the bedding. In the measure of `inside`.
   */
  cableTo(end: THREE.Vector3 | null, out?: THREE.Vector3): void;
  dispose(): void;
}

/** A point of a ring round the tub, and which way the tub's side faces there, in X and Z. */
interface RingPoint {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

/**
 * The points round a rectangle with rounded corners, half so long and half so wide, from its +X side
 * to its +Z side and on (clockwise seen from above), each with the way the side faces: along a straight
 * side the way that side faces.
 */
function roundedRing(halfLong: number, halfWide: number, radius: number, perCorner = 8): RingPoint[] {
  const points: RingPoint[] = [];
  const corners: [number, number, number][] = [
    [halfLong - radius, halfWide - radius, 0],
    [-(halfLong - radius), halfWide - radius, Math.PI / 2],
    [-(halfLong - radius), -(halfWide - radius), Math.PI],
    [halfLong - radius, -(halfWide - radius), (3 * Math.PI) / 2]
  ];
  for (const [x, z, from] of corners)
    for (let step = 0; step <= perCorner; step += 1) {
      const turned = from + (step / perCorner) * (Math.PI / 2);
      points.push({ x: x + radius * Math.cos(turned), z: z + radius * Math.sin(turned), nx: Math.cos(turned), nz: Math.sin(turned) });
    }
  return points;
}

/** A band that stands on a ring of points: from `below` at each point to `above`, a height or a height for each point. Its faces turn out. */
function band(ring: RingPoint[], below: number, above: number | ((point: RingPoint) => number), upper = ring): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const top = (point: RingPoint): number => (typeof above === 'number' ? above : above(point));
  for (let at = 0; at < ring.length; at += 1) {
    const next = (at + 1) % ring.length;
    // The ring turns clockwise seen from above, so a face's corners go up before they go along, to turn out.
    const corners: [RingPoint, number][] = [
      [ring[at]!, below],
      [upper[next]!, top(ring[next]!)],
      [ring[next]!, below],
      [ring[at]!, below],
      [upper[at]!, top(ring[at]!)],
      [upper[next]!, top(ring[next]!)]
    ];
    for (const [point, y] of corners) {
      positions.push(point.x, y, point.z);
      normals.push(point.nx, 0, point.nz);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

/** A flat ring between two rings of the same number of points, at one height, facing up. */
function flatRing(inner: RingPoint[], outer: RingPoint[], y: number): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let at = 0; at < inner.length; at += 1) {
    const next = (at + 1) % inner.length;
    for (const point of [inner[at]!, outer[next]!, outer[at]!, inner[at]!, inner[next]!, outer[next]!]) positions.push(point.x, y, point.z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A number from 0 to 1 for each whole number, always the same for the same one: what is strewn is strewn the same each time. */
function scatter(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** How high the top of the bedding is over a point of the tub's floor: heaped a little along the walls, where a rat pushes it, and uneven everywhere. */
export function beddingAt(x: number, z: number): number {
  const walls = Math.min(1, (Math.abs(x) / (TUB.long / 2)) ** 4 + (Math.abs(z) / (TUB.wide / 2)) ** 4);
  const rough = (Math.sin(x * 61 + z * 13) + Math.sin(z * 47 - x * 29)) * 0.0015;
  return BEDDING.deep + walls * 0.012 + rough;
}

/** A point of the tub's floor, moved in to the curve of a corner where it lies outside it, so far in from the wall. */
export function withinFloor(x: number, z: number, inset: number): [number, number] {
  const [cornerX, cornerZ] = [TUB.long / 2 - TUB.corner, TUB.wide / 2 - TUB.corner];
  const [overX, overZ] = [Math.abs(x) - cornerX, Math.abs(z) - cornerZ];
  const far = Math.hypot(overX, overZ);
  const most = TUB.corner - inset;
  if (overX <= 0 || overZ <= 0 || far <= most) return [x, z];
  return [Math.sign(x) * (cornerX + (overX * most) / far), Math.sign(z) * (cornerZ + (overZ * most) / far)];
}

/**
 * What the room's bright parts look like from the cage: the soft lamp up to its left, the lamp behind
 * it, and the dark room round them. What shines in the cage shows them: the scene's environment is
 * made from this, once, and the scene is given it.
 */
export function cageSurroundings(): THREE.Scene {
  const room = new THREE.Scene();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(8, 5, 8), new THREE.MeshBasicNodeMaterial({ color: 0x0c0c0d, side: THREE.BackSide }));
  walls.position.y = 1.2;
  const bright = (wide: number, tall: number, strength: number, at: readonly [number, number, number]): THREE.Mesh => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
    (panel.material as THREE.MeshBasicNodeMaterial).colorNode = vec3(strength, strength * 0.97, strength * 0.93);
    panel.position.set(...at);
    panel.lookAt(0, 0.12, 0);
    return panel;
  };
  room.add(walls, bright(1.4, 0.9, 6, [-0.9, 1.5, 1.0]), bright(0.9, 0.35, 3, [0.7, 0.8, -1.1]), bright(3, 0.6, 0.6, [0, 2.4, 0]));
  return room;
}

/** `tier` says how fine the lamp's shadow is, and whether the bedding's chips are each drawn. */
export function buildCage(tier: Pick<Tier, 'shadows' | 'relief'> = TIERS.fine): Cage {
  const group = new THREE.Group();
  group.name = 'cage';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const instanced: THREE.InstancedMesh[] = [];
  const kept = <T extends THREE.BufferGeometry>(geometry: T): T => (geometries.push(geometry), geometry);
  const made = <T extends THREE.Material>(material: T): T => (materials.push(material), material);
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, shadows = true): THREE.Mesh => {
    const one = new THREE.Mesh(kept(geometry), material);
    one.castShadow = shadows;
    one.receiveShadow = true;
    return one;
  };
  const many = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh => {
    const ones = new THREE.InstancedMesh(kept(geometry), material, count);
    ones.castShadow = true;
    ones.receiveShadow = true;
    instanced.push(ones);
    return ones;
  };
  const place = new THREE.Object3D();
  const put = (ones: THREE.InstancedMesh, at: number): void => {
    place.updateMatrix();
    ones.setMatrixAt(at, place.matrix);
  };
  const halfLong = TUB.long / 2;
  const halfWide = TUB.wide / 2;

  // The room: a floor below the shelf and a wall far behind it, both as dark as the fitting room's.
  const dark = made(new THREE.MeshStandardNodeMaterial({ color: ROOM, roughness: 0.95, metalness: 0 }));
  const floor = mesh(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), dark, false);
  floor.position.y = -FLOOR_BELOW;
  const wall = mesh(new THREE.PlaneGeometry(12, 6), dark, false);
  wall.position.set(0, 3 - FLOOR_BELOW, -WALL_BEHIND);

  // The shelf, of brushed steel, its grain along its length: long, as a rack's shelf is, and holding this cage alone.
  const steel = made(new THREE.MeshStandardNodeMaterial({ color: 0xb4b8bd, roughness: 0.4, metalness: 0.9 }));
  // Brushed, and not polished: the lamp's highlight on the shelf is a soft sheen, and not a pool of light beside the cage.
  steel.roughnessNode = float(0.5).add(mx_noise_float(positionWorld.mul(vec3(4, 1, 900))).mul(0.08));
  const shelf = mesh(new THREE.BoxGeometry(3, 0.025, 0.62), steel, false);
  shelf.position.set(0, -0.0125, -0.04);

  // What stands on the shelf: the cage, on its receiver where there is one.
  const held = new THREE.Group();
  held.name = 'held';

  // The tub. Clear plastic is seen where it is seen edge-on, and is all but gone where it is looked
  // through straight: so it is drawn, with either renderer, as that, and nothing bends the light through it.
  const clear = made(
    new THREE.MeshPhysicalNodeMaterial({
      color: 0xdfe7ea,
      roughness: 0.06,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  clear.opacityNode = mix(float(0.04), float(0.55), float(1).sub(normalView.z.abs()).pow(2.5));
  const floorRing = roundedRing(halfLong, halfWide, TUB.corner);
  const topRing = roundedRing(halfLong + TUB.flare, halfWide + TUB.flare, TUB.corner + TUB.flare);
  const lipRing = roundedRing(halfLong + TUB.flare + TUB.lip, halfWide + TUB.flare + TUB.lip, TUB.corner + TUB.flare + TUB.lip);
  const sides = mesh(band(floorRing, 0, TUB.high, topRing), clear, false);
  const lip = mesh(flatRing(topRing, lipRing, TUB.high), clear, false);
  const skirt = mesh(band(lipRing, TUB.high - 0.012, TUB.high), clear, false);
  const tubFloor = mesh(
    new THREE.ShapeGeometry(new THREE.Shape(floorRing.map((point) => new THREE.Vector2(point.x, point.z)))).rotateX(Math.PI / 2),
    clear,
    false
  );
  tubFloor.position.y = 0.002;
  // Drawn after what is behind it and in it, as a clear thing is.
  sides.name = 'tub';
  for (const part of [sides, lip, skirt, tubFloor]) part.renderOrder = 2;

  // The bedding: chips of aspen, pale and dry, in a layer that fills the floor to its walls and corners.
  const chips = made(new THREE.MeshStandardNodeMaterial({ color: 0xcfb98c, roughness: 0.95, metalness: 0 }));
  const grain = mx_noise_float(positionWorld.xz.mul(140));
  const flake = smoothstep(0.15, 0.5, mx_noise_float(positionWorld.xz.mul(55).add(grain.mul(0.4))));
  chips.colorNode = materialColor.mul(mix(float(0.72), float(1.06), flake)).mul(float(0.92).add(grain.mul(0.08)));
  const across = 96;
  const lying = kept(
    new THREE.PlaneGeometry(TUB.long - 2 * BEDDING.inset, TUB.wide - 2 * BEDDING.inset, across, Math.round((across * TUB.wide) / TUB.long))
  );
  lying.rotateX(-Math.PI / 2);
  const heaped = lying.getAttribute('position') as THREE.BufferAttribute;
  for (let at = 0; at < heaped.count; at += 1) {
    const [x, z] = withinFloor(heaped.getX(at), heaped.getZ(at), BEDDING.inset);
    heaped.setXYZ(at, x, beddingAt(x, z), z);
  }
  lying.computeVertexNormals();
  const bedding = new THREE.Mesh(lying, chips);
  bedding.receiveShadow = true;
  // Its edge, against the walls: seen through them, it is a layer, and not a mat that floats.
  const edge = mesh(
    band(roundedRing(halfLong - BEDDING.inset, halfWide - BEDDING.inset, TUB.corner - BEDDING.inset, 12), 0, (point) =>
      beddingAt(point.x, point.z)
    ),
    chips,
    false
  );
  edge.name = 'bedding edge';
  held.add(bedding, edge);
  // Where the picture is fine enough, the chips on top are each drawn: small, flat, and turned every way.
  if (tier.relief) {
    const count = 2000;
    const strewn = many(new THREE.BoxGeometry(0.011, 0.0014, 0.006), chips, count);
    for (let at = 0; at < count; at += 1) {
      const [x, z] = withinFloor((scatter(at * 3) - 0.5) * (TUB.long - 0.024), (scatter(at * 3 + 1) - 0.5) * (TUB.wide - 0.024), 0.012);
      place.position.set(x, beddingAt(x, z) + 0.0008, z);
      place.rotation.set((scatter(at * 7) - 0.5) * 0.9, scatter(at * 3 + 2) * Math.PI * 2, (scatter(at * 11) - 0.5) * 0.9);
      place.scale.setScalar(0.5 + scatter(at * 13) * 0.9);
      put(strewn, at);
    }
    place.scale.setScalar(1);
    held.add(strewn);
  }

  // The lid: a frame of thick wire round the top, and thin wires along it, too close together for a rat to get through.
  const wire = made(new THREE.MeshStandardNodeMaterial({ color: 0xc4c8cc, roughness: 0.28, metalness: 0.9, side: THREE.DoubleSide }));
  {
    // From afar a wire is a pixel wide or less, and its highlight would come and go across the lid in bands: so a
    // highlight is spread by how far the wire's surface turns within a pixel, as a camera's would be blurred.
    const across = dFdx(normalView);
    const down = dFdy(normalView);
    wire.roughnessNode = float(0.28 * 0.28)
      .add(across.dot(across).add(down.dot(down)).mul(2).min(0.5))
      .sqrt();
  }
  const lidY = TUB.high + 0.004;
  const framePath = new THREE.CatmullRomCurve3(
    roundedRing(halfLong + TUB.flare, halfWide + TUB.flare, TUB.corner + TUB.flare).map(
      (point) => new THREE.Vector3(point.x, lidY, point.z)
    ),
    true
  );
  const frame = mesh(new THREE.TubeGeometry(framePath, 160, LID.frame, 8, true), wire);
  // The wires run along the cage's length, on either side of the hopper, which hangs from the lid between them.
  const rows = Math.floor((TUB.wide + TUB.flare * 2 - 0.02) / LID.apart);
  const firstRow = -halfWide - TUB.flare + 0.01 + LID.apart / 2;
  const wires = many(new THREE.CylinderGeometry(LID.wire, LID.wire, 1, 6).rotateZ(Math.PI / 2), wire, rows * 2);
  {
    let count = 0;
    for (let row = 0; row < rows; row += 1)
      for (const [from, to] of [
        [-halfLong - TUB.flare + 0.004, HOPPER.from],
        [HOPPER.to, halfLong + TUB.flare - 0.004]
      ] as const) {
        place.position.set((from + to) / 2, lidY, firstRow + row * LID.apart);
        place.rotation.set(0, 0, 0);
        place.scale.set(to - from, 1, 1);
        put(wires, count);
        count += 1;
      }
    place.scale.setScalar(1);
  }

  // The hopper: a trough that hangs into the cage across its width, with sides of wire that slope in
  // to a narrow floor and ends of sheet steel, and the pellets of food heaped in it.
  {
    const width = TUB.wide - 0.006;
    const slope = (HOPPER.to - HOPPER.from - HOPPER.floor) / 2;
    const length = Math.hypot(slope, HOPPER.deep);
    const perSide = Math.floor(width / 0.011);
    // Wires down each sloping side, and across at the top, the middle and the floor.
    const down = many(new THREE.CylinderGeometry(LID.wire, LID.wire, length, 6), wire, perSide * 2);
    for (let wireAt = 0; wireAt < perSide; wireAt += 1)
      for (const [side, x] of [
        [1, HOPPER.from + slope / 2],
        [-1, HOPPER.to - slope / 2]
      ] as const) {
        place.position.set(x, lidY - HOPPER.deep / 2, -width / 2 + (wireAt + 0.5) * (width / perSide));
        // Turned from upright to lie along its side's slope.
        place.rotation.set(0, 0, Math.atan2(side * slope, HOPPER.deep));
        put(down, wireAt * 2 + (side === 1 ? 0 : 1));
      }
    const levels = [0, 0.5, 1];
    const crossing = many(
      new THREE.CylinderGeometry(LID.wire * 1.4, LID.wire * 1.4, width, 6).rotateX(Math.PI / 2),
      wire,
      levels.length * 2
    );
    levels.forEach((level, at) => {
      for (const [side, x] of [
        [0, HOPPER.from + slope * level],
        [1, HOPPER.to - slope * level]
      ] as const) {
        place.position.set(x, lidY - HOPPER.deep * level, 0);
        place.rotation.set(0, 0, 0);
        put(crossing, at * 2 + side);
      }
    });
    const end = new THREE.Shape([
      new THREE.Vector2(HOPPER.from, lidY),
      new THREE.Vector2(HOPPER.to, lidY),
      new THREE.Vector2(HOPPER.to - slope, lidY - HOPPER.deep),
      new THREE.Vector2(HOPPER.from + slope, lidY - HOPPER.deep)
    ]);
    const sheet = made(new THREE.MeshStandardNodeMaterial({ color: 0xb4b9be, roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide }));
    const ends = [-1, 1].map((side) => {
      const plate = mesh(new THREE.ShapeGeometry(end), sheet);
      plate.position.z = (side * width) / 2;
      return plate;
    });
    // Pellets of chow: pressed meal, dull, rough and a pale greyish brown.
    const food = made(new THREE.MeshStandardNodeMaterial({ color: 0x9c8b6e, roughness: 1, metalness: 0 }));
    food.colorNode = materialColor.mul(float(0.82).add(mx_noise_float(positionWorld.mul(520)).mul(0.22)));
    const count = 130;
    const pellets = many(new THREE.CapsuleGeometry(0.0065, 0.014, 3, 8), food, count);
    for (let at = 0; at < count; at += 1) {
      // Heaped in the trough: more of them low down, each lying every which way.
      const high = scatter(at * 5) ** 1.6 * HOPPER.deep * 0.75;
      const reach = HOPPER.floor / 2 + (high / HOPPER.deep) * slope - 0.008;
      place.position.set(
        (HOPPER.from + HOPPER.to) / 2 + (scatter(at * 5 + 1) - 0.5) * 2 * reach,
        lidY - HOPPER.deep + 0.008 + high,
        (scatter(at * 5 + 2) - 0.5) * (width - 0.03)
      );
      place.rotation.set(scatter(at * 5 + 3) * Math.PI, scatter(at * 5 + 4) * Math.PI, scatter(at * 9) * Math.PI);
      put(pellets, at);
    }
    held.add(down, crossing, pellets, ...ends);
  }

  // The bottle: clear plastic with water in it, lying on the lid with its cap down toward the end of the
  // cage, and a steel spout through the wires, which the rat drinks from.
  const bottle = new THREE.Group();
  {
    const shoulder = BOTTLE.long - 0.028;
    const outline = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(BOTTLE.radius * 0.94, 0.002),
      new THREE.Vector2(BOTTLE.radius, 0.012),
      new THREE.Vector2(BOTTLE.radius, shoulder),
      new THREE.Vector2(BOTTLE.radius * 0.55, BOTTLE.long - 0.008),
      new THREE.Vector2(BOTTLE.radius * 0.55, BOTTLE.long)
    ];
    const body = mesh(new THREE.LatheGeometry(outline, 40), clear, false);
    body.renderOrder = 2;
    const watery = made(
      new THREE.MeshPhysicalNodeMaterial({
        color: 0xb9d6e4,
        roughness: 0.05,
        metalness: 0,
        transparent: true,
        opacity: 0.5,
        depthWrite: false
      })
    );
    // The water fills it but for a little at the top.
    const full = shoulder * 0.86;
    const water = mesh(new THREE.CylinderGeometry(BOTTLE.radius * 0.93, BOTTLE.radius * 0.93, full, 32), watery, false);
    water.position.y = shoulder - full / 2;
    water.renderOrder = 1;
    const cap = mesh(new THREE.CylinderGeometry(BOTTLE.radius * 0.62, BOTTLE.radius * 0.62, 0.018, 24), wire);
    cap.position.y = BOTTLE.long + 0.009;
    const spout = mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.05, 12), wire);
    spout.position.y = BOTTLE.long + 0.018 + 0.025;
    // It lies in a cradle: two wires along its underside, and a hoop at its upper end.
    const rail = new THREE.CylinderGeometry(LID.wire, LID.wire, shoulder, 6);
    for (const side of [-1, 1]) {
      const along = mesh(rail.clone(), wire);
      along.position.set(-(BOTTLE.radius + LID.wire), shoulder / 2, side * BOTTLE.radius * 0.55);
      bottle.add(along);
    }
    rail.dispose();
    const hoop = mesh(
      new THREE.TorusGeometry(BOTTLE.radius + LID.wire, LID.wire, 6, 32, Math.PI).rotateX(Math.PI / 2).rotateY(-Math.PI / 2),
      wire
    );
    hoop.position.y = 0.014;
    bottle.add(body, water, cap, spout, hoop);
    // Its length points toward the near end of the cage and down: so its body lies clear of the lid, and the spout reaches in.
    bottle.rotation.z = Math.PI / 2 + BOTTLE.slope;
    const lowest = shoulder * Math.sin(BOTTLE.slope) + BOTTLE.radius * Math.cos(BOTTLE.slope);
    bottle.position.set(BOTTLE.base, lidY + LID.frame + lowest, BOTTLE.back);
    // The cradle's upper end stands on the lid on two legs.
    bottle.updateMatrix();
    for (const side of [-1, 1]) {
      const foot = new THREE.Vector3(-(BOTTLE.radius + LID.wire), 0.014, side * BOTTLE.radius * 0.55).applyMatrix4(bottle.matrix);
      const leg = mesh(new THREE.CylinderGeometry(LID.wire, LID.wire, foot.y - lidY, 6), wire);
      leg.position.set(foot.x, (foot.y + lidY) / 2, foot.z);
      held.add(leg);
    }
  }

  // For a tethered implant: an arm from a post behind the cage, a swivel hanging from it over the middle of
  // the lid, and the cable from the swivel down through the lid to the plug on the rat's head. With no
  // rat to plug into, the cable's end lies on the bedding.
  const tether = new THREE.Group();
  tether.name = 'tether';
  let cableTo: (end: THREE.Vector3 | null, out?: THREE.Vector3) => void;
  let cableGone: () => void;
  {
    const black = made(new THREE.MeshStandardNodeMaterial({ color: 0x1c1c1e, roughness: 0.55, metalness: 0 }));
    // The post stands behind the cage's far end, clear of it: through the clear tub it would be seen as a second cable.
    const behind = -(halfWide + TUB.flare + TUB.lip + 0.05);
    const aside = -(halfLong + TUB.flare + TUB.lip + 0.04);
    const top = lidY + SWIVEL.above + SWIVEL.high + 0.012;
    const post = mesh(new THREE.CylinderGeometry(0.008, 0.008, top + 0.02, 12), steel);
    post.position.set(aside, (top + 0.02) / 2, behind);
    const arm = mesh(new THREE.CylinderGeometry(0.006, 0.006, Math.hypot(aside, behind), 12), steel);
    arm.position.set(aside / 2, top, behind / 2);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-aside, 0, -behind).normalize());
    const swivel = mesh(new THREE.CylinderGeometry(SWIVEL.radius, SWIVEL.radius, SWIVEL.high, 24), black);
    swivel.position.set(0, lidY + SWIVEL.above + SWIVEL.high / 2, 0);
    const hanger = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.012, 8), steel);
    hanger.position.set(0, top - 0.006, 0);
    // Down through a gap between two of the lid's wires, near the middle.
    const gap = firstRow + Math.round((0.004 - firstRow - LID.apart / 2) / LID.apart) * LID.apart + LID.apart / 2;
    const lies = new THREE.Vector3(0.05, beddingAt(0.05, 0.03) + 0.004, 0.03);
    const through = [
      new THREE.Vector3(0, lidY + SWIVEL.above, 0),
      new THREE.Vector3(0.002, lidY + SWIVEL.above * 0.45, gap * 0.6),
      new THREE.Vector3(0.006, lidY, gap)
    ];
    const cable = new THREE.Mesh(new THREE.BufferGeometry(), black);
    cable.castShadow = true;
    cable.receiveShadow = true;
    // The cable's end: a sleeve over the plug it fits.
    const plug = mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.012, 16), black);
    const upright = new THREE.Vector3(0, 1, 0);
    const hung = { end: new THREE.Vector3(Infinity, 0, 0), out: new THREE.Vector3() };
    cableTo = (end, out = upright) => {
      // A rat that has hardly moved does not hang the cable again.
      if (end ? hung.end.distanceTo(end) < 0.0003 && hung.out.angleTo(out) < 0.01 : hung.end.equals(lies)) return;
      let path: THREE.Vector3[];
      if (end) {
        // The cable hangs: it comes down to the plug, and leaves it partly the way the plug points.
        const off = end.clone().addScaledVector(out.clone().multiplyScalar(0.5).add(upright).normalize(), 0.03);
        const sags = through[2]!.clone().lerp(off, 0.5);
        sags.y -= 0.012;
        path = [...through, sags, off, end.clone().addScaledVector(out, 0.008)];
        plug.position.copy(end).addScaledVector(out, 0.008);
        plug.quaternion.setFromUnitVectors(upright, out);
        hung.end.copy(end);
        hung.out.copy(out);
      } else {
        path = [...through, new THREE.Vector3(0.016, lidY - 0.06, gap + 0.004), new THREE.Vector3(0.036, lies.y + 0.025, 0.022), lies];
        plug.position.copy(lies);
        plug.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2.4);
        hung.end.copy(lies);
      }
      cable.geometry.dispose();
      cable.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 96, 0.0022, 8, false);
    };
    cableGone = () => cable.geometry.dispose();
    cableTo(null);
    tether.add(post, arm, hanger, swivel, cable, plug);
  }

  // For a telemetered implant: the receiver, a flat plate of dark plastic under the cage, with its lead off the back.
  const receiver = new THREE.Group();
  receiver.name = 'receiver';
  {
    const plastic = made(new THREE.MeshStandardNodeMaterial({ color: 0x2a2b2e, roughness: 0.6, metalness: 0 }));
    const plate = mesh(new RoundedBoxGeometry(RECEIVER.long, RECEIVER.thick, RECEIVER.wide, 3, 0.006), plastic);
    plate.position.y = RECEIVER.thick / 2;
    const lead = mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.2, RECEIVER.thick / 2, -RECEIVER.wide / 2),
          new THREE.Vector3(0.22, 0.004, -RECEIVER.wide / 2 - 0.05),
          new THREE.Vector3(0.3, 0.003, -0.34)
        ]),
        24,
        0.0025,
        8,
        false
      ),
      plastic
    );
    receiver.add(plate, lead);
  }

  // One soft lamp from the upper left and in front, whose light falls soft through the wires: what stands in its way throws a shadow.
  const key = new THREE.SpotLight(0xfff0e2, LAMPS.key, 0, 0.55, 0.9, 2);
  key.position.set(-0.9, 1.5, 1.0);
  key.target.position.set(0, 0.1, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048 * tier.shadows, 2048 * tier.shadows);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.002;
  key.shadow.camera.near = 0.8;
  key.shadow.camera.far = 3.5;
  softEdged(key, 3 * tier.shadows);
  // A lamp behind the cage and to its right: it draws the clear tub's edges and the wires against the dark.
  const edgeLamp = new THREE.SpotLight(0xfff3e8, LAMPS.edge, 0, 0.5, 1, 2);
  edgeLamp.position.set(0.7, 0.8, -1.1);
  edgeLamp.target.position.set(0, 0.18, 0);
  // A wide, weak wash on the far wall, so the room has a far side.
  const wash = new THREE.SpotLight(0xfff3e8, LAMPS.wash, 0, 0.9, 1, 2);
  wash.position.set(0.5, 2.6, 0.6);
  wash.target.position.set(0, 0.6, -WALL_BEHIND);
  const fill = new THREE.HemisphereLight(0x34322f, 0x0b0b0c, LAMPS.fill);
  // In the dark, a dim red lamp above and to the right: a rat sees little by it, and a person can look in.
  const red = new THREE.SpotLight(0xff2a12, LAMPS.red, 0, 0.8, 1, 2);
  red.position.set(0.9, 1.3, 0.8);
  red.target.position.set(0, 0.05, 0);
  const lamps = [key, edgeLamp, wash, red];
  for (const [lamp, name] of [
    [key, 'key'],
    [edgeLamp, 'edge'],
    [wash, 'wash'],
    [red, 'red'],
    [fill, 'fill']
  ] as const)
    lamp.name = name;

  held.add(sides, lip, skirt, tubFloor, frame, wires, bottle, tether);
  group.add(floor, wall, shelf, held, receiver, fill, ...lamps, ...lamps.map((lamp) => lamp.target));

  let exposure: number = EXPOSURE.light;
  let givesBack: number = GIVES_BACK;
  const setLight = (share: number): void => {
    const lit = Math.min(1, Math.max(0, share));
    key.intensity = LAMPS.key * lit;
    edgeLamp.intensity = LAMPS.edge * lit;
    wash.intensity = LAMPS.wash * lit;
    fill.intensity = LAMPS.fill * lit;
    red.intensity = LAMPS.red * (1 - lit);
    exposure = EXPOSURE.dark + (EXPOSURE.light - EXPOSURE.dark) * lit;
    givesBack = GIVES_BACK * lit;
  };
  const setTethered = (tethered: boolean): void => {
    tether.visible = tethered;
    receiver.visible = !tethered;
    held.position.y = tethered ? 0 : RECEIVER.thick;
  };
  setLight(1);
  setTethered(true);

  return {
    group,
    background: new THREE.Color(0x0a0a0b),
    get exposure() {
      return exposure;
    },
    get givesBack() {
      return givesBack;
    },
    setLight,
    setTethered,
    inside: held,
    cableTo,
    dispose() {
      cableGone();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const ones of instanced) ones.dispose();
      for (const lamp of lamps) lamp.dispose();
      fill.dispose();
    }
  };
}
