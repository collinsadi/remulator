// A laboratory's kit, drawn: a small gold cup at each place it listens at, under a square of
// gauze where there is hair and under a strip of tape where there is none; a thin lead from each
// cup, each of its own colour, over the head to where the leads are gathered; the mark over each
// cup that says how it touches; and, for a kit that listens to the breath, a cannula of clear
// tubing under the nose and over the ears. Where each lies is worked out elsewhere (kit.ts): this
// gives them a surface.
//
// The kit is an original design. It is of no maker's, and is not meant to look like one.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildCable } from './cable';
import { clothOf } from './cloth';
import type { Shape } from './band';
import { CANNULA, KIT } from './kit';
import type { LaidKit } from './kit';
import { RING, buildMarks, seated } from './marks';
import type { Touching } from './marks';

/** The colours of the leads, in turn: as a laboratory's are, each its own, and none of them loud. */
const LEADS = [0xd8d4cb, 0xa9483c, 0x44698a, 0x56805c, 0xc2a24e, 0x77777a, 0x7a583c, 0xc8744f, 0x2c2c2e, 0x9aa9ae];
/** How much of the kit's gauze, tape and leads is taken away while the head is looked through. */
const FAINT = 0.72;
/** How much of what is behind a cannula's tubing the tubing hides. */
const CLEAR = 0.62;

export interface Kit {
  /** What to add to the head's joint. */
  readonly group: THREE.Group;
  /** Gives the kit its shape as it now lies on the head. */
  set(kit: LaidKit): void;
  /** How far the kit has come onto the head: from 0, not there, to 1, on it. It is glued on, and does not settle as a band does: it comes into view. */
  settle(share: number): void;
  /** Says how each cup touches the head, by the place it listens at: the mark over it takes that shape. */
  touch(touching: Touching | null): void;
  /** Has the kit looked through, from not at all (0) to as far as it goes (1): the marks over its cups stay as they are. */
  fade(share: number): void;
  dispose(): void;
}

const surface = (shape: Shape): THREE.BufferGeometry => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(shape.positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(shape.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(shape.index, 1));
  geometry.computeVertexNormals();
  return geometry;
};

const lineThrough = (points: readonly (readonly [number, number, number])[]): THREE.CatmullRomCurve3 =>
  new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));

