// A sleeper's bed: the mattress, and the pillow and the duvet that the asset build shaped for
// each way of lying. The file has them built for lying on the back, with a shape to take for
// each of the other ways.
//
// Bed linen is cloth: it has no highlight to speak of, and a soft sheen where light grazes it.
// The duvet rises a little over the chest of whoever breathes under it. And while a sleeper turns
// over, it is held up by them: the shapes it has are for lying still, and a knee that comes up
// between two of them would come through.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { exp, float, mix, positionLocal, uniform, vec3 } from 'three/tsl';

/** How far the deepest breath lifts the duvet over the chest, and how far from the chest the lift reaches. Metres. */
export const LIFT = 0.012;
const REACH = 0.3;
/** How many pieces of a sleeper the duvet can be held up by at once. */
export const PIECES = 16;
/** How far over a piece the duvet is held, in metres, and how steeply it falls away to either side of it. */
const OVER = 0.045;
const FALLS = 0.8;

/** A piece of a sleeper, as the duvet is held up by it: a limb from one joint to the next, and how thick it is. Metres, in the bed's axes. */
export interface Piece {
  from: THREE.Vector3;
  to: THREE.Vector3;
  radius: number;
}

export interface Bed {
  /** What to add to a scene: in the axes a lying sleeper is set down in, the mattress's top at Y = 0. */
  readonly scene: THREE.Group;
  /** The ways of lying the pillow and the duvet have a shape for. */
  readonly poses: readonly string[];
  /** The room the mattress takes up. */
  readonly mattress: THREE.Box3;
  /**
   * Gives the pillow and the duvet their shapes for a way of lying, or for somewhere between two:
   * `by` is how far from the first to the second, from 0 to 1. Gives back whether the bed has
   * every way it was asked for.
   */
  setPose(name: string, toward?: string, by?: number): boolean;
  /** Lifts the duvet over the chest: how full the chest is, from 0 to 1, and where it is on the bed (X and Z). */
  setBreath(full: number, chest: readonly [x: number, z: number]): void;
  /**
   * Holds the duvet up over the pieces of a sleeper who is moving under it: `by` is how far, from
   * 0 (the duvet keeps the shape it has) to 1 (it lies over every piece). No more than PIECES are heeded.
   */
  setUnder(pieces: readonly Piece[], by: number): void;
}

/** The way of lying a bed's sheets are built for: each other way is a shape they take. */
const BUILT_FOR = 'back';

/** The material of bed linen, from the plain one the file gives it. */
function linen(plain: THREE.Material): THREE.MeshPhysicalNodeMaterial {
  const from = plain as THREE.MeshStandardMaterial;
  const material = new THREE.MeshPhysicalNodeMaterial({ color: from.color, roughness: from.roughness, metalness: 0 });
  material.name = from.name;
  // The fuzz of cotton catches light that grazes it.
  material.sheen = 0.5;
  material.sheenRoughness = 0.7;
  material.sheenColor = new THREE.Color(0xffffff);
  // A sheet is seen from under where its edge lifts.
  material.side = THREE.DoubleSide;
  return material;
}

/** Loads a sleeper's bed from the file at an address. */
export async function loadBed(address: string): Promise<Bed> {
  const file = await new GLTFLoader().loadAsync(address);
  const shaped: THREE.Mesh[] = [];
  const poses = [BUILT_FOR];
  const mattress = new THREE.Box3();
  const lift = uniform(0);
  const chest = uniform(new THREE.Vector2());
  // The pieces the duvet is held up by: for each, its two ends and how thick it is. One that is not there is far below the bed.
  const BELOW = -100;
  const under = Array.from({ length: PIECES }, () => ({
    from: uniform(new THREE.Vector3(0, BELOW, 0)),
    to: uniform(new THREE.Vector3(0, BELOW, 0)),
    radius: uniform(0)
  }));
  const held = uniform(0);
  file.scene.updateMatrixWorld(true);
  file.scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const material = linen(mesh.material as THREE.Material);
    mesh.material = material;
    if (mesh.name === 'mattress') mattress.setFromObject(mesh);
    if (mesh.name === 'duvet') {
      // Over each piece the cloth is a ridge along it, highest over its middle line and falling
      // away to either side. The cloth lies where it lies, or on the highest ridge if that is higher.
      let ridge: THREE.Node<'float'> = float(BELOW);
      for (const piece of under) {
        const along = piece.to.xz.sub(piece.from.xz);
        const share = positionLocal.xz.sub(piece.from.xz).dot(along).div(along.dot(along).max(1e-6)).clamp(0, 1);
        const nearest = mix(piece.from, piece.to, share);
        const aside = positionLocal.xz.sub(nearest.xz).length();
        ridge = ridge.max(nearest.y.add(piece.radius).add(OVER).sub(aside.mul(FALLS)));
      }
      const high = mix(positionLocal.y, positionLocal.y.max(ridge), held);
      // Most over the chest, and less the further from it: a breath is a low swell, and has no edge.
      const from = positionLocal.xz.sub(chest);
      const swell = lift.mul(
        exp(
          from
            .dot(from)
            .div(REACH * REACH)
            .negate()
        )
      );
      material.positionNode = vec3(positionLocal.x, high.add(swell), positionLocal.z);
    }
    if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      shaped.push(mesh);
      for (const name of Object.keys(mesh.morphTargetDictionary)) if (!poses.includes(name)) poses.push(name);
    }
  });
  return {
    scene: file.scene,
    poses,
    mattress,
    setPose(name, toward = name, by = 0) {
      if (!poses.includes(name) || !poses.includes(toward)) return false;
      // Every way but the one it is built for is one shape: taken in full, or in part on the way from one to another.
      for (const mesh of shaped)
        for (const [pose, place] of Object.entries(mesh.morphTargetDictionary!))
          mesh.morphTargetInfluences![place] = (pose === name ? 1 - by : 0) + (pose === toward ? by : 0);
      return true;
    },
    setBreath(full, [x, z]) {
      lift.value = LIFT * full;
      chest.value.set(x, z);
    },
    setUnder(pieces, by) {
      held.value = Math.min(1, Math.max(0, by));
      under.forEach((piece, place) => {
        const given = held.value > 0 ? pieces[place] : undefined;
        if (given) {
          piece.from.value.copy(given.from);
          piece.to.value.copy(given.to);
        } else {
          piece.from.value.set(0, BELOW, 0);
          piece.to.value.set(0, BELOW, 0);
        }
        piece.radius.value = given?.radius ?? 0;
      });
    }
  };
}
