// A cable that hangs between two things that move apart and together: a bundle of leads from a
// head to a box, a lead from a finger to a wrist. It is one smooth line from one end to the
// other, leaving each end the way it is said to, and it is drawn again whenever an end has moved:
// its points are written over, and nothing is made or let go of.
import * as THREE from 'three/webgpu';

export interface Cable {
  /** What to add to whatever the cable's ends are told in the measure of. */
  readonly mesh: THREE.Mesh;
  /**
   * Draws the cable from one place to another. It leaves the first the way `leaves` points and
   * comes to the second from the way `comes` points, each a direction of length one, and has
   * `spare` of the distance between them to spare at each end: the more, the wider it swings.
   * Nothing is done if neither end has moved since it was last drawn.
   */
  draw(from: THREE.Vector3, leaves: THREE.Vector3, to: THREE.Vector3, comes: THREE.Vector3, spare: number): void;
  dispose(): void;
}

/** A cable of a radius, in metres, drawn at so many places along it and so many round it. */
export function buildCable(radius: number, along: number, round: number, material: THREE.Material): Cable {
  const geometry = new THREE.BufferGeometry();
  const count = (along + 1) * round;
  const [positions, normals] = [new Float32Array(3 * count), new Float32Array(3 * count)];
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  const index: number[] = [];
  for (let ring = 0; ring < along; ring += 1)
    for (let side = 0; side < round; side += 1) {
      const [a, b] = [ring * round + side, ring * round + ((side + 1) % round)];
      index.push(a, b, a + round, b, b + round, a + round);
    }
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // Its points are wherever its ends are: it is never left out for being out of sight.
  mesh.frustumCulled = false;

  const drawn = { from: new THREE.Vector3(NaN), leaves: new THREE.Vector3(NaN), to: new THREE.Vector3(NaN), comes: new THREE.Vector3(NaN) };
  const [first, second, point, tangent, side, other, out] = Array.from({ length: 7 }, () => new THREE.Vector3());
  return {
    mesh,
    draw(from, leaves, to, comes, spare) {
      const same = (a: THREE.Vector3, b: THREE.Vector3): boolean => a.distanceToSquared(b) < 1e-10;
      if (same(from, drawn.from) && same(leaves, drawn.leaves) && same(to, drawn.to) && same(comes, drawn.comes)) return;
      drawn.from.copy(from);
      drawn.leaves.copy(leaves);
      drawn.to.copy(to);
      drawn.comes.copy(comes);
      const far = from.distanceTo(to);
      first.copy(from).addScaledVector(leaves, far * spare);
      second.copy(to).addScaledVector(comes, far * spare);
      for (let ring = 0; ring <= along; ring += 1) {
        const t = ring / along;
        const [a, b, c, d] = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3];
        point.set(0, 0, 0).addScaledVector(from, a).addScaledVector(first, b).addScaledVector(second, c).addScaledVector(to, d);
        tangent
          .set(0, 0, 0)
          .addScaledVector(from, -3 * (1 - t) ** 2)
          .addScaledVector(first, 3 * (1 - t) ** 2 - 6 * (1 - t) * t)
          .addScaledVector(second, 6 * (1 - t) * t - 3 * t * t)
          .addScaledVector(to, 3 * t * t)
          .normalize();
        // The way round it at each place is carried on from the place before, so that it does not twist.
        if (ring === 0) {
          side.set(1, 0, 0);
          if (Math.abs(tangent.x) > 0.9) side.set(0, 1, 0);
        }
        side.addScaledVector(tangent, -side.dot(tangent)).normalize();
        other.crossVectors(tangent, side);
        for (let about = 0; about < round; about += 1) {
          const turn = (2 * Math.PI * about) / round;
          out.set(0, 0, 0).addScaledVector(side, Math.cos(turn)).addScaledVector(other, Math.sin(turn));
          const place = 3 * (ring * round + about);
          positions[place] = point.x + out.x * radius;
          positions[place + 1] = point.y + out.y * radius;
          positions[place + 2] = point.z + out.z * radius;
          normals[place] = out.x;
          normals[place + 1] = out.y;
          normals[place + 2] = out.z;
        }
      }
      geometry.attributes.position!.needsUpdate = true;
      geometry.attributes.normal!.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
    }
  };
}
