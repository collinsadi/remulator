// A lesson has an address of its own, so that it can be linked to: the Studio's, with the
// lesson's name after it. Whoever opens it finds a night that has what the lesson shows, and the
// lesson at its first step.
import { lessonById, type Lesson } from './lessons';

const MARK = '#learn=';

/** The part of an address that names a lesson. */
export const lessonLink = (lesson: Lesson): string => `${MARK}${lesson.id}`;

/** The lesson an address names, if it names one. */
export function lessonLinked(fragment: string): Lesson | null {
  return fragment.startsWith(MARK) ? (lessonById(decodeURIComponent(fragment.slice(MARK.length))) ?? null) : null;
}
