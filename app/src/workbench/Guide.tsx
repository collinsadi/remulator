// The guided night: a caption at each of a few moments worth stopping at, found in the night's
// own score. It can be stepped through, gone back in, or left at any point.
import type { Moment } from '@/explain/tour';

interface GuideProps {
  moments: readonly Moment[];
  /** The moment on show. */
  index: number;
  onGo(index: number): void;
  /** Leaves the guide, where the night stands. */
  onEnd(): void;
}

const BUTTON = 'h-11 rounded-full px-4 text-small font-medium';

export function Guide({ moments, index, onGo, onEnd }: GuideProps) {
  const moment = moments[index];
  if (!moment) return null;
  const last = index === moments.length - 1;
  return (
    <section
      aria-label="The guided night"
      className="w-[min(520px,100%)] self-start rounded-[26px] border border-line bg-frost p-4 text-fg shadow-[0_18px_44px_rgb(0_0_0/0.45)] backdrop-blur-frost"
      data-sheet=""
      data-guide={moment.id}
    >
      <p className="text-caption text-fg-2 tabular-nums">
        {index + 1} of {moments.length}
      </p>
      {/* Read out as the guide moves on. */}
      <div aria-live="polite">
        <h2 className="mt-0.5 text-body font-medium text-fg">{moment.title}</h2>
        <p className="mt-1 text-small text-fg-soft">{moment.text}</p>
        {moment.detail && <p className="mt-1 text-label text-fg-2 tabular-nums">{moment.detail}</p>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onGo(index - 1)}
          className={`${BUTTON} bg-track text-fg hover:bg-track-raised disabled:opacity-40`}
        >
          Back
        </button>
        <button type="button" onClick={() => (last ? onEnd() : onGo(index + 1))} className={`${BUTTON} bg-accent text-on-accent`}>
          {last ? 'Done' : 'Next'}
        </button>
        {!last && (
          <button type="button" onClick={onEnd} className={`${BUTTON} ml-auto text-fg-2 hover:text-fg`}>
            Skip the guide
          </button>
        )}
      </div>
    </section>
  );
}
