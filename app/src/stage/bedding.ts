// A sleeper's bed: the mattress, and the pillow and the duvet that the asset build shaped for
// each way of lying. The file has them built for lying on the back, with a shape to take for
// each of the other ways.
//
// Each of the three comes with a picture, beside the file, of how open its points are to the
// light that comes from all round: dark in a crease, darker round a head, black under whatever
// lies on it. The picture has one tile for each way of lying, one under another. That shade is
// taken off the light from all round and not off a lamp's, which throws shadows of its own.
//
// Bed linen is cloth: it has no highlight to speak of, and a soft sheen where light grazes it.
// The duvet rises a little over the chest of whoever breathes under it. And while a sleeper turns
// over, it is held up by them: the shapes it has are for lying still, and a knee that comes up
// between two of them would come through.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { exp, float, mix, positionLocal, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { clothOf } from './cloth';

/** How far the deepest breath lifts the duvet over the chest, and how far from the chest the lift reaches. Metres. */
export const LIFT = 0.012;
const REACH = 0.3;
/**
 * The duvet rises over the chest and over the abdomen, each as full as it is: in a quiet breath
 * together, and one against the other in a struggle for breath. The two swells run into each
 * other, so each is given this much of the whole lift: together they come to about all of it.
 * The abdomen's is the larger, as its rise is, and reaches less far.
 */
const OF_CHEST = 0.6;
const OF_BELLY = 0.73;
const REACH_BELLY = 0.24;
/**
 * How much of the shade in a bed's pictures is taken off the light from all round. The pictures
 * are worked out as if that light came evenly from the whole sky, and a room's does not: some of
 * it comes back up off the bed itself.
 */
const SHADE = 1;
/** How many pieces of a sleeper the duvet can be held up by at once. */
export const PIECES = 16;
/** How far over a piece the duvet is held, in metres, and how steeply it falls away to either side of it. */
const OVER = 0.045;
const FALLS = 0.8;
/**
 * How far to either side of a piece the duvet is held up by it in full, and how far off it is no
 * longer held up by it at all. A cloth that is lifted in its middle is drawn in at its edges, and
 * not lifted off the bed there: its hem stays where it lay.
 */
const HELD = { whole: 0.3, none: 0.55 };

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
  /**
   * Lifts the duvet over the chest and over the abdomen: how full each is, from 0 to 1, and where
   * each is on the bed (X and Z). With nothing said of the abdomen it is as the chest is, and under it.
   */
  setBreath(full: number, chest: readonly [x: number, z: number], belly?: number, abdomen?: readonly [x: number, z: number]): void;
  /**
   * Holds the duvet up over the pieces of a sleeper who is moving under it: `by` is how far, from
   * 0 (the duvet keeps the shape it has) to 1 (it lies over every piece). No more than PIECES are heeded.
   */
  setUnder(pieces: readonly Piece[], by: number): void;
  /**
   * How high the top of the bed is at a place, in the bed's own axes: the pillow where the pillow
   * is, shaped as it is for the way of lying now set, and the mattress everywhere else.
   */
  top(x: number, z: number): number;
}

/** The ways of lying, in the order of the tiles of a picture of shade. The first is the way a bed's sheets are built for: each other way is a shape they take. */
export const TILES = ['back', 'left', 'right', 'front'] as const;
/** The pillow's top is kept as heights over a grid of places: how far apart they are, and how far the grid reaches past the pillow as it is built. Metres. */
const PILLOW = { cell: 0.01, margin: 0.06 };
const BUILT_FOR = TILES[0];

/** The material of bed linen, from the plain one the file gives it. */
function linen(plain: THREE.Material, relief: boolean): THREE.MeshPhysicalNodeMaterial {
  const material = clothOf(plain, null, relief);
  // A sheet is seen from under where its edge lifts.
  material.side = THREE.DoubleSide;
  return material;
}

/**
 * Loads a sleeper's bed from the file at an address, with the pictures of shade from beside it.
 * `manager` is for files that are here already: it knows where the bytes of each are kept.
 * `relief` is false for a tier that draws cloth without its grain.
 */
