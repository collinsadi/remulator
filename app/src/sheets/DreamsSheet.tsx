// The Dreams sheet: what the sleeper is living through, which no recording shows outright. First,
// what is going on now, in truth and as the fitted band could read it; then a way to wake the
// sleeper and ask, and what they said. Under it, lucid dreams: a sleeper can be asked to signal one
// with the eyes, and a question can be put to one.
import { deviceById, type Lens, type NightView, type UserEvent } from '@remulator/engine';
import { useEffect, useMemo, useState } from 'react';
import type { EngineClient } from '@/engine/client';
import { reportWords } from '@/explain/report';
import { withLoop, withSignal, withWakeEvery, type Setup } from '@/session/setup';
import { ChoiceRow, Row, SwitchRow } from '@/ui/controls';
import { Fold } from '@/ui/More';
import { Sheet } from '@/ui/Sheet';
import { answerWords, nowWords, ratioOf, readingOf, ruleWords } from './dreams';

interface DreamsSheetProps {
  open: boolean;
  onClose(): void;
  setup: Setup;
  onChange(setup: Setup): void;
  /** The night on show, and the engine that can be asked for a stretch of its recording. Nothing until it is made. */
  night: { view: NightView; client: EngineClient } | null;
  lens: Lens;
  /** The moment the night is at. */
  moment(): number;
  /** Adds something to the night, at the moment it is at. */
  onEvent(event: UserEvent): void;
  /** The time of day at a second of the night. */
  clock(second: number): string;
}

const BUTTON = 'flex h-11 items-center gap-2 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised';
/** The cues, by what gives them. */
/** How often the sleeper is woken and asked, as the choice names it. */
const SCHEDULES = [
  { value: 'never', label: 'Never' },
  { value: '20', label: 'Every 20 min' },
  { value: '40', label: 'Every 40 min' }
] as const;
/** Where a click is aimed, as the choice names it. */
const LOOPS = [
  { value: 'none', label: 'None' },
  { value: 'up', label: 'In phase' },
  { value: 'down', label: 'Out of phase' }
] as const;
const CUES = [
  { kind: 'sound', label: 'Sound' },
  { kind: 'light', label: 'Light' },
  { kind: 'vibration', label: 'Vibration' }
] as const;
/** Seconds of the recording the rule reads. */
const WINDOW = 20;
/** How many moments of sleep the rule is read at, for what is usual in this night. */
const SAMPLES = 12;

