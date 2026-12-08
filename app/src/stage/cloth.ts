// Cloth, as a browser can afford it: cotton that has been washed. It has no highlight to speak
// of, a soft sheen where light grazes its fuzz, and a grain: its threads, half a millimetre
// apart, and the slubs and small unevennesses of a weave a few millimetres across. The grain is
// worked out where it is drawn, from where a point of the cloth was when the cloth was made, so
// that it goes with the cloth when the cloth moves, and it is left out once it is finer than the
// picture can show.
import * as THREE from 'three/webgpu';
import { faceDirection, float, fwidth, materialColor, mx_noise_float, positionGeometry } from 'three/tsl';
import { relieved } from './skin';

/** How far apart a cloth's threads are and how far across its unevennesses, in metres, and how high each stands. */
export const GRAIN = { thread: 0.0005, slub: 0.004, high: 0.00003, uneven: 0.00009 };

/** How far a cloth's grain stands off its surface at each point, in metres. */
function grainHigh(): THREE.Node<'float'> {
  const shown = (place: THREE.Node<'vec3'>): THREE.Node<'float'> => float(1).sub(fwidth(place).length().mul(0.9)).clamp(0, 1);
  const threads = positionGeometry.div(GRAIN.thread);
  const slubs = positionGeometry.div(GRAIN.slub);
  return mx_noise_float(threads)
    .mul(GRAIN.high)
    .mul(shown(threads))
    .add(mx_noise_float(slubs).mul(GRAIN.uneven).mul(shown(slubs)));
}

/** The way a cloth's surface faces with its grain laid on it. */
export function grain(): THREE.Node<'vec3'> {
  return relieved(grainHigh());
}

/** What is seen of the inside of a thing that is worn is in its wearer's shade: so much of its colour is left. */
const INSIDE = 0.3;
/** How much of a sheen the fuzz of a worn garment gives: cloth that lies flat gives 0.25. */
const WORN_SHEEN = 0.14;

/**
 * The material of a cloth, from the plain one a file gives it: its colour and how dull it is are
 * kept. A garment is given its `creases`, how far each stands off the cloth, in metres: they are
 * laid on it with its grain, and what is seen of its inside, at a collar or a hem, is dark.
 * `relief` is false for a tier that leaves the grain and the creases out: the cloth is then smooth.
 */
export function clothOf(plain: THREE.Material, creases: THREE.Node<'float'> | null = null, relief = true): THREE.MeshPhysicalNodeMaterial {
  const from = plain as THREE.MeshStandardMaterial;
  const material = new THREE.MeshPhysicalNodeMaterial({ color: from.color, roughness: from.roughness, metalness: 0 });
  material.name = from.name;
  material.side = from.side;
  // The fuzz of cotton catches light that grazes it. It is of the cloth's own dye, twice as bright and no brighter:
  // a dark cloth stays dark.
  material.sheen = 0.25;
  material.sheenRoughness = 0.7;
  material.sheenColor = new THREE.Color(Math.min(1, 2 * from.color.r), Math.min(1, 2 * from.color.g), Math.min(1, 2 * from.color.b));
  if (relief) material.normalNode = creases ? relieved(grainHigh().add(creases)) : grain();
  // A garment is pulled into small sharp folds where a joint closes on it, and fuzz on such a fold
  // shows as a pale streak: what is worn has less of it than what lies flat.
  if (creases) material.sheen = WORN_SHEEN;
  if (creases)
    material.colorNode = materialColor.mul(
      faceDirection
        .mul(0.5)
        .add(0.5)
        .mul(1 - INSIDE)
        .add(INSIDE)
    );
  return material;
}
