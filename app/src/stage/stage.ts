// The stage: one canvas, and a frame only when something has changed.
//
// It is a plain module with a small handle. The page hands it a canvas and tells it what to show;
// nothing in here decides that. Drawn with WebGPU where the browser has it, with WebGL 2 where not.
import * as THREE from 'three/webgpu';
import type { BodyState } from '@remulator/engine';
import { sameShown, shownFor } from './binding';
import type { Shown } from './binding';
import { ROOM, STILL, apart, between, portrait } from './framing';
import type { Framing, Free } from './framing';
import type { Hair } from './hair';
import { loadSleeper } from './sleeper';
import type { Sleeper } from './sleeper';
import { buildStudio } from './studio';

/** The poster is this wide for its height. The camera is framed so a still of it fits any window. */
export const POSTER_ASPECT = 2.4;
const FIELD_OF_VIEW = 26;

export type StageBackend = 'webgpu' | 'webgl2';

export interface StageOptions {
  canvas: HTMLCanvasElement;
  /** Takes the WebGL 2 path even where WebGPU exists, to test it. */
  forceWebGL?: boolean;
  /** The most device pixels drawn for one CSS pixel. */
  maxPixelRatio?: number;
  /** Adds things to the scene, and returns what moves them: used to try the stage with a busy scene. */
  populate?: (scene: THREE.Scene) => (seconds: number) => void;
}

/** A sleeper as the stage is given one: where its file is, and its hair as it now is. */
export interface StageSleeper {
  address: string;
  hair: Hair | null;
}

export interface Stage {
  readonly backend: StageBackend;
  /**
   * Seats a sleeper in the room, or leaves it empty. The room is shown meanwhile, and stays
   * empty if the sleeper's file does not come. The same sleeper asked for again is only given
   * the hair now asked for. What it gives back is done when the sleeper is seated, or has not come.
   */
  setSleeper(sleeper: StageSleeper | null): Promise<void>;
  /**
   * Tells the sleeper what its body is doing at this moment of the night: the lids, the eyes, the
   * mouth, the brow, the jaw and the head are put as the engine has them. With nothing, the
   * sleeper is left at rest. A frame is drawn only if something has changed.
   */
  setBody(body: BodyState | null): void;
  /**
   * Tells the stage which part of the window nothing covers: a seated sleeper's head and
   * shoulders are put in that part. With nothing, it is the part the still is framed for. The
   * camera goes there by an eased move, or at once where less motion is asked for.
   */
  setFree(free: Free | null): void;
  /** Frames drawn since the stage was made. */
  readonly framesDrawn: number;
  /** Asks for a frame. Nothing is drawn unless something asks. */
  invalidate(): void;
  /** Keeps the scene moving, or lets it rest. At rest no frame is drawn. */
  setMotion(moving: boolean): void;
  /** Runs after each frame, in the same task, while the canvas still holds it. */
  onFrame(listener: () => void): () => void;
  /** The scene as an image, framed as the still is whatever part of the window is free just now, and drawn afresh for it. */
  capture(type?: string, quality?: number): Promise<Blob>;
  dispose(): void;
}

/** Frames the camera so that the poster, cropped to cover a window, is what the camera sees in it. */
function frameCamera(camera: THREE.PerspectiveCamera, aspect: number) {
  const half = THREE.MathUtils.degToRad(FIELD_OF_VIEW) / 2;
  camera.aspect = aspect;
  camera.fov = aspect <= POSTER_ASPECT ? FIELD_OF_VIEW : THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(half) * POSTER_ASPECT) / aspect));
  camera.updateProjectionMatrix();
}

