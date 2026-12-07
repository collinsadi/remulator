// The lid over the cornea, in the vertex stage. See `cornea.ts` for the rule and why.
//
// A material's own position step runs after the faces and the joints have moved a vertex, so the
// point it is given is where the lid has been put, in the mesh's own space, and the eyes are
// given as they are now: where each joint is, which way it points, and which way it would point
// if it looked straight ahead.
import * as THREE from 'three/webgpu';
import { Fn, dot, exp, float, length, log, max, mix, normalLocal, normalize, positionLocal, smoothstep, sqrt, uniform } from 'three/tsl';
import { BROW, LID, SOFT } from './cornea';
import type { EyeShape } from './cornea';

/** One eye as the vertex stage is told of it. Change the three vectors, and the next frame follows. */
export interface LidEye {
  shape: EyeShape;
  /** Where the eye's joint is now, in the mesh's own space. */
  centre: THREE.Vector3;
  /** Which way the eye points now. Of length one. */
  ahead: THREE.Vector3;
  /** Which way it would point if it looked straight ahead, the head being turned as it is. Of length one. */
  straight: THREE.Vector3;
}

// A smooth "no less than nothing", as in `cornea.ts`.
const soft = (x: THREE.Node<'float'>): THREE.Node<'float'> => log(exp(x.div(SOFT)).add(1)).mul(SOFT);

/**
 * A position step that moves the swell of each cornea, under the lids, to where its eye points.
 *
 * Give it to `positionNode` of the material that draws the skin. It moves only skin that lies on
 * an eye, and there it also turns the surface's direction with the swell, so that light falls on
 * it as it would on a lid.
 */
export function lidsOverCorneas(eyes: readonly LidEye[]): THREE.Node<'vec3'> {
  const told = eyes.map((eye) => ({
    shape: eye.shape,
    centre: uniform(eye.centre),
    ahead: uniform(eye.ahead),
    straight: uniform(eye.straight)
  }));
  return Fn(() => {
    const point = positionLocal.toVar();
    const facing = normalLocal.toVar();
    for (const eye of told) {
      const { radius, corneaAhead, corneaRadius } = eye.shape;
      const away = positionLocal.sub(eye.centre);
      const far = length(away);
      const direction = away.div(far);
      // How far the cornea stands out of the eye's ball along this direction, the eye pointing a given way.
      const proud = (way: typeof eye.ahead): THREE.Node<'float'> => {
        const along = dot(direction, way);
        const inside = float(corneaRadius * corneaRadius).sub(float(corneaAhead * corneaAhead).mul(float(1).sub(along.mul(along))));
        return along
          .mul(corneaAhead)
          .add(sqrt(max(inside, 0)))
          .sub(radius);
      };
      const now = soft(proud(eye.ahead));
      const built = soft(proud(eye.straight));
      const lid = float(1).sub(smoothstep(LID, BROW, far.sub(radius)));
      const moved = lid.mul(now.sub(built));
      point.addAssign(direction.mul(moved));
      // Where the swell has come, the lid takes the cornea's own direction. Where it has gone, the
      // eye's. Where nothing has changed the surface faces as it was built to.
      const come = max(moved, 0);
      const gone = max(moved.negate(), 0);
      const fromCornea = normalize(positionLocal.sub(eye.centre.add(eye.ahead.mul(corneaAhead))));
      facing.assign(normalize(mix(mix(facing, direction, gone.div(gone.add(SOFT))), fromCornea, come.div(come.add(SOFT)))));
    }
    normalLocal.assign(facing);
    return point;
  })();
}
