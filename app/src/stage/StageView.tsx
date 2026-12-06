import { useEffect, useRef, useState } from 'react';
import type { Stage } from './stage';

/** What the page shows behind everything: a still at once, then the live scene over it. */
type Showing = 'poster' | 'live' | 'still';

/** The canvas carries its stage, so a test can ask it what it has drawn. */
export type StageCanvas = HTMLCanvasElement & { stage?: Stage };

export function StageView() {
  const canvas = useRef<StageCanvas>(null);
  const [showing, setShowing] = useState<Showing>('poster');

  useEffect(() => {
    const element = canvas.current!;
    let stage: Stage | undefined;
    let left = false;

    // The 3D loads apart from the page, which is usable without it.
    import('./stage')
      .then(({ createStage }) => createStage({ canvas: element }))
      .then((made) => {
        if (left) return made.dispose();
        stage = made;
        element.stage = made;
        const stop = made.onFrame(() => {
          stop();
          setShowing('live');
        });
        made.invalidate();
      })
      // No WebGPU and no WebGL 2, or the 3D did not arrive: the still stays, and nothing is broken.
      .catch(() => !left && setShowing('still'));

    return () => {
      left = true;
      element.stage = undefined;
      stage?.dispose();
    };
  }, []);

  return (
    <div className="absolute inset-0" data-stage={showing}>
      <img src="./poster.webp" alt="" className="absolute inset-0 size-full object-cover" />
      <canvas
        ref={canvas}
        aria-hidden
        className={`absolute inset-0 size-full transition-opacity duration-700 ease-out-soft ${showing === 'live' ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}
