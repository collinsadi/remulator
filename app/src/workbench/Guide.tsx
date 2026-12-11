// A lesson, as it is taken over a night: a caption at each of a few moments found in the night's
// own score, which can be stepped through, gone back in, or left at any point. After the last
// moment come one thing to try, the words to know, and two questions whose answers are read off
// the night. The guided first night is the first of the lessons.
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { answerTo, askedOf } from '@/learn/askable';
import type { Lesson, LessonStep, Question } from '@/learn/lessons';
import { Sheet } from '@/ui/Sheet';

interface GuideProps {
  lesson: Lesson;
  /** The lesson's steps, as they were found in the night on show. */
  steps: readonly LessonStep[];
  /** The step on show. */
  index: number;
  onGo(index: number): void;
  /** Leaves the lesson, where the night stands. `taken` says that it was taken to its end. */
  onEnd(taken: boolean): void;
  /** True once the last step has been left: what to try, the words and the questions are on show. */
  ending: boolean;
  onEnding(ending: boolean): void;
  /** The lesson's questions, answered from the night on show. */
  questions: readonly Question[];
  /** For a lesson that ends by scoring pages of the night: how many, and how to begin. */
  scoring?: { pages: number; onScore(): void } | undefined;
  /** Takes the lesson to a night that holds all it shows. There where the night on show lacks some of it. */
  onOwnNight?: (() => void) | undefined;
}

const BUTTON = 'h-11 rounded-full px-4 text-small font-medium';
const PANEL =
  'w-[min(520px,100%)] self-start rounded-[26px] border border-line bg-frost p-4 text-fg shadow-[0_18px_44px_rgb(0_0_0/0.45)] backdrop-blur-frost';

