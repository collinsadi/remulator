// A mask that gives air under gentle pressure, drawn: a cushion of soft silicone under the nose,
// a frame of sleeved tubing up the sides of the head to a swivel at its top, a strap round the
// back; and the pump on the bedside table, with the hose that runs from it to the swivel. Where
// each part of the mask lies is worked out elsewhere (mask.ts): this gives them a surface.
//
// Mask, hose and pump are an original design. They are of no maker's, and are not meant to look
// like one.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildCable } from './cable';
import { MASK } from './mask';
import type { WornMask } from './mask';

/** How much of a mask is taken away while the head is looked through. */
const FAINT = 0.72;
/** How much of what is behind the cushion it hides: silicone lets a little through. */
const MILKY = 0.9;

export interface Mask {
  /** What to add to the head's joint. */
  readonly group: THREE.Group;
  /** Gives the mask its shape as it now lies on the head, or takes it off. */
  set(worn: WornMask | null): void;
  /** Has the mask looked through, from not at all (0) to as far as it goes (1). */
  fade(share: number): void;
  dispose(): void;
}

const lineThrough = (points: readonly (readonly [number, number, number])[]): THREE.CatmullRomCurve3 =>
  new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));

/** A mask to be put on a head, in the measure the head's skin is kept in. It has no shape until it is given one. */
export function buildMask(): Mask {
  const group = new THREE.Group();
  group.name = 'mask';
  // Silicone, milky and soft; a sleeve of knitted cloth over the frame's tubing; a strap of the same, darker; and a
  // swivel of hard plastic.
  const silicone = new THREE.MeshPhysicalNodeMaterial({
    color: 0xdde4e2,
    roughness: 0.32,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.4
  });
  const sleeve = new THREE.MeshStandardNodeMaterial({ color: 0x8d979d, roughness: 0.92, metalness: 0 });
  const cloth = new THREE.MeshStandardNodeMaterial({ color: 0x4b4f55, roughness: 0.96, metalness: 0 });
  const hard = new THREE.MeshStandardNodeMaterial({ color: 0xc6c9cb, roughness: 0.46, metalness: 0 });
  const all = [silicone, sleeve, cloth, hard];
  for (const material of all) material.transparent = true;
  // The swivel: a low drum the frame's two sides come into, and a stub the hose is pushed onto.
  const drum = new THREE.CylinderGeometry(MASK.swivel.radius, MASK.swivel.radius * 1.12, MASK.swivel.high, 28);
  const stub = new THREE.CylinderGeometry(MASK.swivel.radius * 0.74, MASK.swivel.radius * 0.74, MASK.swivel.high * 1.3, 24);
  let made: THREE.Mesh[] = [];
  let faded = 0;
  const show = (): void => {
    for (const material of all) material.opacity = (material === silicone ? MILKY : 1) * (1 - FAINT * faded);
  };
  show();
  const part = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
    const one = new THREE.Mesh(geometry, material);
    one.castShadow = true;
    one.receiveShadow = true;
    one.frustumCulled = false;
    made.push(one);
    return one;
  };
  const up = new THREE.Vector3(0, 1, 0);

  return {
    group,
    set(worn) {
      for (const old of made) {
        if (old.geometry !== drum && old.geometry !== stub) old.geometry.dispose();
        old.removeFromParent();
      }
      made = [];
      group.visible = worn !== null;
      if (!worn) return;
      const tube = (points: readonly (readonly [number, number, number])[], radius: number, material: THREE.Material): THREE.Mesh =>
        part(new THREE.TubeGeometry(lineThrough(points), 4 * points.length, radius, 10), material);
      const cushion = tube(worn.cushion, MASK.cushion.radius, silicone);
      // Each end of the cushion is closed: a round end, where the frame is pushed into it.
      const ends = [worn.cushion[0]!, worn.cushion[worn.cushion.length - 1]!].map((at) => {
        const end = part(new THREE.SphereGeometry(MASK.cushion.radius, 16, 10), silicone);
        end.position.set(...at);
        return end;
      });
      const frame = worn.frame.map((side) => tube(side, MASK.tube, sleeve));
      const strap = tube(worn.strap, MASK.strap.radius, cloth);
      // The swivel stands on the head the way the head faces there, and its stub points the way the hose leaves.
      const [at, out] = [new THREE.Vector3(...worn.swivel.at), new THREE.Vector3(...worn.swivel.out)];
      const base = part(drum, hard);
      base.position.copy(at).addScaledVector(out, -MASK.swivel.high * 0.35);
      base.quaternion.setFromUnitVectors(up, out);
      const neck = part(stub, hard);
      neck.position.copy(at).addScaledVector(out, MASK.swivel.high * 0.55);
      neck.quaternion.setFromUnitVectors(up, out);
      group.add(cushion, ...ends, ...frame, strap, base, neck);
    },
    fade(share) {
      faded = share;
      show();
    },
    dispose() {
      for (const one of made) if (one.geometry !== drum && one.geometry !== stub) one.geometry.dispose();
      for (const geometry of [drum, stub]) geometry.dispose();
      for (const material of all) material.dispose();
      group.removeFromParent();
    }
  };
}

