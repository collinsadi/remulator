// The edge of a shadow. A lamp that is not a point throws a shadow whose edge is a ramp from
// dark to light, as wide as the lamp is. The renderer's own soft edge asks the shadow's picture
// five times for each pixel, at places it turns by a number of the pixel's own: over an edge as
// wide as a soft lamp's that is grain, and on a cheek it is seen. This one asks sixteen times, at
// the same places for every pixel, and each answer is already the mean of four: a ramp, and no grain.
import type * as THREE from 'three/webgpu';
import { Fn, float, positionWorld, reference, renderGroup, texture, vec2 } from 'three/tsl';

/** How many times the shadow's picture is asked for each pixel. */
const TAPS = 16;
/** Places spread evenly over a round patch, the first near its middle and the last at its edge: each is so far round from the one before. */
const GOLDEN = 2.399963229728653;
const PATCH = Array.from({ length: TAPS }, (_, tap) => {
  const out = Math.sqrt((tap + 0.5) / TAPS);
  return [Math.cos(tap * GOLDEN) * out, Math.sin(tap * GOLDEN) * out] as const;
});

/* eslint-disable @typescript-eslint/no-explicit-any -- the renderer's filter is called with nodes it does not give types for */
const softer = (widens?: { about: readonly [x: number, z: number]; clear: number; by: number }) =>
  Fn(({ depthTexture, shadowCoord, shadow, depthLayer }: any) => {
    const lit = (at: any): any => {
      const depth = texture(depthTexture, at);
      return (depthTexture.isArrayTexture ? depth.depth(depthLayer) : depth).compare(shadowCoord.z);
    };
    // The patch is `radius` cells of the shadow's picture across, whatever size the picture is.
    const mapSize = reference('mapSize', 'vec2', shadow).setGroup(renderGroup);
    const radius = reference('radius', 'float', shadow).setGroup(renderGroup);
    // And wider, where it is to widen, the further across the floor the shadow has fallen.
    const far = widens
      ? positionWorld.xz
          .sub(vec2(...widens.about))
          .length()
          .sub(widens.clear)
          .max(0)
          .mul(widens.by)
          .add(1)
      : float(1);
    const reach = vec2(radius).mul(far).div(mapSize);
    let sum: any = float(0);
    for (const [across, along] of PATCH) sum = sum.add(lit(shadowCoord.xy.add(vec2(across, along).mul(reach))));
    return sum.div(TAPS);
  });
const soft = softer();
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Gives a lamp a shadow with a soft edge and no grain in it: `radius` is how many cells of the
 * shadow's picture the edge is wide, each way. With `widens`, the edge is wider the further what
 * the shadow falls on is from what throws it: so many times wider for each metre beyond `clear`
 * metres from the upright through `about`, across the floor. A lamp that is not a point throws a
 * shadow that is tight under the feet and loose a body's length away.
 */
export function softEdged(
  light: THREE.Light & { shadow: THREE.LightShadow },
  radius: number,
  widens?: { about: readonly [x: number, z: number]; clear: number; by: number }
): void {
  light.shadow.radius = radius;
  (light.shadow as THREE.LightShadow & { filterNode: unknown }).filterNode = widens ? softer(widens) : soft;
}
