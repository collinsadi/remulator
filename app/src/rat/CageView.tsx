// The rat's cage, behind its day, with the rat in it as it is at the playhead: a live scene, drawn by a
// stage of its own that loads apart from the bench. Until it is here, and wherever it cannot be drawn,
// the room is plain and dark, and nothing else is the worse for it.
import { useEffect, useId, useRef, useState } from 'react';
import { lookAgain } from '@/glass/look';
import { keepTier, keptTier, onTier } from '@/lib/tier';
import { drawsAgainBy, onLook, sceneDrew } from '@/stage/activity';
import { onFree } from '@/stage/asked';
import type { CageStage } from '@/stage/cage-stage';
import type { RatShown } from '@/stage/rat';
import { handOn } from '@/stage/hand';

/** How many times the scene is made again after the GPU was taken from the page. After that the room stays plain. */
const MADE_AGAIN = 2;

/** The canvas carries its stage, so a check can ask it what it has drawn. */
export type CageCanvas = HTMLCanvasElement & { stage?: CageStage };

interface CageViewProps {
  /** Whether the day's lights are on at the playhead. */
  lit: boolean;
  /** Whether the rat's implant is tethered, its cable hanging into the cage; if not, its receiver is under the cage. */
  tethered: boolean;
  /** How the rat is at the playhead; with none, the cage is empty. */
  rat: RatShown | null;
}

export function CageView({ lit, tethered, rat }: CageViewProps) {
  const scene = useRef<HTMLDivElement>(null);
  const canvas = useRef<CageCanvas>(null);
  const copy = useRef<HTMLCanvasElement>(null);
  const about = useId();
  const [live, setLive] = useState(false);
  // The scene is made again, on a canvas of its own, each time the GPU is taken from the page.
  const [life, setLife] = useState(0);
  const lives = useRef(0);
  // And whenever a visitor chooses another tier to draw it at. A machine with none is measured for one, once.
  const [tier, setTier] = useState(() => keptTier()?.tier ?? null);
  const drawnAt = useRef(tier);
  useEffect(
    () =>
      onTier(() => {
        const kept = keptTier();
        if (kept?.by !== 'chosen' || kept.tier === drawnAt.current) return;
        drawnAt.current = kept.tier;
        setLive(false);
        setTier(kept.tier);
      }),
    []
  );

  // What the cage is to show, now and whenever its stage is made.
  const asked = useRef({ lit, tethered, rat });
  const stage = useRef<CageStage | null>(null);
  useEffect(() => {
    asked.current = { ...asked.current, lit, tethered };
    stage.current?.setLight(lit ? 1 : 0);
    stage.current?.setTethered(tethered);
  }, [lit, tethered]);
  useEffect(() => {
    asked.current = { ...asked.current, rat };
    stage.current?.setRat(rat);
  }, [rat]);

  useEffect(() => {
    const element = canvas.current!;
    let left = false;
    let made: CageStage | undefined;
    const stops: (() => void)[] = [];
    Promise.all([import('@/stage/cage-stage'), import('@/stage/scene-copy')])
      .then(async ([{ createCageStage }, { keepSceneCopy }]) => {
        // The tier a visitor chose, or the one this machine was given before: with neither, the stage measures.
        const drawAt = tier ?? keptTier()?.tier;
        const one = await createCageStage({
          canvas: element,
          // An address that asks for it has the GPU's time for each frame kept, for the command that measures it.
          measure: new URLSearchParams(location.search).has('measure'),
          ...(drawAt ? { tier: drawAt } : {}),
          onTier: (given) => {
            drawnAt.current = given;
            keepTier({ tier: given, by: 'measured' });
          },
          onLost: () => {
            if (left) return;
            setLive(false);
            if (lives.current >= MADE_AGAIN) return;
            lives.current += 1;
            setLife(lives.current);
          }
        });
        if (left) return one.dispose();
        made = one;
        stage.current = one;
        element.stage = one;
        one.setTethered(asked.current.tethered);
        one.setLight(asked.current.lit ? 1 : 0, true);
        one.setRat(asked.current.rat, true);
        // The glass over the scene is asked to look each time a look is due, and the scene to draw a frame for a look it is owed.
        stops.push(one.onFrame(sceneDrew), onLook(lookAgain));
        drawsAgainBy(() => one.look());
        // With the plain look no glass is drawn, so nothing needs a copy of the scene.
        if (!document.documentElement.hasAttribute('data-plain') && copy.current) {
          stops.push(keepSceneCopy({ stage: one, source: element, copy: copy.current }));
        }
        // The cage is put in the part of the window the day leaves free.
        stops.push(onFree((free) => one.setFree(free)));
        const first = one.onFrame(() => {
          first();
          setLive(true);
          // From the first frame that is seen, the camera can be turned by hand.
          if (scene.current) stops.push(handOn(scene.current, (by) => one.turn(by)));
        });
        one.invalidate();
      })
      // No WebGPU and no WebGL 2, or the 3D did not arrive: the room stays plain, and nothing is broken.
      .catch(() => undefined);
    return () => {
      left = true;
      for (const stop of stops) stop();
      drawsAgainBy(null);
      element.stage = undefined;
      stage.current = null;
      made?.dispose();
    };
  }, [life, tier]);

  return (
    <div
      ref={scene}
      // The live scene can be turned by hand: it takes the focus for the keys that do the same, and no finger on it moves the page.
      className="absolute inset-0 touch-none focus-visible:-outline-offset-2 data-[cage=live]:cursor-grab data-[cage=live]:data-[turning]:cursor-grab"
      data-cage={live ? 'live' : 'plain'}
      {...(live ? { tabIndex: 0, role: 'application', 'aria-label': 'The cage', 'aria-describedby': about } : {})}
    >
      <p id={about} className="sr-only">
        Drag to turn the camera about the cage, and scroll to bring it nearer. With the keyboard: the arrow keys, plus and minus, and Home
        to put it back.
      </p>
      {/* What the glass reads: a copy of each finished frame. It lies under the scene, never seen. */}
      <canvas ref={copy} aria-hidden data-scene-copy="" className={`absolute inset-0 size-full ${live ? '' : 'opacity-0'}`} />
      <canvas
        key={`${life} ${tier ?? ''}`}
        ref={canvas}
        aria-hidden
        data-own-context=""
        data-glass-skip=""
        className={`absolute inset-0 size-full transition-opacity duration-700 ease-out-soft ${live ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}
