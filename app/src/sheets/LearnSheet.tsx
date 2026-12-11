// The Learn sheet: short lessons, each taken over a night. A lesson does not describe a thing: it
// goes to it, in the night on show or in a night of its own, and says what to look at.
import { Check } from 'lucide-react';
import { Icon } from '@/components/Icon';
import { LESSONS, PARTS, type Lesson, type PartId } from '@/learn/lessons';
import { learned } from '@/lib/visited';
import { Sheet } from '@/ui/Sheet';

interface LearnSheetProps {
  open: boolean;
  onClose(): void;
  /** Begins a lesson. */
  onTake(lesson: Lesson): void;
  /** The lesson that is being taken, if one is. */
  taking: string | null;
}

export function LearnSheet({ open, onClose, onTake, taking }: LearnSheetProps) {
  // Read as the sheet is drawn: a lesson may have been finished since it was last open.
  const done = open ? learned() : [];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Learn"
      about="Short lessons. Each goes to the thing in a night, the one on show or one of its own, and says what to look at."
    >
      {(Object.keys(PARTS) as PartId[]).map((part) => (
        <section key={part} className="mt-3 first:mt-0" data-part={part}>
          <h3 className="mb-1.5 text-label font-medium text-fg-2">{PARTS[part]}</h3>
          <ul className="grid gap-1.5">
            {LESSONS.filter((lesson) => lesson.part === part).map((lesson) => (
              <li key={lesson.id}>
                <button
                  type="button"
                  data-lesson={lesson.id}
                  aria-current={taking === lesson.id ? 'true' : undefined}
                  onClick={() => onTake(lesson)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-tile border border-line bg-tile px-3.5 py-2.5 text-left hover:bg-tile-raised aria-[current]:border-line-strong"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-medium text-fg">{lesson.title}</span>
                    <span className="mt-0.5 block text-label text-fg-2">{lesson.can[0]}</span>
                  </span>
                  {done.includes(lesson.id) && (
                    <span className="flex shrink-0 items-center gap-1 text-label text-fg-2" data-lesson-done="">
                      <Icon as={Check} size={14} />
                      Taken
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}
