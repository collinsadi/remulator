// What a sleeper wears on the head, drawn: a band's strip and what reaches from it, a small box of
// its workings, and a ring of thread on the outside of the band over each electrode. Where each of
// them lies is worked out elsewhere, from the head and from where the engine has the electrodes:
// this gives them a surface.
//
// There is a band for each kind of electrode: a soft knitted strip for electrodes of fabric; a
// slim dark strap, broad over a patch of gel; a padded band with a strap over the top, for dry
// pins; and a stiff hoop with an arm and a holder for every wet felt. Each is an original design.
// It is of no maker's, and is not meant to look like one.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { float, fwidth, sin, uv } from 'three/tsl';
import { landing, siteDirections } from '@remulator/engine';
import type { ContactState, FitState } from '@remulator/engine';
import { MAKES, bandOn, placer } from './band';
import type { Electrode, Holding, Seat, Shape, WornBand } from './band';
import { clothOf } from './cloth';
import { headMap } from './headmap';
import { relieved } from './skin';
import type { WornOn } from './sleeper';

/** The place whose electrode is under the box of the band's workings: the one the others are measured against. */
const UNDER_BOX = 'Fpz';
/** The box, in metres: how long it is along the band, how tall, how deep, and how round its edges. */
const BOX = { long: 0.04, tall: 0.016, deep: 0.0075, round: 0.0036 };
/**
 * The ribs of the knit: how many lie across the whole way round the strip's section, outside and
 * in; how high one stands, in metres; and how many pixels a rib has to be across before it is
 * drawn at all. Ribs drawn finer than that break up into slanting bars.
 */
const RIBS = { across: 30, high: 0.00005, least: 9 };
/**
 * How an electrode touches the head is told by the shape of the mark over it, as it is beside a
 * trace: a ring that is filled for a good contact, half filled for a fair one and empty for a
 * poor one, and a cross for an electrode that is off the head. One of which nothing is known has
 * no mark.
 */
export type Touching = Readonly<Record<string, ContactState>>;
/** The ring of thread over an electrode: its radius and the thread's, in metres. */
const RING = { radius: 0.0036, thread: 0.0006 };
/**
 * What each kind of band is made of. Cloth is knitted in ribs, or padded and plain, in its own
 * colour; a hoop is of the same dull plastic as the box of its workings. A felt has a holder: a
 * round of that plastic so far across and so deep, with the felt under it, so far across.
 */
const MADE_OF: Readonly<Record<Holding, { cloth: 'ribbed' | 'plain' | null; colour: number }>> = {
  'dry-fabric': { cloth: 'ribbed', colour: 0x8a857d },
  hydrogel: { cloth: 'ribbed', colour: 0x34373b },
  'dry-pins': { cloth: 'plain', colour: 0x59625a },
  'saline-felt': { cloth: null, colour: 0x1b1b1e }
};
const HOLDER = { radius: 0.0075, deep: 0.0045, felt: 0.0056 };
/** How much of the band's cloth is taken away while it is looked through. */
const FAINT = 0.72;
/** Held over the head before it settles: so much higher, in metres, and so much larger. */
const HELD = { above: 0.035, larger: 0.09 };

