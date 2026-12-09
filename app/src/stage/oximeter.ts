// A pulse oximeter, as a laboratory puts one on: a soft clip over the end of the left forefinger,
// and a lead from it over the back of the hand that goes up the sleeve at the wrist. The clip goes
// with the last bone of the finger; the lead is drawn from the clip to the wrist as the hand is
// held at that moment, and again whenever the finger has moved against the hand.
//
// It is an original design. It is of no maker's, and is not meant to look like one.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildCable } from './cable';

/** The joints it is told from: the wrist, the forefinger's knuckle and its last bone, and the knuckles of the two fingers beside it. */
const JOINTS = { wrist: 'wrist_L', knuckle: 'finger2-1_L', last: 'finger2-3_L', next: 'finger3-1_L', further: 'finger4-1_L' } as const;

/** Its measures, in metres but where said. */
export const OXIMETER = {
  /** The clip: how long it is along the finger, how wide across it and how tall, and how round its edges. */
  clip: { long: 0.03, wide: 0.02, tall: 0.018, round: 0.005 },
  /** How far beyond the finger's last joint the middle of the clip is: the clip covers the end of the finger and that joint. */
  beyond: 0.011,
  /** The lead: its radius, how many places along it and round it it is drawn at, and how much of its length it has to spare at each end. */
  lead: { radius: 0.0011, along: 22, round: 6, spare: 0.36 },
  /** It leaves the clip, and comes to the wrist, so much off the back of the hand for each part along it. */
  lifts: 0.55,
  /** Where it goes up the sleeve: so far off the middle of the wrist toward the back of the hand, and so far up the forearm. */
  cuff: { off: 0.017, up: 0.012 }
};

export interface Oximeter {
  /** To be called before a frame is drawn, with every place in the scene up to date: the lead is drawn again if the finger has moved against the hand. */
  beforeFrame(): void;
  /** How plainly it is drawn: from not at all (0) to all of it (1). */
  show(share: number): void;
  dispose(): void;
}

/**
 * An oximeter on the left hand of a body with these joints. Nothing, for a body that has no such
 * hand. Where the clip sits on the finger is told from the joints as the body's file has them at
 * rest, where every joint is turned the same way: it does not matter how the hand is held now.
 */
export function buildOximeter(joints: ReadonlyMap<string, THREE.Object3D>): Oximeter | null {
  const found = Object.fromEntries(Object.entries(JOINTS).map(([part, name]) => [part, joints.get(name)])) as Record<
    keyof typeof JOINTS,
    THREE.Object3D | undefined
  >;
  if (Object.values(found).some((joint) => !joint?.parent)) return null;
  const { wrist, knuckle, last, next, further } = found as Record<keyof typeof JOINTS, THREE.Object3D>;

  const shell = new THREE.MeshPhysicalNodeMaterial({
    color: 0xd3d0c8,
    roughness: 0.6,
    metalness: 0,
    clearcoat: 0.1,
    clearcoatRoughness: 0.6
  });
  const dark = new THREE.MeshStandardNodeMaterial({ color: 0x2a2b2e, roughness: 0.55, metalness: 0 });
  const wire = new THREE.MeshStandardNodeMaterial({ color: 0x8d8b86, roughness: 0.7, metalness: 0 });
  for (const material of [shell, dark, wire]) material.transparent = true;

  // The clip, in the measure of the finger's last bone: its Z along that bone, which runs on the way the bone
  // before it does; its Y off the back of the finger; its X across it. A knuckle is where it is from the wrist
  // by way of the bone of the hand it is on.
  const { long, wide, tall, round } = OXIMETER.clip;
  const fromWrist = (joint: THREE.Object3D): THREE.Vector3 => joint.position.clone().add(joint.parent!.position);
  const along = last.position.clone().normalize();
  const across = fromWrist(further).sub(fromWrist(knuckle)).normalize();
  const off = new THREE.Vector3().crossVectors(along, across).normalize();
  across.crossVectors(off, along);
  const clip = new THREE.Group();
  clip.name = 'oximeter';
  const body = new THREE.Mesh(new RoundedBoxGeometry(wide, tall, long, 4, round), shell);
  // The hinge at its back, where its two halves meet and the lead comes out.
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(tall * 0.2, tall * 0.2, wide * 0.92, 16).rotateZ(Math.PI / 2), dark);
  hinge.position.set(0, tall * 0.3, -long / 2);
  for (const part of [body, hinge]) {
    part.castShadow = true;
    part.receiveShadow = true;
  }
  clip.add(body, hinge);
  clip.matrix.makeBasis(across, off, along).setPosition(along.clone().multiplyScalar(OXIMETER.beyond));
  clip.matrixAutoUpdate = false;
  last.add(clip);

  // The lead is told in the wrist's own measure: its end at the wrist is still there, and the clip is what moves.
  const lead = buildCable(OXIMETER.lead.radius, OXIMETER.lead.along, OXIMETER.lead.round, wire);
  wrist.add(lead.mesh);
  const out = new THREE.Vector3(0, tall * 0.3, -long / 2);
  const [from, leaves, to, comes, fingers, back, wristAt, place] = Array.from({ length: 8 }, () => new THREE.Vector3());
  const inverse = new THREE.Matrix4();

  return {
    beforeFrame() {
      inverse.copy(wrist.matrixWorld).invert();
      wristAt.setFromMatrixPosition(wrist.matrixWorld);
      // The hand, as it is held: the way its fingers run from the wrist, and the way off its back.
      fingers.setFromMatrixPosition(next.matrixWorld).sub(wristAt).normalize();
      back.setFromMatrixPosition(further.matrixWorld).sub(place.setFromMatrixPosition(knuckle.matrixWorld));
      back.crossVectors(fingers, back).normalize();
      // From the clip's hinge, back along the finger and a little off it.
      from.copy(out).applyMatrix4(clip.matrixWorld).applyMatrix4(inverse);
      leaves.set(0, OXIMETER.lifts, -1).normalize().transformDirection(clip.matrixWorld).transformDirection(inverse);
      // To the back of the wrist, a little way up the forearm: it comes there from the hand, and from a little off it.
      to.copy(wristAt).addScaledVector(back, OXIMETER.cuff.off).addScaledVector(fingers, -OXIMETER.cuff.up).applyMatrix4(inverse);
      comes.copy(fingers).addScaledVector(back, OXIMETER.lifts).normalize().transformDirection(inverse);
      lead.draw(from, leaves, to, comes, OXIMETER.lead.spare);
    },
    show(share) {
      const plain = Math.min(1, Math.max(0, share));
      for (const material of [shell, dark, wire]) material.opacity = plain;
      clip.visible = lead.mesh.visible = plain > 0;
    },
    dispose() {
      clip.removeFromParent();
      lead.mesh.removeFromParent();
      lead.dispose();
      for (const part of [body, hinge]) part.geometry.dispose();
      for (const material of [shell, dark, wire]) material.dispose();
    }
  };
}
