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
import { float, fwidth, sin, uniform, uv, vec3 } from 'three/tsl';
import { landing, siteDirections } from '@remulator/engine';
import { CUE } from '../lib/surfaces';
import type { FitState } from '@remulator/engine';
import { BAND, MAKES, bandOn, placer } from './band';
import type { Electrode, Holding, Shape, WornBand } from './band';
import { clothOf } from './cloth';
import { headMap } from './headmap';
import type { Vec3 } from './headmap';
import { kitOn } from './kit';
import { buildKit } from './lab';
import type { Kit } from './lab';
import { RING, buildMarks, seated } from './marks';
import { maskOn } from './mask';
import { buildMask } from './pump';
import type { Mask } from './pump';
import type { Touching } from './marks';

export type { Touching } from './marks';
import { relieved } from './skin';
import type { WornOn } from './sleeper';

/** The place whose electrode is under the box of the band's workings: the one the others are measured against. */
const UNDER_BOX = 'Fpz';
/** The box, in metres: how long it is along the band, how tall, how deep, and how round its edges. */
const BOX = { long: 0.04, tall: 0.016, deep: 0.0075, round: 0.0036 };
/**
 * The two windows the light of a band that has one shines from: on the rounded edge between the
 * box's face and its lower side, so far either side of its middle, so long and so tall, and how
 * brightly each glows while the light is on. They face down the face, toward the closed eyes.
 */
const WINDOWS = { apart: 0.011, long: 0.0026, tall: 0.001, glows: 6 };
/** Where on the box the light comes from: the middle of the rounded edge the windows are on, a little out from it. */
const EDGE = (() => {
  const [down, out] = [BOX.tall / 2 - BOX.round, BOX.deep / 2 - BOX.round];
  const side = BOX.round * Math.SQRT1_2;
  return { y: -down - side, z: out + side };
})();
/**
 * The ribs of the knit: how many lie across the whole way round the strip's section, outside and
 * in; how high one stands, in metres; and how many pixels a rib has to be across before it is
 * drawn at all. Ribs drawn finer than that break up into slanting bars.
 */
