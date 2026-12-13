// The stage of a laboratory rat's day: the rat in its cage on a shelf, in a room whose lights are on
// for the day's hours of light and off for its hours of dark. It is a stage of its own, and small
// beside the people's: a frame is drawn only when the rat breathes or moves, the camera is turned, the
// window changes, or the lights go on or off. It draws as theirs does: with WebGPU where the browser
// has it and WebGL 2 where it has not, at the tier the machine was given, and with fewer pixels for
// as long as frames come late.
import * as THREE from 'three/webgpu';
import { beddingAt, buildCage, cageSurroundings } from './cage';
import { apart, between, held, topFor, turned, UNTURNED } from './framing';
import type { Framing, Free, Limits, Orbit } from './framing';
import { measured } from './measure';
import { AT_FIRST, paced } from './pace';
import { loadRat } from './rat';
import type { RatFigure, RatPose, RatShown } from './rat';
import { TIERS, tierFor } from './tiers';
import type { TierName } from './tiers';

const RADIANS = Math.PI / 180;
/**
 * The lens, as the people's stage has it: its angle of view from top to bottom, in degrees, in a
 * window up to so many times as wide as it is tall. In a wider window its angle across stays as it is there.
 */
const LENS = { fov: 26, widest: 2.4 } as const;
/** Where the camera stands: so many degrees round from the front of the cage toward its right, and above the level of what it looks at. */
const PLACE = { round: 16, high: 18 } as const;
/** What the camera looks at: the middle of the cage, a little above its bedding. */
const AIM: readonly [number, number, number] = [0, 0.15, 0];
/**
 * What is kept in the free part of the window: the cage across with its bottle, and from the shelf to
 * the top of the lid as the camera sees it, in metres; and the share of the free part it is given.
 */
const SUBJECT = { across: 0.62, tall: 0.48, fill: 0.86 } as const;
/**
 * How far the camera may be turned by hand: round the front of the cage, and never behind it, where
 * the wall is; from nearly level with it to nearly straight down into it; and nearer or further. Brought
 * as near as it goes, it looks at the middle of a rat lying curled on the bedding, 7 cm up, and not at
 * the lid over it.
 */
export const CAGE_LIMITS: Limits = { round: [-75, 75], high: [4, 80], near: [0.6, 2], closest: 0.4, farthest: 4.5, sinks: 0.08 };
/** How fast the camera closes on a place it is sent to, and on where a hand turns it: it closes most of what is left in so many seconds. */
const CLOSES_IN = 0.16;
const FOLLOWS_IN = 0.06;
/** How fast the room's light follows the clock: a lamp switched on or off comes to most of its new light in so many seconds. */
const SWITCHES_IN = 0.25;
/**
 * Where the rat is in the cage: over which point of the bedding, which way it faces (degrees round from the front toward
 * the right), and how far it sinks into the bedding. Turned toward the left wall, where the tub is longest, and so far in
 * from the front that its nose is 6 cm from the wall asleep and 8 cm awake: its whiskers, 5.5 cm long, stay in the tub,
 * and awake its tail lies on the bedding.
 */
const NEST = { x: -0.03, z: -0.03, faces: -50, sinks: -0.002 } as const;

/** The free part of the window, until the bench says which it is: the upper half. */
const AT_FIRST_FREE: Free = { top: 0, bottom: 0.5 };

export interface CageStageOptions {
  canvas: HTMLCanvasElement;
  /** Draws with WebGL 2 even where the browser has WebGPU. */
  forceWebGL?: boolean;
  /** The most device pixels for one CSS pixel, whatever the tier allows. */
  maxPixelRatio?: number;
  /** Keeps the GPU's time for each frame, for the command that measures it. */
  measure?: boolean;
  /** The tier to draw at. With none, the machine is measured for one, and `onTier` is told what it was given. */
  tier?: TierName;
  onTier?(tier: TierName, took: number): void;
  /** Told once if the GPU is taken from the page. The stage then draws nothing more, and whoever made it makes another. */
  onLost?(): void;
}

