// A laboratory rat's day, on a bench of its own: the day's stages over its 24 hours with the light along them, the
// implant's traces a page at a time, and the sheets that set the day up. It has an engine of its own, in a Worker of
// its own, so nothing of a person's night is loaded with it.
//
// Its cage is drawn above the day, on a stage of its own. The rat itself is not drawn yet.
import { RAT } from '@remulator/engine';
import { RAT_REASONS } from '@remulator/engine/rat';
import { Cpu, FileDown, Link2, Minus, Plus, Rat, Settings, SunMoon, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { createRatClient, ratWorkerPort, type RatClient } from '@/engine/rat-client';
import type { RatDaySetup, RatDayView } from '@/engine/rat-protocol';
import { SceneGlassButton } from '@/glass/SceneGlass';
import { askText, type Asked, type AskedAt } from '@/learn/askable';
import { AskLayer } from '@/learn/AskLayer';
import type { RatMarkKind } from '@/learn/rat';
import { alsoForget, keepDay, lastDay } from '@/lib/visited';
import { createClock } from '@/session/clock';
import { setLevel } from '@/session/levels';
import { SettingsSheet } from '@/sheets/SettingsSheet';
import { WaitingFor } from '@/stage/WaitingLine';
import { clockText, pageStart, roundSize, SKULL_HALF_RANGE, type TraceChannel } from '@/traces/layout';
import { TraceDeck, type TraceMark, type TraceSource } from '@/traces/TraceDeck';
import { Dock, type DockItem } from '@/ui/Dock';
import { DeckSkeleton, ErrorBox } from '@/ui/States';
import { useCovered } from '@/workbench/useCovered';
import { CageView } from './CageView';
import { DaySheet } from './DaySheet';
import { ImplantSheet } from './ImplantSheet';
import { dayLinkOf, FIRST_DAY, openDayLink } from './link';
import { RatFilesSheet } from './RatFilesSheet';
import { RatSleeperSheet } from './RatSleeperSheet';
import { dayShares } from './shares';
import { RatTransport } from './RatTransport';

interface RatBenchProps {
  /** Puts a person's night on show in place of the day, with this sleeper. */
  onPerson(sleeper: string): void;
}

type SheetId = 'sleeper' | 'day' | 'implant' | 'files' | 'settings';
type Docked = Exclude<SheetId, 'settings'>;

const DOCK: readonly DockItem<Docked>[] = [
  { id: 'sleeper', label: 'Sleeper', icon: Rat },
  { id: 'day', label: 'Day', icon: SunMoon },
  { id: 'implant', label: 'Implant', icon: Cpu },
  { id: 'files', label: 'Files', icon: FileDown }
];

/** A day, in seconds: the engine makes 24 hours from lights-on. */
const DAY = RAT.frame.hours * 3600;
/** At rest and at the slower speeds a page is one epoch; faster, it is longer, so that the traces can be followed. */
const pageOf = (playing: boolean, speed: number): number =>
  !playing || speed < 30 ? RAT.epoch : speed < 120 ? 120 : speed < 600 ? 600 : 1800;
/** How tall the traces stand, with the line over them, as a share of the window. */
const DECK_HEIGHT = '40dvh';
/** How many times taller than usual the EEG can be drawn, as on a person's bench. */
const GAINS = [0.5, 1, 2, 4] as const;
/** A button that draws the traces smaller or larger. At its limit it says it is unavailable and keeps the focus. */
const HEIGHT_BUTTON =
  'grid size-11 place-items-center rounded-full text-fg hover:bg-track-raised aria-disabled:cursor-default aria-disabled:bg-transparent aria-disabled:opacity-40 sm:size-10';
const NREM = RAT.stages.findIndex((stage) => stage.name === 'NREM');
const REM = RAT.stages.findIndex((stage) => stage.name === 'REM');

/** Whether the day on show is kept for the next visit: not since everything kept was forgotten, until it changes. */
let keeping = true;
alsoForget(() => {
  keeping = false;
});

type Opened =
  | { status: 'opening' }
  | { status: 'ready'; day: RatDayView; setup: RatDaySetup; settled: boolean }
  | { status: 'failed'; message: string };

export default function RatBench({ onPerson }: RatBenchProps) {
  // A link to a day opens that day; without one, the day is as the last visit left it, or the first.
  const [opened] = useState(() => openDayLink(location.hash) ?? openDayLink(lastDay() ?? ''));
  const [setup, setSetup] = useState<RatDaySetup>(() => opened?.setup ?? FIRST_DAY);
  const [word, setWord] = useState<string | null>(() =>
    opened?.otherModel ? 'This link was made with another version of the model. The day may not be the one that was shared.' : null
  );
  const [sheet, setSheet] = useState<SheetId | null>(null);

  // The engine: made with the bench, and closed with it.
  const [client, setClient] = useState<RatClient | null>(null);
  const [life, setLife] = useState(0);
  useEffect(() => {
    const made = createRatClient(ratWorkerPort());
    setClient(made);
    return () => made.close();
  }, [life]);

  // The day, made again whenever what makes it changes. The one before stays on show, dimmed, until it is here.
  const [state, setState] = useState<Opened>({ status: 'opening' });
  useEffect(() => {
    if (!client) return;
    let stale = false;
    setState((now) => (now.status === 'ready' ? { ...now, settled: false } : { status: 'opening' }));
    client.open(setup).then(
      ({ day }) => !stale && setState({ status: 'ready', day, setup, settled: true }),
      (error: unknown) => !stale && setState({ status: 'failed', message: error instanceof Error ? error.message : String(error) })
    );
    return () => {
      stale = true;
    };
  }, [client, setup]);

  // The playhead, from lights-on. At rest nothing runs; playing, the clock is told how much real time has passed.
  const clock = useRef(createClock(DAY, Math.min(opened?.time ?? 0, DAY)));
  const [time, setTime] = useState(clock.current.time);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      clock.current.advance(now - last);
      last = now;
      setTime(clock.current.time);
      if (clock.current.playing) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  const seek = (to: number): void => {
    clock.current.seek(to);
    setTime(clock.current.time);
  };

  // The day is kept for the next visit as the link that reopens it: as it changes, as the page is left, and as the
  // bench is put away for a person's night. Once everything kept is forgotten, it is not, until it changes.
  const moment = useRef(time);
  useEffect(() => {
    moment.current = time;
  }, [time]);
  useEffect(() => {
    keeping = true;
    const keep = (): void => {
      if (keeping) keepDay(dayLinkOf(setup, moment.current));
    };
    keep();
    window.addEventListener('pagehide', keep);
    return () => {
      window.removeEventListener('pagehide', keep);
      keep();
    };
  }, [setup]);

  // The cage is drawn in the part of the window the day leaves free above it: lit while the day's lights are on at the
  // playhead, and as the day on show has its implant. Until a day is here, as one begins.
  const deck = useRef<HTMLElement>(null);
  useCovered(deck);
  const shown = state.status === 'ready' ? state : null;
  const lit = shown
    ? shown.day.light[Math.min(shown.day.light.length - 1, Math.floor(time / shown.day.epochSeconds))] === 1
    : time < DAY / 2;
  const tethered = (shown?.setup ?? setup).implant === 'rat-tethered';

  /** Puts the day's link in the address bar and, where the browser allows, on the clipboard. */
  const share = (): void => {
    const link = dayLinkOf(setup, moment.current);
    history.replaceState(null, '', link);
    const address = location.origin + location.pathname + link;
    setWord('The link to this day is in the address bar.');
    navigator.clipboard?.writeText(address).then(
      () => setWord('A link to this day was copied.'),
      () => undefined
    );
  };

  return (
    <>
      <CageView lit={lit} tethered={tethered} />
      <div
        className="pointer-events-none absolute top-0 right-0 z-10 flex max-w-full flex-wrap items-center justify-end gap-2.5 p-5 *:pointer-events-auto"
        data-bar=""
      >
        {word && (
          <p
            role="status"
            className="order-last flex max-w-[340px] items-center gap-1 rounded-tile bg-night py-1 pr-1 pl-3.5 text-label text-fg-soft sm:order-none"
            data-word=""
          >
            {word}
            <button
              type="button"
              aria-label="Dismiss"
              title="Dismiss"
              onClick={() => setWord(null)}
              className="grid size-9 shrink-0 place-items-center rounded-full text-fg-2 hover:text-fg"
            >
              <Icon as={X} size={14} />
            </button>
          </p>
        )}
        {state.status === 'ready' && (
          <SceneGlassButton
            aria-label="Copy a link to this day"
            title="Copy a link to this day"
            data-action="link"
            data-ask="rat-control:link"
            onClick={share}
          >
            <Icon as={Link2} />
          </SceneGlassButton>
        )}
        <SceneGlassButton
          aria-label="Settings"
          title="Settings"
          data-action="settings"
          aria-haspopup="dialog"
          aria-expanded={sheet === 'settings'}
          onClick={() => setSheet('settings')}
        >
          <Icon as={Settings} />
        </SceneGlassButton>
      </div>

      {/* What the page is, for whoever reads it by its headings. */}
      <h1 className="sr-only">A laboratory rat’s day</h1>

      <section
        ref={deck}
        aria-label="The day"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] *:pointer-events-auto sm:p-5"
        data-rat-bench=""
        data-seed={setup.seed}
        data-implant={setup.implant}
        data-lights-on={setup.lightsOn}
      >
        {/* Under the cage, which is drawn above the day: on an opaque ground of its own, as the bench's other words are over the scene. */}
        <p className="flex justify-center" data-rat-room="">
          <span className="rounded-full bg-night px-3.5 py-1 text-center text-small text-fg-2">
            The rat is not drawn yet: its cage is empty. Its day is, below.
          </span>
        </p>
        {state.status === 'ready' ? (
          <DayDeck
            day={state.day}
            setup={state.setup}
            settled={state.settled}
            client={client!}
            time={time}
            playing={playing}
            speed={speed}
            onPlay={() => {
              clock.current.play();
              setTime(clock.current.time);
              setPlaying(true);
            }}
            onPause={() => {
              clock.current.pause();
              setPlaying(false);
            }}
            onSpeed={(next) => {
              clock.current.setSpeed(next);
              setSpeed(next);
            }}
            onSeek={seek}
          />
        ) : state.status === 'opening' ? (
          <>
            <WaitingFor id="day" what="Making the day" quiet />
            <DeckSkeleton height={DECK_HEIGHT} rows={3} label="Making the day." />
          </>
        ) : (
          <ErrorBox
            title="The day could not be made."
            detail={state.message === 'The engine stopped.' ? undefined : state.message}
            action={{ label: 'Start the engine again', run: () => setLife((now) => now + 1) }}
            height={DECK_HEIGHT}
          >
            The engine that works out the day stopped. Nothing is lost: the day is made again from its number.
          </ErrorBox>
        )}
        <div className="flex justify-center">
          <Dock<Docked>
            items={DOCK}
            open={sheet === 'settings' ? null : sheet}
            onOpen={setSheet}
            label="The day's setup"
            asks={(id) => askText({ about: 'rat-control', id })}
          />
        </div>
      </section>

      <RatSleeperSheet
        open={sheet === 'sleeper'}
        onClose={() => setSheet(null)}
        onPerson={onPerson}
        shares={state.status === 'ready' ? dayShares(state.day.scored, state.day.light, NREM, REM) : null}
      />
      <DaySheet open={sheet === 'day'} onClose={() => setSheet(null)} setup={setup} onChange={setSetup} />
      <ImplantSheet
        open={sheet === 'implant'}
        onClose={() => setSheet(null)}
        implant={setup.implant}
        onChange={(implant) => setSetup((now) => ({ ...now, implant }))}
      />
      {state.status === 'ready' && (
        <RatFilesSheet open={sheet === 'files'} onClose={() => setSheet(null)} setup={state.setup} bytes={state.day.fileBytes} />
      )}
      <SettingsSheet open={sheet === 'settings'} onClose={() => setSheet(null)} onLevel={setLevel} />
    </>
  );
}