const RIBS = { across: 30, high: 0.00005, least: 9 };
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
  /**
   * Gives the band its shape as it now lies on the head, and what it is made of: by the kind of
   * electrode it holds. A band that can shine a light on the closed eyes has the two windows it
   * shines from.
   */
  set(band: WornBand, kind: Holding, light?: boolean): void;
  /** Has the band's own light shine, from 0 (out) to 1: its windows glow in the cue colour. A band with no light has none to shine. */
  shine(level: number): void;
  /**
   * Puts where the band's own light comes from in `one` and `other`, in the scene's measure, one
   * point for each of its two windows, and says true: false, for a band that has no light.
   */
  lamps(one: THREE.Vector3, other: THREE.Vector3): boolean;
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
  const marks = buildMarks();
  const thread = marks.thread;
  const hard = new THREE.MeshPhysicalNodeMaterial({ color: 0x1b1b1e, roughness: 0.5, metalness: 0, side: THREE.DoubleSide });
  // The windows a band's light shines from: dark glass, lit in the cue colour while a cue of light is given.
  const shining = uniform(0);
  const cue = new THREE.Color(CUE);
  const glass = new THREE.MeshPhysicalNodeMaterial({
    color: 0x1d1717,
    roughness: 0.2,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.15
  });
  glass.emissiveNode = vec3(cue.r, cue.g, cue.b).mul(shining).mul(WINDOWS.glows);
  const cloths = [knit, tabKnit, padded];
  const materials = [knit, tabKnit, padded, felt, gel, shell, hard, glass];
  // Each can be seen through while the band comes onto the head, and not once it is on it.
  for (const material of [...materials, thread]) material.transparent = true;

  const strip = new THREE.Mesh(new THREE.BufferGeometry(), knit);
  const box = new THREE.Mesh(new RoundedBoxGeometry(BOX.long, BOX.tall, BOX.deep, 4, BOX.round), shell);
  // A holder, lying on its back: its round face out from the head. And a felt of one metre, to be made as long as each is.
  const holder = new THREE.CylinderGeometry(HOLDER.radius, HOLDER.radius, HOLDER.deep, 28).rotateX(Math.PI / 2);
  const stub = new THREE.CylinderGeometry(HOLDER.felt, HOLDER.felt, 1, 20).rotateX(Math.PI / 2);
  let tabs: THREE.Mesh[] = [];
  let extras: THREE.Mesh[] = [];
  // How plainly each part is drawn: all of it as it comes onto the head, and its cloth and box fainter while it is looked through.
  let [settled, faded] = [1, 0];
  const show = (): void => {
    for (const material of [knit, tabKnit, padded, felt, gel, shell, hard, glass]) material.opacity = settled * (1 - FAINT * faded);
    thread.opacity = settled;
  };
  lying.add(strip, box);
  for (const part of [strip, box]) {
    part.castShadow = true;
    part.receiveShadow = true;
    part.frustumCulled = false;
  }
  // The windows lie on the box's rounded lower edge, turned down the face: an ellipse, flat enough to lie on the curve.
  const windows = new THREE.Group();
  const pane = new THREE.CircleGeometry(WINDOWS.long / 2, 24).scale(1, WINDOWS.tall / WINDOWS.long, 1);
  for (const side of [-1, 1]) {
    const window = new THREE.Mesh(pane, glass);
    window.rotation.x = Math.PI / 4;
    window.position.set(side * WINDOWS.apart, EDGE.y - 0.00003, EDGE.z + 0.00003);
    window.frustumCulled = false;
    windows.add(window);
  }
  windows.visible = false;
  box.add(windows);
  const from = new THREE.Vector3();

  return {
    group,
    set(band, kind, light = false) {
      windows.visible = light;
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
      marks.clear();
      // The box stands on the band: half its depth out from the band's face.
      seated(box, band.box, BOX.deep / 2 - 0.0006);
      const made: THREE.Group[] = [];
      for (const electrode of band.electrodes) {
        const mark = marks.make(electrode.place);
        // The electrode the others are measured against is under the box, where the box is over the forehead: its
        // mark is on the box's face, over it. One in a holder is marked on the holder's face.
        const underBox = electrode.place === UNDER_BOX && MAKES[kind].box === 'front';
        if (underBox) seated(mark, band.box, BOX.deep - 0.0006 + RING.thread * 0.4);
        else seated(mark, electrode, RING.thread * 0.4 + (holds ? HOLDER.deep - 0.0008 : 0));
        made.push(mark);
      }
      lying.add(...tabs, ...extras, ...made);
    },
    touch(next) {
      marks.touch(next);
    },
    shine(level) {
      shining.value = windows.visible ? Math.min(1, Math.max(0, level)) : 0;
    },
    lamps(one, other) {
      if (!windows.visible || !group.visible) return false;
      // A little out from each window: the light leaves the box, and lights nothing of it.
      one.copy(box.localToWorld(from.set(-WINDOWS.apart, EDGE.y - 0.001, EDGE.z + 0.001)));
      other.copy(box.localToWorld(from.set(WINDOWS.apart, EDGE.y - 0.001, EDGE.z + 0.001)));
      return true;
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
      pane.dispose();
      for (const made of [holder, stub]) made.dispose();
      marks.dispose();
      for (const made of [...tabs, ...extras]) made.geometry.dispose();
      for (const material of materials) material.dispose();
    }
  };
}

/** A band as it is asked for: how it is worn, on a head whose scalp is so far from its middle, and where the engine has its electrodes. */
export interface AskedBand {
  /**
   * The kind of electrode it holds: its make follows from that. A laboratory's cups are no band:
   * they are glued on where the engine has them, under gauze and tape, with a lead from each.
   */
  kind: Holding | 'gel-cup';
  /** True for a laboratory's kit that listens to the breath at the nose: it has a cannula. */
  breath?: boolean;
  /** True for a laboratory's kit that reads the blood's oxygen at a finger: it has a clip there. That is not the head's, and is put on by whoever has the whole sleeper. */
  pulse?: boolean;
  /** True for a band that can shine a light on the closed eyes, for a cue: its box has two windows the light comes from. */
  light?: boolean;
  fit: FitState;
  /** In metres: what the engine takes the head for. */
  scalpRadius: number;
  electrodes: readonly Electrode[];
}

/** How what is on a head lies, as far as the rest of the stage has to know: where each electrode is, and how clear of the skin it all is. */
export type Laid = Pick<WornBand, 'electrodes' | 'clearance'> & {
  /** For a laboratory's kit: where its leads are gathered, and the way out of the head there, in the measure the head's skin is kept in. */
  gathered?: { at: readonly [number, number, number]; out: readonly [number, number, number] };
};

