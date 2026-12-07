// The lid over the cornea: the sums.
//
// An eye is two balls: the eye itself about its joint, and the cornea, a smaller ball that stands
// a millimetre and a half out of its front. A lid is a layer of skin and muscle of even thickness
// lying on the eye, so where the cornea stands out under it the lid stands out by as much. Under a
// closed lid that shows as a low swell, and when the eye turns the swell goes with it. It is the
// detail that makes closed eyes look alive.
//
// A head is built with the swell where the cornea is when the eye looks straight ahead: the edges
// of its lids lie on the cornea there, and its closed lids rise over it. A face of the head is a
// straight path for each vertex and knows nothing of where the eye points. So the rule here moves
// the swell: for each vertex near an eye, out from the eye's middle by how far the cornea stands
// out under it now, less how far it stood out under it with the eye looking straight ahead. With
// the eye straight ahead that is nothing, whatever the face, and a head is drawn as it was built.
//
// These are the sums as plain numbers, for tests and for anything that needs them off the
// graphics card. `lids.ts` builds the same sums as a node for the vertex stage, and the asset
// build has them once more, to raise the swell on the closed lid it makes.

export type Vec3 = readonly [number, number, number];

/** An eye's shape, as its head's file gives it. Metres. */
export interface EyeShape {
  /** The radius of the eye about its joint. */
  radius: number;
  /** How far ahead of the joint the middle of the cornea's ball lies. */
  corneaAhead: number;
  /** The radius of the cornea's ball. */
  corneaRadius: number;
}

/** How gently a lid leaves the cornea's rim: the width of the bend in the rule. Metres. */
export const SOFT = 0.0004;
/** Skin this far outside the eye's ball, or nearer, is lid and goes with the cornea in full. Metres. */
export const LID = 0.006;
/** Skin this far outside it, or further, is brow and cheek and does not go at all. */
export const BROW = 0.01;

/** A smooth "no less than nothing": `x` where it is well above zero, nothing where it is well below. */
export function soft(x: number): number {
  const scaled = x / SOFT;
  // Far above the bend the answer is x itself, and the exponential would overflow.
  return scaled > 30 ? x : SOFT * Math.log1p(Math.exp(scaled));
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * How far the cornea stands out of the eye's ball along a direction from the eye's middle, when
 * the eye points along `ahead`. Both are of length one. Below nothing where the cornea is not
 * that way: how far inside the eye's ball the cornea's own ball then lies.
 */
export function proud(direction: Vec3, ahead: Vec3, shape: EyeShape): number {
  const along = dot(direction, ahead);
  const inside = shape.corneaRadius * shape.corneaRadius - shape.corneaAhead * shape.corneaAhead * (1 - along * along);
  return along * shape.corneaAhead + Math.sqrt(Math.max(inside, 0)) - shape.radius;
}

/** How much of the cornea's swell skin takes that lies `out` metres outside the eye's ball: all of it on a lid, none on the brow. */
export function share(out: number): number {
  const t = Math.min(1, Math.max(0, (out - LID) / (BROW - LID)));
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Where a vertex near an eye lies once the swell of the cornea has been moved to where the eye
 * points.
 *
 * `point` is where the face and the pose of the head have put the vertex. `centre` is the eye's
 * joint, `ahead` the way the eye points, and `straight` the way it points when it looks straight
 * ahead in the head as the head is now turned. All are in one space, and the last two of length one.
 */
export function overCornea(point: Vec3, centre: Vec3, ahead: Vec3, straight: Vec3, shape: EyeShape): Vec3 {
  const away: Vec3 = [point[0] - centre[0], point[1] - centre[1], point[2] - centre[2]];
  const far = Math.hypot(away[0], away[1], away[2]);
  if (far === 0) return point;
  const direction: Vec3 = [away[0] / far, away[1] / far, away[2] / far];
  const move = share(far - shape.radius) * (soft(proud(direction, ahead, shape)) - soft(proud(direction, straight, shape)));
  return [point[0] + direction[0] * move, point[1] + direction[1] * move, point[2] + direction[2] * move];
}