export interface Worn {
  /** What to add to the head's joint. */
  readonly group: THREE.Group;
  /** Gives the band its shape as it now lies on the head, and what it is made of: by the kind of electrode it holds. */
  set(band: WornBand, kind: Holding): void;
  /** How far the band has settled onto the head: from 0, held over it, to 1, on it. */
  settle(share: number): void;
  /** Says how each electrode touches the head, by the place it listens at: the mark over it takes that shape. */
  touch(touching: Touching | null): void;
  /**
   * Has the band looked through, from not at all (0) to as far as it goes (1): its cloth and its
   * box are drawn faint, and the marks over its electrodes stay as they are, so that where they
   * lie on the head is seen.
   */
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
export function buildWorn(centre: readonly [number, number, number], relief = true): Worn {
  const group = new THREE.Group();
  group.name = 'band';
  // What settles: the band itself, held over the head and a little large until it is let down.
  const lying = new THREE.Group();
  group.add(lying);

  // Knitted cloth the colour of stone: seen on dark hair and on pale skin alike. It is knitted in
  // ribs that run along the band, as a thing is that has to stretch: fine ridges across its width.
  const ribbed = (side: THREE.Side): THREE.MeshPhysicalNodeMaterial => {
    const cloth = clothOf(new THREE.MeshStandardMaterial({ color: 0x8a857d, roughness: 0.92, side }), null, relief);
    // A tier that draws cloth without its grain draws the band without its ribs.
    if (!relief) return cloth;
    const across = uv().y.mul(RIBS.across);
    // Ribs finer than the picture can show are left out, and not drawn as grain: they come in by
    // degrees as one of them comes to be some pixels across.
    const shown = float(1).sub(fwidth(across).mul(RIBS.least).sub(1).clamp(0, 1)).clamp(0, 1);
    cloth.normalNode = relieved(
      sin(across.mul(2 * Math.PI))
        .mul(RIBS.high)
        .mul(shown)
    );
    return cloth;
  };
  const knit = ribbed(THREE.FrontSide);
  const tabKnit = ribbed(THREE.DoubleSide);
  // Padding under a plain cloth, for a band that has to press: no ribs, and the grain of a weave.
  const padded = clothOf(new THREE.MeshStandardMaterial({ color: 0x8a857d, roughness: 0.95, side: THREE.DoubleSide }), null, relief);
  // The felt of an electrode that is kept wet, and the gel of one that sticks: pale, and the gel a little glossy.
  const felt = clothOf(new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 1 }), null, relief);
  const gel = new THREE.MeshPhysicalNodeMaterial({
    color: 0x8fa3a8,
    roughness: 0.35,
    metalness: 0,
    clearcoat: 0.4,
    clearcoatRoughness: 0.35
  });
  const shell = new THREE.MeshPhysicalNodeMaterial({
    color: 0x1b1b1e,
    roughness: 0.42,
    metalness: 0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.5
  });
  const thread = new THREE.MeshStandardNodeMaterial({ color: 0xc8744f, roughness: 0.85, metalness: 0 });
  const hard = new THREE.MeshPhysicalNodeMaterial({ color: 0x1b1b1e, roughness: 0.5, metalness: 0, side: THREE.DoubleSide });
  const cloths = [knit, tabKnit, padded];
  const materials = [knit, tabKnit, padded, felt, gel, shell, hard, thread];
  // Each can be seen through while the band comes onto the head, and not once it is on it.
  for (const material of materials) material.transparent = true;

  const strip = new THREE.Mesh(new THREE.BufferGeometry(), knit);
  const box = new THREE.Mesh(new RoundedBoxGeometry(BOX.long, BOX.tall, BOX.deep, 4, BOX.round), shell);
  const ring = new THREE.TorusGeometry(RING.radius, RING.thread, 8, 40);
  // What fills a ring: all of it, or the half toward the back of the band. And the two bars of a cross.
  const whole = new THREE.CircleGeometry(RING.radius * 0.62, 28);
  const half = new THREE.CircleGeometry(RING.radius * 0.62, 16, Math.PI / 2, Math.PI);
  const bar = new THREE.BoxGeometry(RING.radius * 2.3, RING.thread * 1.9, RING.thread);
  // A holder, lying on its back: its round face out from the head. And a felt of one metre, to be made as long as each is.
  const holder = new THREE.CylinderGeometry(HOLDER.radius, HOLDER.radius, HOLDER.deep, 28).rotateX(Math.PI / 2);
  const stub = new THREE.CylinderGeometry(HOLDER.felt, HOLDER.felt, 1, 20).rotateX(Math.PI / 2);
  let tabs: THREE.Mesh[] = [];
  let extras: THREE.Mesh[] = [];
  let marks: { place: string; mark: THREE.Group; parts: Record<'ring' | 'whole' | 'half' | 'cross', THREE.Object3D> }[] = [];
  let touching: Touching | null = null;
  // How plainly each part is drawn: all of it as it comes onto the head, and its cloth and box fainter while it is looked through.
  let [settled, faded] = [1, 0];
  const show = (): void => {
    for (const material of [knit, tabKnit, padded, felt, gel, shell, hard]) material.opacity = settled * (1 - FAINT * faded);
    thread.opacity = settled;
  };
  const shape = (): void => {
    for (const { place, mark, parts } of marks) {
      // An electrode of which nothing is said is not marked at all: a mark says how it touches.
      const state = touching?.[place];
      mark.visible = state !== undefined;
      parts.ring.visible = state !== 'off';
      parts.whole.visible = state === 'good';
      parts.half.visible = state === 'fair';
      parts.cross.visible = state === 'off';
    }
  };
  lying.add(strip, box);
  for (const part of [strip, box]) {
    part.castShadow = true;
    part.receiveShadow = true;
    part.frustumCulled = false;
  }

  return {
    group,
    set(band, kind) {
      const { cloth, colour } = MADE_OF[kind];
      // A cloth is of its band's colour, and its fuzz of that colour twice as bright.
      for (const material of cloths) {
        material.color.setHex(colour);
        material.sheenColor.setRGB(Math.min(1, 2 * material.color.r), Math.min(1, 2 * material.color.g), Math.min(1, 2 * material.color.b));
      }
      const [round, reaching] = cloth === 'ribbed' ? [knit, tabKnit] : cloth === 'plain' ? [padded, padded] : [hard, hard];
      strip.geometry.dispose();
      strip.geometry = surface(band.strip);
      strip.material = round;
      for (const old of [...tabs, ...extras]) {
        // A holder and a felt are of shapes that are kept: only what was made for this band is let go.
        if (old.geometry !== holder && old.geometry !== stub) old.geometry.dispose();
        old.removeFromParent();
      }
      const part = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
        const made = new THREE.Mesh(geometry, material);
        made.castShadow = true;
        made.receiveShadow = true;
        made.frustumCulled = false;
        return made;
      };
      tabs = [...band.tabs, ...band.straps].map((shape) => part(surface(shape), reaching));
      extras = band.patch ? [part(surface(band.patch), gel)] : [];
      // A band with no cloth holds felts: each in a holder on the hoop or at the end of an arm, the felt
      // reaching from it down to the skin.
      const holds = cloth === null;
      if (holds)
        for (const electrode of band.electrodes) {
          const [body, wet] = [part(holder, shell), part(stub, felt)];
          seated(body, electrode, HOLDER.deep / 2 - 0.0008);
          seated(wet, electrode, -electrode.off / 2);
          wet.matrix.scale(new THREE.Vector3(1, 1, electrode.off));
          extras.push(body, wet);
        }
      for (const old of marks) old.mark.removeFromParent();
      marks = [];
      // The box stands on the band: half its depth out from the band's face.
      seated(box, band.box, BOX.deep / 2 - 0.0006);
      for (const electrode of band.electrodes) {
        const mark = new THREE.Group();
        mark.name = `electrode ${electrode.place}`;
        const cross = new THREE.Group();
        for (const lean of [Math.PI / 4, -Math.PI / 4]) {
          const one = new THREE.Mesh(bar, thread);
          one.rotation.z = lean;
          cross.add(one);
        }
        const parts = {
          ring: new THREE.Mesh(ring, thread),
          whole: new THREE.Mesh(whole, thread),
          half: new THREE.Mesh(half, thread),
          cross
        };
        // What fills the ring lies just off the cloth, so that it is not drawn in the cloth's own place.
        parts.whole.position.z = parts.half.position.z = 0.00015;
        mark.add(parts.ring, parts.whole, parts.half, parts.cross);
        mark.traverse((part) => (part.frustumCulled = false));
        // The electrode the others are measured against is under the box, where the box is over the forehead: its
        // mark is on the box's face, over it. One in a holder is marked on the holder's face.
        const underBox = electrode.place === UNDER_BOX && MAKES[kind].box === 'front';
        if (underBox) seated(mark, band.box, BOX.deep - 0.0006 + RING.thread * 0.4);
        else seated(mark, electrode, RING.thread * 0.4 + (holds ? HOLDER.deep - 0.0008 : 0));
        marks.push({ place: electrode.place, mark, parts });
      }
      lying.add(...tabs, ...extras, ...marks.map((one) => one.mark));
      shape();
    },
    touch(next) {
      touching = next;
      shape();
    },
    fade(share) {
      faded = Math.min(1, Math.max(0, share));
      show();
    },
    settle(share) {
      const left = 1 - Math.min(1, Math.max(0, share));
      const size = 1 + HELD.larger * left;
      // Larger about the middle of the head, and higher.
      lying.scale.setScalar(size);
      lying.position.set(centre[0] * (1 - size), centre[1] * (1 - size) + HELD.above * left, centre[2] * (1 - size));
      settled = Math.min(1, share * 4);
      show();
    },
    dispose() {
      strip.geometry.dispose();
      box.geometry.dispose();
      for (const made of [ring, whole, half, bar, holder, stub]) made.dispose();
      for (const made of [...tabs, ...extras]) made.geometry.dispose();
      for (const material of materials) material.dispose();
    }
  };
}

