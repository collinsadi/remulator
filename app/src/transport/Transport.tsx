import type { Stage } from '@remulator/engine';
import { PLAIN_STAGES } from '@/explain/plain';
import { useFirst } from '@/session/levels';
import { BellRing, ChevronsRight, Pause, Play, Plus, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { SceneGlass } from '@/glass/SceneGlass';
import { GLASS_TINT } from '@/lib/surfaces';
import { SPEEDS } from '@/session/clock';
import { Happen } from './Happen';
import type { Happening } from './happenings';
import { drawRibbon, ribbonColours, timeAt, type RibbonTick } from './ribbon';

interface TransportProps {
  /** The stage of each 30 seconds of the night. */
  stages: readonly string[];
  /** What the visitor did to the night, to mark on the ribbon. */
  ticks: readonly RibbonTick[];
  /** The seconds of the night at which a clock hour falls: each gets a faint line on the ribbon. */
  hours?: readonly number[];
  duration: number;
  time: number;
  playing: boolean;
  speed: number;
  /** The time of day at the playhead, and the stage there. */
  clock: string;
  stage: string;
  onPlay(): void;
  onPause(): void;
  onSpeed(speed: number): void;
  onSeek(time: number): void;
  /** Jumps to the start of the next REM period. Left out when there is none ahead. */
  onNextRem?: () => void;
  /** Makes a sound in the sleeper's room at the playhead. */
  onSound(): void;
  /** What else can be made to happen at the playhead, and the making of one of them. */
  happenings: readonly Happening[];
  onHappen(happening: Happening): void;
  /** True while the page plays what the room sounds like. It never does before this is pressed. */
  listening: boolean;
  onListen(): void;
}

/** The night's ribbon with its playhead, and the controls that move through it. */
export function Transport({
  stages,
  ticks,
  hours,
  duration,
  time,
  playing,
  speed,
  clock,
  stage,
  onPlay,
  onPause,
  onSpeed,
  onSeek,
  onNextRem,
  onSound,
  happenings,
  onHappen,
  listening,
  onListen
}: TransportProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const height = 44;

  useEffect(() => {
    const element = frame.current!;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current!;
    if (width === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    element.width = Math.round(width * ratio);
    element.height = Math.round(height * ratio);
    const context = element.getContext('2d', { alpha: false })!;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawRibbon(context, stages, width, height, ribbonColours(element), ticks, duration, hours);
  }, [stages, ticks, duration, width, hours]);

  const seekFrom = (clientX: number): void => {
    const box = frame.current!.getBoundingClientRect();
    onSeek(timeAt(clientX - box.left, box.width, duration));
  };
  const nextSpeed = SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!;
  // The bar is one body of glass. What it holds are flat fills, so the scene is blurred once.
  const row = 'grid size-11 shrink-0 place-items-center rounded-full bg-track text-fg hover:bg-track-raised';

  // A stage is said in plain words to a beginner, with its letter after, and by its letter to an expert.
  const inWords = useFirst('stages') === 'words';
  const plain = inWords && stage in PLAIN_STAGES ? PLAIN_STAGES[stage as Stage] : null;
  const said = plain ? `${plain} (${stage})` : stage;
  const asks = useId();
  // The list of what can be made to happen, open over the plus or not. Closed, the focus is back on the plus.
  const [listed, setListed] = useState(false);
  const plus = useRef<HTMLButtonElement>(null);
  const shut = useCallback((): void => {
    setListed(false);
    plus.current?.focus();
  }, []);
  return (
    <div className="relative w-full">
      {listed && (
        <Happen
          clock={clock}
          items={happenings}
          onChoose={(happening) => {
            shut();
            onHappen(happening);
          }}
          onClose={shut}
        />
      )}
      <SceneGlass
        tint={GLASS_TINT.words}
        className="flex w-full flex-wrap items-center gap-x-2.5 gap-y-2 rounded-[30px] p-2"
        data-transport=""
      >
        <button
          type="button"
          className={row}
          aria-label={playing ? 'Pause' : 'Play'}
          data-action="play"
          onClick={playing ? onPause : onPlay}
        >
          <Icon as={playing ? Pause : Play} />
        </button>
        <button
          type="button"
          className="h-11 w-[68px] shrink-0 rounded-full bg-track text-center text-small font-medium text-fg tabular-nums hover:bg-track-raised"
          aria-label={`Speed: ${speed} times. Change to ${nextSpeed} times`}
          title="How fast the night plays"
          data-action="speed"
          onClick={() => onSpeed(nextSpeed)}
        >
          {speed}×
        </button>
        <div
          ref={frame}
          role="slider"
          tabIndex={0}
          aria-label="Place in the night"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          // While the night plays the words give the speed and the stage, and change only when the
          // stage does: a reader that follows this control would otherwise be told a new time
          // every second. At rest they give the time on the clock.
          aria-valuetext={`${playing ? `Playing at ${speed} times` : clock}, ${said}`}
          // On a narrow screen the ribbon takes a row of its own, under the controls.
          className="relative order-last h-11 min-w-0 basis-full cursor-pointer overflow-hidden rounded-[14px] sm:order-none sm:flex-1 sm:basis-0"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            seekFrom(event.clientX);
          }}
          onPointerMove={(event) => {
            if (event.buttons === 1) seekFrom(event.clientX);
          }}
          onKeyDown={(event) => {
            const step = event.shiftKey ? 300 : 30;
            if (event.key === 'ArrowRight') onSeek(Math.min(duration, time + step));
            else if (event.key === 'ArrowLeft') onSeek(Math.max(0, time - step));
            else if (event.key === 'Home') onSeek(0);
            else if (event.key === 'End') onSeek(duration);
            else return;
            event.preventDefault();
          }}
        >
          <canvas ref={canvas} aria-hidden className="block h-full w-full" data-glass-skip="" />
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-fg"
            style={{ left: `${(time / duration) * 100}%` }}
          />
        </div>
        {/* Words sit on an opaque ground of their own, as the ribbon does: glass is for symbols. */}
        {/* Pressed, it says what the stage is. */}
        <button
          type="button"
          data-ask={`stage:${stage}`}
          data-asks=""
          // Its name is what it shows, the time and the stage; what a press does is said after it.
          aria-describedby={asks}
          className={`ml-auto flex h-11 w-[104px] shrink-0 flex-col justify-center rounded-[14px] bg-night px-3 text-left text-label leading-[17px] tabular-nums sm:ml-0 ${inWords ? 'sm:w-[148px]' : ''}`}
          data-stage-said={inWords ? 'words' : 'letters'}
        >
          <span className="font-medium text-fg">{clock}</span>
          {/* In words there is room for the letter beside them only where the row is wide. */}
          <span className="truncate text-fg-2">
            {plain ? (
              <>
                {plain}
                <span className="max-sm:hidden"> ({stage})</span>
              </>
            ) : (
              stage
            )}
          </span>
          <span id={asks} hidden>
            Says what this stage is.
          </span>
        </button>
        {/* The loudspeaker is the page's own sound: what the room sounds like, off until this is pressed. */}
        {/* On a screen as narrow as a phone it stays behind the search: the bar holds two rows there, and no more. */}
        <button
          type="button"
          className={`${row} max-sm:hidden`}
          aria-label="Listen to the room"
          aria-pressed={listening}
          title={
            listening && (!playing || speed !== 1)
              ? 'The room is heard while the night plays at its own speed'
              : 'Hear the sleeper’s room: the breath, a snore, a sound you make'
          }
          data-action="listen"
          onClick={onListen}
        >
          <Icon as={listening ? Volume2 : VolumeX} />
        </button>
        {/* A bell, not a loudspeaker: this makes a sound in the sleeper's room, and has nothing to do with the page's own volume. */}
        <button
          type="button"
          className={row}
          aria-label="Make a sound in the room, here"
          title="Make a sound in the sleeper's room, at this moment of the night"
          data-action="sound"
          onClick={onSound}
        >
          <Icon as={BellRing} />
        </button>
        {/* The plus lists everything else that can happen at this moment: a breath that stops, a leg that kicks, the mask. */}
        {/* On a screen as narrow as a phone each of them is behind the search. */}
        <button
          ref={plus}
          type="button"
          className={`${row} max-sm:hidden`}
          aria-label="Make something happen, here"
          aria-haspopup="menu"
          aria-expanded={listed}
          title="Make something happen at this moment of the night"
          data-opens="happen"
          onClick={() => setListed(!listed)}
        >
          <Icon as={Plus} />
        </button>
        <button
          type="button"
          className={`${row} disabled:opacity-40`}
          aria-label="Next REM period"
          title="Go to the next REM period"
          data-action="next-rem"
          disabled={!onNextRem}
          onClick={onNextRem}
        >
          <Icon as={ChevronsRight} />
        </button>
      </SceneGlass>
    </div>
  );
}
