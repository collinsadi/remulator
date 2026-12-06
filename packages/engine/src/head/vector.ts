// Three-component vectors, for the head model.
//
// Frame, everywhere in this folder: metres, origin at the centre of the head sphere, +X toward the
// subject's left ear, +Y up (toward the vertex), +Z forward (toward the nose). It is right-handed.

export type Vec3 = readonly [number, number, number];

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale(a: Vec3, factor: number): Vec3 {
  return [a[0] * factor, a[1] * factor, a[2] * factor];
}

export function length(a: Vec3): number {
  return Math.sqrt(dot(a, a));
}

/** The vector scaled to length one. A vector of no length, or one that is not finite, is refused. */
export function unit(a: Vec3): Vec3 {
  const size = length(a);
  if (!(size > 0) || size === Infinity) throw new RangeError('A direction needs a finite vector of some length.');
  return [a[0] / size, a[1] / size, a[2] / size];
}