/** A band as it is asked for: how it is worn, on a head whose scalp is so far from its middle, and where the engine has its electrodes. */
export interface AskedBand {
  /** The kind of electrode it holds: its make follows from that. */
  kind: Holding;
  fit: FitState;
  /** In metres: what the engine takes the head for. */
  scalpRadius: number;
  electrodes: readonly Electrode[];
}

export interface Wearer {
  /** The band as it is drawn, on the head's own joint: it goes where the head goes. */
  readonly worn: Worn;
  /** The middle of the head, in the measure the band is worked out in. */
  readonly middle: readonly [number, number, number];
  /** Puts a band on the head, as it is asked for: it is worked out afresh, over the hair the head wears now. What comes back is how it lies. */
  put(band: AskedBand): WornBand;
  /** Takes the band off and lets go of it. */
  dispose(): void;
}

/** The part of a head a band can lie on: from so many degrees below the level of its middle to its top, where a strap or an arm may reach. */
const MAPPED = [-58, 90] as const;
/** The four sites the middle of a head is told from: the middle of the ring that runs round it. */
const RING_OF_SITES = ['Fpz', 'Oz', 'T7', 'T8'] as const;

/** Hair under the strip is drawn pressed to a little under where the strip lies: to this share of what the strip leaves it. */
const UNDER = 0.917;