export interface CageStage {
  readonly backend: 'webgpu' | 'webgl2';
  readonly tier: TierName;
  /** Frames drawn since the stage was made. */
  readonly framesDrawn: number;
  /**
   * What is shown, for the checks: the room, how many device pixels for one CSS pixel, how far the
   * lights are on, whether the cage has a tether, and the rat: its pose, how open its eyes are and how
   * full its chest, or nothing while it is not there.
   */
  readonly showing: {
    room: 'cage';
    pixels: number;
    lit: number;
    tethered: boolean;
    rat: { pose: RatPose; eyes: number; chest: number } | null;
  };
  /** Asks for a frame. Nothing is drawn unless something asks. */
  invalidate(): void;
  /** Keeps the scene drawing, or lets it rest. At rest no frame is drawn. */
  setMotion(moving: boolean): void;
  /** Runs after each frame, in the same task. `quick` says that what moved in it is seen to move from one frame to the next. */
  onFrame(listener: (quick: boolean) => void): () => void;
  /** Draws one frame more, of a scene in which nothing is seen to move: for whoever keeps a picture of it and is owed one. */
  look(): void;
  /** Turns the camera by hand from its place, by so much more; with nothing, puts it back. */
  turn(by: Partial<Orbit> | null): void;
  /** Says which part of the window nothing covers: the cage is put in that part. With nothing, all of it. */
  setFree(free: Free | null): void;
  /** How far the room's lights are on: 1 for the day's light, 0 for its dark. The room follows over a moment; at once with `now`, or where less motion is asked for. */
  setLight(lit: number, now?: boolean): void;
  /** A tethered implant has its cable and swivel over the cage, and its cap on the rat's head; a telemetered one, its receiver under the cage. */
  setTethered(tethered: boolean): void;
  /** Shows the rat as it is told, or takes it away. It goes to a new pose over a moment, at once with `now` or where less motion is asked for. */
  setRat(shown: RatShown | null, now?: boolean): void;
  /** The GPU's time over the frames drawn since this was last asked, in milliseconds: nothing where it is not kept, or the browser will not tell. */
  gpuTime(): Promise<number | null>;
  dispose(): void;
}

/** Sets the lens for a window so wide for its height, and gives back its angle of view from top to bottom. */
function frameCamera(camera: THREE.PerspectiveCamera, aspect: number): number {
  const half = (LENS.fov * RADIANS) / 2;
  camera.aspect = aspect;
  camera.fov = aspect <= LENS.widest ? LENS.fov : (2 * Math.atan((Math.tan(half) * LENS.widest) / aspect)) / RADIANS;
  camera.updateProjectionMatrix();
  return camera.fov;
}

/**
 * The camera's place for the cage: in front of it and a little to its right, looking down into it,
 * so far off that the cage takes its share of the free part of the window, with the middle of the
 * picture moved to the middle of that part. In a window so narrow that the cage would reach under
 * what stands along its top, it is put below that.
 */
export function cageOn(free: Free, fov: number, aspect: number): Framing {
  const tan = Math.tan((fov * RADIANS) / 2);
  /** As far off as the cage needs to be to fill its share of a part of the window so tall, up and down and across. */
  const away = (share: number): number =>
    Math.max(SUBJECT.tall / (SUBJECT.fill * Math.max(0.05, share) * 2 * tan), SUBJECT.across / (SUBJECT.fill * 2 * tan * aspect));
  let far = away(free.bottom - free.top);
  const half = SUBJECT.across / (4 * far * tan * aspect);
  const top = topFor(free, 0.5 - half, 0.5 + half);
  if (top !== free.top) far = away(free.bottom - top);
  return {
    from: [
      AIM[0] + far * Math.sin(PLACE.round * RADIANS) * Math.cos(PLACE.high * RADIANS),
      AIM[1] + far * Math.sin(PLACE.high * RADIANS),
      AIM[2] + far * Math.cos(PLACE.round * RADIANS) * Math.cos(PLACE.high * RADIANS)
    ],
    aim: [AIM[0], AIM[1], AIM[2]],
    shift: (top + free.bottom) / 2 - 0.5
  };
}

