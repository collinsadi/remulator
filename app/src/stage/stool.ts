// The stool a sitter sits on in the fitting room: a round padded seat on a column, with a ring
// to rest the feet on and a round foot that spreads on the floor. It is built here, by rule, as
// high as the sitter needs it: there is no file of it to fetch.
//
// It stands where a sitter is set down: the floor at Y = 0, the sitter's hips over the origin,
// the face toward +Z.
import * as THREE from 'three/webgpu';

/**
 * The stool, in metres. `forward` is how far in front of the sitter's hips its middle is: a
 * sitter's weight is on the thighs as well. Then the seat's radius and its pad's thickness, the
 * plate under the pad, the column and the sleeve it slides in, the foot's radius and how high
 * its neck stands, and the ring: its radius and its height above the floor.
 */
const STOOL = {
  forward: 0.08,
  seat: 0.2,
  pad: 0.052,
  pan: 0.185,
  column: 0.024,
  sleeve: 0.031,
  foot: 0.235,
  neck: 0.1,
  ring: 0.19,
  ringAt: 0.21
};
/** The lowest a seat can be: the foot, the ring and the pad have to fit under it. */
const LOWEST = STOOL.ringAt + STOOL.pad + 0.08;

export interface Stool {
  /** What to add to a scene. */
  readonly group: THREE.Group;
  /** Sets the top of the seat so high above the floor. Says whether a stool can be that low. */
  setHeight(height: number): boolean;
  dispose(): void;
}

export function buildStool(): Stool {
  // Black, as a studio's things are. The seat is padded and covered; the metal is painted.
  const cover = new THREE.MeshStandardNodeMaterial({ color: 0x19191b, roughness: 0.52, metalness: 0 });
  const paint = new THREE.MeshStandardNodeMaterial({ color: 0x111113, roughness: 0.36, metalness: 0 });
  const steel = new THREE.MeshStandardNodeMaterial({ color: 0x2c2c30, roughness: 0.3, metalness: 0 });
  /** A shape turned about the upright through its middle: its outline from the bottom up, as radius and height. */
  const turnedAbout = (outline: [radius: number, height: number][], material: THREE.Material): THREE.Mesh =>
    new THREE.Mesh(
      new THREE.LatheGeometry(
        outline.map(([radius, height]) => new THREE.Vector2(radius, height)),
        72
      ),
      material
    );

  // The pad, from under its rim to the middle of its top: rounded at the edge, and a little full in the middle.
  const pad = turnedAbout(
    [
      [0, -STOOL.pad],
      [STOOL.pan, -STOOL.pad],
      [STOOL.seat - 0.004, -STOOL.pad + 0.008],
      [STOOL.seat, -STOOL.pad + 0.022],
      [STOOL.seat - 0.003, -0.02],
      [STOOL.seat - 0.014, -0.008],
      [STOOL.seat - 0.04, -0.002],
      [0, 0]
    ],
    cover
  );
  // The plate the pad is fixed to, and the collar that holds the plate on the column.
  const pan = turnedAbout(
    [
      [0, -STOOL.pad - 0.03],
      [0.05, -STOOL.pad - 0.03],
      [0.085, -STOOL.pad - 0.012],
      [STOOL.pan - 0.01, -STOOL.pad - 0.008],
      [STOOL.pan - 0.006, -STOOL.pad],
      [0, -STOOL.pad]
    ],
    paint
  );
  const top = new THREE.Group();
  top.add(pad, pan);
  // The foot: flat on the floor at its rim, rising to a neck about the column.
  const foot = turnedAbout(
    [
      [0, 0],
      [STOOL.foot - 0.008, 0],
      [STOOL.foot, 0.006],
      [STOOL.foot - 0.01, 0.014],
      [0.13, 0.021],
      [0.07, 0.036],
      [0.045, 0.065],
      [0.038, STOOL.neck],
      [0, STOOL.neck]
    ],
    paint
  );
  // The column is as long as the seat is high: its lower part is the sleeve it slides in.
  const column = new THREE.Mesh(new THREE.CylinderGeometry(STOOL.column, STOOL.column, 1, 40), steel);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(STOOL.sleeve, STOOL.sleeve, 1, 40), paint);
  // A ring to rest the feet on, held to the sleeve by three spokes.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(STOOL.ring, 0.0105, 14, 72), paint);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = STOOL.ringAt;
  const spokes = [0, 1, 2].map((which) => {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, STOOL.ring - STOOL.sleeve + 0.006, 12), paint);
    const round = (which / 3) * Math.PI * 2 + Math.PI / 6;
    // A cylinder stands upright as it is made: laid on its side, and turned to point out from the column.
    spoke.rotation.set(0, 0, Math.PI / 2);
    spoke.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), round);
    const middle = (STOOL.ring + STOOL.sleeve) / 2;
    spoke.position.set(Math.cos(round) * middle, STOOL.ringAt, -Math.sin(round) * middle);
    return spoke;
  });

  const group = new THREE.Group();
  group.name = 'stool';
  group.add(top, foot, column, sleeve, ring, ...spokes);
  group.position.z = STOOL.forward;
  for (const part of [pad, pan, foot, column, sleeve, ring, ...spokes]) {
    part.castShadow = true;
    part.receiveShadow = true;
  }

  return {
    group,
    setHeight(height) {
      if (!(height >= LOWEST)) return false;
      top.position.y = height;
      // The column from the foot's neck to the collar under the seat, and the sleeve about the lower three fifths of it.
      const [from, to] = [STOOL.neck - 0.01, height - STOOL.pad - 0.025];
      column.scale.y = to - from;
      column.position.y = (from + to) / 2;
      sleeve.scale.y = (to - from) * 0.6;
      sleeve.position.y = from + sleeve.scale.y / 2;
      return true;
    },
    dispose() {
      for (const part of [pad, pan, foot, column, sleeve, ring, ...spokes]) part.geometry.dispose();
      for (const material of [cover, paint, steel]) material.dispose();
    }
  };
}
