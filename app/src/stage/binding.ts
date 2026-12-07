// The body is the signal: what the engine says the sleeper's body is doing at a moment is what
// the sleeper on the stage does at that moment, and nothing else. This is the one place where the
// engine's record of a body is turned into what a sleeper is told.
import type { BodyState } from '@remulator/engine';

/** How far up or down the eyes look when a lid follows them all the way, in degrees: the look the lids' faces were built for. */
export const LOOK = 30;

/** What a sleeper on the stage is told for one moment of the night. */
export interface Shown {
  /** How far each face is made, from 0 to 1, by the names the head's file gives them. */
  faces: Record<string, number>;
  /** Where the eyes look, in degrees: to the sleeper's left, and up. */
  gaze: [left: number, up: number];
  /** How the head is turned on the neck, in degrees: to the sleeper's left, and up. */
  turn: [left: number, up: number];
}

const within = (value: number): number => Math.min(1, Math.max(0, value));

/** What the sleeper is to do, for what the engine says the body is doing. */
export function shownFor(body: BodyState): Shown {
  // The engine has an eye's gaze to the sleeper's right. The two eyes are told as one: they move together.
  const right = (body.gaze.left[0] + body.gaze.right[0]) / 2;
  const up = (body.gaze.left[1] + body.gaze.right[1]) / 2;
  const open = within(body.eyesOpen);
  return {
    faces: {
      eyes_closed: 1 - open,
      // An open lid follows the eye up and down. A closed one has nothing to follow.
      lids_up: within(up / LOOK) * open,
      lids_down: within(-up / LOOK) * open,
      mouth_open: within(body.mouthOpen),
      brow_tension: within(body.browTension),
      jaw_clench: within(body.jawClench),
      twitch: within(body.facialTwitch)
    },
    gaze: [-right, up],
    // The engine has the head's turn to the sleeper's left and its nod downward.
    turn: [body.head[0], -body.head[1]]
  };
}

/** True when two moments ask the same of the sleeper: nothing need be drawn again. */
export function sameShown(one: Shown, other: Shown): boolean {
  return (
    one.gaze[0] === other.gaze[0] &&
    one.gaze[1] === other.gaze[1] &&
    one.turn[0] === other.turn[0] &&
    one.turn[1] === other.turn[1] &&
    Object.keys(one.faces).every((face) => one.faces[face] === other.faces[face])
  );
}
