// The bar a night is scored from, in place of the transport: the five stages to say of the page on
// show, the way back and on, the stretch's own ribbon of what has been said so far, and a hint, a
// way to mark an event, an undo, the grade and the way out. Nothing on it says what the engine scored.
import type { Stage } from '@remulator/engine';
import { ChevronLeft, ChevronRight, ClipboardCheck, Highlighter, Lightbulb, Undo2, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '@/components/Icon';
import { PLAIN_STAGES } from '@/explain/plain';
import { SceneGlass } from '@/glass/SceneGlass';
import { GLASS_TINT } from '@/lib/surfaces';
import { drawRibbon, ribbonColours } from '@/transport/ribbon';
import { radioKeys, radioStop } from '@/ui/radio-keys';

/** The five stages a page can be given, each with the key that gives it. */
export const SAYABLE: readonly { stage: Stage; key: string }[] = [
  { stage: 'W', key: 'w' },
  { stage: 'N1', key: '1' },
  { stage: 'N2', key: '2' },
  { stage: 'N3', key: '3' },
  { stage: 'R', key: 'r' }
];

interface ScoreBarProps {
  /** The stage said of each page of the stretch, in order: '' for one not yet scored. */
  said: readonly (Stage | '')[];
  /** The page on show, counted from the stretch's first. */
  at: number;
  /** The time of day at the page on show. */
  clock: string;
  onSay(stage: Stage): void;
  /** Goes to a page of the stretch, counted from its first. */
  onGo(page: number): void;
  /** Gives the next step of the hint for the page on show: left out where all three are given. */
  onHint?: (() => void) | undefined;
  /** How many steps of the hint for the page on show are given. */
  hinted: number;
  /** Opens the way to mark an event on the page on show. */
  onMark(): void;
  /** How many events are marked on the page on show. */
  marked: number;
  /** Takes back the last stage said or event marked: left out where there is none to take back. */
  onUndo?: (() => void) | undefined;
  /** Grades what has been said: left out until a page has been scored. */
  onGrade?: (() => void) | undefined;
  onStop(): void;
}

export function ScoreBar({ said, at, clock, onSay, onGo, onHint, hinted, onMark, marked, onUndo, onGrade, onStop }: ScoreBarProps) {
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
  // The stretch's ribbon holds what has been said, and nothing else: a page not yet scored is left dark.
  const shown = said.join(' ');
  useEffect(() => {
    const element = canvas.current!;
    if (width === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    element.width = Math.round(width * ratio);
    element.height = Math.round(height * ratio);
    const context = element.getContext('2d', { alpha: false })!;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawRibbon(context, shown.split(' '), width, height, ribbonColours(element));
  }, [shown, width]);

  const pages = said.length;
  const scored = said.filter(Boolean).length;
  const here = said[at] ?? '';
  const pageAt = (clientX: number): number => {
    const box = frame.current!.getBoundingClientRect();
    return Math.min(pages - 1, Math.max(0, Math.floor(((clientX - box.left) / box.width) * pages)));
  };
  // While the focus is in the bar its keys are its own, whether or not single keys do things elsewhere on the page.
  const keys = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    const sayable = SAYABLE.find((one) => one.key === key);
    if (sayable) onSay(sayable.stage);
    else if (key === 'h' && onHint) onHint();
    else if (key === 'e') onMark();
    else if (key === 'z' && onUndo) onUndo();
    else if (key === 'g' && onGrade) onGrade();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  // The bar is one body of glass. What it holds are flat fills, so the scene is blurred once.
  const row = 'grid size-11 shrink-0 place-items-center rounded-full bg-track text-fg hover:bg-track-raised disabled:opacity-40';
  return (
    <SceneGlass
      tint={GLASS_TINT.words}
      className="flex w-full flex-wrap items-center gap-x-2.5 gap-y-2 rounded-[30px] p-2"
      data-score-bar=""
      data-scored={scored}
      onKeyDown={keys}
    >
      <button type="button" className={row} aria-label="The page before" data-action="back" disabled={at <= 0} onClick={() => onGo(at - 1)}>
        <Icon as={ChevronLeft} />
      </button>
      {/* Choosing a stage says it of the page and goes on to the next: the arrows only move between them. The letters
          are words, and sit on an opaque ground of their own. */}
      <div
        role="radiogroup"
        aria-label="The stage of this page"
        className="flex shrink-0 gap-1 rounded-full bg-night p-0.5"
        onKeyDown={(event) => radioKeys(event, { choose: false })}
      >
        {SAYABLE.map(({ stage, key }, index) => (
          <button
            key={stage}
            type="button"
            role="radio"
            aria-checked={here === stage}
            tabIndex={radioStop(here === stage, index === 0, here !== '')}
            aria-label={`${PLAIN_STAGES[stage]} (${stage})`}
            title={`${PLAIN_STAGES[stage]} (${stage}). Key: ${key.toUpperCase()}`}
            data-say={stage}
            onClick={() => onSay(stage)}
            className={`h-11 min-w-11 rounded-full px-2.5 text-small font-medium tabular-nums sm:h-10 ${here === stage ? 'bg-tab-active text-fg' : 'text-fg-2 hover:text-fg'}`}
          >
            {stage}
          </button>
        ))}
      </div>
      <button
        type="button"
        className={row}
        aria-label="The page after"
        data-action="forward"
        disabled={at >= pages - 1}
        onClick={() => onGo(at + 1)}
      >
        <Icon as={ChevronRight} />
      </button>
      <div
        ref={frame}
        role="slider"
        tabIndex={0}
        aria-label="Page of the stretch"
        aria-valuemin={1}
        aria-valuemax={pages}
        aria-valuenow={at + 1}
        aria-valuetext={`Page ${at + 1} of ${pages}, ${here ? `scored ${here}` : 'not yet scored'}`}
        // On a narrow screen the ribbon takes a row of its own, under the controls.
        className="relative order-last h-11 min-w-0 basis-full cursor-pointer overflow-hidden rounded-[14px] sm:order-none sm:flex-1 sm:basis-0"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          onGo(pageAt(event.clientX));
        }}
        onPointerMove={(event) => {
          if (event.buttons === 1) onGo(pageAt(event.clientX));
        }}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 10 : 1;
          if (event.key === 'ArrowRight') onGo(Math.min(pages - 1, at + step));
          else if (event.key === 'ArrowLeft') onGo(Math.max(0, at - step));
          else if (event.key === 'Home') onGo(0);
          else if (event.key === 'End') onGo(pages - 1);
          else return;
          event.preventDefault();
        }}
      >
        <canvas ref={canvas} aria-hidden className="block h-full w-full" data-glass-skip="" />
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-fg"
          style={{ left: `${((at + 0.5) / pages) * 100}%` }}
        />
      </div>
      {/* Words sit on an opaque ground of their own, as the ribbon does: glass is for symbols. */}
      <p
        className="flex h-11 w-[148px] shrink-0 flex-col justify-center rounded-[14px] bg-night px-3 text-label leading-[17px] tabular-nums"
        data-score-place=""
      >
        <span className="font-medium text-fg">{clock}</span>
        <span className="text-fg-2">
          {scored} of {pages} scored
        </span>
      </p>
      <button
        type="button"
        className={row}
        aria-label={onHint ? `A hint for this page: step ${hinted + 1} of 3` : 'Every step of the hint is given'}
        title="A hint for this page. Key: H"
        data-action="hint"
        disabled={!onHint}
        onClick={onHint}
      >
        <Icon as={Lightbulb} />
      </button>
      <button
        type="button"
        className={row}
        aria-label={marked > 0 ? `Mark an event on this page: ${marked} marked on it` : 'Mark an event on this page'}
        title="Mark an event on this page: an arousal, an apnea, a hypopnea or a leg movement. Drag across the traces, or Key: E"
        data-action="mark"
        data-marked={marked}
        onClick={onMark}
      >
        <Icon as={Highlighter} />
      </button>
      <button
        type="button"
        className={row}
        aria-label="Take back the last stage said or event marked"
        title="Take back the last stage said or event marked. Key: Z"
        data-action="undo"
        disabled={!onUndo}
        onClick={onUndo}
      >
        <Icon as={Undo2} />
      </button>
      {/* Once every page has a stage, grading is what is left to do: it is the one tinted action. */}
      <button
        type="button"
        className={
          scored === pages && onGrade
            ? 'grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent hover:bg-accent-hover'
            : row
        }
        aria-label="Grade what is scored"
        title="Grade what is scored against the engine’s own stages. Key: G"
        data-action="grade"
        disabled={!onGrade}
        onClick={onGrade}
      >
        <Icon as={ClipboardCheck} />
      </button>
      <button
        type="button"
        className={row}
        aria-label="Stop scoring"
        title="Stop scoring: what is scored is kept"
        data-action="stop-scoring"
        onClick={onStop}
      >
        <Icon as={X} />
      </button>
    </SceneGlass>
  );
}
