import { useEffect, useId, useRef, useState } from 'react';
import { lookAgain } from '@/glass/look';
import { arrivalWords } from '@/workbench/arrival';
import { drawsAgainBy, onLook, sceneDrew } from './activity';
import type { Arriving } from './arriving';
import {
  fileOf,
  onAsked,
  onBand,
  onBody,
  onBrain,
  onClock,
  onContact,
  onFree,
  onInside,
  letArrive,
  onLetArrive,
  onThrough,
  onTurn,
  onView,
  pullBand,
  tellArrival
} from './asked';
import type { AskedSleeper } from './asked';
import { keepTier, keptTier, onTier } from '@/lib/tier';
import { handOn } from './hand';
import { SITE } from '../lib/site';
import { labelBand } from './labels';
import type { Stage, StageOptions } from './stage';
import { waiting } from './waiting';

/** What the page shows behind everything: a still at once, then the live scene over it. */
type Showing = 'poster' | 'live' | 'still';

/** The canvas carries its stage, so a test can ask it what it has drawn. */
export type StageCanvas = HTMLCanvasElement & { stage?: Stage };

/** How long the live scene takes to come in over the still. */
const FADE_MS = 700;
/** How long the still waits for the sleeper to be seated before the live scene comes in without them. */
const SEATED_WITHIN_MS = 8000;
/** How many times the scene is made again after the GPU was taken from the page. After that the still stays. */
const MADE_AGAIN = 2;

interface StageViewProps {
  /** Keeps the scene moving. At rest nothing is drawn. */
  motion?: boolean;
  populate?: StageOptions['populate'];
  /**
   * True where a sleeper will be asked for: the still shows them seated, so the live scene waits
   * until they are before it takes over, and the one is the other.
   */
  seated?: boolean;
}

