// A visitor's hand on the camera. A drag over the scene turns the camera about what it looks
// at, and the scene goes with the finger; a wheel, or two fingers drawn apart, brings the camera
// nearer; a double press puts it back where its place has it. Whoever uses the keyboard puts the
// focus on the scene and does the same with the arrow keys, plus and minus, and Home.
//
// The hand only asks. How far the camera may go is the stage's to say.
import type { Orbit } from './framing';

/** Degrees the camera turns for each CSS pixel the pointer is dragged: round what it looks at, and up over it. */
export const DRAG = { round: 0.3, high: 0.2 };
/** What one press of a key does: degrees round, degrees up, and how many times nearer. */
export const STEP = { round: 12, high: 6, near: 1.15 };
/** How many times nearer the camera comes for each unit a wheel is turned, and for each unit of two fingers drawn apart on a trackpad. */
const WHEEL = 0.0015;
const SPREAD = 0.01;

/** What a drag of so many CSS pixels asks of the camera: the scene goes with the finger, so the camera goes the other way round, and up as the finger comes down. */
export function dragged(right: number, down: number): Partial<Orbit> {
  return { round: -right * DRAG.round, high: down * DRAG.high };
}

/** What a wheel turned so far asks of the camera: nearer as it is turned away. `spread` for two fingers drawn apart on a trackpad, which a browser tells as a wheel. */
export function wheeled(down: number, spread: boolean): Partial<Orbit> {
  return { near: Math.exp(-down * (spread ? SPREAD : WHEEL)) };
}

/**
 * What a key asks of the camera: the arrows move it round and over, plus and minus bring it nearer
 * and take it further, and Home puts it back (told as `null`). A key that is not the camera's
 * asks nothing, told as `undefined`.
 */
export function keyed(key: string): Partial<Orbit> | null | undefined {
  switch (key) {
    case 'ArrowLeft':
      return { round: -STEP.round };
    case 'ArrowRight':
      return { round: STEP.round };
    case 'ArrowUp':
      return { high: STEP.high };
    case 'ArrowDown':
      return { high: -STEP.high };
    case '+':
    case '=':
      return { near: STEP.near };
    case '-':
      return { near: 1 / STEP.near };
    case 'Home':
      return null;
    default:
      return undefined;
  }
}

/**
 * Lets a hand turn the camera through an element that lies over the scene. `turn` is told what
 * each movement asks. While a pointer is down on it the element carries `data-turning`. What is
 * given back takes the hand off again.
 */
export function handOn(element: HTMLElement, turn: (by: Partial<Orbit> | null) => void): () => void {
  // Where each pointer that is down was last seen.
  const down = new Map<number, { x: number; y: number }>();
  const apart = (): number => {
    const [one, other] = [...down.values()];
    return one && other ? Math.hypot(one.x - other.x, one.y - other.y) : 0;
  };

  const onDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    down.set(event.pointerId, { x: event.clientX, y: event.clientY });
    element.setPointerCapture(event.pointerId);
    element.dataset.turning = '';
  };
  const onMove = (event: PointerEvent): void => {
    const was = down.get(event.pointerId);
    if (!was) return;
    // A mouse whose button came up where the page could not see it is no longer dragging.
    if (event.pointerType === 'mouse' && event.buttons === 0) return onUp(event);
    const before = apart();
    down.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // One finger turns the camera; two, drawn apart or together, bring it nearer or take it further.
    if (down.size === 1) turn(dragged(event.clientX - was.x, event.clientY - was.y));
    else if (down.size === 2 && before > 0) turn({ near: apart() / before });
  };
  const onUp = (event: PointerEvent): void => {
    if (!down.delete(event.pointerId)) return;
    if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    if (down.size === 0) delete element.dataset.turning;
  };
  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    // A wheel that counts in lines says so: a line is about sixteen pixels.
    turn(wheeled(event.deltaY * (event.deltaMode === 1 ? 16 : 1), event.ctrlKey));
  };
  const onDouble = (): void => turn(null);
  const onKey = (event: KeyboardEvent): void => {
    // The keys are the camera's only while the scene itself has the focus.
    if (event.target !== element || event.metaKey || event.ctrlKey || event.altKey) return;
    const by = keyed(event.key);
    if (by === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    turn(by);
  };
  // A press on the scene takes the focus from nothing, and selects nothing: the arrow keys go on doing what they did.
  const onPress = (event: MouseEvent): void => event.preventDefault();

  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onUp);
  element.addEventListener('lostpointercapture', onUp);
  element.addEventListener('wheel', onWheel, { passive: false });
  element.addEventListener('dblclick', onDouble);
  element.addEventListener('keydown', onKey);
  element.addEventListener('mousedown', onPress);
  return () => {
    element.removeEventListener('pointerdown', onDown);
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerup', onUp);
    element.removeEventListener('pointercancel', onUp);
    element.removeEventListener('lostpointercapture', onUp);
    element.removeEventListener('wheel', onWheel);
    element.removeEventListener('dblclick', onDouble);
    element.removeEventListener('keydown', onKey);
    element.removeEventListener('mousedown', onPress);
    delete element.dataset.turning;
  };
}
