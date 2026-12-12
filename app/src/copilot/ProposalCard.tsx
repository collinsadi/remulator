// A proposal, as the visitor decides on it: each setting before and after, and each event with its
// moment, all drawn from the setups and the app's own names. No word of the model's is on it.

import type { Change } from './proposals.ts';

const TITLES: Record<Change['tool'], string> = {
  propose_changes: 'A change to the night',
  add_event: 'Something that happens in the night',
  branch_night: 'A what-if night, beside this one'
};

const DECIDED = {
  accepted: 'Accepted.',
  declined: 'Not now. Nothing was changed.',
  stale: 'Not made: the night was changed by hand while this waited.'
} as const;

interface ProposalCardProps {
  change: Change;
  state: 'waiting' | 'accepted' | 'declined' | 'stale';
  onDecide(yes: boolean): void;
}

export function ProposalCard({ change, state, onDecide }: ProposalCardProps) {
  return (
    <section className="rounded-2xl border border-line bg-sheet p-4" aria-label={TITLES[change.tool]} data-proposal={state}>
      <h3 className="text-body font-medium text-fg">{TITLES[change.tool]}</h3>
      {change.branch && <p className="mt-0.5 text-small text-fg-2">{change.branch}</p>}
      <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 text-small">
        {change.changed.map((one) => (
          <div key={one.path} className="contents">
            <dt className="text-fg-2">{one.label}</dt>
            <dd className="text-right text-fg tabular-nums">
              <span className="text-fg-2">{one.before}</span>
              <span aria-hidden="true"> → </span>
              <span className="sr-only"> becomes </span>
              {one.after}
            </dd>
          </div>
        ))}
        {change.events.map((event, index) => (
          <div key={`${event.kind}-${index}`} className="contents">
            <dt className="text-fg-2">{event.name}</dt>
            <dd className="text-right text-fg tabular-nums">at {event.at}</dd>
          </div>
        ))}
      </dl>
      {state === 'waiting' ? (
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => onDecide(true)}
            className="h-11 flex-1 rounded-full bg-accent px-4 text-small font-medium text-on-accent hover:bg-accent-hover"
          >
            Accept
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
          {DECIDED[state]}
        </p>
      )}
    </section>
  );
}