/**
 * Something to put a band on a head with. The head is looked at once, when this is made: how far
 * its skin is from its middle in every direction, and the way from the engine's directions to it.
 * Nothing, for a head whose file does not say where that ring of sites is.
 */
export function wearerOf(head: WornOn, relief = true): Wearer | null {
  const ring = RING_OF_SITES.map((name) => head.sites[name]);
  if (ring.some((site) => !site)) return null;
  const middle: [number, number, number] = [0, 1, 2].map((axis) => ring.reduce((sum, site) => sum + site![axis]!, 0) / ring.length) as [
    number,
    number,
    number
  ];
  // A band lies about the level of the head's middle, and what reaches from it goes up from there: the head is looked at from the jaw to its top.
  const map = headMap(head.positions, head.index, head.uvs, middle, MAPPED);
  const place = placer(head.sites, siteDirections(), middle);
  const worn = buildWorn(middle, relief);
  // The band is worked out in the skin's own measure, as the head is at rest, and handed to the skull's joint.
  worn.group.matrixAutoUpdate = false;
  worn.group.matrix.copy(head.toJoint);
  head.joint.add(worn.group);
  return {
    worn,
    middle,
    put({ kind, fit, scalpRadius, electrodes }) {
      const lies = bandOn({
        head: map,
        place,
        landed: (direction) => landing(direction, fit, scalpRadius),
        electrodes,
        hair: head.hair,
        make: MAKES[kind]
      });
      worn.set(lies, kind);
      // The hair under the strip is pressed down, to a little under where the strip lies.
      head.press({ centre: middle, ...lies.under, half: lies.under.half + 0.002, keeps: lies.under.keeps * UNDER });
      return lies;
    },
    dispose() {
      head.press(null);
      worn.group.removeFromParent();
      worn.dispose();
    }
  };
}
