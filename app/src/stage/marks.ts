// The mark over an electrode. How an electrode touches the head is told by the shape of the mark
// over it, as it is beside a trace: a ring that is filled for a good contact, half filled for a
// fair one and empty for a poor one, and a cross for an electrode that is off the head. One of
// which nothing is known has no mark. The same marks are on a band and on a laboratory's cups.
import * as THREE from 'three/webgpu';
import type { ContactState } from '@remulator/engine';
import type { Seat } from './band';

export type Touching = Readonly<Record<string, ContactState>>;

/** The ring of thread over an electrode: its radius and the thread's, in metres. */
export const RING = { radius: 0.0036, thread: 0.0006 };

/** Puts a thing at a seat: its own X along the band, its Y up the band, its Z out from the head, so far out from the seat. */
export const seated = (thing: THREE.Object3D, seat: Seat, off = 0): void => {
  const out = new THREE.Vector3(...seat.out);
  const along = new THREE.Vector3(...seat.along).addScaledVector(out, -out.dot(new THREE.Vector3(...seat.along))).normalize();
  const up = new THREE.Vector3().crossVectors(out, along);
  thing.matrix.makeBasis(along, up, out).setPosition(new THREE.Vector3(...seat.at).addScaledVector(out, off));
  thing.matrixAutoUpdate = false;
};

export interface Marks {
  /** The thread the marks are of: to be drawn fainter or plainer with what they are on. */
  readonly thread: THREE.MeshStandardNodeMaterial;
  /** A new mark for the electrode at a place, to be seated where that electrode is. It shows how the electrode touches, as that is told. */
  make(place: string): THREE.Group;
  /** Says how each electrode touches, by the place it listens at: every mark takes that shape. */
  touch(touching: Touching | null): void;
  /** Takes away every mark that was made. */
  clear(): void;
  dispose(): void;
}

export function buildMarks(): Marks {
  const thread = new THREE.MeshStandardNodeMaterial({ color: 0xc8744f, roughness: 0.85, metalness: 0 });
  const ring = new THREE.TorusGeometry(RING.radius, RING.thread, 8, 40);
  // What fills a ring: all of it, or the half toward the back of the band. And the two bars of a cross.
  const whole = new THREE.CircleGeometry(RING.radius * 0.62, 28);
  const half = new THREE.CircleGeometry(RING.radius * 0.62, 16, Math.PI / 2, Math.PI);
  const bar = new THREE.BoxGeometry(RING.radius * 2.3, RING.thread * 1.9, RING.thread);
  let marks: { place: string; mark: THREE.Group; parts: Record<'ring' | 'whole' | 'half' | 'cross', THREE.Object3D> }[] = [];
  let touching: Touching | null = null;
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
  return {
    thread,
    make(place) {
      const mark = new THREE.Group();
      mark.name = `electrode ${place}`;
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
      // What fills the ring lies just off what the mark is on, so that it is not drawn in that thing's own place.
      parts.whole.position.z = parts.half.position.z = 0.00015;
      mark.add(parts.ring, parts.whole, parts.half, parts.cross);
      mark.traverse((part) => (part.frustumCulled = false));
      marks.push({ place, mark, parts });
      shape();
      return mark;
    },
    touch(next) {
      touching = next;
      shape();
    },
    clear() {
      for (const old of marks) old.mark.removeFromParent();
      marks = [];
    },
    dispose() {
      for (const made of [ring, whole, half, bar]) made.dispose();
      thread.dispose();
    }
  };
}