export function Guide({ lesson, steps, index, onGo, onEnd, ending, onEnding, questions, onOwnNight, scoring }: GuideProps) {
  const step = steps[index];
  // The first of the lessons is the guide of a first night, and is left as a guide is.
  const leave = lesson.id === 'a-night' ? 'Skip the guide' : 'Leave the lesson';
  // A night that has nothing of what the lesson shows says so: it is taken in a night that has it, or left.
  if (!step)
    return (
      <section aria-label={`Lesson: ${lesson.title}`} className={PANEL} data-sheet="" data-guide="none" data-lesson={lesson.id}>
        <p className="text-caption text-fg-2">{lesson.title}</p>
        <h2 className="mt-0.5 text-body font-medium text-fg">Not in this night</h2>
        <p className="mt-1 text-small text-fg-soft" data-lesson-lacks="">
          This night holds nothing of what the lesson shows.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {onOwnNight && (
            <button type="button" onClick={onOwnNight} className={`${BUTTON} bg-accent text-on-accent`}>
              Take it in a night that does
            </button>
          )}
          <button type="button" onClick={() => onEnd(false)} className={`${BUTTON} ml-auto text-fg-2 hover:text-fg`}>
            {leave}
          </button>
        </div>
      </section>
    );
  const last = index === steps.length - 1;
  return (
    <section
      aria-label={lesson.id === 'a-night' ? 'The guided night' : `Lesson: ${lesson.title}`}
      className={PANEL}
      data-sheet=""
      data-guide={step.id}
      data-lesson={lesson.id}
    >
      <p className="text-caption text-fg-2 tabular-nums">
        {lesson.title} · {index + 1} of {steps.length}
      </p>
      {/* Read out as the lesson moves on. */}
      <div aria-live="polite">
        <h2 className="mt-0.5 text-body font-medium text-fg">{step.title}</h2>
        <p className="mt-1 text-small text-fg-soft">{step.text}</p>
        {step.detail && <p className="mt-1 text-label text-fg-2 tabular-nums">{step.detail}</p>}
      </div>
      {/* What the caption speaks of says what it is, when it is asked. */}
      {step.asks && (
        <button
          type="button"
          data-ask={step.asks[0]}
          data-asks=""
          className="mt-1 -ml-1 flex h-11 items-center rounded-full px-1 text-label font-medium text-fg-soft underline decoration-line-strong underline-offset-4 hover:text-fg"
        >
          {step.asks[1]}
        </button>
      )}
      {/* A night that lacks some of what the lesson shows says so, and a night that has it all is a press away. */}
      {onOwnNight && (
        <p
          className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-tile bg-night px-3 py-1.5 text-label text-fg-soft"
          data-lesson-lacks=""
        >
          This night does not hold all that the lesson shows.
          <button
            type="button"
            onClick={onOwnNight}
            className="h-11 font-medium text-fg underline decoration-line-strong underline-offset-4"
          >
            Take it in a night that does
          </button>
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onGo(index - 1)}
          className={`${BUTTON} bg-track text-fg hover:bg-track-raised disabled:opacity-40`}
        >
          Back
        </button>
        <button type="button" onClick={() => (last ? onEnding(true) : onGo(index + 1))} className={`${BUTTON} bg-accent text-on-accent`}>
          {last ? 'Done' : 'Next'}
        </button>
        <button type="button" onClick={() => onEnd(false)} className={`${BUTTON} ml-auto text-fg-2 hover:text-fg`}>
          {leave}
        </button>
      </div>
      {ending && (
        <Ending lesson={lesson} questions={questions} onBack={() => onEnding(false)} onEnd={() => onEnd(true)} scoring={scoring} />
      )}
    </section>
  );
}

interface EndingProps {
  lesson: Lesson;
  questions: readonly Question[];
  onBack(): void;
  onEnd(): void;
  scoring?: { pages: number; onScore(): void } | undefined;
}

/**
 * What follows a lesson's last step: what can now be done, one thing to try, the words to know,
 * and two questions answered from the night. It is a sheet, so that it has room in any window;
 * closing it goes back to the last step.
 */
function Ending({ lesson, questions, onBack, onEnd, scoring }: EndingProps) {
  // The choice made for each question, once one has been. Nothing is marked or kept: the answer is given, with its reason.
  const [chosen, setChosen] = useState<readonly (number | null)[]>(() => questions.map(() => null));
  return (
    <Sheet open onClose={onBack} title={lesson.title} about="What you can now do, one thing to try, the words to know, and two questions.">
      <div data-lesson-end={lesson.id}>
        <h3 className="text-label font-medium text-fg-2">You can now</h3>
        <ul className="mt-1 list-disc pl-5 text-small text-fg-soft">
          {lesson.can.map((one) => (
            <li key={one}>{one}</li>
          ))}
        </ul>

        <h3 className="mt-4 text-label font-medium text-fg-2">Try</h3>
        <p className="mt-1 text-small text-fg-soft">{lesson.try}</p>

        <h3 className="mt-4 text-label font-medium text-fg-2">Words to know</h3>
        {/* Each is said here in the words it is said in wherever it stands on the page. */}
        <ul className="mt-1 grid gap-1.5" data-lesson-words="">
          {lesson.words.map((word) => {
            const asked = askedOf(word);
            if (!asked) return null;
            const { title, term, what } = answerTo(asked);
            return (
              <li key={word}>
                <details className="group rounded-tile border border-line bg-tile">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3.5 text-small font-medium text-fg [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      {title}
                      {term && term !== title && <span className="font-normal text-fg-2"> ({term})</span>}
                    </span>
                    <Icon as={ChevronDown} size={16} className="shrink-0 text-fg-2 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="px-3.5 pb-3 text-label text-fg-soft">{what}</p>
                </details>
              </li>
            );
          })}
        </ul>

        <h3 className="mt-4 text-label font-medium text-fg-2">Two questions</h3>
        <ol className="mt-1 grid gap-3.5" data-lesson-check="">
          {questions.map((question, at) => {
            const answer = chosen[at] ?? null;
            return (
              <li key={question.text}>
                <p className="text-small text-fg">{question.text}</p>
                <div role="group" aria-label={question.text} className="mt-1.5 flex flex-wrap gap-1.5">
                  {question.choices.map((choice, which) => (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={answer === which}
                      onClick={() => setChosen((now) => now.map((one, index) => (index === at ? which : one)))}
                      className="min-h-11 rounded-[22px] bg-track px-3.5 py-2 text-left text-small font-medium text-fg hover:bg-track-raised aria-pressed:bg-tab-active"
                    >
                      {choice}
                    </button>
                  ))}
                </div>
                {/* The answer is given as soon as one is chosen, with the reason, in this night's own numbers where it has any. */}
                <p aria-live="polite" className="mt-1.5 text-label text-fg-2" data-lesson-answer="">
                  {answer !== null && (
                    <>
                      <span className="font-medium text-fg">
                        {answer === question.right ? 'Yes.' : `Not quite: ${question.choices[question.right]}.`}
                      </span>{' '}
                      {question.because}
                    </>
                  )}
                </p>
              </li>
            );
          })}
        </ol>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onBack} className={`${BUTTON} bg-track text-fg hover:bg-track-raised`}>
            Back to the night
          </button>
          {/* A lesson that ends by scoring has that as what is left to do: finishing without it is the other way out. */}
          <button
            type="button"
            data-lesson-finish=""
            onClick={onEnd}
            className={`${BUTTON} ${scoring ? 'bg-track text-fg hover:bg-track-raised' : 'bg-accent text-on-accent'}`}
          >
            Finish
          </button>
          {scoring && (
            <button type="button" data-lesson-score="" onClick={scoring.onScore} className={`${BUTTON} bg-accent text-on-accent`}>
              Score these {scoring.pages} pages
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