export async function createStage({ canvas, forceWebGL = false, maxPixelRatio = 2, populate }: StageOptions): Promise<Stage> {
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: true,
    // Asking for WebGPU where there is none makes the renderer warn before it falls back.
    forceWebGL: forceWebGL || !('gpu' in navigator)
  });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  const studio = buildStudio(scene);
  const advanceExtras = populate?.(scene);
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 60);
  camera.position.set(...ROOM.from);
  camera.lookAt(...ROOM.aim);
  // Where the camera is, where it is going, and the part of the window it is to keep its sitter in.
  let framed: Framing = ROOM;
  let framing: Framing = ROOM;
  let free: Free = STILL;
  const head = new THREE.Vector3();

  const listeners = new Set<() => void>();
  let frames = 0;
  let request = 0;
  let moving = false;
  let disposed = false;
  let clock = 0;
  let last = 0;

  /** Puts the camera where it is framed to be. The middle of its picture is moved by shifting the picture, not by tilting the camera. */
  function place() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    camera.position.set(...framed.from);
    camera.lookAt(...framed.aim);
    if (framed.shift) camera.setViewOffset(width, height, 0, -framed.shift * height, width, height);
    else camera.clearViewOffset();
  }

  /** Works out where the camera is to be: on the sleeper who sits there, or on the room. `cut` goes there at once. */
  function compose(cut: boolean) {
    const joint = sleeper?.joints.get('head');
    if (joint) {
      scene.updateMatrixWorld();
      joint.getWorldPosition(head);
      framing = portrait([head.x, head.y, head.z], free, camera.fov);
    } else {
      framing = ROOM;
    }
    if (cut || matchMedia('(prefers-reduced-motion: reduce)').matches) framed = framing;
    place();
  }

  function resize() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.setSize(width, height, false);
    frameCamera(camera, width / height);
    compose(true);
  }

  // Who sits in the room, if anyone, and whose file was asked for last: a file that arrives late is not seated.
  let sleeper: Sleeper | null = null;
  let wanted: string | null = null;
  // What the sleeper was last told, to tell it again to one who is seated later.
  let shown: Shown | null = null;
  const tell = (to: Sleeper): void => {
    to.setFaces(shown?.faces ?? {});
    to.setGaze(...(shown?.gaze ?? [0, 0]));
    to.setTurn(...(shown?.turn ?? [0, 0]));
  };

  function draw() {
    scene.updateMatrixWorld();
    sleeper?.beforeFrame();
    renderer.render(scene, camera);
    frames += 1;
    for (const listener of listeners) listener();
  }

  // When the camera last moved toward where it is going, and how fast it closes on it.
  let moved = 0;
  const CLOSES_IN = 0.16;

  function tick(now: number) {
    request = 0;
    if (disposed) return;
    if (moving) {
      clock += last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      studio.advance(clock);
      advanceExtras?.(clock);
    }
    // The camera on its way: it closes most of what is left of the distance in each fraction of a second, and so comes to rest.
    const travelling = framed !== framing;
    if (travelling) {
      const passed = moved ? Math.min(0.1, (now - moved) / 1000) : 1 / 60;
      framed = between(framed, framing, 1 - Math.exp(-passed / CLOSES_IN));
      if (apart(framed, framing) < 0.0005) framed = framing;
      moved = framed === framing ? 0 : now;
      place();
    }
    draw();
    if (moving || framed !== framing) schedule();
  }

  function schedule() {
    if (!request && !disposed) request = requestAnimationFrame(tick);
  }

  const watch = new ResizeObserver(() => {
    resize();
    schedule();
  });
  watch.observe(canvas);
  resize();

  return {
    backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2',
    get framesDrawn() {
      return frames;
    },
    invalidate: schedule,
    setSleeper(next) {
      if (next && next.address === wanted) {
        sleeper?.setHair(next.hair);
        schedule();
        return Promise.resolve();
      }
      wanted = next?.address ?? null;
      if (sleeper) {
        scene.remove(sleeper.scene);
        sleeper = null;
        studio.setSeat(null);
        compose(true);
        schedule();
      }
      if (!next) return Promise.resolve();
      return (
        loadSleeper(next.address)
          .then((made) => {
            if (disposed || wanted !== next.address) return;
            made.setHair(next.hair);
            // In the fitting room a sleeper sits.
            studio.setSeat(made.setPose('upright')?.seat ?? null);
            tell(made);
            scene.add(made.scene);
            sleeper = made;
            // The camera is on whoever sits there from the first frame they are seen in.
            compose(true);
            schedule();
          })
          // No file for this sleeper: the room stays empty, and nothing is broken.
          .catch(() => undefined)
      );
    },
    setBody(body) {
      const next = body ? shownFor(body) : null;
      if (next === shown || (next && shown && sameShown(next, shown))) return;
      shown = next;
      if (!sleeper) return;
      tell(sleeper);
      schedule();
    },
    setFree(next) {
      const now = next ?? STILL;
      if (now.top === free.top && now.bottom === free.bottom) return;
      free = now;
      compose(false);
      schedule();
    },
    setMotion(next) {
      moving = next;
      last = 0;
      if (moving) schedule();
    },
    onFrame(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    capture(type = 'image/png', quality) {
      // Framed as the still is, drawn, and then put back as it was: on its way or at rest.
      const [was, going, left] = [framed, framing, free];
      free = STILL;
      compose(true);
      draw();
      [framed, framing, free] = [was, going, left];
      place();
      return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The canvas gave no image.'))), type, quality);
      });
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(request);
      watch.disconnect();
      listeners.clear();
      studio.dispose();
      renderer.dispose();
    }
  };
}
