// The names of a band's electrodes, over the scene: by each mark the place it listens at and, in
// a word, how it touches the head. The mark itself says the same by its shape; the word is for
// whoever does not know the shapes. They are shown only while there is room for them: from far
// off, where they would lie on one another, there is none.
import { onContact } from './asked';
import type { Stage } from './stage';
import type { Touching } from './worn';

/** How a contact is said. */
export const CONTACT_WORDS = { good: 'Good', fair: 'Fair', poor: 'Poor', off: 'Off' } as const;
/** Labels whose marks are nearer each other than this in the window, in CSS pixels, would lie on one another. */
const CROWDED = 76;
/** How far above its mark a label sits, in CSS pixels. */
const ABOVE = 14;
const LABEL =
  'absolute top-0 left-0 rounded-full bg-night/80 px-2 py-0.5 text-label font-medium whitespace-nowrap text-fg tabular-nums transition-opacity duration-200';

/** What a label says: the place, and how it touches the head where that is known. */
export function labelOf(place: string, touching: Touching | null): string {
  const state = touching?.[place];
  return state ? `${place} · ${CONTACT_WORDS[state]}` : place;
}

/** True where two of the marks that can be seen are too near each other in the window for their labels. */
export function crowded(marks: readonly { x: number; y: number; seen: boolean }[]): boolean {
  const seen = marks.filter((mark) => mark.seen);
  return seen.some((one, at) => seen.slice(at + 1).some((other) => Math.hypot(one.x - other.x, one.y - other.y) < CROWDED));
}

/**
 * Keeps a label by each electrode of the band the stage shows, in `into`, which lies over the
 * scene. They go where the marks go, with every frame. What is given back takes them away.
 */
export function labelBand(stage: Pick<Stage, 'marks' | 'onFrame'>, into: HTMLElement): () => void {
  const labels = new Map<string, HTMLElement>();
  let touching: Touching | null = null;
  const lay = (): void => {
    const marks = stage.marks();
    for (const [place, label] of labels) {
      if (marks.some((mark) => mark.place === place)) continue;
      label.remove();
      labels.delete(place);
    }
    const room = !crowded(marks);
    for (const mark of marks) {
      let label = labels.get(mark.place);
      if (!label) {
        label = document.createElement('span');
        label.className = LABEL;
        label.dataset.electrode = mark.place;
        label.style.opacity = '0';
        into.append(label);
        labels.set(mark.place, label);
      }
      const says = labelOf(mark.place, touching);
      if (label.textContent !== says) label.textContent = says;
      const shown = mark.seen && room;
      label.style.opacity = shown ? '1' : '0';
      if (shown) label.style.transform = `translate(${Math.round(mark.x)}px, ${Math.round(mark.y - ABOVE)}px) translate(-50%, -100%)`;
    }
  };
  const stopFrames = stage.onFrame(lay);
  const stopContact = onContact((next) => {
    touching = next;
    lay();
  });
  return () => {
    stopFrames();
    stopContact();
    for (const label of labels.values()) label.remove();
    labels.clear();
  };
}