export async function loadBed(address: string, manager?: THREE.LoadingManager, relief = true): Promise<Bed> {
  const file = await new GLTFLoader(manager).loadAsync(address);
  const beside = (name: string): string => address.replace(/[^/]+$/, name);
  // Which two tiles the shade is read from, and how far it is from the first to the second.
  const tiles = uniform(new THREE.Vector2(0, 0));
  const between = uniform(0);
  /** How open a point is to the light from all round, read from a picture of tiles at a place on one tile. */
  const openAt = (picture: THREE.Texture, place: THREE.Node<'vec2'>): THREE.Node<'float'> => {
    const tall = (picture.image as { height: number }).height / TILES.length;
    // Kept half a pixel inside its tile, so that one tile never runs into the next.
    const down = place.y.clamp(0.5 / tall, 1 - 0.5 / tall);
    const read = (tile: THREE.Node<'float'>): THREE.Node<'float'> => texture(picture, vec2(place.x, down.add(tile).div(TILES.length))).r;
    return mix(float(1), mix(read(tiles.x), read(tiles.y), between), SHADE);
  };
  const pending: Promise<void>[] = [];
  const shaped: THREE.Mesh[] = [];
  const poses: string[] = [BUILT_FOR];
  const mattress = new THREE.Box3();
  const lift = uniform(0);
  const chest = uniform(new THREE.Vector2());
  // And over the abdomen, which has its own part of a breath.
  const liftBelly = uniform(0);
  const abdomen = uniform(new THREE.Vector2());
  // The pieces the duvet is held up by: for each, its two ends and how thick it is. One that is not there is far below the bed.
  const BELOW = -100;
  const under = Array.from({ length: PIECES }, () => ({
    from: uniform(new THREE.Vector3(0, BELOW, 0)),
    to: uniform(new THREE.Vector3(0, BELOW, 0)),
    radius: uniform(0)
  }));
  const held = uniform(0);
  // The pillow, and where its own axes are in the bed's.
  let pillow: { mesh: THREE.Mesh; inBed: THREE.Matrix4 } | null = null;
  file.scene.updateMatrixWorld(true);
  file.scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const material = linen(mesh.material as THREE.Material, relief);
    mesh.material = material;
    if (mesh.name === 'mattress') mattress.setFromObject(mesh);
    if (mesh.name === 'pillow') pillow = { mesh, inBed: mesh.matrixWorld.clone() };
    const shade = (mesh.userData as { shade?: string }).shade;
    if (shade)
      pending.push(
        new THREE.TextureLoader(manager)
          .loadAsync(beside(shade))
          .then((picture) => {
            // Numbers and not colours, laid out as the file's own pictures are.
            picture.colorSpace = THREE.NoColorSpace;
            picture.flipY = false;
            picture.generateMipmaps = false;
            picture.minFilter = THREE.LinearFilter;
            material.aoNode = openAt(picture, uv());
            material.needsUpdate = true;
          })
          // No picture: the linen is lit as if nothing stood round it.
          .catch(() => undefined)
      );
    if (mesh.name === 'duvet') {
      // Over each piece the cloth is a ridge along it, highest over its middle line and falling
      // away to either side. The cloth lies where it lies, or is lifted to the highest ridge if
      // that is higher: by all of the difference near the piece, and by none of it far to the side.
      let rise: THREE.Node<'float'> = float(0);
      for (const piece of under) {
        const along = piece.to.xz.sub(piece.from.xz);
        const share = positionLocal.xz.sub(piece.from.xz).dot(along).div(along.dot(along).max(1e-6)).clamp(0, 1);
        const nearest = mix(piece.from, piece.to, share);
        const aside = positionLocal.xz.sub(nearest.xz).length();
        const ridge = nearest.y.add(piece.radius).add(OVER).sub(aside.mul(FALLS));
        rise = rise.max(
          ridge
            .sub(positionLocal.y)
            .max(0)
            .mul(float(1).sub(smoothstep(HELD.whole, HELD.none, aside)))
        );
      }
      const high = positionLocal.y.add(rise.mul(held));
      // Most over the chest, and less the further from it: a breath is a low swell, and has no edge.
      const from = positionLocal.xz.sub(chest);
      const fromBelly = positionLocal.xz.sub(abdomen);
      const swell = lift
        .mul(
          exp(
            from
              .dot(from)
              .div(REACH * REACH)
              .negate()
          )
        )
        .add(
          liftBelly.mul(
            exp(
              fromBelly
                .dot(fromBelly)
                .div(REACH_BELLY * REACH_BELLY)
                .negate()
            )
          )
        );
      material.positionNode = vec3(positionLocal.x, high.add(swell), positionLocal.z);
    }
    if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      shaped.push(mesh);
      for (const name of Object.keys(mesh.morphTargetDictionary)) if (!poses.includes(name)) poses.push(name);
    }
  });
  await Promise.all(pending);
  const tileOf = (name: string): number => Math.max(0, TILES.indexOf(name as (typeof TILES)[number]));

  // The pillow's top as heights over a grid of places, one grid for each way of lying, made the
  // first time it is asked for: what lies on the pillow is told how high it is from these.
  const tops = new Map<string, Float32Array | null>();
  const grid = { fromX: 0, fromZ: 0, across: 0, down: 0 };
  const lain = { name: BUILT_FOR as string, toward: BUILT_FOR as string, by: 0 };
  const topFor = (pose: string): Float32Array | null => {
    const known = tops.get(pose);
    if (known !== undefined) return known;
    const made = ((): Float32Array | null => {
      const from = pillow as { mesh: THREE.Mesh; inBed: THREE.Matrix4 } | null;
      if (!from) return null;
      const { geometry } = from.mesh;
      const places = geometry.attributes.position;
      const moved = pose === BUILT_FOR ? null : geometry.morphAttributes.position?.[from.mesh.morphTargetDictionary?.[pose] ?? -1];
      if (!places || (pose !== BUILT_FOR && !moved)) return null;
      if (!grid.across) {
        geometry.computeBoundingBox();
        const box = geometry.boundingBox!.clone().applyMatrix4(from.inBed);
        // A pillow under a head that lies another way is not much wider than this one: a margin all round.
        [grid.fromX, grid.fromZ] = [box.min.x - PILLOW.margin, box.min.z - PILLOW.margin];
        grid.across = Math.ceil((box.max.x - box.min.x + 2 * PILLOW.margin) / PILLOW.cell) + 1;
        grid.down = Math.ceil((box.max.z - box.min.z + 2 * PILLOW.margin) / PILLOW.cell) + 1;
      }
      const heights = new Float32Array(grid.across * grid.down).fill(-Infinity);
      const [point, by] = [new THREE.Vector3(), new THREE.Vector3()];
      for (let which = 0; which < places.count; which += 1) {
        point.fromBufferAttribute(places, which);
        if (moved) {
          by.fromBufferAttribute(moved, which);
          if (geometry.morphTargetsRelative) point.add(by);
          else point.copy(by);
        }
        point.applyMatrix4(from.inBed);
        const [column, row] = [Math.round((point.x - grid.fromX) / PILLOW.cell), Math.round((point.z - grid.fromZ) / PILLOW.cell)];
        if (column < 0 || row < 0 || column >= grid.across || row >= grid.down) continue;
        const cell = row * grid.across + column;
        heights[cell] = Math.max(heights[cell]!, point.y);
      }
      // A cell that no point of the pillow fell in, with the pillow on both sides of it, is as high as they are.
      const filled = heights.slice();
      for (let row = 1; row + 1 < grid.down; row += 1)
        for (let column = 1; column + 1 < grid.across; column += 1) {
          const cell = row * grid.across + column;
          if (heights[cell]! > -Infinity) continue;
          const beside = [heights[cell - 1]!, heights[cell + 1]!, heights[cell - grid.across]!, heights[cell + grid.across]!].filter(
            (height) => height > -Infinity
          );
          if (beside.length >= 2) filled[cell] = beside.reduce((sum, height) => sum + height, 0) / beside.length;
        }
      return filled;
    })();
    tops.set(pose, made);
    return made;
  };
  /** How high the bed's top is at a place for one way of lying: the pillow, or the mattress where there is no pillow. */
  const topIn = (pose: string, x: number, z: number): number => {
    const heights = topFor(pose);
    if (!heights) return mattress.max.y;
    const [column, row] = [(x - grid.fromX) / PILLOW.cell, (z - grid.fromZ) / PILLOW.cell];
    const [left, up] = [Math.floor(column), Math.floor(row)];
    if (left < 0 || up < 0 || left + 1 >= grid.across || up + 1 >= grid.down) return mattress.max.y;
    const at = (c: number, r: number): number => Math.max(mattress.max.y, heights[r * grid.across + c]!);
    const [right, down] = [column - left, row - up];
    return (
      (at(left, up) * (1 - right) + at(left + 1, up) * right) * (1 - down) +
      (at(left, up + 1) * (1 - right) + at(left + 1, up + 1) * right) * down
    );
  };
  return {
    scene: file.scene,
    poses,
    mattress,
    setPose(name, toward = name, by = 0) {
      if (!poses.includes(name) || !poses.includes(toward)) return false;
      [lain.name, lain.toward, lain.by] = [name, toward, by];
      tiles.value.set(tileOf(name), tileOf(toward));
      between.value = by;
      // Every way but the one it is built for is one shape: taken in full, or in part on the way from one to another.
      for (const mesh of shaped)
        for (const [pose, place] of Object.entries(mesh.morphTargetDictionary!))
          mesh.morphTargetInfluences![place] = (pose === name ? 1 - by : 0) + (pose === toward ? by : 0);
      return true;
    },
    setBreath(full, [x, z], belly = full, [bellyX, bellyZ] = [x, z]) {
      lift.value = LIFT * OF_CHEST * full;
      chest.value.set(x, z);
      liftBelly.value = LIFT * OF_BELLY * belly;
      abdomen.value.set(bellyX, bellyZ);
    },
    top(x, z) {
      const first = topIn(lain.name, x, z);
      return lain.by > 0 && lain.toward !== lain.name ? first + (topIn(lain.toward, x, z) - first) * lain.by : first;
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