interface DayDeckProps {
  day: RatDayView;
  setup: RatDaySetup;
  /** False while another day is being made in its place: this one is dimmed until it comes. */
  settled: boolean;
  client: RatClient;
  time: number;
  playing: boolean;
  speed: number;
  onPlay(): void;
  onPause(): void;
  onSpeed(speed: number): void;
  onSeek(time: number): void;
}

/** The day on show: a page of its traces, and its ribbon with the playhead under them. */
function DayDeck({ day, setup, settled, client, time, playing, speed, onPlay, onPause, onSpeed, onSeek }: DayDeckProps) {
  // The stages are those the rules give the signals, as a person's are; the simulator's own are in the day's tables.
  const names = useMemo(() => Array.from(day.scored, (stage) => RAT.stages[stage]!.name), [day]);
  // A faint line on the ribbon at each hour by the clock.
  const hours = useMemo(() => {
    const past = Number(setup.lightsOn.split(':')[1] ?? 0);
    const marks: number[] = [];
    for (let second = ((60 - past) % 60) * 60; second < day.seconds; second += 3600) if (second > 0) marks.push(second);
    return marks;
  }, [setup.lightsOn, day.seconds]);
  // Where each REM period begins, for the button that goes to the next.
  const rems = useMemo(() => {
    const starts: number[] = [];
    for (let e = 0; e < day.scored.length; e += 1)
      if (day.scored[e] === REM && day.scored[e - 1] !== REM) starts.push(e * day.epochSeconds);
    return starts;
  }, [day]);
  const nextRem = rems.find((start) => start > time + 1e-6) ?? null;
  const epoch = Math.min(names.length - 1, Math.floor(time / day.epochSeconds));
  const clockAt = useCallback((second: number): string => clockText(setup.lightsOn, second), [setup.lightsOn]);

  const seconds = pageOf(playing, speed);
  const from = pageStart(Math.min(time, day.seconds - 1e-3), seconds);
  const channels = useMemo<TraceChannel[]>(
    () =>
      day.implant.channels.map(({ label, kind }) => ({
        label,
        kind: kind === 'eeg' ? 'skull' : 'neck',
        unit: 'uV',
        rate: day.implant.rate
      })),
    [day]
  );
  // The page's signals come from the rat's engine, with what a reader would mark on them.
  const [marks, setMarks] = useState<TraceMark[]>([]);
  const source = useMemo<TraceSource>(
    () => ({
      device: day.implant.id,
      signals: async (range) => {
        const { block, marks: found } = await client.signals(range);
        setMarks(found.map((mark, id) => ({ id, kind: mark.kind, start: mark.start, duration: mark.duration })));
        return block;
      },
      // A channel's label and a mark say what they are when pressed, in a rat's words. A mark is told by its kind, when it
      // starts and how long it lasts: a page's marks are numbered afresh as it turns.
      asks: {
        channel: (label) => askText({ about: 'rat-channel', implant: day.implant.id, label }),
        mark: (mark) => askText({ about: 'rat-mark', kind: mark.kind as RatMarkKind, start: mark.start, duration: mark.duration })
      }
    }),
    [client, day]
  );
  // What an answer is told of the moment: where a mark is on the day's clock.
  const askedAt = useCallback((asked: Asked): AskedAt => (asked.about === 'rat-mark' ? { clock: clockAt } : {}), [clockAt]);
  const summary = `Traces of the ${channels.length} channels of ${day.implant.name.toLowerCase()}, from ${clockAt(from)} to ${clockAt(from + seconds)}`;
  const [gain, setGain] = useState<number>(1);
  const gainAt = GAINS.indexOf(gain as (typeof GAINS)[number]);
  const scale = roundSize(SKULL_HALF_RANGE / gain);

  return (
    <>
      <div
        className={`flex flex-col overflow-hidden rounded-[22px] border border-line bg-night transition-opacity duration-200 ${settled ? '' : 'opacity-60'}`}
        style={{ height: DECK_HEIGHT }}
        aria-busy={!settled}
        data-deck=""
      >
        {/* The epoch on show, by the number the day's tables give it, and how tall the EEG is drawn. */}
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle px-3 py-1.5">
          <p className="min-w-[240px] flex-1 text-label text-fg-2" data-epoch-line="">
            <span className="font-medium text-fg tabular-nums">Epoch {(epoch + 1).toLocaleString('en-GB')}</span> of{' '}
            {names.length.toLocaleString('en-GB')} · {RAT_REASONS[day.reasons[epoch]!]}
          </p>
          <div role="group" aria-label="Height of the traces" className="flex items-center rounded-full bg-track p-0.5 text-label">
            <button
              type="button"
              aria-label="Draw the traces smaller"
              title="Draw the traces smaller"
              data-action="smaller"
              aria-disabled={gainAt <= 0 || undefined}
              onClick={() => gainAt > 0 && setGain(GAINS[gainAt - 1]!)}
              className={HEIGHT_BUTTON}
            >
              <Icon as={Minus} size={16} />
            </button>
            {/* What the scale bar beside the first trace stands for: it halves as the traces are drawn twice as large. */}
            <span data-scale="" className="w-16 text-center font-medium text-fg-soft tabular-nums">
              {scale} µV
            </span>
            <span className="sr-only" aria-live="polite">
              The scale bar stands for {scale} µV
            </span>
            <button
              type="button"
              aria-label="Draw the traces larger"
              title="Draw the traces larger"
              data-action="larger"
              aria-disabled={gainAt >= GAINS.length - 1 || undefined}
              onClick={() => gainAt < GAINS.length - 1 && setGain(GAINS[gainAt + 1]!)}
              className={HEIGHT_BUTTON}
            >
              <Icon as={Plus} size={16} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1">
          <TraceDeck
            source={source}
            channels={channels}
            from={from}
            seconds={seconds}
            time={time}
            clock={clockAt}
            night={day}
            marks={marks}
            summary={summary}
            gain={gain}
          />
        </div>
      </div>
      <RatTransport
        stages={names}
        light={day.light}
        hours={hours}
        duration={day.seconds}
        time={time}
        playing={playing}
        speed={speed}
        clock={clockAt(time)}
        lit={day.light[epoch] === 1}
        stage={names[epoch] ?? 'W'}
        onPlay={onPlay}
        onPause={onPause}
        onSpeed={onSpeed}
        onSeek={onSeek}
        onNextRem={nextRem === null ? undefined : () => onSeek(nextRem)}
      />
      <AskLayer at={askedAt} />
    </>
  );
}