export function StageView({ motion = false, populate, seated = false }: StageViewProps) {
  const scene = useRef<HTMLDivElement>(null);
  const canvas = useRef<StageCanvas>(null);
  const copy = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const about = useId();
  const [showing, setShowing] = useState<Showing>('poster');
  // Once the live scene has fully come in, the still beneath it is no longer needed.
  const [settled, setSettled] = useState(false);
  // The scene is made again, on a canvas of its own, each time the GPU is taken from the page.
  const [life, setLife] = useState(0);
  const lives = useRef(0);
  // And whenever a visitor chooses another tier to draw it at. A machine with none is measured for one, once.
  const [tier, setTier] = useState(() => keptTier()?.tier ?? null);
  // The tier the scene on show is drawn at, whoever gave it.
  const drawnAt = useRef(tier);
  useEffect(
    () =>
      onTier(() => {
        const kept = keptTier();
        // What the measurement gives is drawn at already: only a visitor's choice of another makes the scene again.
        if (kept?.by !== 'chosen' || kept.tier === drawnAt.current) return;
        drawnAt.current = kept.tier;
        // The still is shown while it is made, as it is when a page opens.
        setShowing('poster');
        setSettled(false);
        setTier(kept.tier);
      }),
    []
  );

  useEffect(() => {
    const element = canvas.current!;
    let stage: Stage | undefined;
    let stopCopy: (() => void) | undefined;
    let stopLooks: (() => void) | undefined;
    let stopAsked: (() => void) | undefined;
    let stopBody: (() => void) | undefined;
    let stopClock: (() => void) | undefined;
    let stopView: (() => void) | undefined;
    let stopTurn: (() => void) | undefined;
    let stopBand: (() => void) | undefined;
    let stopContact: (() => void) | undefined;
    let stopThrough: (() => void) | undefined;
    let stopInside: (() => void) | undefined;
    let stopBrain: (() => void) | undefined;
    let stopLabels: (() => void) | undefined;
    let stopFree: (() => void) | undefined;
    let stopHand: (() => void) | undefined;
    let stopArriving: (() => void) | undefined;
    let stopLetArrive: (() => void) | undefined;
    let settle: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    // A visitor may stop the sleeper's files while they come: the still is then kept until they are asked for after all.
    let held = false;
    let coming = false;
    let resume: (() => void) | undefined;
    // What the scene is waiting for is said on the stage from the first: that it is starting, how
    // much of the sleeper's files has come, that it is being built. Each is said at once: the work
    // that follows holds the page's own thread, and nothing can be put on the screen meanwhile.
    let [live, files, here] = [false, null as Arriving | null, false];
    const say = (): void => {
      if (left) return;
      // Stopped by the visitor: the line beside the buttons says that what is seen is a still.
      if (held) return waiting('scene', null);
      if (files && files.come < files.all) {
        const words = arrivalWords(files.come, files.all);
        return waiting(
          'scene',
          {
            what: 'The 3D scene',
            named: 'Loading the 3D scene',
            share: files.come / files.all,
            seen: words.seen,
            said: words.said,
            stop: { name: 'Stop loading the 3D scene', run: () => letArrive(false) }
          },
          true
        );
      }
      // The files are here, or none were needed: what is left is to build what they hold, and to draw it.
      if (files || !live) return waiting('scene', { what: files || here ? 'Building the 3D scene' : 'Starting the 3D scene' }, true);
      waiting('scene', null);
    };
    say();

    // The 3D loads apart from the page, which is usable without it.
    Promise.all([import('./stage'), import('./scene-copy')])
      .then(async ([{ createStage }, { keepSceneCopy }]) => {
        // An address that asks for it has the GPU's time for each frame kept, for the command that measures it.
        // The tier a visitor chose, or the one this machine was given before: with neither, the stage measures.
        const drawAt = tier ?? keptTier()?.tier;
        const made = await createStage({
          canvas: element,
          populate,
          measure: new URLSearchParams(location.search).has('measure'),
          ...(drawAt ? { tier: drawAt } : {}),
          // A machine that was measured keeps what it was given: the next visit does not measure again.
          onTier: (given) => {
            drawnAt.current = given;
            keepTier({ tier: given, by: 'measured' });
          },
          // The GPU was taken from the page: the still is shown again, and the scene made again under it.
          onLost: () => {
            if (left) return;
            setSettled(false);
            // The still stands in for good once the scene has been made again as often as it will be.
            if (lives.current >= MADE_AGAIN) return setShowing('still');
            setShowing('poster');
            lives.current += 1;
            setLife(lives.current);
          }
        });
        if (left) return made.dispose();
        stage = made;
        element.stage = made;
        made.onFrame(sceneDrew);
        // The glass over the scene is asked to look each time a look is due, and the scene to draw a frame for a look it is owed.
        stopLooks = onLook(lookAgain);
        drawsAgainBy(() => made.look());
        // With the plain look no glass is drawn, so nothing needs a copy of the scene.
        if (!document.documentElement.hasAttribute('data-plain') && copy.current) {
          stopCopy = keepSceneCopy({ stage: made, source: element, copy: copy.current });
        }
        // How much of the sleeper's files has come is told to whoever shows it.
        stopArriving = made.onArriving((now) => {
          coming = now !== null;
          tellArrival(now ? { state: 'coming', ...now } : held ? { state: 'stopped' } : null);
          files = now;
          here ||= now !== null && now.come >= now.all;
          say();
        });
        // Whoever the workbench asks for is seated in the room, now and whenever it asks again.
        let last: AskedSleeper | null = null;
        const seat = (sleeper: AskedSleeper | null): Promise<void> => {
          const address = sleeper && fileOf(sleeper.id);
          return made.setSleeper(address ? { address, hair: sleeper.hair } : null);
        };
        const first = new Promise<void>((done) => {
          stopAsked = onAsked((sleeper) => {
            last = sleeper;
            if (held) return;
            const settled = seat(sleeper);
            if (sleeper && fileOf(sleeper.id)) void settled.then(done);
          });
        });
        stopLetArrive = onLetArrive((go) => {
          if (go === !held) return;
          held = !go;
          if (go) void seat(last).then(() => resume?.());
          else {
            void made.setSleeper(null);
            tellArrival({ state: 'stopped' });
          }
          say();
        });
        if (seated) {
          await Promise.race([first, new Promise((done) => setTimeout(done, SEATED_WITHIN_MS))]);
          // Files that are on their way are waited for: the still is of the sleeper, and the room without them is not.
          if (coming) await first;
          // And a visitor who has stopped them keeps the still.
          while (held && !left)
            await new Promise<void>((go) => {
              resume = go;
            });
        }
        if (left) return;
        // And does, at each moment of the night, what the engine says the body is doing, in a
        // bedroom that is lit as the clock has it then.
        stopClock = onClock((clock) => made.setClock(clock));
        stopView = onView((view) => made.setView(view));
        // What is asked of the camera other than by a hand on the scene: the Copilot's turns.
        stopTurn = onTurn((by) => made.turn(by));
        stopBand = onBand((band) => made.setBand(band));
        // Each of the band's electrodes is marked by how it touches the head, and named where there is room.
        stopContact = onContact((touching) => made.setContact(touching));
        stopThrough = onThrough((on) => made.setThrough(on));
        // The head is looked into when that is asked, and its cortex is told what it is making at each moment.
        stopInside = onInside((on) => made.setInside(on));
        stopBrain = onBrain((brain) => made.setBrain(brain));
        if (labels.current) stopLabels = labelBand(made, labels.current);
        stopBody = onBody((body) => made.setBody(body));
        const stop = made.onFrame(() => {
          stop();
          setShowing('live');
          live = true;
          say();
          // From the first frame that is seen, the camera can be turned by hand.
          // And the band on the sleeper's head can be taken hold of and moved: what a pull asks is told to whoever keeps how it is worn.
          if (scene.current)
            stopHand = handOn(
              scene.current,
              (by) => made.turn(by),
              (x, y) => {
                const pull = made.grab(x, y);
                return (
                  pull && {
                    move: (right, down) => pullBand(pull(right, down)),
                    release: () => pullBand('let go'),
                    back: () => pullBand('put back')
                  }
                );
              }
            );
          settle = setTimeout(
            () => {
              setSettled(true);
              // The live scene came in framed as the still is. Now the sleeper is moved, gently,
              // into the part of the window that the workbench leaves free, and kept there.
              stopFree = onFree((free) => made.setFree(free));
            },
            matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FADE_MS
          );
        });
        made.setMotion(motion);
        made.invalidate();
      })
      // No WebGPU and no WebGL 2, or the 3D did not arrive: the still stays, and nothing is broken.
      .catch(() => {
        if (left) return;
        setShowing('still');
        waiting('scene', null);
      });

    return () => {
      left = true;
      clearTimeout(settle);
      stopAsked?.();
      stopBody?.();
      stopClock?.();
      stopView?.();
      stopTurn?.();
      stopBand?.();
      stopContact?.();
      stopThrough?.();
      stopInside?.();
      stopBrain?.();
      stopLabels?.();
      stopFree?.();
      stopHand?.();
      stopArriving?.();
      stopLetArrive?.();
      resume?.();
      tellArrival(null);
      waiting('scene', null);
      stopCopy?.();
      stopLooks?.();
      drawsAgainBy(null);
      element.stage = undefined;
      stage?.dispose();
    };
  }, [motion, populate, seated, life, tier]);

  return (
    <div
      ref={scene}
      // The live scene can be turned by hand: it takes the focus for the keys that do the same, and no finger on it moves the page.
      className="absolute inset-0 touch-none focus-visible:-outline-offset-2 data-[stage=live]:cursor-grab data-[stage=live]:data-[holding]:cursor-grabbing data-[stage=live]:data-[turning]:cursor-grabbing"
      data-stage={showing}
      {...(showing === 'live' ? { tabIndex: 0, role: 'application', 'aria-label': 'The scene', 'aria-describedby': about } : {})}
    >
      <p id={about} className="sr-only">
        Drag to turn the camera about the sleeper, and scroll to bring it nearer. With the keyboard: the arrow keys, plus and minus, and
        Home to put it back.
      </p>
      <img src={`${SITE}poster.webp`} alt="" className={`absolute inset-0 size-full object-cover ${settled ? 'invisible' : ''}`} />
      {/* What the glass reads: a copy of each finished frame. It lies under the scene, never seen. */}
      <canvas ref={copy} aria-hidden data-scene-copy="" className={`absolute inset-0 size-full ${settled ? '' : 'opacity-0'}`} />
      <canvas
        key={`${life} ${tier ?? ''}`}
        ref={canvas}
        aria-hidden
        data-own-context=""
        data-glass-skip=""
        className={`absolute inset-0 size-full transition-opacity duration-700 ease-out-soft ${showing === 'live' ? 'opacity-100' : 'opacity-0'}`}
      />
      {/* The names of the band's electrodes, by their marks. The trace deck and the Band sheet say the same to whoever cannot see them. */}
      <div ref={labels} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" data-band-labels="" />
    </div>
  );
}
