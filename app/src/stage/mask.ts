// A mask that gives air under gentle pressure, as it lies on a head: a soft cushion under the
// nose; a frame of hollow tubing from each end of it, over the cheek, between the eye and the ear
// and up the side of the head; a swivel at the top, where the two sides meet and the hose leaves;
// and a strap round the back of the head that keeps the frame from sliding forward. It is worked
// out here as plain numbers from a map of the head: what draws it is elsewhere.
//
// The mask is an original design. It is of no maker's, and is not meant to look like one.
import type { HeadMap, Vec3 } from './headmap';
import { KIT, between, earOn, noseOn, through, toward } from './kit';

/** The mask's measures, in metres but where said. */
export const MASK = {
  /** The cushion: half as long as this, to either side; its radius; and so many degrees below the tip of the nose, from the middle of the head. */
  cushion: { half: 0.019, radius: 0.0062, under: 7.5 },
  /** The frame's tubing: its radius, and the deepest hair it lies on. Deeper hair is pressed under it. */
  tube: 0.0048,
  most: 0.004,
  /**
   * The swivel at the top of the head: how far forward of the very top it sits, in degrees; its
   * radius; how high it stands; and how much further forward it is tried, a step at a time and
   * no further than so far, where something else sits at the top of the head.
   */
  swivel: { forward: 8, radius: 0.0105, high: 0.012, step: 6, most: 44 },
  /** The way the hose leaves the swivel, in the head's own frame: up, and a little toward the face, clear of a pillow. */
  leaves: [0, 0.94, 0.34] as Vec3,
  /**
   * The strap: its radius; how high up the side of the head it leaves the frame, and how high
   * round the back of the head it lies, both in degrees above the level of the head's middle.
   */
  strap: { radius: 0.0026, from: 20, back: 36 },
  /** How many places the frame is laid at between the end of its course up the side of the head and the swivel. */
  over: 4
};

/** A mask on a head: the lines its parts are drawn round, each as points. */
export interface WornMask {
  /** The cushion under the nose, from the sleeper's right to their left. */
  cushion: Vec3[];
  /** The frame: from each end of the cushion to the swivel. The sleeper's left side first. */
  frame: Vec3[][];
  /** The strap round the back of the head, from the frame on the left to the frame on the right. */
  strap: Vec3[];
  /** Where the two sides of the frame meet, and the way the hose leaves from there. */
  swivel: { at: Vec3; out: Vec3 };
}

export interface MaskOn {
  head: HeadMap;
  /** How deep the hair is, in metres, at a place on the skin's square of texture. */
  hair(uv: readonly [number, number]): number;
  /**
   * How far the mask is to be lifted at a place to lie over something else that is worn there, in
   * the skin's own measure: a band round the head, where the frame crosses it. Nothing, where
   * nothing is worn.
   */
  over?: ((at: Vec3) => number) | undefined;
  /** What else sits on the head that the swivel is to keep clear of: the box of a band's workings, as a ball about a place. */
  clear?: readonly { at: Vec3; radius: number }[];
}

const plus = (a: Vec3, b: Vec3, times = 1): Vec3 => [a[0] + b[0] * times, a[1] + b[1] * times, a[2] + b[2] * times];
const unit = ([x, y, z]: Vec3): Vec3 => {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
};

/**
 * A mask on a head. It is found from the head itself, in the head's own frame (the face toward
 * +Z, up +Y): the cushion lies under the tip of the nose, on the upper lip; the frame leaves each
 * end of it, crosses the cheek under the cheekbone, passes between the corner of the eye and the
 * top of the ear, and goes up the side of the head to the swivel, a little forward of the very
 * top. Where it crosses a band it lies over the band.
 */
export function maskOn({ head, hair, over, clear = [] }: MaskOn): WornMask {
  const nose = noseOn(head);
  const under = nose.up - MASK.cushion.under;
  const lip = head.outer(toward(0, under));
  // How far round the head a length across the upper lip is, in degrees.
  const round = (aside: number): number => (Math.atan2(aside, lip * Math.cos((under * Math.PI) / 180)) * 180) / Math.PI;
  /** A place on the head a part of that radius lies at: on the skin, on the hair where there is a little, and over whatever else is worn there. */
  const on = (way: Vec3, radius: number, deepest = 0): Vec3 => {
    const off = head.inner(way) + Math.min(hair(head.uvAt(way)), deepest) + radius + KIT.lift;
    return plus(head.centre, way, off + (over ? Math.max(0, over(plus(head.centre, way, off))) : 0));
  };

  const cushion: Vec3[] = [];
  for (let step = -6; step <= 6; step += 1) cushion.push(on(toward(round((step / 6) * MASK.cushion.half), under), MASK.cushion.radius));

  // The swivel sits a little forward of the very top of the head, and further forward where something else is there.
  let [top, swivel] = [toward(0, 90), head.centre];
  for (let forward = MASK.swivel.forward; forward <= MASK.swivel.most; forward += MASK.swivel.step) {
    top = toward(0, 90 - forward);
    swivel = on(top, MASK.swivel.high / 2, MASK.most);
    const at = swivel;
    if (clear.every((one) => Math.hypot(at[0] - one.at[0], at[1] - one.at[1], at[2] - one.at[2]) >= one.radius)) break;
  }
  const end = round(MASK.cushion.half);
  const courses = [1, -1].map((side) => {
    const ear = earOn(head, side);
    // Out from under the nose past the wing of the nostril, across the cheek under the cheekbone, up between the
    // corner of the eye and the top of the ear, over the temple, and up the side of the head.
    return through(
      [
        [end, under],
        [end + 9, under + 2],
        [(end + ear.front) / 2 + 2, (under + ear.high) / 2 - 8],
        [ear.front - 8, ear.high - 11],
        [ear.front - 6, ear.high + 6],
        [ear.front - 3, ear.high + 26],
        [ear.front + 4, ear.high + 50],
        [ear.front + 9, ear.high + 68]
      ],
      6
    ).map(([about, up]): [number, number] => [side * about, up]);
  });
  const frame = courses.map((course) => {
    // From the last of its course the frame goes over the top of the head to the swivel, the short way: it is laid on
    // the head at some places between, so that it does not cut across under the skin.
    const last = toward(...course[course.length - 1]!);
    const across = Array.from({ length: MASK.over }, (_, place) =>
      on(between(last, top, (place + 1) / (MASK.over + 1)), MASK.tube, MASK.most)
    );
    return [...course.map(([about, up]) => on(toward(about, up), MASK.tube, MASK.most)), ...across, swivel];
  });

  // The strap leaves each side of the frame above the ear and goes round the upper back of the head, well above
  // where a band lies.
  const sides = courses.map((course, which) => {
    const [about, up] = course.find((point) => point[1] >= MASK.strap.from) ?? course[course.length - 1]!;
    const side = which === 0 ? 1 : -1;
    return through(
      [
        [Math.abs(about), up],
        [Math.abs(about) + 26, (up + MASK.strap.back) / 2 + 3],
        [(Math.abs(about) + 180) / 2 + 12, MASK.strap.back],
        [180, MASK.strap.back]
      ],
      7
    ).map(([round, high]) => on(toward(side * round, high), MASK.strap.radius, MASK.most));
  });
  const strap = [...sides[0]!, ...sides[1]!.slice(0, -1).reverse()];

  return { cushion, frame, strap, swivel: { at: plus(swivel, top, MASK.swivel.high / 2), out: unit(MASK.leaves) } };
}