/** The pump's measures, in metres. */
export const PUMP = {
  wide: 0.14,
  tall: 0.082,
  deep: 0.11,
  round: 0.016,
  /** The hose: its radius, how many places it is drawn at along it and round it, and how much it has to spare at each end. */
  hose: { radius: 0.0082, along: 56, round: 12, spare: 0.34 },
  /**
   * How the hose leaves the head: so much the way its swivel points, so much toward the pump, and
   * so much upward. It lies low: over the pillow, and across to the table.
   */
  leaves: { points: 0.5, toward: 0.6, upward: 0.12 },
  /** The way it comes to the pump, in the pump's own frame: from the side that is turned to the bed, and a little from above. */
  comes: [0, 0.16, 1] as const
};

export interface Pump {
  /**
   * What to stand on a table: the pump, and the hose that comes to it. Its own +Y is up, and its
   * +Z is its front: the side its dial is on, and the side the hose comes to.
   */
  readonly group: THREE.Group;
  /**
   * Says where the hose leaves: a place that goes with a thing, in that thing's own measure, and
   * the way it leaves there. The hose runs from it to the pump. With no thing there is no hose.
   */
  from(thing: THREE.Object3D | null, at?: readonly [number, number, number], out?: readonly [number, number, number]): void;
  /** To be called before a frame is drawn, with every place in the scene up to date: the hose is drawn again if either of its ends has moved. */
  beforeFrame(): void;
  dispose(): void;
}

/** The pump a mask's air comes from, with its hose. An original design. */
export function buildPump(): Pump {
  const group = new THREE.Group();
  group.name = 'pump';
  const shell = new THREE.MeshPhysicalNodeMaterial({
    color: 0xcfcdc7,
    roughness: 0.5,
    metalness: 0,
    clearcoat: 0.2,
    clearcoatRoughness: 0.55
  });
  const face = new THREE.MeshStandardNodeMaterial({ color: 0x26272a, roughness: 0.55, metalness: 0 });
  const ribbed = new THREE.MeshStandardNodeMaterial({ color: 0xb9bcbd, roughness: 0.62, metalness: 0 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(PUMP.wide, PUMP.tall, PUMP.deep, 5, PUMP.round), shell);
  body.position.y = PUMP.tall / 2;
  // A dark strip across its front, where its one dial is; and beside it the port the hose is pushed onto, at the end
  // that is turned to the pillow.
  const strip = new THREE.Mesh(new RoundedBoxGeometry(PUMP.wide * 0.5, PUMP.tall * 0.34, 0.002, 2, 0.001), face);
  strip.position.set(-PUMP.wide * 0.16, PUMP.tall * 0.56, PUMP.deep / 2 + 0.0004);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.005, 28).rotateX(Math.PI / 2), shell);
  dial.position.set(-PUMP.wide * 0.02, PUMP.tall * 0.56, PUMP.deep / 2 + 0.003);
  const port = new THREE.Mesh(
    new THREE.CylinderGeometry(PUMP.hose.radius * 1.25, PUMP.hose.radius * 1.35, 0.014, 24).rotateX(Math.PI / 2),
    ribbed
  );
  const socket = new THREE.Vector3(PUMP.wide * 0.3, PUMP.tall * 0.5, PUMP.deep / 2 + 0.012);
  port.position.copy(socket).setZ(PUMP.deep / 2 + 0.006);
  const hose = buildCable(PUMP.hose.radius, PUMP.hose.along, PUMP.hose.round, ribbed);
  hose.mesh.visible = false;
  for (const part of [body, strip, dial, port]) {
    part.castShadow = true;
    part.receiveShadow = true;
    part.frustumCulled = false;
  }
  group.add(body, strip, dial, port, hose.mesh);

  // The hose comes to the port from the bed's side.
  const comes = new THREE.Vector3(...PUMP.comes).normalize();
  let tied: { thing: THREE.Object3D; at: THREE.Vector3; out: THREE.Vector3 } | null = null;
  const [from, way, toPump, lifted] = Array.from({ length: 4 }, () => new THREE.Vector3());
  const inverse = new THREE.Matrix4();

  return {
    group,
    from(thing, at, out) {
      tied = thing && at && out ? { thing, at: new THREE.Vector3(...at), out: new THREE.Vector3(...out) } : null;
      hose.mesh.visible = tied !== null;
    },
    beforeFrame() {
      if (!tied || !group.parent) return;
      // Both ends in the pump's own measure: the pump is still, and the head is what moves.
      inverse.copy(group.matrixWorld).invert();
      from.copy(tied.at).applyMatrix4(tied.thing.matrixWorld).applyMatrix4(inverse);
      way.copy(tied.out).transformDirection(tied.thing.matrixWorld).transformDirection(inverse);
      // It leaves the head partly the way the swivel points, partly toward the pump, and partly upward: clear of a pillow.
      toPump.copy(socket).sub(from).normalize();
      lifted.set(0, 1, 0).transformDirection(inverse);
      way
        .multiplyScalar(PUMP.leaves.points)
        .addScaledVector(toPump, PUMP.leaves.toward)
        .addScaledVector(lifted, PUMP.leaves.upward)
        .normalize();
      hose.draw(from, way, socket, comes, PUMP.hose.spare);
    },
    dispose() {
      for (const made of [body.geometry, strip.geometry, dial.geometry, port.geometry]) made.dispose();
      hose.dispose();
      for (const material of [shell, face, ribbed]) material.dispose();
    }
  };
}
