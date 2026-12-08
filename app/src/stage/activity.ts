// When the glass over the scene looks at it. Glass keeps a picture of what is behind it and
// bends that; it takes a new one only when it is told the scene has changed, so a still scene
// costs nothing.
//
// A scene that moves quickly (the camera goes somewhere, the light changes, the sleeper turns
// over) is looked at eight times a second: the glass keeps a picture for an eighth of a second
// at the least, so a look any sooner would be thrown away. One that only breathes is looked at
// once a second: through frosted glass a chest that rises a hair's breadth a frame is not seen
// to move from one frame to the next, and every look is a picture of the scene for each piece
// of glass over it. A night that plays is such a scene for hours on end.
//
// A look is an asking, and nothing about the glass is changed for it. The glass has a setting
// that makes it look on every frame, and to change that setting is to take the glass down and
// put it up again: for a frame or two it is not there. Changed once a second, that was seen:
// every piece of glass over the scene blinked while a night played.

/** How long the glass goes between two looks: at a scene that moves quickly, and at one that only breathes. Milliseconds. */
export const LOOKS = { quick: 125, gentle: 1000 };
/**
 * How long a scene has drawn nothing before it is taken to have come to rest, in milliseconds.
 * It is then asked for one frame more, which is looked at: within a quarter of a second of the
 * last of a movement the glass has the scene as it was left.
 */
export const RESTS = 120;

const lookers = new Set<() => void>();
let looked = -Infinity;
let looking = false;
let due = false;
let owed: ReturnType<typeof setTimeout> | undefined;
// How many frames have been passed over since the scene was last asked whether it had come to rest.
let passed = 0;
let redraw: (() => void) | null = null;

/** Asked a while after a frame was passed over: a scene that has drawn since has not come to rest, and is asked again later. */
function rested(): void {
  owed = undefined;
  if (passed > 0) {
    passed = 0;
    owed = setTimeout(rested, RESTS);
    return;
  }
  due = true;
  redraw?.();
}

/**
 * Called by the stage after each frame, before anyone else is told of it. `quick` says that what
 * moved in the frame is seen to move from one frame to the next; a frame in which the sleeper
 * only breathed is not. It gives back whether the glass looks at this frame: whoever keeps a
 * picture of the scene for the glass keeps this one.
 *
 * A frame that is passed over is owed a look. If the scene then comes to rest, it is asked for
 * one frame more: the glass is not left with a picture of a scene that has since come to rest
 * somewhere else.
 */
export function sceneDrew(quick = true, now = performance.now()): boolean {
  const since = now - looked;
  if (due || since >= (quick ? LOOKS.quick : LOOKS.gentle)) {
    looked = now;
    due = false;
    looking = true;
    clearTimeout(owed);
    owed = undefined;
    // Those who look are told once the frame's picture has been kept: after everyone who was told of the frame.
    queueMicrotask(() => {
      looking = false;
      for (const looker of lookers) looker();
    });
    return true;
  }
  if (owed === undefined) {
    passed = 0;
    owed = setTimeout(rested, RESTS);
  } else passed += 1;
  return false;
}

/** True while the frame the stage has just told of is one the glass looks at. */
export const sceneLooked = (): boolean => looking;

/** Hears each time the glass is to look at the scene again. Gives back how to stop hearing. */
export function onLook(looker: () => void): () => void {
  lookers.add(looker);
  return () => lookers.delete(looker);
}

/** Says how the scene is asked for one more frame, for a look that is owed; or that it cannot be asked. */
export function drawsAgainBy(ask: (() => void) | null): void {
  redraw = ask;
  if (!ask) {
    clearTimeout(owed);
    owed = undefined;
    due = false;
  }
}
