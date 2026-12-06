import {
  AS_DESIGNED,
  castMember,
  deviceById,
  HEARD,
  type ContactState,
  type Lens,
  type UserEvent,
  type UserEventKind
} from '@remulator/engine';
import { Headphones, Layers2, Link2, Minus, Moon, Plus, Settings, Tag, UserRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import type { EngineClient, OpenNight } from '@/engine/client';
import { SceneGlassButton } from '@/glass/SceneGlass';
import { hasVisited, markVisited } from '@/lib/visited';
import { createClock } from '@/session/clock';
import { linkOf, openLink } from '@/session/link';
import { configOf, firstSetup, withEvent, withSleeper, type Setup } from '@/session/setup';
import { BandSheet } from '@/sheets/BandSheet';
import { NightSheet } from '@/sheets/NightSheet';
import { SettingsSheet } from '@/sheets/SettingsSheet';
import { SleeperSheet } from '@/sheets/SleeperSheet';
import { clockText, pageStart, type TraceChannel } from '@/traces/layout';
import { TraceDeck, type TraceMark } from '@/traces/TraceDeck';
import { nextStart } from '@/transport/ribbon';
import { Transport } from '@/transport/Transport';
import { Dock, type DockItem } from '@/ui/Dock';
import { CHECKS, Checks, PutOnBand, WhoSleeps } from './FirstNight';
import { useNight } from './useNight';

/** The lengths of a page of traces: thirty seconds to stage by, ten to look closely. */
const PAGES = [30, 10] as const;
/** How many times taller than usual the head's channels can be drawn. */
const GAINS = [0.5, 1, 2, 4] as const;
const STAGE_WORDS: Readonly<Record<string, string>> = { W: 'wake', N1: 'N1', N2: 'N2', N3: 'N3', R: 'REM' };

type SheetId = 'sleeper' | 'band' | 'night' | 'settings';
const DOCK: readonly DockItem<SheetId>[] = [
  { id: 'sleeper', label: 'Sleeper', icon: UserRound },
  { id: 'band', label: 'Band', icon: Headphones },
  { id: 'night', label: 'Night', icon: Moon }
];

/** The laboratory's channels that a band is compared with: the front, the centre and the back of the head. */
const REFERENCE_DEVICE = 'psg';
const REFERENCE_CHANNELS = ['F4-M1', 'C4-M1', 'O2-M1'];

/** The share of the window's height the traces take: as the visitor leaves it, between these. */
const DECK = { least: 0.2, most: 0.7, first: 0.44, step: 0.04 } as const;

/**
 * Where a visit is. A first one goes through three steps: a sleeper, a band on their head (and the
 * fitting room, where they sit awake with it on), and good night. After that it is the night.
 */
type Phase = 'sleeper' | 'band' | 'fitting' | 'night';
/** How fast a first night starts running, in seconds of the night for each second. */
const FIRST_SPEED = 30;

/** The workbench: the night's setup, its ribbon and a page of its traces, over the scene. */
export default function Workbench() {
  // A link to a night opens that night, and skips the steps of a first visit.
  const [opened] = useState(() => openLink(location.hash));
  const [setup, setSetup] = useState<Setup>(() => opened?.setup ?? firstSetup());
  const [phase, setPhase] = useState<Phase>(() => (opened || hasVisited() ? 'night' : 'sleeper'));
  // What the top of the page has to say: that a link was copied, or that the one opened may not give the night it was made from.
  const [word, setWord] = useState<string | null>(() =>
    opened?.otherModel ? 'This link was made with another version of the model. The night may not be the one that was shared.' : null
  );
  // What the awake sleeper has been asked to do in the fitting room, and whether this is the night that followed it.
  const [asked, setAsked] = useState<readonly UserEvent[]>([]);
  const [first, setFirst] = useState(false);
  const [sheet, setSheet] = useState<SheetId | null>(null);
  // The moment the night was at when a sheet was opened: the Band sheet tells how the band touched the head then.
  const [sheetAt, setSheetAt] = useState(0);
  const [deck, setDeck] = useState<number>(DECK.first);
  const [compare, setCompare] = useState(() => opened?.view.compare ?? false);
  // The moment a link opens on, and the moment being looked at, as the deck last told it: a link to the night carries it.
  const [startAt, setStartAt] = useState(() => opened?.view.time ?? 0);
  const moment = useRef(startAt);
  // The night's configuration stays the same object until the night itself changes: a device only listens.
  const { profile, night, seed, events, deviceId, fit } = setup;
  const fitting = phase === 'fitting';
  const config = useMemo(
    () =>
      // In the fitting room the same sleeper sits awake, and what they are asked to do is all that happens.
      fitting ? configOf({ profile, night: { ...night, awake: true }, seed, events: asked }) : configOf({ profile, night, seed, events }),
    [fitting, asked, profile, night, seed, events]
  );
  const state = useNight(config);
  const lens = useMemo<Lens>(() => ({ device: deviceId, fit, room: night.room }), [deviceId, fit, night.room]);
  const comparable = deviceId !== REFERENCE_DEVICE;
  // In the fitting room the laboratory is always beside the band: the back of the head is where closing the eyes shows.
  const reference = useMemo<Lens | null>(
    // The laboratory's electrodes are glued on: how a band is worn means nothing to them.
    () => ((compare || fitting) && comparable ? { device: REFERENCE_DEVICE, fit: AS_DESIGNED, room: night.room } : null),
    [compare, fitting, comparable, night.room]
  );
  const lastAsked = asked.at(-1);

  /** Another setup. What was said about the last one no longer holds. */
  const change = (next: Setup): void => {
    setSetup(next);
    setWord(null);
    setStartAt(0);
  };

  /** Puts the night's link in the address bar and, where the browser allows, on the clipboard. */
  const share = (): void => {
    const link = linkOf(setup, { time: moment.current, compare: compare && comparable });
    history.replaceState(null, '', link);
    const address = location.origin + location.pathname + link;
    setWord('The link to this night is in the address bar.');
    navigator.clipboard?.writeText(address).then(
      () => setWord('A link to this night was copied.'),
      () => undefined
    );
  };
  // Seeds for "another night": counted on from the one in use, so that asking twice gives two nights.
  const freshSeed = (): number => (setup.seed + 1) % 0x100000000;

  return (
    <>
      <div className="absolute top-0 right-0 z-10 flex items-center gap-2.5 p-5">
        {word && (
          <p role="status" className="max-w-[340px] rounded-2xl bg-night px-3.5 py-2 text-label text-fg-soft" data-word="">
            {word}
          </p>
        )}
        {comparable && phase === 'night' && (
          <SceneGlassButton
            aria-label="Compare with the sleep laboratory"
            aria-pressed={compare}
            onClick={() => setCompare(!compare)}
            className={compare ? 'text-accent' : ''}
          >
            <Icon as={Layers2} />
          </SceneGlassButton>
        )}
        {phase === 'night' && (
          <SceneGlassButton aria-label="Copy a link to this night" onClick={share}>
            <Icon as={Link2} />
          </SceneGlassButton>
        )}
        <SceneGlassButton
          aria-label="Settings"
          aria-haspopup="dialog"
          aria-expanded={sheet === 'settings'}
          onClick={() => setSheet('settings')}
        >
          <Icon as={Settings} />
        </SceneGlassButton>
      </div>

      <section
        aria-label="The night"
        className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 p-3"
        data-workbench=""
        data-sleeper={setup.sleeperId}
        data-age={setup.profile.age}
        data-seed={setup.seed}
        data-device={deviceId}
        data-phase={phase}
        data-nights={state.status === 'ready' ? state.made : 0}
      >
        {phase === 'sleeper' ? (
          <WhoSleeps
            onChoose={(id) => {
              setSetup((now) => withSleeper(now, id));
              setPhase('band');
            }}
          />
        ) : phase === 'band' ? (
          <PutOnBand setup={setup} onFit={() => setPhase('fitting')} onOtherBand={() => setSheet('band')} />
        ) : state.status === 'ready' ? (
          <NightDeck
            // The fitting room and the night each start their own clock, as does a night of another length.
            key={`${phase} ${state.night.view.duration}`}
            night={state.night}
            client={state.client}
            lens={lens}
            reference={reference}
            settled={state.settled}
            height={deck}
            onResize={setDeck}
            onSound={(at, loudnessDb) => setSetup((now) => withEvent(now, { kind: 'sound', at, loudnessDb }))}
            autoplay={fitting ? 1 : first ? FIRST_SPEED : undefined}
            startAt={fitting ? 0 : startAt}
            onTime={(time) => {
              if (!fitting) moment.current = time;
            }}
            fitting={
              fitting
                ? {
                    name: castMember(setup.sleeperId).name,
                    last: lastAsked ? { kind: lastAsked.kind, at: lastAsked.at } : null,
                    onAsk: (kind, at) => setAsked((now) => [...now, { kind, at }]),
                    onGoodNight: () => {
                      markVisited();
                      setAsked([]);
                      setFirst(true);
                      setPhase('night');
                    }
                  }
                : null
            }
          />
        ) : (
          <div
            className="grid place-items-center rounded-[22px] border border-line bg-night px-6 text-center"
            style={{ height: `${deck * 100}dvh` }}
            role="status"
          >
            {state.status === 'loading' ? (
              <p className="text-body text-fg-2">Making the night.</p>
            ) : (
              <div>
                <p className="text-body text-fg">The night could not be made.</p>
                <p className="mt-1 text-small text-fg-2">{state.message} Reload the page to try again.</p>
              </div>
            )}
          </div>
        )}
        {phase === 'night' && (
          <div className="flex justify-center">
            <Dock<SheetId>
              items={DOCK}
              open={sheet === 'settings' ? null : sheet}
              onOpen={(id) => {
                setSheetAt(moment.current);
                setSheet(id);
              }}
            />
          </div>
        )}
      </section>

      <SleeperSheet open={sheet === 'sleeper'} onClose={() => setSheet(null)} setup={setup} onChange={change} />
      <BandSheet
        open={sheet === 'band'}
        onClose={() => setSheet(null)}
        setup={setup}
        onChange={change}
        contact={
          state.status === 'ready' && sheet === 'band'
            ? { at: clockText(night.bedtime, sheetAt), electrodes: state.night.view.contact(lens, sheetAt) }
            : null
        }
      />
      <NightSheet open={sheet === 'night'} onClose={() => setSheet(null)} setup={setup} onChange={change} freshSeed={freshSeed} />
      <SettingsSheet
        open={sheet === 'settings'}
        onClose={() => setSheet(null)}
        fingerprint={state.status === 'ready' ? state.client.fingerprint : undefined}
      />
    </>
  );
}

/** How loud the sound is that the transport makes: a door shut in the next room. */
const SOUND_DB = 65;
const HEARD_WORDS: Readonly<Record<number, string>> = {
  [HEARD.nothing]: 'the sleeper did not stir',
  [HEARD.kComplex]: 'it called up a K-complex',
  [HEARD.arousal]: 'it brought an arousal',
  [HEARD.awakening]: 'it woke the sleeper',
  [HEARD.awake]: 'the sleeper was awake'
};

interface NightDeckProps {
  night: OpenNight;
  client: EngineClient;
  lens: Lens;
  /** The laboratory's view of the same night, when the band is being compared with it. */
  reference: Lens | null;
  /** False while a newer night is being made and this one is still on show. */
  settled: boolean;
  /** The share of the window's height the traces take. */
  height: number;
  onResize(height: number): void;
  onSound(at: number, loudnessDb: number): void;
  /** Starts the clock running as the deck appears, at this many seconds of the night for each second. */
  autoplay?: number | undefined;
  /** The moment the deck opens on, and where it is told of every moment it moves to. */
  startAt: number;
  onTime(time: number): void;
  /** In the fitting room: who sits there, what they were last asked, and how to ask and to say good night. */
  fitting: {
    name: string;
    last: { kind: UserEventKind; at: number } | null;
    onAsk(kind: UserEventKind, at: number): void;
    onGoodNight(): void;
  } | null;
}

function NightDeck({
  night,
  client,
  lens,
  reference,
  settled,
  height,
  onResize,
  onSound,
  autoplay,
  startAt,
  onTime,
  fitting
}: NightDeckProps) {
  const { view } = night;
  const clock = useRef(createClock(view.duration, Math.min(startAt, view.duration)));
  const [time, setTime] = useState(clock.current.time);
  useEffect(() => onTime(time));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  // How the page is looked at: its length, how tall the traces are, and whether what happened is marked.
  const [pageSeconds, setPageSeconds] = useState<(typeof PAGES)[number]>(30);
  const [gain, setGain] = useState<number>(1);
  const [marked, setMarked] = useState(true);

  // In the fitting room time runs as it does on the wall, from the moment the band is on; and a
  // first night starts running by itself.
  useEffect(() => {
    if (autoplay === undefined) return;
    clock.current.setSpeed(autoplay);
    clock.current.play();
    setSpeed(autoplay);
    setPlaying(true);
  }, [autoplay]);

  // While the night plays, the clock is told how much real time has passed, once a frame. At rest
  // nothing runs.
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

  const timeline = useMemo(() => view.timeline(), [view]);
  const from = pageStart(Math.min(time, view.duration - 1e-3), pageSeconds);
  const device = deviceById(lens.device);
  // Each channel with the contact of the worse of its two electrodes, as the page begins.
  const channels = useMemo<TraceChannel[]>(() => {
    const order: ContactState[] = ['good', 'fair', 'poor', 'off'];
    const touching = new Map(view.contact(lens, from).map((one) => [one.place, one.state]));
    return device.channels.map(({ label, kind, unit, rate, plus, minus }) => {
      const channel: TraceChannel = { label, kind, unit, rate };
      if (kind === 'head' && plus && minus) {
        const [a, b] = [touching.get(plus) ?? 'good', touching.get(minus) ?? 'good'];
        channel.contact = order.indexOf(a) > order.indexOf(b) ? a : b;
      }
      return channel;
    });
  }, [device, view, lens, from]);
  const beside = useMemo(
    () =>
      reference && {
        lens: reference,
        channels: deviceById(reference.device)
          .channels.filter((channel) => REFERENCE_CHANNELS.includes(channel.label))
          .map(({ label, kind, unit, rate }): TraceChannel => ({ label, kind, unit, rate, reference: true }))
      },
    [reference]
  );
  const bedtime = view.config.night.bedtime;
  const epoch = Math.min(timeline.stages.length - 1, Math.floor(time / 30));
  const stage = timeline.stages[epoch] ?? 'W';
  const nextRem = nextStart(timeline.stages, 'R', time);

  // What happened on the page, by the engine's own account, and what the last sound did.
  const marks = useMemo<TraceMark[]>(
    () =>
      view
        .events({ from, to: from + pageSeconds }, ['spindle', 'k-complex', 'arousal', 'cue'])
        .map(({ id, kind, start, duration }) => ({ id, kind: kind as TraceMark['kind'], start, duration })),
    [view, from, pageSeconds]
  );
  const sounds = useMemo(() => view.events({ from: 0, to: view.duration }, ['cue']), [view]);
  const ticks = useMemo(() => sounds.map(({ start }) => ({ time: start })), [sounds]);
  const lastSound = sounds.at(-1);

  const seek = (to: number): void => {
    clock.current.seek(to);
    setTime(clock.current.time);
  };

  // The edge between the scene and the traces can be dragged, or moved with the arrow keys.
  const resizeTo = (share: number): void => onResize(Math.min(DECK.most, Math.max(DECK.least, share)));

  return (
    <>
      {/* What the page is, in words, and the page itself: both on the deck's own opaque ground. */}
      <div
        className={`flex flex-col overflow-hidden rounded-[22px] border border-line bg-night transition-opacity duration-200 ${settled ? '' : 'opacity-60'}`}
        style={{ height: `${height * 100}dvh` }}
        aria-busy={!settled}
        data-deck=""
      >
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Height of the traces"
          aria-valuemin={Math.round(DECK.least * 100)}
          aria-valuemax={Math.round(DECK.most * 100)}
          aria-valuenow={Math.round(height * 100)}
          tabIndex={0}
          className="group flex h-3 shrink-0 cursor-row-resize touch-none items-center justify-center"
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={(event) => {
            if (event.buttons === 1) resizeTo(1 - event.clientY / window.innerHeight - 0.14);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') resizeTo(height + DECK.step);
            else if (event.key === 'ArrowDown') resizeTo(height - DECK.step);
            else return;
            event.preventDefault();
          }}
        >
          <span className="h-1 w-10 rounded-full bg-track group-hover:bg-line-strong" />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle px-3 pb-1.5">
          <p className="min-w-[240px] flex-1 text-label text-fg-2" data-epoch-rule="">
            <span className="font-medium text-fg tabular-nums">Epoch {epoch + 1}</span> · {timeline.rules[epoch]}
            {fitting?.last && (
              <span data-last-asked="">
                {' '}
                · Asked at {clockText(bedtime, fitting.last.at)}: {fitting.name}{' '}
                {CHECKS.find((check) => check.kind === fitting.last!.kind)?.done}.
              </span>
            )}
            {lastSound && (
              <span data-last-sound="">
                {' '}
                · A sound of {Math.round(lastSound.values.loudness!)} dB at {clockText(bedtime, lastSound.values.at!)}:{' '}
                {HEARD_WORDS[lastSound.values.outcome!]}.
              </span>
            )}
          </p>
          <div className="flex items-center gap-1.5 text-label" data-deck-tools="">
            <div role="radiogroup" aria-label="Length of a page" className="flex rounded-full bg-track p-0.5">
              {PAGES.map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  role="radio"
                  aria-checked={pageSeconds === seconds}
                  onClick={() => setPageSeconds(seconds)}
                  className={`h-9 rounded-full px-3 font-medium tabular-nums ${pageSeconds === seconds ? 'bg-tab-active text-fg' : 'text-fg-2 hover:text-fg'}`}
                >
                  {seconds} s
                </button>
              ))}
            </div>
            <div role="group" aria-label="Height of the traces" className="flex items-center rounded-full bg-track p-0.5">
              <button
                type="button"
                aria-label="Draw the traces smaller"
                disabled={gain <= GAINS[0]}
                onClick={() => setGain(GAINS[Math.max(0, GAINS.indexOf(gain as (typeof GAINS)[number]) - 1)]!)}
                className="grid size-9 place-items-center rounded-full text-fg hover:bg-track-raised disabled:opacity-40"
              >
                <Icon as={Minus} size={16} />
              </button>
              <span className="w-9 text-center font-medium text-fg-soft tabular-nums" aria-live="polite">
                {gain}×
              </span>
              <button
                type="button"
                aria-label="Draw the traces larger"
                disabled={gain >= GAINS[GAINS.length - 1]!}
                onClick={() => setGain(GAINS[Math.min(GAINS.length - 1, GAINS.indexOf(gain as (typeof GAINS)[number]) + 1)]!)}
                className="grid size-9 place-items-center rounded-full text-fg hover:bg-track-raised disabled:opacity-40"
              >
                <Icon as={Plus} size={16} />
              </button>
            </div>
            <button
              type="button"
              aria-pressed={marked}
              aria-label="Mark what happened: spindles, K-complexes, arousals, sounds"
              onClick={() => setMarked(!marked)}
              className={`grid size-10 place-items-center rounded-full ${marked ? 'bg-tab-active text-fg' : 'bg-track text-fg-2 hover:text-fg'}`}
            >
              <Icon as={Tag} size={16} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1">
          <TraceDeck
            client={client}
            lens={lens}
            channels={channels}
            reference={beside}
            from={from}
            seconds={pageSeconds}
            time={time}
            night={night}
            marks={marked ? marks : []}
            live={fitting !== null}
            gain={gain}
            summary={`Traces of the ${channels.length} channels of the device (${device.name})${beside ? `, with ${beside.channels.length} channels of a sleep laboratory under them for comparison` : ''}, from ${clockText(bedtime, from)} for ${pageSeconds} seconds. Epoch ${epoch + 1}, stage ${STAGE_WORDS[stage] ?? stage}.`}
          />
        </div>
      </div>
      {fitting ? (
        <Checks name={fitting.name} onAsk={(kind) => fitting.onAsk(kind, time)} onGoodNight={fitting.onGoodNight} />
      ) : (
        <Transport
          stages={timeline.stages}
          ticks={ticks}
          duration={view.duration}
          time={time}
          playing={playing}
          speed={speed}
          clock={clockText(bedtime, time)}
          stage={stage}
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
          onNextRem={nextRem === null ? undefined : () => seek(nextRem)}
          onSound={() => onSound(time, SOUND_DB)}
        />
      )}
    </>
  );
}
