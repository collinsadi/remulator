// How many pixels the stage draws, by how its frames are coming. A laptop with no fan slows as
// it warms: a picture it drew in time an hour ago it draws late now. Frames that come late are
// seen, and a picture a little less fine is not, so the stage draws fewer pixels when its frames
// come late and goes back to all of them when they have come on time for a while.
//
// Frames can come late for reasons that are none of the stage's: the page over it is busy, or
// something else on the machine is. Fewer pixels do not help then, and a softer picture is all
// they would buy. So a step down is a trial: if the frames that follow it come no sooner, the
// pixels are given back and no fewer are tried for a good while.
//
// This is the rule alone, with nothing of the renderer in it: what the stage knows of its frames
// goes in, and the share of its pixels to draw comes out.

/** The rule's numbers. Times are in milliseconds; a frame every sixtieth of a second comes 16.7 apart. */
export const PACE = {
  /** Frames that come further apart than this on the average are late: one in six of them has missed its turn. */
  late: 19.5,
  /** Frames that come no further apart than this are on time. */
  onTime: 17.3,
  /** How many frames in a row are judged together. */
  judged: 30,
  /** How many frames in a row have to come on time before more pixels are tried again, after fewer were needed. */
  calm: 600,
  /** The share of its pixels the stage goes down to at a step, and the share it goes back up by. */
  down: 0.85,
  up: 1.1,
  /** How many frames after a change are not counted: making the picture another size takes a moment itself. */
  settles: 6,
  /** Fewer pixels have helped if frames then come this much sooner, as a share of how they came before, or sooner still. */
  helped: 0.96,
  /** How many frames no fewer pixels are tried for, once fewer have been tried and did not help. */
  rests: 3600
};

/** What the stage keeps about its frames from one to the next. */
export interface Pace {
  /** The share of the room's most pixels, each way, that is drawn: 1 for all of them. */
  share: number;
  /** How far apart the frames judged so far have come, added up, and how many of them there are. */
  sum: number;
  counted: number;
  /** How many frames in a row have come on time since fewer pixels were last needed. */
  calm: number;
  /** How many frames are still to be passed over. */
  skip: number;
  /** A step down that is on trial: the share it was made from, and how far apart frames were coming then. */
  tried: { from: number; mean: number } | null;
  /** How many frames more no fewer pixels are to be tried for. */
  rests: number;
}

/** A stage that has drawn nothing yet: all its pixels, and nothing known of its frames. */
export const AT_FIRST: Pace = { share: 1, sum: 0, counted: 0, calm: 0, skip: 0, tried: null, rests: 0 };

/**
 * What the stage keeps after one more frame. `apart` is how long after the frame before this one
 * came, or nothing for a frame that did not follow another (the stage draws only when something
 * moves). `least` is the smallest share of its pixels the room may be drawn with.
 */
export function paced(pace: Pace, apart: number | null, least: number): Pace {
  // A frame after a rest says nothing of how frames are coming: the count begins again.
  if (apart === null) return { ...pace, sum: 0, counted: 0, skip: 0 };
  if (pace.skip > 0) return { ...pace, skip: pace.skip - 1 };
  const [sum, counted] = [pace.sum + apart, pace.counted + 1];
  if (counted < PACE.judged) return { ...pace, sum, counted };
  const mean = sum / counted;
  const floor = Math.min(1, Math.max(0, least));
  const rests = Math.max(0, pace.rests - counted);
  // A step down on trial: if the frames since it have come no sooner, it was not the pixels. They
  // are given back, and no fewer are tried for a good while.
  if (pace.tried && mean > pace.tried.mean * PACE.helped) {
    return { share: pace.tried.from, sum: 0, counted: 0, calm: 0, skip: PACE.settles, tried: null, rests: PACE.rests };
  }
  // Late: fewer pixels, at once, and no more tried until frames have come on time for a good while.
  if (mean > PACE.late && pace.share > floor && rests === 0) {
    const share = Math.max(floor, pace.share * PACE.down);
    return { share, sum: 0, counted: 0, calm: 0, skip: PACE.settles, tried: { from: pace.share, mean }, rests: 0 };
  }
  const calm = mean <= PACE.onTime ? pace.calm + counted : 0;
  // On time for long enough, with pixels still held back: some of them are tried again.
  if (calm >= PACE.calm && pace.share < 1) {
    return { share: Math.min(1, pace.share * PACE.up), sum: 0, counted: 0, calm: 0, skip: PACE.settles, tried: null, rests };
  }
  return { share: pace.share, sum: 0, counted: 0, calm, skip: 0, tried: null, rests };
}