export function DreamsSheet({ open, onClose, setup, onChange, night, lens, moment, onEvent, clock }: DreamsSheetProps) {
  // The moment, read twice a second while the sheet is open: the night may be playing under it.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!open) return;
    const every = window.setInterval(() => setTick((count) => count + 1), 500);
    return () => window.clearInterval(every);
  }, [open]);
  // Read on every drawing, and so on every tick: the ref the moment is kept in does not draw the sheet by itself.
  const time = open ? moment() : 0;

  const reading = useMemo(() => readingOf(deviceById(lens.device)), [lens.device]);
  const view = night?.view ?? null;
  const client = night?.client ?? null;
  const canTell = reading.back.length > 0 && reading.front.length > 0;

  // What the rule gives over this night's sleep, as a measure of what is usual: read once for a night and a band.
  const [usual, setUsual] = useState<{ key: string; value: number } | null>(null);
  const usualKey =
    view && canTell ? `${view.config.seed} ${JSON.stringify(view.config.sleeper)} ${lens.device} ${JSON.stringify(lens.fit)}` : '';
  useEffect(() => {
    if (!open || !view || !client || !canTell || usual?.key === usualKey) return;
    let gone = false;
    const stages = view.timeline().stages;
    const asleep = stages.flatMap((stage, epoch) => (stage === 'N2' || stage === 'N3' || stage === 'R' ? [epoch] : []));
    const picked = Array.from(
      { length: Math.min(SAMPLES, asleep.length) },
      (_, k) => asleep[Math.floor(((k + 0.5) * asleep.length) / SAMPLES)]!
    );
    void Promise.all(picked.map((epoch) => client.signals(lens, { from: epoch * 30 + 30 - WINDOW, to: epoch * 30 + 30 })))
      .then((blocks) => {
        if (gone) return;
        const ratios = blocks
          .map((block) => ratioOf(block, reading))
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
        setUsual({ key: usualKey, value: ratios.length ? ratios[Math.floor(ratios.length / 2)]! : Number.NaN });
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [open, view, client, canTell, usual, usualKey, lens, reading]);

  // What the rule gives now, read again as the night moves on by more than a few seconds.
  const [now, setNow] = useState<{ at: number; value: number } | null>(null);
  const second = Math.floor(time / 5) * 5;
  useEffect(() => {
    if (!open || !client || !canTell || second < WINDOW) return;
    let gone = false;
    void client
      .signals(lens, { from: second - WINDOW, to: second })
      .then((block) => {
        if (!gone) setNow({ at: second, value: ratioOf(block, reading) });
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [open, client, canTell, second, lens, reading]);

  const state = view ? view.dream(time) : null;
  // What they said up to the moment the night is at: a schedule has them woken later in the night too.
  const reports = view
    ? view
        .reports()
        .filter((report) => report.at <= time + 30)
        .reverse()
        .slice(0, 4)
    : [];
  const answers = view ? [...view.answers()].reverse().slice(0, 4) : [];
  const asleep = state !== null && state.experience !== null;
  const band = deviceById(lens.device).name;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Dreams"
      about="What the sleeper lives through in sleep. No recording shows it outright: Remulator draws it at the rates of studies that woke sleepers to ask."
    >
      <dl className="grid gap-y-1.5" data-dream-now="">
        <div className="flex flex-wrap gap-x-3">
          <dt className="w-24 shrink-0 text-label text-fg-2">In truth</dt>
          <dd className="min-w-0 flex-1 text-body text-fg" data-dream-truth="">
            {view ? nowWords(state) : 'The night is being made.'}
          </dd>
        </div>
        <div className="flex flex-wrap gap-x-3">
          <dt className="w-24 shrink-0 text-label text-fg-2">This band</dt>
          <dd className="min-w-0 flex-1 text-body text-fg" data-dream-band={canTell ? 'reads' : 'cannot'}>
            {canTell
              ? asleep
                ? ruleWords(now?.value ?? Number.NaN, usual?.key === usualKey ? usual.value : Number.NaN)
                : 'The sleeper is awake: there is nothing to read.'
              : `${band} cannot tell: it has no electrode at the back of the head, where a dream leaves its mark.`}
          </dd>
        </div>
      </dl>
      <p className="mt-1 text-label text-fg-2">
        A dream leaves less slow activity at the back of the head. The rule reads it from the band’s own channels there, against the same
        over this night’s sleep.
      </p>

      <Row label="Wake and ask" does="The sleeper is called until they wake, and asked what was going on.">
        <button
          type="button"
          data-action="wake-ask"
          onClick={() => onEvent({ kind: 'awakening', at: moment() })}
          disabled={!view}
          className={BUTTON}
        >
          Wake and ask
        </button>
      </Row>
      <ChoiceRow
        label="Woken on a schedule"
        does="As in studies that wake sleepers through the night: called awake every so often and asked, and the night goes on."
        value={setup.wakeEvery ? (String(setup.wakeEvery) as '20' | '40') : 'never'}
        options={SCHEDULES}
        onChange={(value) => onChange(withWakeEvery(setup, value === 'never' ? null : Number(value)))}
      />
      {reports.length > 0 && (
        <ul className="grid gap-y-1.5 pb-1" data-dream-reports="">
          {reports.map((report) => (
            <li key={report.at} className="text-label text-fg-soft">
              <span className="font-medium text-fg">{clock(report.at)}</span> · {reportWords(report)}
            </li>
          ))}
        </ul>
      )}

      <Fold title="Lucid dreams and cues" set={(setup.signal ? 1 : 0) + (setup.loop ? 1 : 0)}>
        <SwitchRow
          label="Asked to signal a lucid dream"
          does="Before sleep, the sleeper was asked to move the eyes left, right, left, right when they know they are dreaming."
          checked={setup.signal === true}
          onChange={(on) => onChange(withSignal(setup, on))}
        />
        <Row
          label="Put a question"
          does="A question as a sound, with an answer from 1 to 4. A lucid dreamer may answer it with the eyes, left and back as many times."
        >
          <div role="group" aria-label="The right answer to the question" className="flex gap-1.5">
            {[1, 2, 3, 4].map((answer) => (
              <button
                key={answer}
                type="button"
                data-question={answer}
                aria-label={`Ask a question whose answer is ${answer}`}
                onClick={() => onEvent({ kind: 'question', at: moment(), answer })}
                disabled={!view}
                className={`${BUTTON} w-11 justify-center px-0`}
              >
                {answer}
              </button>
            ))}
          </div>
        </Row>
        <Row
          label="Give a cue"
          does="A soft sound, a light on the closed eyes or the band’s vibration. A cue may be taken into a dream, and in REM sleep it makes a lucid dream more likely for a while."
        >
          <div role="group" aria-label="A cue to give" className="flex flex-wrap gap-1.5">
            {CUES.map(({ kind, label }) => {
              // A sound comes through the room; a light or a vibration only from a band that has one.
              const can = kind === 'sound' || deviceById(lens.device).cues.includes(kind);
              return (
                <button
                  key={kind}
                  type="button"
                  data-cue={kind}
                  title={can ? undefined : `${band} cannot give one`}
                  onClick={() => onEvent(kind === 'sound' ? { kind, at: moment(), loudnessDb: 40 } : { kind, at: moment() })}
                  disabled={!view || !can}
                  className={`${BUTTON} disabled:opacity-50`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </Row>
        <ChoiceRow
          label="Clicks in deep sleep"
          does="A soft click aimed at each slow oscillation, as in studies of closed-loop sound: on its up state it calls up more of them and their spindles; on its trough, nothing."
          value={setup.loop ?? 'none'}
          options={LOOPS}
          onChange={(value) => onChange(withLoop(setup, value === 'none' ? null : value))}
        />
        {answers.length > 0 && (
          <ul className="grid gap-y-1.5 pb-1" data-dream-answers="">
            {answers.map((answer) => (
              <li key={answer.at} className="text-label text-fg-soft">
                <span className="font-medium text-fg">{clock(answer.at)}</span> · asked for {answer.asked}: {answerWords(answer)}
              </li>
            ))}
          </ul>
        )}
      </Fold>

      <p className="border-t border-line-subtle pt-2.5 text-label text-fg-2" data-dreams-model="">
        What a sleeper lives through is drawn, not read from anyone: at the rates of studies that woke sleepers to ask, and of four
        laboratories that put questions to lucid dreamers. The words of a dream are always invented.
      </p>
    </Sheet>
  );
}