export interface Wearer {
  /** The band as it is drawn, on the head's own joint: it goes where the head goes. */
  readonly worn: Worn;
  /** The middle of the head, in the measure the band is worked out in. */
  readonly middle: readonly [number, number, number];
  /** Puts a band on the head, as it is asked for: it is worked out afresh, over the hair the head wears now. What comes back is how it lies. */
  put(band: AskedBand): Laid;
  /**
   * Puts a mask that gives air under pressure on the head, over whatever band is on it, or takes
   * it off. What comes back is where its hose leaves, and which way, in the measure the head's
   * skin is kept in: nothing, for no mask. It is asked again after a band is put on, since the
   * mask lies over the band.
   */
  mask(on: boolean): { at: readonly [number, number, number]; out: readonly [number, number, number] } | null;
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
 * A mask over a band: how far clear of the strip its frame lies, over how many metres past the strip's edge it
 * comes back down to the skin, and how far its swivel keeps from the middle of a band's box.
 */
const OVER = { clear: 0.0012, past: 0.009, box: 0.034 };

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
  const band = buildWorn(middle, relief);
  // The band is worked out in the skin's own measure, as the head is at rest, and handed to the skull's joint.
  band.group.matrixAutoUpdate = false;
  band.group.matrix.copy(head.toJoint);
  head.joint.add(band.group);
  // A laboratory's kit is made the first time one is asked for, and goes with the same joint.
  let kit: Kit | null = null;
  // So is a mask. Where the band's strip lies, and where its box sits, is kept for it: it lies over the one and clear of the other.
  let mask: Mask | null = null;
  let strip: { normal: Vec3; height: number; half: number } | null = null;
  let boxed: Vec3 | null = null;
  let [settled, faded]: [number, number] = [1, 0];
  let touching: Touching | null = null;
  // Whichever is on the head is told what the other would have been: how it touches, how far it has come on, how faint it is.
  const worn: Worn = {
    group: band.group,
    set: band.set,
    shine: band.shine,
    lamps: band.lamps,
    settle(share) {
      settled = share;
      band.settle(share);
      kit?.settle(share);
    },
    touch(next) {
      touching = next;
      band.touch(next);
      kit?.touch(next);
    },
    fade(share) {
      faded = share;
      band.fade(share);
      kit?.fade(share);
      mask?.fade(share);
    },
    dispose() {
      band.dispose();
      kit?.group.removeFromParent();
      kit?.dispose();
      mask?.dispose();
    }
  };
  return {
    worn,
    middle,
    put({ kind, fit, scalpRadius, electrodes, breath, light }) {
      if (kind === 'gel-cup') {
        if (!kit) {
          kit = buildKit(relief);
          kit.group.matrixAutoUpdate = false;
          kit.group.matrix.copy(head.toJoint);
          head.joint.add(kit.group);
          kit.settle(settled);
          kit.fade(faded);
          kit.touch(touching);
        }
        const glued = kitOn({ head: map, place, electrodes, hair: head.hair, breath });
        kit.set(glued);
        [kit.group.visible, band.group.visible] = [true, false];
        // Nothing lies on the hair to press it: it is parted for each cup.
        head.press(null);
        [strip, boxed] = [null, null];
        return glued;
      }
      if (kit) kit.group.visible = false;
      band.group.visible = true;
      const lies = bandOn({
        head: map,
        place,
        landed: (direction) => landing(direction, fit, scalpRadius),
        electrodes,
        hair: head.hair,
        make: MAKES[kind]
      });
      band.set(lies, kind, light);
      // The hair under the strip is pressed down, to a little under where the strip lies.
      head.press({ centre: middle, ...lies.under, half: lies.under.half + 0.002, keeps: lies.under.keeps * UNDER });
      [strip, boxed] = [lies.under, lies.box.at];
      return lies;
    },
    mask(on) {
      if (!on) {
        mask?.set(null);
        return null;
      }
      if (!mask) {
        mask = buildMask();
        mask.group.matrixAutoUpdate = false;
        mask.group.matrix.copy(head.toJoint);
        head.joint.add(mask.group);
        mask.fade(faded);
      }
      const under = strip;
      const lies = maskOn({
        head: map,
        hair: head.hair,
        // Where the band's strip lies the frame goes over it: by the strip's own thickness, less and less past its edges.
        over: under
          ? (at) => {
              const off = Math.abs(
                (at[0] - middle[0]) * under.normal[0] +
                  (at[1] - middle[1]) * under.normal[1] +
                  (at[2] - middle[2]) * under.normal[2] -
                  under.height
              );
              const share = Math.min(1, Math.max(0, (under.half + OVER.past - off) / OVER.past));
              return (BAND.thick + BAND.lift + OVER.clear) * share * share * (3 - 2 * share);
            }
          : undefined,
        clear: boxed ? [{ at: boxed, radius: OVER.box }] : []
      });
      mask.set(lies);
      return lies.swivel;
    },
    dispose() {
      head.press(null);
      band.group.removeFromParent();
      worn.dispose();
    }
  };
}
