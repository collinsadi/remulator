// The measurement a machine is given its tier by: a fixed piece of drawing, timed. The piece is
// the kind of work the scene is made of (a rule worked out at every point of a picture) and none
// of the scene itself: it is the same piece on any day, whoever sits in the room.
import * as THREE from 'three/webgpu';
import { float, mx_noise_float, uv, vec3, vec4 } from 'three/tsl';
import { middle } from './tiers';

/** The piece: a picture so many pixels each way, with a rule of so many parts worked out at each. */
const PIECE = { size: 1024, parts: 24 };
/**
 * How many times over the piece is drawn in one go, and how many goes are timed. Asking a machine
 * what it has drawn takes it a while whatever it drew: so each go is timed twice, drawn once and
 * drawn several times over, and what the piece itself takes is the difference between the two.
 */
const OVER = 5;
const GOES = 5;

/** How long the machine takes to draw the fixed piece once, in milliseconds: the middle of several goes. */
export async function measured(renderer: THREE.WebGPURenderer): Promise<number> {
  const target = new THREE.RenderTarget(PIECE.size, PIECE.size, { depthBuffer: false });
  const material = new THREE.NodeMaterial();
  let sum: THREE.Node<'float'> = float(0);
  for (let part = 0; part < PIECE.parts; part += 1) sum = sum.add(mx_noise_float(vec3(uv().mul(6 + part), part * 1.7)));
  material.fragmentNode = vec4(vec3(sum.div(PIECE.parts).mul(0.5).add(0.5)), 1);
  const quad = new THREE.QuadMesh(material);
  const before = renderer.getRenderTarget();
  /** Draws the piece so many times over, and waits until the machine says it has. */
  const drawn = async (times: number): Promise<number> => {
    const began = performance.now();
    renderer.setRenderTarget(target);
    for (let time = 0; time < times; time += 1) quad.render(renderer);
    // One pixel of what was drawn is asked back: the answer comes when the drawing is done, and not before.
    await renderer.readRenderTargetPixelsAsync(target, 0, 0, 1, 1);
    return performance.now() - began;
  };
  const each: number[] = [];
  try {
    // The first go is not counted: the machine is still getting ready to draw the piece.
    await drawn(1);
    for (let go = 0; go < GOES; go += 1) {
      const once = await drawn(1);
      const over = await drawn(1 + OVER);
      each.push(Math.max(0, over - once) / OVER);
    }
  } finally {
    renderer.setRenderTarget(before);
    target.dispose();
    material.dispose();
  }
  return middle(each);
}
