import { ChevronsRight, Pause, Play, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { SPEEDS } from '@/session/clock';
import { drawRibbon, timeAt, type RibbonColours } from './ribbon';

interface TransportProps {
  /** The stage of each 30 seconds of the night. */
  stages: readonly string[];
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
}

function coloursOf(element: Element): RibbonColours {
  const style = getComputedStyle(element);
  const token = (name: string): string => style.getPropertyValue(name).trim();
  return {
    ground: token('--color-night'),
    rule: token('--color-line-subtle'),
    stage: {
      W: token('--color-stage-wake'),
      R: token('--color-stage-rem'),
      N1: token('--color-stage-n1'),
      N2: token('--color-stage-n2'),
      N3: token('--color-stage-n3')
    }
  };
}

const STAGE_WORDS: Readonly<Record<string, string>> = { W: 'Wake', N1: 'N1', N2: 'N2', N3: 'N3', R: 'REM' };

/** The night's ribbon with its playhead, and the controls that move through it. */
export function Transport({
  stages,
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
  onSound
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
    drawRibbon(context, stages, width, height, coloursOf(element));
  }, [stages, width]);

  const seekFrom = (clientX: number): void => {
    const box = frame.current!.getBoundingClientRect();
    onSeek(timeAt(clientX - box.left, box.width, duration));
  };
  const nextSpeed = SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!;
  const row = 'grid size-10 shrink-0 place-items-center rounded-full bg-pill text-fg hover:bg-tab-active';

  return (
    <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-[22px] border border-line bg-sheet p-2" data-transport="">
      <button type="button" className={row} aria-label={playing ? 'Pause' : 'Play'} onClick={playing ? onPause : onPlay}>
        <Icon as={playing ? Pause : Play} />
      </button>
      <button
        type="button"
        className="h-10 shrink-0 rounded-full bg-pill px-3.5 text-[14px] font-medium text-fg tabular-nums hover:bg-tab-active"
        aria-label={`Speed: ${speed} times. Change to ${nextSpeed} times`}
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
        aria-valuetext={`${clock}, ${STAGE_WORDS[stage] ?? stage}`}
        // On a narrow screen the ribbon takes a row of its own, under the controls.
        className="relative order-last h-11 min-w-0 basis-full cursor-pointer overflow-hidden rounded-xl sm:order-none sm:flex-1 sm:basis-0"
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
      <div className="ml-auto w-[132px] shrink-0 text-right text-[14px] leading-5 tabular-nums sm:ml-0">
        <div className="font-medium text-fg">{clock}</div>
        <div className="text-fg-2">{STAGE_WORDS[stage] ?? stage}</div>
      </div>
      <button type="button" className={row} aria-label="Make a sound in the room, here" onClick={onSound}>
        <Icon as={Volume2} />
      </button>
      <button type="button" className={`${row} disabled:opacity-40`} aria-label="Next REM period" disabled={!onNextRem} onClick={onNextRem}>
        <Icon as={ChevronsRight} />
      </button>
    </div>
  );
}
