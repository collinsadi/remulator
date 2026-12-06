import { deviceById, type UserEvent } from '@remulator/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EngineClient, OpenNight } from '@/engine/client';
import { createClock } from '@/session/clock';
import { clockText, pageStart, type TraceChannel } from '@/traces/layout';
import { TraceDeck, type TraceMark } from '@/traces/TraceDeck';
import { nextStart } from '@/transport/ribbon';
import { Transport } from '@/transport/Transport';
import { FIRST_NIGHT, LAB_LENS } from './defaults';
import { useNight } from './useNight';

const PAGE_SECONDS = 30;
const STAGE_WORDS: Readonly<Record<string, string>> = { W: 'wake', N1: 'N1', N2: 'N2', N3: 'N3', R: 'REM' };

/** The workbench: the night's ribbon and a page of its traces, over the scene. */
export default function Workbench() {
  const { state, add } = useNight(FIRST_NIGHT);
  return (
    <section aria-label="The night" className="absolute inset-x-0 bottom-0 z-10 flex h-[64vh] min-h-[320px] flex-col gap-2 p-3">
      {state.status === 'ready' ? (
        <NightDeck night={state.night} client={state.client} onEvent={add} />
      ) : (
        <div className="grid min-h-0 flex-1 place-items-center rounded-[22px] border border-line bg-night px-6 text-center" role="status">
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
    </section>
  );
}

/** How loud the sound is that the transport makes: a door shut in the next room. */
const SOUND_DB = 65;
const HEARD: readonly string[] = [
  'the sleeper did not stir',
  'it called up a K-complex',
  'it brought an arousal',
  'it woke the sleeper',
  'the sleeper was awake'
];

function NightDeck({ night, client, onEvent }: { night: OpenNight; client: EngineClient; onEvent(event: UserEvent): void }) {
  const { view } = night;
  const clock = useRef(createClock(view.duration));
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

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
  const channels = useMemo<TraceChannel[]>(
    () => deviceById(LAB_LENS.device).channels.map(({ label, kind, unit, rate }) => ({ label, kind, unit, rate })),
    []
  );
  const bedtime = view.config.night.bedtime;
  const epoch = Math.min(timeline.stages.length - 1, Math.floor(time / 30));
  const stage = timeline.stages[epoch] ?? 'W';
  const from = pageStart(Math.min(time, view.duration - 1e-3), PAGE_SECONDS);
  const nextRem = nextStart(timeline.stages, 'R', time);

  // What happened on the page, by the engine's own account, and what the last sound did.
  const marks = useMemo<TraceMark[]>(
    () =>
      view
        .events({ from, to: from + PAGE_SECONDS }, ['spindle', 'k-complex', 'arousal', 'cue'])
        .map(({ id, kind, start, duration }) => ({ id, kind: kind as TraceMark['kind'], start, duration })),
    [view, from]
  );
  const sounds = useMemo(() => view.events({ from: 0, to: view.duration }, ['cue']), [view]);
  const ticks = useMemo(() => sounds.map(({ start }) => ({ time: start })), [sounds]);
  const lastSound = sounds.at(-1);

  const seek = (to: number): void => {
    clock.current.seek(to);
    setTime(clock.current.time);
  };

  return (
    <>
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
        onSound={() => onEvent({ kind: 'sound', at: time, loudnessDb: SOUND_DB })}
      />
      {/* What the page is, in words, and the page itself: both on the deck's own opaque ground. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-line bg-night">
        <p className="shrink-0 border-b border-line-subtle px-3 py-1.5 text-label text-fg-2" data-epoch-rule="">
          <span className="font-medium text-fg tabular-nums">Epoch {epoch + 1}</span> · {timeline.rules[epoch]}
          {lastSound && (
            <span data-last-sound="">
              {' '}
              · A sound of {Math.round(lastSound.values.loudness!)} dB at {clockText(bedtime, lastSound.values.at!)}:{' '}
              {HEARD[lastSound.values.outcome!]}.
            </span>
          )}
        </p>
        <div className="min-h-0 flex-1">
          <TraceDeck
            client={client}
            lens={LAB_LENS}
            channels={channels}
            from={from}
            seconds={PAGE_SECONDS}
            time={time}
            night={night}
            marks={marks}
            summary={`Traces of ${channels.length} channels of a sleep laboratory, from ${clockText(bedtime, from)} for ${PAGE_SECONDS} seconds. Epoch ${epoch + 1}, stage ${STAGE_WORDS[stage] ?? stage}.`}
          />
        </div>
      </div>
    </>
  );
}