/** A laboratory's kit to be glued to a head, in the measure the head's skin is kept in. It has no shape until it is given one. */
export function buildKit(relief = true): Kit {
  const group = new THREE.Group();
  group.name = 'kit';
  const marks = buildMarks();
  // Gauze stiff with glue, and paper tape: both pale, and neither shines. A cup of gold, dulled by paste.
  const gauze = clothOf(new THREE.MeshStandardMaterial({ color: 0xe3dfd4, roughness: 1, side: THREE.DoubleSide }), null, relief);
  const tape = new THREE.MeshStandardNodeMaterial({ color: 0xe6d9c3, roughness: 0.78, metalness: 0, side: THREE.DoubleSide });
  const gold = new THREE.MeshStandardNodeMaterial({ color: 0xd2a43c, roughness: 0.42, metalness: 0.85 });
  const wires = LEADS.map((color) => new THREE.MeshStandardNodeMaterial({ color, roughness: 0.55, metalness: 0 }));
  // A cannula's tubing: clear, soft and a little green, as such tubing is. It is seen through even when nothing else is.
  const tubing = new THREE.MeshPhysicalNodeMaterial({
    color: 0xcfe2dc,
    roughness: 0.18,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2
  });
  const faint = [gauze, tape, gold, ...wires];
  for (const material of [...faint, tubing, marks.thread]) material.transparent = true;
  // A cup lies on its back: a low dome, its round face out from the head.
  const dome = new THREE.SphereGeometry(KIT.cup.radius, 24, 10, 0, 2 * Math.PI, 0, Math.PI / 2)
    .rotateX(Math.PI / 2)
    .scale(1, 1, KIT.cup.high / KIT.cup.radius);
  // Where the leads are gathered they are bound together with a turn of tape.
  const knot = new THREE.SphereGeometry(0.0042, 16, 10);
  let made: THREE.Mesh[] = [];
  let [settled, faded] = [1, 0];
  const show = (): void => {
    for (const material of faint) material.opacity = settled * (1 - FAINT * faded);
    tubing.opacity = CLEAR * settled * (1 - FAINT * faded);
    marks.thread.opacity = settled;
  };
  const part = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
    const one = new THREE.Mesh(geometry, material);
    one.castShadow = true;
    one.receiveShadow = true;
    one.frustumCulled = false;
    made.push(one);
    return one;
  };

  return {
    group,
    set(kit) {
      for (const old of made) {
        if (old.geometry !== dome && old.geometry !== knot) old.geometry.dispose();
        old.removeFromParent();
      }
      made = [];
      marks.clear();
      const added: THREE.Object3D[] = [];
      kit.cups.forEach((cup, which) => {
        // The cup stands where it is glued, what covers it is laid where it lies, and the mark is on top of that.
        const [metal, cover, mark] = [
          part(dome, gold),
          part(surface(cup.cover), cup.under === 'gauze' ? gauze : tape),
          marks.make(cup.place)
        ];
        seated(metal, { ...cup, at: cup.foot });
        seated(mark, cup, RING.thread * 0.4);
        const lead = kit.leads[which]!;
        const line = lineThrough(lead);
        added.push(
          metal,
          cover,
          mark,
          part(new THREE.TubeGeometry(line, 3 * lead.length, KIT.lead.radius, 6), wires[which % wires.length]!)
        );
      });
      const bound = part(knot, tape);
      bound.position.set(...kit.gathered.at);
      added.push(bound);
      if (kit.cannula) {
        const { bar, prongs, tubes, slide, tail } = kit.cannula;
        const tube = (points: readonly (readonly [number, number, number])[], radius: number): THREE.Mesh =>
          part(new THREE.TubeGeometry(lineThrough(points), 4 * points.length, radius, 8), tubing);
        added.push(tube(bar, CANNULA.bar), ...prongs.map((prong) => tube(prong, CANNULA.tube)));
        added.push(...tubes.map((one) => tube(one, CANNULA.tube)), tube(tail, CANNULA.tube));
        // Where the two tubes meet they are drawn together through a short sleeve.
        const sleeve = part(knot, tubing);
        sleeve.position.set(...slide);
        added.push(sleeve);
      }
      group.add(...added);
    },
    touch(next) {
      marks.touch(next);
    },
    fade(share) {
      faded = Math.min(1, Math.max(0, share));
      show();
    },
    settle(share) {
      settled = Math.min(1, Math.max(0, share) * 4);
      show();
    },
    dispose() {
      for (const one of made) if (one.geometry !== dome && one.geometry !== knot) one.geometry.dispose();
      for (const kept of [dome, knot]) kept.dispose();
      for (const material of [...faint, tubing]) material.dispose();
      marks.dispose();
    }
  };
}

/** The box the leads go to: how wide, how tall and how deep, in metres, how round its edges, and where on it the leads come in: its lower edge. */
const BOX = { wide: 0.12, tall: 0.078, deep: 0.026, round: 0.006 };
/**
 * The bundle of leads from the head to the box: its radius, how many places along it and round it
 * it is drawn at, and how it hangs. It leaves the head partly the way the head faces there, partly
 * toward the box and partly upward, and has so much of its length to spare at each end, as a share
 * of the distance.
 */
const BUNDLE = { radius: 0.0026, along: 30, round: 8, faces: 0.5, toward: 0.3, upward: 0.35, spare: 0.42 };

export interface HeadBox {
  /**
   * What to hang on a wall or set on a stand: the box, and the bundle of leads that comes to it.
   * Its own +Z is out from what it hangs on, and its +Y up.
   */
  readonly group: THREE.Group;
  /**
   * Says where the leads are gathered: a place that goes with a thing, in that thing's own
   * measure, and the way out of the head there. The bundle runs from it to the box. With no thing
   * there is no bundle.
   */
  from(thing: THREE.Object3D | null, at?: readonly [number, number, number], out?: readonly [number, number, number]): void;
  /** To be called before a frame is drawn, with every place in the scene up to date: the bundle is drawn again if either of its ends has moved. */
  beforeFrame(): void;
  dispose(): void;
}

