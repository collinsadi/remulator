// What a sleeper wears on the head, drawn: a band's strip and its tabs as knitted cloth, a small
// box of its workings over the middle of the forehead, and a ring of thread on the outside of the
// band over each electrode. Where each of them lies is worked out elsewhere, from the head and
// from where the engine has the electrodes: this gives them a surface.
//
// The band is an original design. It is of no maker's, and is not meant to look like one.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { float, fwidth, sin, uv } from 'three/tsl';
import { landing, siteDirections } from '@remulator/engine';
import type { FitState } from '@remulator/engine';
import { BAND, bandOn, placer } from './band';
import type { Electrode, Seat, Shape, WornBand } from './band';
import { clothOf } from './cloth';
import { headMap } from './headmap';
import { relieved } from './skin';
import type { WornOn } from './sleeper';

/** The place whose electrode is under the box of the band's workings: the one the others are measured against. */
const UNDER_BOX = 'Fpz';
/** The box, in metres: how long it is along the band, how tall, how deep, and how round its edges. */
const BOX = { long: 0.04, tall: 0.016, deep: 0.0075, round: 0.0036 };
/** The ribs of the knit: how many lie across the whole way round the strip's section, outside and in, and how high one stands, in metres. */
const RIBS = { across: 44, high: 0.00016 };
/** The ring of thread over an electrode: its radius and the thread's, in metres. */
const RING = { radius: 0.005, thread: 0.0007 };
/** Held over the head before it settles: so much higher, in metres, and so much larger. */
const HELD = { above: 0.035, larger: 0.09 };

