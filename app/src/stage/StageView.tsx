import { useEffect, useRef, useState } from 'react';
import { sceneDrew } from './activity';
import type { Stage, StageOptions } from './stage';

/** What the page shows behind everything: a still at once, then the live scene over it. */
type Showing = 'poster' | 'live' | 'still';

/** The canvas carries its stage, so a test can ask it what it has drawn. */
export type StageCanvas = HTMLCanvasElement & { stage?: Stage };

/** How long the live scene takes to come in over the still. */
const FADE_MS = 700;

interface StageViewProps {
  /** Keeps the scene moving. At rest nothing is drawn. */
  motion?: boolean;
  populate?: StageOptions['populate'];
}

export function StageView({ motion = false, populate }: StageViewProps) {
  const canvas = useRef<StageCanvas>(null);
  const copy = useRef<HTMLCanvasElement>(null);
  const [showing, setShowing] = useState<Showing>('poster');
  // Once the live scene has fully come in, the still beneath it is no longer needed.
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const element = canvas.current!;
    let stage: Stage | undefined;
    let stopCopy: (() => void) | undefined;
    let settle: ReturnType<typeof setTimeout> | undefined;
    let left = false;

    // The 3D loads apart from the page, which is usable without it.
    Promise.all([import('./stage'), import('./scene-copy')])
      .then(async ([{ createStage }, { keepSceneCopy }]) => {
        const made = await createStage({ canvas: element, populate });
        if (left) return made.dispose();
        stage = made;
        element.stage = made;
        made.onFrame(sceneDrew);
        // With the plain look no glass is drawn, so nothing needs a copy of the scene.
        if (!document.documentElement.hasAttribute('data-plain') && copy.current) {
          stopCopy = keepSceneCopy({ stage: made, source: element, copy: copy.current });
        }
        const stop = made.onFrame(() => {
          stop();
          setShowing('live');
          settle = setTimeout(() => setSettled(true), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FADE_MS);
        });
        made.setMotion(motion);
        made.invalidate();
      })
      // No WebGPU and no WebGL 2, or the 3D did not arrive: the still stays, and nothing is broken.
      .catch(() => !left && setShowing('still'));

    return () => {
      left = true;
      clearTimeout(settle);
      stopCopy?.();
      element.stage = undefined;
      stage?.dispose();
    };
  }, [motion, populate]);

  return (
    <div className="absolute inset-0" data-stage={showing}>
      <img src="./poster.webp" alt="" className={`absolute inset-0 size-full object-cover ${settled ? 'invisible' : ''}`} />
      {/* What the glass reads: a copy of each finished frame. It lies under the scene, never seen. */}
      <canvas ref={copy} aria-hidden className={`absolute inset-0 size-full ${settled ? '' : 'opacity-0'}`} />
      <canvas
        ref={canvas}
        aria-hidden
        data-own-context=""
        data-glass-skip=""
        className={`absolute inset-0 size-full transition-opacity duration-700 ease-out-soft ${showing === 'live' ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}
