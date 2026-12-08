// Where the answer to a question stands: beside the thing asked about, clear of it, and inside
// the window.

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The room kept between the answer and the thing, and between the answer and the window's edge, in pixels. */
export const BESIDE = { gap: 10, edge: 12 };

/**
 * The top left corner of an answer of a size, for a thing at a place in a window. It goes above
 * a thing in the lower part of the window and below one in the upper part, so that it covers as
 * little as it can of what the thing belongs to; and it is moved along until it is inside the window.
 */
export function placeBeside(
  thing: Box,
  size: { width: number; height: number },
  win: { width: number; height: number }
): { left: number; top: number } {
  const { gap, edge } = BESIDE;
  const [above, below] = [thing.top - gap - size.height, thing.top + thing.height + gap];
  const [fitsAbove, fitsBelow] = [above >= edge, below + size.height <= win.height - edge];
  const lower = thing.top + thing.height / 2 > win.height * 0.4;
  const top = (lower && fitsAbove) || !fitsBelow ? above : below;
  const left = thing.left + thing.width / 2 - size.width / 2;
  const held = (value: number, most: number): number => Math.max(edge, Math.min(most, value));
  return { left: held(left, win.width - edge - size.width), top: held(top, win.height - edge - size.height) };
}