export async function createCageStage({
  canvas,
  forceWebGL = false,
  maxPixelRatio = 2,
  measure = false,
  tier,
  onTier,
  onLost
}: CageStageOptions): Promise<CageStage> {
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: true,
    // Asking for WebGPU where there is none makes the renderer warn before it falls back.
    forceWebGL: forceWebGL || !('gpu' in navigator),
    trackTimestamp: measure
  });
  await renderer.init();
  // A machine that has no tier yet is measured for one, before anything of the scene is made.
  let given = tier;
  if (!given) {
    const took = await measured(renderer);
    given = tierFor(took);
    onTier?.(given, took);
  }
  const how = TIERS[given];
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  const cage = buildCage(how);
  scene.add(cage.group);
  scene.background = cage.background;
  // What shines in the cage shows the room's bright parts: the scene's environment is made from them, once.
  const surroundings = cageSurroundings();
  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromScene(surroundings, 0.04);
  generator.dispose();
  surroundings.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    part.geometry.dispose();
    (part.material as THREE.Material).dispose();
  });
  scene.environment = environment.texture;
  const camera = new THREE.PerspectiveCamera(LENS.fov, 1, 0.05, 30);

  // The rat, in its place on the bedding. Where its file does not come, the cage is shown empty.
  const rat: RatFigure | null = await loadRat(how).catch(() => null);
  if (rat) {
    rat.group.position.set(NEST.x, beddingAt(NEST.x, NEST.z) - NEST.sinks, NEST.z);
    rat.group.rotation.y = NEST.faces * RADIANS;
    rat.group.visible = false;
    cage.inside.add(rat.group);
  }
  const plugAt = new THREE.Vector3();
  const plugOut = new THREE.Vector3();
  /** Hangs the cable to the plug on the rat's cap, where the rat is there and tethered, or lets it lie. */
  const hangCable = (): void => {
    if (!rat?.group.visible || !tethered) return cage.cableTo(null);
    rat.plug(plugAt, plugOut);
    cage.cableTo(plugAt, plugOut);
  };
  let ratAt = 0;

  const listeners = new Set<(quick: boolean) => void>();
  let frames = 0;
  let request = 0;
  let disposed = false;
  let moving = false;
  // Whether anything has asked for a frame since the last but a look owed to whoever keeps a picture.
  let rough = true;
  // The GPU can be taken from a page: a driver is started again, a laptop wakes. The stage then draws nothing more and says so, once.
  let lost = false;
  renderer.onDeviceLost = () => {
    if (lost || disposed) return;
    lost = true;
    cancelAnimationFrame(request);
    onLost?.();
  };

  // Where the camera is, where it is going, the part of the window it keeps the cage in, and how far a hand has turned it.
  let lens: number = LENS.fov;
  let free: Free = AT_FIRST_FREE;
  let orbit: Orbit = UNTURNED;
  let composed: Framing = cageOn(free, lens, 1.6);
  let framing = composed;
  let framed = composed;
  let moved = 0;
  let closes = CLOSES_IN;
  // How far the lights are on, and how far they are to be.
  let lit = 1;
  let litTo = 1;
  let switched = 0;
  let tethered = true;
  // Whether the rat has been told something since the last frame: the cable is hung again after it.
  let told = false;

  const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Puts the camera where it is framed to be. The middle of its picture is moved by shifting the picture, not by tilting the camera. */
  function place(): void {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    camera.position.set(...framed.from);
    camera.lookAt(...framed.aim);
    if (framed.shift) camera.setViewOffset(width, height, 0, -framed.shift * height, width, height);
    else camera.clearViewOffset();
  }

  /** Works out where the camera is to be. `cut` goes there at once. */
  function compose(cut: boolean): void {
    composed = cageOn(free, lens, camera.aspect);
    orbit = held(orbit, composed, CAGE_LIMITS);
    framing = turned(composed, orbit, CAGE_LIMITS);
    if (cut || still()) framed = framing;
    place();
  }

  // How the frames are coming, and with it the share of the room's most pixels that is drawn.
  let pace = AT_FIRST;
  let drawnAt = 0;
  const most = (): number => Math.min(window.devicePixelRatio || 1, maxPixelRatio, how.pixels.studio);
  const least = (): number => Math.min(1, how.fewest.studio / most());

  function resize(): void {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(most() * Math.max(least(), pace.share));
    renderer.setSize(width, height, false);
    lens = frameCamera(camera, width / height);
    compose(true);
  }

  function light(): void {
    cage.setLight(lit);
    rat?.setLight(lit);
    renderer.toneMappingExposure = cage.exposure;
    scene.environmentIntensity = cage.givesBack;
  }

  function draw(quick: boolean): void {
    renderer.render(scene, camera);
    frames += 1;
    for (const listener of listeners) listener(quick);
  }

  function tick(now: number): void {
    request = 0;
    if (disposed || lost) return;
    // The camera on its way: it closes most of what is left of the distance in each fraction of a second, and so comes to rest.
    const travelling = framed !== framing;
    if (travelling) {
      const passed = moved ? Math.min(0.1, (now - moved) / 1000) : 1 / 60;
      framed = between(framed, framing, 1 - Math.exp(-passed / closes));
      if (apart(framed, framing) < 0.0005) framed = framing;
      moved = framed === framing ? 0 : now;
      place();
    }
    // The room's light, on its way to what the clock says.
    const switching = lit !== litTo;
    if (switching) {
      const passed = switched ? Math.min(0.1, (now - switched) / 1000) : 1 / 60;
      lit += (litTo - lit) * (1 - Math.exp(-passed / SWITCHES_IN));
      if (Math.abs(litTo - lit) < 0.002) lit = litTo;
      switched = lit === litTo ? 0 : now;
      light();
    }
    // The rat, on its way to what it was told: a new pose is seen to move, a breath is not.
    let stirring = false;
    let breathing = false;
    if (rat?.group.visible) {
      const passed = ratAt ? Math.min(0.1, (now - ratAt) / 1000) : 1 / 60;
      stirring = rat.posing;
      breathing = rat.step(passed);
      ratAt = breathing ? now : 0;
      if (stirring || told) hangCable();
      told = false;
    }
    // A frame follows another if it comes within a few of their turns: after a rest, nothing is known.
    const next = paced(pace, drawnAt && now - drawnAt < 100 ? now - drawnAt : null, least());
    drawnAt = now;
    const changed = next.share !== pace.share;
    pace = next;
    if (changed) resize();
    const quick = rough || travelling || switching || stirring;
    rough = false;
    draw(quick);
    if (framed !== framing || lit !== litTo || moving || breathing) schedule(!(framed !== framing || lit !== litTo || stirring));
  }

  /** Asks for a frame. `gently` says that nothing in it is seen to move from one frame to the next. */
  function schedule(gently = false): void {
    if (!gently) rough = true;
    if (!request && !disposed && !lost) request = requestAnimationFrame(tick);
  }

  const watch = new ResizeObserver(() => {
    resize();
    schedule();
  });
  watch.observe(canvas);
  resize();
  light();

  return {
    backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2',
    tier: given,
    get framesDrawn() {
      return frames;
    },
    get showing() {
      const shown = rat?.group.visible ? rat.shown : null;
      return {
        room: 'cage' as const,
        pixels: renderer.getPixelRatio(),
        lit,
        tethered,
        rat: shown ? { pose: shown.pose, eyes: shown.eyes, chest: shown.chest } : null
      };
    },
    invalidate: () => schedule(),
    setMotion(on) {
      moving = on;
      if (on) schedule();
    },
    onFrame(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    look() {
      schedule(true);
    },
    turn(by) {
      const was = orbit;
      orbit = by
        ? { round: orbit.round + (by.round ?? 0), high: orbit.high + (by.high ?? 0), near: orbit.near * (by.near ?? 1) }
        : UNTURNED;
      // A hand is followed closely; a camera put back takes a moment over it.
      closes = by ? FOLLOWS_IN : CLOSES_IN;
      compose(false);
      if (orbit.round !== was.round || orbit.high !== was.high || orbit.near !== was.near) schedule();
    },
    setFree(next) {
      free = next ?? { top: 0, bottom: 1 };
      closes = CLOSES_IN;
      // Before anything is drawn the camera goes straight there: no one has seen it anywhere else.
      compose(frames === 0);
      schedule();
    },
    setLight(to, now = false) {
      litTo = Math.min(1, Math.max(0, to));
      if (now || still()) {
        lit = litTo;
        light();
      }
      schedule();
    },
    setTethered(next) {
      if (next === tethered) return;
      tethered = next;
      cage.setTethered(next);
      rat?.setCapped(next);
      hangCable();
      schedule();
    },
    setRat(shown, now = false) {
      if (!rat) return;
      const was = rat.group.visible ? rat.shown.pose : null;
      rat.group.visible = shown !== null;
      if (shown) rat.show(shown, now || was === null || still());
      told = true;
      hangCable();
      // A new pose is seen to move; a breath is not.
      schedule(shown !== null && was === shown.pose);
    },
    async gpuTime() {
      if (!measure) return null;
      return (await renderer.resolveTimestampsAsync('render')) ?? null;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(request);
      watch.disconnect();
      listeners.clear();
      rat?.dispose();
      cage.dispose();
      environment.dispose();
      renderer.dispose();
    }
  };
}
