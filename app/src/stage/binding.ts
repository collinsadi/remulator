// The body is the signal: what the engine says the sleeper's body is doing at a moment is what
// the sleeper on the stage does at that moment, and nothing else. This is the one place where the
// engine's record of a body is turned into what a sleeper is told.
import type { BodyPosition, BodyState } from '@remulator/engine';

/** How far up or down the eyes look when a lid follows them all the way, in degrees: the look the lids' faces were built for. */
export const LOOK = 30;

/**
 * How far the lids' look-up face is made by an eye that is open and looks straight ahead. A
 * head's lids at rest lie low, half over the iris, as a drowsy face's do. An eye that is open has
 * its upper lid just over the top of the iris: this much of that face puts it there.
 */
export const OPEN_LIDS = 0.4;

/**
 * How far under its rest a chest can be drawn, as a share of how far it fills: against a closed
 * throat the belly goes out and the chest is pulled in.
 */
export const DRAWN_IN = -0.4;

/** What a sleeper on the stage is told for one moment of the night. */
export interface Shown {
  /** How the sleeper lies, or that they sit: the pose they are put in, and with it the room they are in. */
  pose: BodyPosition;
  /**
   * How full the chest is, from 0 (let out) to 1 (the deepest breath drawn in), and a little
   * under nothing where it is pulled in against a closed throat. It swells the chest of whoever
   * is seen, and lifts the duvet over one who lies under it.
   */
  breath: number;
  /** How full the abdomen is, likewise. In a quiet breath it goes with the chest. In a struggle for one, against it. */
  belly: number;
  /** How far each face is made, from 0 to 1, by the names the head's file gives them. */
  faces: Record<string, number>;
  /** How far the face is flushed, from 0 to 1. */
  flush: number;
  /** How far a limb is moved, from 0 to 1: a leg drawn up under the duvet. */
  limb: number;
  /** True while a mask that gives air under pressure is worn. */
  mask: boolean;
  /** How brightly the band's own light shines on the closed eyes, from 0 (out) to 1: from a band that has one, in the cue colour. */
  light: number;
  /** Where the eyes look, in degrees: to the sleeper's left, and up. */
  gaze: [left: number, up: number];
  /** How the head is turned on the neck, in degrees: to the sleeper's left, up, and tilted toward the left shoulder. */
  turn: [left: number, up: number, tilt: number];
}

const within = (value: number): number => Math.min(1, Math.max(0, value));

/** What a sleeper is told when the engine has nothing to say: one who sits awake and still, and looks straight ahead. */
export const AWAKE: Shown = {
  pose: 'upright',
  breath: 0,
  belly: 0,
  faces: { lids_up: OPEN_LIDS },
  flush: 0,
  limb: 0,
  mask: false,
  light: 0,
  gaze: [0, 0],
  turn: [0, 0, 0]
};

/** What the sleeper is to do, for what the engine says the body is doing. */
export function shownFor(body: BodyState): Shown {
  // The engine has an eye's gaze to the sleeper's right. The two eyes are told as one: they move together.
  const right = (body.gaze.left[0] + body.gaze.right[0]) / 2;
  const up = (body.gaze.left[1] + body.gaze.right[1]) / 2;
  const open = within(body.eyesOpen);
  return {
    pose: body.position,
    // Whoever is seen breathes: one who sits, under their top, and one who lies, under the duvet, which is lifted.
    // Each is as full as the engine says it is: the engine has the shape of a breath, and the belts read the same.
    breath: Math.min(1, Math.max(DRAWN_IN, body.chest.full)),
    belly: within(body.abdomen.full),
    faces: {
      eyes_closed: 1 - open,
      // An open lid is lifted clear of the iris, and follows the eye up and down from there. A closed one has nothing to follow.
      lids_up: (up >= 0 ? OPEN_LIDS + (1 - OPEN_LIDS) * within(up / LOOK) : OPEN_LIDS * (1 - within(-up / LOOK))) * open,
      lids_down: within(-up / LOOK) * open,
      mouth_open: within(body.mouthOpen),
      brow_tension: within(body.browTension),
      jaw_clench: within(body.jawClench),
      twitch: within(body.facialTwitch)
    },
    flush: within(body.skinFlush),
    limb: within(body.limbMovement),
    mask: body.mask,
    light: within(body.cueLight),
    gaze: [-right, up],
    // The engine has the head's turn to the sleeper's left, its nod downward, and its tilt toward the left shoulder.
    turn: [body.head[0], -body.head[1], body.head[2]]
  };
}

/** True when two moments ask the same of the sleeper: nothing need be drawn again. */
export function sameShown(one: Shown, other: Shown): boolean {
  return (
    one.pose === other.pose &&
    one.breath === other.breath &&
    one.belly === other.belly &&
    one.flush === other.flush &&
    one.limb === other.limb &&
    one.mask === other.mask &&
    one.light === other.light &&
    one.gaze[0] === other.gaze[0] &&
    one.gaze[1] === other.gaze[1] &&
    one.turn[0] === other.turn[0] &&
    one.turn[1] === other.turn[1] &&
    one.turn[2] === other.turn[2] &&
    Object.keys(one.faces).every((face) => one.faces[face] === other.faces[face])
  );
}
