// A plan, as the visitor decides on it and then watches it carried out: its steps in the app's own words, each marked
// as it is done, and each that can be taken back with a press. No word of the model's is on it.

import { Check, CornerUpLeft, Dot, X } from 'lucide-react';
import { Icon } from '@/components/Icon';
import type { Plan, StepState } from './plans.ts';
import type { PlanStep } from './session.ts';

/** What a reader hears after each step's words: how far it is. */
const HEARD: Record<StepState, string> = {
  'to do': '',
  doing: ', being done',
  done: ', done',
  failed: ', not done',
  undone: ', taken back'
};

const SAID = {
  running: 'Being carried out.',
  declined: 'Not now. Nothing was done.'
} as const;

interface PlanCardProps {
  plan: Plan;
  state: 'waiting' | 'running' | 'ran' | 'declined';
  steps: readonly PlanStep[];
  onDecide(yes: boolean): void;
  onUndo(index: number): void;
}

/** The mark beside a step: its number until it is begun. */
function Mark({ state, number }: { state: StepState; number: number }) {
  if (state === 'done') return <Icon as={Check} size={16} className="text-fg" />;
  if (state === 'failed') return <Icon as={X} size={16} className="text-fg" />;
  if (state === 'undone') return <Icon as={CornerUpLeft} size={16} className="text-fg-2" />;
  if (state === 'doing') return <Icon as={Dot} size={16} className="text-accent" />;
  return (
    <span aria-hidden="true" className="text-fg-2 tabular-nums">
      {number}
    </span>
  );
}

export function PlanCard({ plan, state, steps, onDecide, onUndo }: PlanCardProps) {
  const stopped = steps.findIndex((step) => step.state === 'failed');
  // Every step is done once none stopped it.
  const ran =
    stopped >= 0
      ? `Stopped at step ${stopped + 1}: nothing after it was done.`
      : steps.length === 1
        ? 'Done.'
        : `Done: all ${steps.length} steps.`;
  const heading = plan.steps.length === 1 ? 'One step' : `A plan of ${plan.steps.length} steps`;
  return (
    <section className="rounded-2xl border border-line bg-sheet p-4" aria-label={heading} data-plan={state}>
      <h3 className="text-body font-medium text-fg">{heading}</h3>
      <ol className="mt-3 grid gap-2 text-small">
        {plan.steps.map((step, index) => {
          const now = steps[index]!;
          return (
            <li key={index} className="flex items-center gap-2.5" data-step={now.state}>
              <span className="grid h-5 w-4 shrink-0 place-items-center">
                <Mark state={now.state} number={index + 1} />
              </span>
              <span className="min-w-0 flex-1">
                <span className={now.state === 'undone' ? 'text-fg-2 line-through' : 'text-fg'}>{step.title}</span>
                <span className="sr-only">{HEARD[now.state]}</span>
                {now.why && <span className="mt-0.5 block text-fg-2">{now.why}</span>}
              </span>
              {now.undoable && (
                <button
                  type="button"
                  onClick={() => onUndo(index)}
                  aria-label={`Take back: ${step.title}`}
                  className="h-11 shrink-0 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised"
                >
                  Take back
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {state === 'waiting' ? (
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => onDecide(true)}
            className="h-11 flex-1 rounded-full bg-accent px-4 text-small font-medium text-on-accent hover:bg-accent-hover"
          >
            Do it
          </button>
          <button
            type="button"
            onClick={() => onDecide(false)}
            className="h-11 flex-1 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised"
          >
            Not now
          </button>
        </div>
      ) : (
        <p className="mt-3 text-small text-fg-2" role="status">
          {state === 'ran' ? ran : SAID[state]}
        </p>
      )}
    </section>
  );
}
