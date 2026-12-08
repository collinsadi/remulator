// A first visit, in three steps: who sleeps, a band on their head, and good night. Between the
// second and the third the sleeper sits awake with the band on, and can be asked to do what a
// technician asks before lights-out, to see that every channel answers.
import { castMember, deviceById, type UserEventKind } from '@remulator/engine';
import { useId } from 'react';
import { GlassSlideToConfirm } from '@/components/liquid-glass';
import { SleeperCards } from '@/sheets/SleeperCards';
import type { Level } from '@/session/levels';
import type { Setup } from '@/session/setup';

const PANEL =
  'mx-auto w-[min(620px,100%)] rounded-sheet border border-line bg-frost p-5 text-fg shadow-[0_24px_60px_rgb(0_0_0/0.5)] backdrop-blur-frost';

/**
 * Before the first step, one question: how much a visitor wants to be shown at first. Whatever
 * the answer, nothing is locked, and it can be changed at any time.
 */
export function HowComfortable({ onAnswer }: { onAnswer(level: Level): void }) {
  return (
    <div className={PANEL} data-sheet="" data-first-night="level">
      <h2 className="text-title font-medium">How comfortable are you with sleep recordings?</h2>
      <p className="mt-0.5 mb-4 text-small text-fg-2">It decides what you are shown first. You can change this at any time in Settings.</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {ANSWERS.map(({ level, says, means }) => (
          <button
            key={level}
            type="button"
            data-level={level}
            onClick={() => onAnswer(level)}
            className="rounded-tile border border-line bg-tile p-3 text-left hover:border-line-strong hover:bg-track"
          >
            <span className="block text-body font-medium">{says}</span>
            <span className="mt-0.5 block text-label text-fg-2">{means}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The two answers, and what each one gets. */
const ANSWERS: readonly { level: Level; says: string; means: string }[] = [
  { level: 'beginner', says: 'New to them', means: 'Plain words, fewer things on the screen, and a guided first night.' },
  { level: 'expert', says: 'I read them', means: 'A sleep laboratory’s conventions, with everything in reach.' }
];

/** The first step: one of the six. */
export function WhoSleeps({ onChoose }: { onChoose(id: string): void }) {
  return (
    <div className={PANEL} data-sheet="" data-first-night="sleeper">
      <h2 className="text-title font-medium">Who sleeps tonight?</h2>
      <p className="mt-0.5 mb-4 text-small text-fg-2">Six sleepers to start from. Anything about them can be changed later.</p>
      <SleeperCards chosen={null} onChoose={onChoose} />
    </div>
  );
}

/** The second step: the band goes on. */
export function PutOnBand({ setup, onFit, onOtherBand }: { setup: Setup; onFit(): void; onOtherBand(): void }) {
  const device = deviceById(setup.deviceId);
  const sleeper = castMember(setup.sleeperId);
  return (
    <div className={PANEL} data-sheet="" data-first-night="band">
      <h2 className="text-title font-medium">Put a band on {sleeper.name}</h2>
      <p className="mt-0.5 mb-4 text-small text-fg-2">
        The night will be recorded with it. A sleep laboratory records the same night beside it, to compare.
      </p>
      <div className="flex items-center justify-between gap-3 rounded-tile border border-line bg-tile p-3">
        <div className="min-w-0">
          <div className="text-body font-medium">{device.name}</div>
          <div className="text-label text-fg-2 tabular-nums">
            {/channels/.test(device.name) ? '' : `${device.channels.length} channels · `}
            {device.channels[0]!.rate} samples a second
          </div>
        </div>
        <button
          type="button"
          onClick={onOtherBand}
          className="h-11 shrink-0 rounded-full bg-track px-4 text-small font-medium hover:bg-track-raised"
        >
          Another band
        </button>
      </div>
      <button
        type="button"
        onClick={onFit}
        className="mt-4 h-12 w-full rounded-full bg-accent text-body font-medium text-on-accent hover:bg-accent-hover"
      >
        Fit the band
      </button>
    </div>
  );
}

/** What an awake sleeper can be asked to do, in the order a technician asks. */
export const CHECKS: readonly { kind: UserEventKind; label: string; done: string }[] = [
  { kind: 'eyes-closed', label: 'Close your eyes', done: 'closed their eyes' },
  { kind: 'eyes-open', label: 'Open them', done: 'opened their eyes' },
  { kind: 'look-left', label: 'Look left', done: 'looked left' },
  { kind: 'look-right', label: 'Look right', done: 'looked right' },
  { kind: 'blink', label: 'Blink', done: 'blinked' },
  { kind: 'clench', label: 'Clench your jaw', done: 'clenched their jaw' }
];

interface ChecksProps {
  name: string;
  onAsk(kind: UserEventKind): void;
  onGoodNight(): void;
  /** True when a night was left for the fitting room: it is gone back to, and no first night is begun. */
  back?: boolean;
}

/** The third step, and the checks before it. Whoever comes back to the fitting room from a night has the checks, and the way back. */
export function Checks({ name, onAsk, onGoodNight, back = false }: ChecksProps) {
  const said = useId();
  return (
    <div
      className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 rounded-[30px] border border-line bg-frost p-3 backdrop-blur-frost"
      data-sheet=""
      data-first-night="checks"
    >
      {/* In a window as narrow as a phone the things to say are one row, moved along by a finger: three rows of them would take the sleeper's room. */}
      <div
        role="group"
        aria-labelledby={said}
        className="flex items-center gap-2 max-sm:-m-1 max-sm:w-[calc(100%+0.5rem)] max-sm:overflow-x-auto max-sm:p-1 max-sm:[scrollbar-width:none] sm:flex-wrap"
      >
        {/* The words on the buttons are spoken to the sleeper, not to the visitor: this says so. */}
        <span id={said} className="shrink-0 px-2 text-small text-fg-2">
          Say to {name}:
        </span>
        {CHECKS.map((check) => (
          <button
            key={check.kind}
            type="button"
            onClick={() => onAsk(check.kind)}
            className="h-11 shrink-0 rounded-full bg-track px-4 text-small font-medium whitespace-nowrap text-fg hover:bg-track-raised"
          >
            {check.label}
          </button>
        ))}
      </div>
      <div className="ml-auto w-[min(320px,100%)]">
        {/* The kit's label is dim under a band of light that keeps crossing it. Here it stands still, and plain to read. */}
        <GlassSlideToConfirm
          onConfirm={onGoodNight}
          size="lg"
          fillClassName="bg-accent text-on-accent"
          resetAfter={0}
          shimmer={false}
          className="text-fg-soft!"
        >
          {back ? 'Slide to go back to the night' : 'Slide to say good night'}
        </GlassSlideToConfirm>
      </div>
    </div>
  );
}
