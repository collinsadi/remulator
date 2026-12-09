// A night as a ribbon beside its name: where a sheet sets two nights one over the other, on one clock.
import { useEffect, useRef, useState } from 'react';
import type { Stage } from '@remulator/engine';
import { drawRibbon, ribbonColours } from '@/transport/ribbon';

const HEIGHT = 36;

interface NightRibbonProps {
  name: string;
  /** A figure or two of the night, under its name. */
  note?: string | undefined;
  /** The night's stages, one for each epoch: nothing, while the night is being made. */
  stages: readonly Stage[] | null;
  /** The moments something was done to the night, in seconds. */
  marks: readonly number[];
  /** How long the night is, in seconds. */
  seconds: number;
  /** What the ribbon shows, in a sentence, for whoever cannot see it. */
  said: string;
}

export function NightRibbon({ name, note, stages, marks, seconds, said }: NightRibbonProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = frame.current!;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const element = canvas.current;
    if (!element || !stages || width === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    element.width = Math.round(width * ratio);
    element.height = Math.round(HEIGHT * ratio);
    const context = element.getContext('2d', { alpha: false })!;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawRibbon(
      context,
      stages,
      width,
      HEIGHT,
      ribbonColours(element),
      marks.map((time) => ({ time })),
      seconds
    );
  }, [stages, marks, seconds, width]);
  return (
    <div className="flex items-center gap-3 py-1">
      <span className="w-[104px] shrink-0 sm:w-[132px]">
        <span className="block text-label font-medium text-fg">{name}</span>
        {note && <span className="block text-label text-fg-2 tabular-nums">{note}</span>}
      </span>
      <div
        ref={frame}
        role="img"
        aria-label={`${name}: ${said}`}
        data-ribbon={stages ? stages.join('') : undefined}
        className="h-9 min-w-0 flex-1 overflow-hidden rounded-[10px] bg-night"
      >
        {stages && <canvas ref={canvas} aria-hidden className="block h-full w-full" />}
      </div>
    </div>
  );
}