/** The box a laboratory's leads are plugged into, with the bundle of them. An original design. */
export function buildHeadBox(): HeadBox {
  const group = new THREE.Group();
  group.name = 'head box';
  const shell = new THREE.MeshPhysicalNodeMaterial({
    color: 0xb7b3aa,
    roughness: 0.55,
    metalness: 0,
    clearcoat: 0.15,
    clearcoatRoughness: 0.6
  });
  const face = new THREE.MeshStandardNodeMaterial({ color: 0x2a2b2e, roughness: 0.6, metalness: 0 });
  const braid = new THREE.MeshStandardNodeMaterial({ color: 0x8d8b86, roughness: 0.85, metalness: 0 });
  const sockets = LEADS.map((color) => new THREE.MeshStandardNodeMaterial({ color, roughness: 0.5, metalness: 0 }));
  const body = new THREE.Mesh(new RoundedBoxGeometry(BOX.wide, BOX.tall, BOX.deep, 4, BOX.round), shell);
  body.position.z = BOX.deep / 2;
  // A dark panel on its face, with a socket for each lead in two rows: each of its lead's colour.
  const panel = new THREE.Mesh(new RoundedBoxGeometry(BOX.wide * 0.84, BOX.tall * 0.5, 0.002, 2, 0.001), face);
  panel.position.set(0, BOX.tall * 0.1, BOX.deep + 0.0006);
  const hole = new THREE.CylinderGeometry(0.0026, 0.0026, 0.0016, 14).rotateX(Math.PI / 2);
  const holes = LEADS.map((_, which) => {
    const socket = new THREE.Mesh(hole, sockets[which]!);
    const [column, row] = [which % 5, Math.floor(which / 5)];
    socket.position.set((column - 2) * BOX.wide * 0.16, BOX.tall * 0.1 + (0.5 - row) * BOX.tall * 0.2, BOX.deep + 0.002);
    return socket;
  });
  const bundle = buildCable(BUNDLE.radius, BUNDLE.along, BUNDLE.round, braid);
  bundle.mesh.visible = false;
  for (const part of [body, panel, ...holes]) {
    part.castShadow = true;
    part.receiveShadow = true;
    part.frustumCulled = false;
  }
  group.add(body, panel, bundle.mesh, ...holes);

  // Where the bundle comes in: the middle of the box's lower edge, from below.
  const socket = new THREE.Vector3(0, -BOX.tall / 2, BOX.deep / 2);
  const down = new THREE.Vector3(0, -1, 0.12).normalize();
  let tied: { thing: THREE.Object3D; at: THREE.Vector3; out: THREE.Vector3 } | null = null;
  const [from, way, toBox, lifted] = Array.from({ length: 4 }, () => new THREE.Vector3());
  const inverse = new THREE.Matrix4();

  return {
    group,
    from(thing, at, out) {
      tied = thing && at && out ? { thing, at: new THREE.Vector3(...at), out: new THREE.Vector3(...out) } : null;
      bundle.mesh.visible = tied !== null;
    },
    beforeFrame() {
      if (!tied || !group.parent) return;
      // Both ends in the box's own measure: the box is still, and the head is what moves.
      inverse.copy(group.matrixWorld).invert();
      from.copy(tied.at).applyMatrix4(tied.thing.matrixWorld).applyMatrix4(inverse);
      way.copy(tied.out).transformDirection(tied.thing.matrixWorld).transformDirection(inverse);
      // It leaves the head partly the way the head faces there, partly toward the box, and partly upward: clear of a pillow.
      toBox.copy(socket).sub(from).normalize();
      lifted.set(0, 1, 0).transformDirection(inverse);
      way.multiplyScalar(BUNDLE.faces).addScaledVector(toBox, BUNDLE.toward).addScaledVector(lifted, BUNDLE.upward).normalize();
      bundle.draw(from, way, socket, down, BUNDLE.spare);
    },
    dispose() {
      for (const made of [body.geometry, panel.geometry, hole]) made.dispose();
      bundle.dispose();
      for (const material of [shell, face, braid, ...sockets]) material.dispose();
    }
  };
}