export interface Worn {
  /** What to add to the head's joint. */
  readonly group: THREE.Group;
  /** Gives the band its shape as it now lies on the head. */
  set(band: WornBand): void;
  /** How far the band has settled onto the head: from 0, held over it, to 1, on it. */
  settle(share: number): void;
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

/** Puts a thing at a seat on the band: its own X along the band, its Y up the band, its Z out from the head. */
const seated = (thing: THREE.Object3D, seat: Seat, off = 0): void => {
  const out = new THREE.Vector3(...seat.out);
  const along = new THREE.Vector3(...seat.along).addScaledVector(out, -out.dot(new THREE.Vector3(...seat.along))).normalize();
  const up = new THREE.Vector3().crossVectors(out, along);
  thing.matrix.makeBasis(along, up, out).setPosition(new THREE.Vector3(...seat.at).addScaledVector(out, off));
  thing.matrixAutoUpdate = false;
};

/**
 * A band to be worn on a head whose middle is at `centre`, in the measure the head's skin is kept
 * in. It has no shape until it is given one.
 */
export function buildWorn(centre: readonly [number, number, number]): Worn {
  const group = new THREE.Group();
  group.name = 'band';
  // What settles: the band itself, held over the head and a little large until it is let down.
  const lying = new THREE.Group();
  group.add(lying);

  // Knitted cloth the colour of stone: seen on dark hair and on pale skin alike. It is knitted in
  // ribs that run along the band, as a thing is that has to stretch: fine ridges across its width.
  const ribbed = (side: THREE.Side): THREE.MeshPhysicalNodeMaterial => {
    const cloth = clothOf(new THREE.MeshStandardMaterial({ color: 0x9a948b, roughness: 0.92, side }));
    const across = uv().y.mul(RIBS.across);
    // Ribs finer than the picture can show are left out, and not drawn as grain.
    const shown = float(1).sub(fwidth(across).mul(1.6)).clamp(0, 1);
    cloth.normalNode = relieved(
      sin(across.mul(2 * Math.PI))
        .mul(RIBS.high)
        .mul(shown)
    );
    return cloth;
  };
  const knit = ribbed(THREE.FrontSide);
  const tabKnit = ribbed(THREE.DoubleSide);
  const shell = new THREE.MeshPhysicalNodeMaterial({
    color: 0x1b1b1e,
    roughness: 0.42,
    metalness: 0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.5
  });
  const thread = new THREE.MeshStandardNodeMaterial({ color: 0xc8744f, roughness: 0.85, metalness: 0 });
  const materials = [knit, tabKnit, shell, thread];
  // Each can be seen through while the band comes onto the head, and not once it is on it.
  for (const material of materials) material.transparent = true;

  const strip = new THREE.Mesh(new THREE.BufferGeometry(), knit);
  const box = new THREE.Mesh(new RoundedBoxGeometry(BOX.long, BOX.tall, BOX.deep, 4, BOX.round), shell);
  const ring = new THREE.TorusGeometry(RING.radius, RING.thread, 8, 40);
  let tabs: THREE.Mesh[] = [];
  let rings: THREE.Mesh[] = [];
  lying.add(strip, box);
  for (const part of [strip, box]) {
    part.castShadow = true;
    part.receiveShadow = true;
    part.frustumCulled = false;
  }

  return {
    group,
    set(band) {
      strip.geometry.dispose();
      strip.geometry = surface(band.strip);
      for (const old of tabs) {
        old.geometry.dispose();
        old.removeFromParent();
      }
      tabs = band.tabs.map((shape) => {
        const tab = new THREE.Mesh(surface(shape), tabKnit);
        tab.castShadow = true;
        tab.receiveShadow = true;
        tab.frustumCulled = false;
        return tab;
      });
      for (const old of rings) old.removeFromParent();
      rings = [];
      // The box stands on the band: half its depth out from the band's face.
      seated(box, band.box, BOX.deep / 2 - 0.0006);
      for (const electrode of band.electrodes) {
        // The electrode the others are measured against is under the box, and has no ring of its own.
        if (electrode.place === UNDER_BOX) continue;
        const mark = new THREE.Mesh(ring, thread);
        mark.name = `electrode ${electrode.place}`;
        mark.frustumCulled = false;
        seated(mark, electrode, RING.thread * 0.4);
        rings.push(mark);
      }
      lying.add(...tabs, ...rings);
    },
    settle(share) {
      const left = 1 - Math.min(1, Math.max(0, share));
      const size = 1 + HELD.larger * left;
      // Larger about the middle of the head, and higher.
      lying.scale.setScalar(size);
      lying.position.set(centre[0] * (1 - size), centre[1] * (1 - size) + HELD.above * left, centre[2] * (1 - size));
      for (const material of materials) material.opacity = Math.min(1, share * 4);
    },
    dispose() {
      strip.geometry.dispose();
      box.geometry.dispose();
      ring.dispose();
      for (const tab of tabs) tab.geometry.dispose();
      for (const material of materials) material.dispose();
    }
  };
}

/** A band as it is asked for: how it is worn, on a head whose scalp is so far from its middle, and where the engine has its electrodes. */
export interface AskedBand {
  fit: FitState;
  /** In metres: what the engine takes the head for. */
  scalpRadius: number;
  electrodes: readonly Electrode[];
}

export interface Wearer {
  /** The band as it is drawn, on the head's own joint: it goes where the head goes. */
  readonly worn: Worn;
  /** Puts a band on the head, as it is asked for: it is worked out afresh, over the hair the head wears now. What comes back is how it lies. */
  put(band: AskedBand): WornBand;
  /** Takes the band off and lets go of it. */
  dispose(): void;
}

/** The part of a head a band can lie on: from so many degrees below the level of its middle to so many above. */
const MAPPED = [-58, 50] as const;
/** The four sites the middle of a head is told from: the middle of the ring that runs round it. */
const RING_OF_SITES = ['Fpz', 'Oz', 'T7', 'T8'] as const;

/**
 * Something to put a band on a head with. The head is looked at once, when this is made: how far
 * its skin is from its middle in every direction, and the way from the engine's directions to it.
 * Nothing, for a head whose file does not say where that ring of sites is.
 */
export function wearerOf(head: WornOn): Wearer | null {
  const ring = RING_OF_SITES.map((name) => head.sites[name]);
  if (ring.some((site) => !site)) return null;
  const middle: [number, number, number] = [0, 1, 2].map((axis) => ring.reduce((sum, site) => sum + site![axis]!, 0) / ring.length) as [
    number,
    number,
    number
  ];
  // A band lies about the level of the head's middle: so much of the head is looked at, and no more.
  const map = headMap(head.positions, head.index, head.uvs, middle, MAPPED);
  const place = placer(head.sites, siteDirections(), middle);
  const worn = buildWorn(middle);
  // The band is worked out in the skin's own measure, as the head is at rest, and handed to the skull's joint.
  worn.group.matrixAutoUpdate = false;
  worn.group.matrix.copy(head.toJoint);
  head.joint.add(worn.group);
  return {
    worn,
    put({ fit, scalpRadius, electrodes }) {
      const lies = bandOn({ head: map, place, landed: (direction) => landing(direction, fit, scalpRadius), electrodes, hair: head.hair });
      worn.set(lies);
      // The hair under the strip is pressed down, to a little under where the strip lies.
      head.press({ centre: middle, ...lies.under, half: lies.under.half + 0.002, keeps: BAND.pressed - 0.05 });
      return lies;
    },
    dispose() {
      head.press(null);
      worn.group.removeFromParent();
      worn.dispose();
    }
  };
}
