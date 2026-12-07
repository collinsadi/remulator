// Cloth, as a browser can afford it: cotton that has been washed. It has no highlight to speak
// of, a soft sheen where light grazes its fuzz, and a grain: its threads, half a millimetre
// apart, and the slubs and small unevennesses of a weave a few millimetres across. The grain is
// worked out where it is drawn, from where a point of the cloth was when the cloth was made, so
// that it goes with the cloth when the cloth moves, and it is left out once it is finer than the
// picture can show.
import * as THREE from 'three/webgpu';
import { float, fwidth, mx_noise_float, positionGeometry } from 'three/tsl';
import { relieved } from './skin';

/** How far apart a cloth's threads are and how far across its unevennesses, in metres, and how high each stands. */
export const GRAIN = { thread: 0.0005, slub: 0.004, high: 0.00003, uneven: 0.00009 };

/** The way a cloth's surface faces with its grain laid on it. */
export function grain(): THREE.Node<'vec3'> {
  const shown = (place: THREE.Node<'vec3'>): THREE.Node<'float'> => float(1).sub(fwidth(place).length().mul(0.9)).clamp(0, 1);
  const threads = positionGeometry.div(GRAIN.thread);
  const slubs = positionGeometry.div(GRAIN.slub);
  return relieved(
    mx_noise_float(threads)
      .mul(GRAIN.high)
      .mul(shown(threads))
      .add(mx_noise_float(slubs).mul(GRAIN.uneven).mul(shown(slubs)))
  );
}

/** The material of a cloth, from the plain one a file gives it: its colour and how dull it is are kept. */
export function clothOf(plain: THREE.Material): THREE.MeshPhysicalNodeMaterial {
  const from = plain as THREE.MeshStandardMaterial;
  const material = new THREE.MeshPhysicalNodeMaterial({ color: from.color, roughness: from.roughness, metalness: 0 });
  material.name = from.name;
  material.side = from.side;
  // The fuzz of cotton catches light that grazes it. It is of the cloth's own dye, twice as bright and no brighter:
  // a dark cloth stays dark.
  material.sheen = 0.25;
  material.sheenRoughness = 0.7;
  material.sheenColor = new THREE.Color(Math.min(1, 2 * from.color.r), Math.min(1, 2 * from.color.g), Math.min(1, 2 * from.color.b));
  material.normalNode = grain();
  return material;
}
