// The stage: one canvas, and a frame only when something has changed.
//
// It is a plain module with a small handle. The page hands it a canvas and tells it what to show;
// nothing in here decides that. Drawn with WebGPU where the browser has it, with WebGL 2 where not.
import * as THREE from 'three/webgpu';
import { CORTEX_PATCHES, emptyBrain } from '@remulator/engine';
import type { BodyPosition, BodyState, BrainState } from '@remulator/engine';
import { buildBedroom } from './bedroom';
import type { Bedroom } from './bedroom';
import { AWAKE, sameShown, shownFor } from './binding';
import type { Shown } from './binding';
import { daylightAt, lampAt, openedFor } from './daylight';
import {
  LIMITS,
  ROOM,
  STILL,
  TURNED,
  UNTURNED,
  apart,
  bedside,
  between,
  eyesOn,
  longer,
  faceOn,
  held,
  overShoulder,
  portrait,
  roomOf,
  sameFree,
  sideOn,
  turned
} from './framing';
import type { Framing, Free, Limits, Orbit, Room, View } from './framing';
import { picturesFor } from './files';
import type { Hair } from './hair';
import { AT_FIRST, paced } from './pace';
import { marksOf } from './sites';
import type { Arriving } from './arriving';
import { brainOn } from './brain';
import type { Brain } from './brain';
import { measured } from './measure';
import { TIERS, tierFor } from './tiers';
import type { TierName } from './tiers';
import { loadSleeper } from './sleeper';
import type { Sleeper } from './sleeper';
import { buildStudio } from './studio';
import { buildHeadBox } from './lab';
import type { HeadBox } from './lab';
import { buildPump } from './pump';
import type { Pump } from './pump';
import { buildOximeter } from './oximeter';
import type { Oximeter } from './oximeter';
import { wearerOf } from './worn';
import type { AskedBand, Laid, Touching, Wearer } from './worn';

/** The poster is this wide for its height. The camera is framed so a still of it fits any window. */
export const POSTER_ASPECT = 2.4;
const FIELD_OF_VIEW = 26;
/** The ways of lying, in the order a sleeper passes through them turning over and over the same way. */
const ROUND: readonly BodyPosition[] = ['back', 'left', 'front', 'right'];
/** How long a sleeper takes to turn from one way of lying to the next, in seconds. */
const TURNS_IN = 1.5;
/** From one room to the other, in seconds: how long the picture takes to go dark, how long it stays dark, and how long it takes to come back. */
const DIP = { out: 0.7, dark: 0.1, back: 0.9 };
/** How closely the chest that is drawn follows the breath it is told, in seconds. */
const BREATHES_IN = 0.12;
/**
 * How closely a leg that is drawn up follows what it is told, in seconds: a limb moves all at
 * once, and is let go slowly. The engine says only that the limbs move or do not: this is the
 * whole of the movement's shape.
 */
const STIRS = { up: 0.08, down: 0.35 };
/** The joints the shoulders turn at, and how far the flesh of a shoulder reaches from one, in metres. */
const SHOULDERS = ['upperarm01_L', 'upperarm01_R'] as const;
const SHOULDER = 0.07;
/** The chin, from the root of the nose: down by this share of the height of the dome above the ears, and back by so many metres. */
const CHIN = { down: 0.8, back: 0.015 };
/** A point by itself, and the four ways the flesh about a point reaches: across the picture and up it. */
const HERE = [[0, 0]] as const;
const ABOUT = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;
/**
 * How closely the bedroom's light follows the clock, in seconds: a lamp put out, or a playhead
 * dragged to dawn, is seen to change and not to cut. Nineteen parts in twenty of a change are
 * made in three times this: no brightness on the page changes faster than over a second and a half.
 */
const LIGHTS_IN = 0.6;
/** How many seconds of a night go by between two tellings of the hour, at most, while the night plays as a clock goes: more, and it was moved by hand. */
const CLOCK_GOES_BY = 2;
/** A bedroom that has not been told the time is as a night begins: late, with the lamp on. */
const EVENING: StageClock = { hour: 23, since: 0 };

export type StageBackend = 'webgpu' | 'webgl2';

export interface StageOptions {
  canvas: HTMLCanvasElement;
  /** Takes the WebGL 2 path even where WebGPU exists, to test it. */
  forceWebGL?: boolean;
  /** The most device pixels drawn for one CSS pixel. */
  maxPixelRatio?: number;
  /** Adds things to the scene, and returns what moves them: used to try the stage with a busy scene. */
  populate?: (scene: THREE.Scene) => (seconds: number) => void;
  /** Keeps the time the GPU itself takes over each frame, where the browser will tell it: for the command that measures what a frame costs. */
  measure?: boolean;
  /** Called once if the GPU is taken from the page. The stage draws nothing after that: it is to be let go, and another made. */
  onLost?: () => void;
  /** The tier to draw at. Left out, the machine is measured and given one. */
  tier?: TierName;
  /** Told the tier a machine was given by measuring it, and how long the measurement's piece of drawing took, in milliseconds. */
  onTier?: (tier: TierName, ms: number) => void;
}

/** A sleeper as the stage is given one: where its file is, and its hair as it now is. */
export interface StageSleeper {
  address: string;
  hair: Hair | null;
}

/** How long a band takes to settle onto the head once it is put on, in seconds. */
const SETTLES_IN = 0.9;
/** How closely the head follows being looked through or not, in seconds: it fades, and does not cut. */
const THROUGH_IN = 0.22;

/** A moment by the clock: the hour of the day, counted from midnight, and the seconds since lights-out. */
export interface StageClock {
  hour: number;
  since: number;
}

export interface Stage {
  readonly backend: StageBackend;
  /** The tier it draws at: the one it was given, or the one its machine was measured for. */
  readonly tier: TierName;
  /** How long the measurement's piece of drawing took, in milliseconds, where the machine was measured: nothing, where the tier was given. */
  readonly measured: number | null;
  /**
   * Seats a sleeper in the room, or leaves it empty. Whoever is in the room stays until the one
   * asked for is ready to take their place, and is then let go, with all that was made of them;
   * of several asked for one after another, only the last is seated. The room is emptied if the
   * sleeper's file does not come. The same sleeper asked for again is only given the hair now
   * asked for. What it gives back is done when the sleeper is seated, or has not come.
   */
  setSleeper(sleeper: StageSleeper | null): Promise<void>;
  /**
   * Hears how much of a sleeper's files has come, while they come, and that none are coming
   * (nothing) once they are all here or have been given up. Asking for no sleeper, or for another,
   * gives up what is still coming. Gives back how to stop hearing.
   */
  onArriving(hearer: (now: Arriving | null) => void): () => void;
  /**
   * Tells the sleeper what its body is doing at this moment of the night: the lids, the eyes, the
   * mouth, the brow, the jaw and the head are put as the engine has them, and the sleeper sits or
   * lies as the engine has it. One who sits is in the fitting room and one who lies is in bed in
   * the bedroom: the picture goes dark between the two, and a sleeper who turns over in bed is
   * seen to turn. With nothing, the sleeper sits at rest. A frame is drawn only if something has changed.
   */
  setBody(body: BodyState | null): void;
  /** Tells the bedroom what time it is: it is lit as the sky is at that hour, and by its lamp at the start of a night. */
  setClock(clock: StageClock | null): void;
  /**
   * Puts a band on the sleeper's head, worn as it is said to be, or takes it off. Its electrodes
   * are drawn where the engine has them. One that was not there before settles onto the head.
   */
  setBand(band: AskedBand | null): void;
  /** Says how each electrode of the band touches the head just now, by the place it listens at: the mark over it shows it by its shape. */
  setContact(touching: Touching | null): void;
  /**
   * Takes hold of the band, if it is at a place in the window, in CSS pixels from its top left.
   * What comes back says what a pull of so many pixels to the right and down asks of the band: so
   * many millimetres up the head, and so many degrees round it toward the sleeper's left. Nothing,
   * where no band is at that place.
   */
  grab(x: number, y: number): ((right: number, down: number) => { heightMm: number; turnDeg: number }) | null;
  /**
   * Has the sleeper's hair and band looked through, or not: the hair is thinned away, the band's
   * cloth is drawn faint, and the standard sites are marked on the scalp, each by a dot and its
   * name. The marks over the band's electrodes stay, so that they are seen among the sites.
   */
  setThrough(on: boolean): void;
  /**
   * Has the sleeper's head looked into, or not: the hair is thinned away and the band's cloth
   * drawn faint, as when it is looked through; the skin over the skull gives way to a faint
   * shell; and the cortex is there, in its place, each of its patches tinted by what it is making.
   */
  setInside(on: boolean): void;
  /** Tells the cortex what each of its patches is making at this moment, or that nothing is said: it is then at rest. */
  setBrain(state: BrainState | null): void;
  /**
   * Where each electrode of the band is in the window just now, in CSS pixels from its top left,
   * and whether it can be seen: on the side of the head that faces the camera, and in the picture.
   */
  marks(): { place: string; x: number; y: number; seen: boolean }[];
  /**
   * Where the sleeper's head and shoulders are in the window just now, in CSS pixels from its top
   * left: the box about the scalp, the chin, the two shoulders, and the electrodes of a band that
   * is worn. Nothing while no sleeper with a head is on the stage, or while part of that is
   * behind the camera.
   */
  subject(): { left: number; top: number; right: number; bottom: number } | null;
  /**
   * Where the camera stands in the room the place is in: in the fitting room for the sitter's head
   * and shoulders, for the eyes or for the side of the head; in the bedroom for the whole bed, for
   * the face or over the sleeper's shoulder. It goes there by an eased move, and from there as it
   * was put: whatever turn a hand had given it is undone.
   */
  setView(view: View): void;
  /**
   * Turns the camera by hand about what it looks at: so many degrees round it and up over it, and
   * so many times nearer, on top of what it has been turned already. It stops at the limits of
   * the place it stands in. With nothing, the camera goes back to where the place puts it.
   */
  turn(by: Partial<Orbit> | null): void;
  /**
   * The room that is shown, the pose the sleeper is in or is on the way to, the camera's place
   * in that room, and how far a hand has turned it from there. And the band on the sleeper's
   * head, if one is: the least distance between it and the skin under it, and where each of its
   * electrodes is drawn, in the measure the head's skin is kept in.
   */
  readonly showing: {
    room: Room;
    /** Who is in the room: the address their file was read from. Nothing, for an empty room. */
    sleeper: string | null;
    pose: BodyPosition;
    view: View;
    turned: Orbit;
    /** How many device pixels are drawn for one CSS pixel just now: fewer than the room's most while frames come late. */
    pixels: number;
    /** True while the head is looked through, or on the way to it. */
    through: boolean;
    /** True while the head is looked into, or on the way to it. */
    inside: boolean;
    /** How the sleeper's hair is drawn: not at all, as a crop, or as hair worn long. */
    hair: 'none' | 'crop' | 'long';
    /** True while a mask that gives air under pressure is on the sleeper, its pump on the bedside table. */
    mask: boolean;
    /** How brightly the band's own light shone on the closed eyes in the last frame drawn, from 0 to 1: none from a band that has no light, or out of bed. */
    light: number;
    band: {
      /** The kind of electrode it holds, which says how it is made. */
      kind: string | null;
      clearance: number;
      electrodes: { place: string; at: readonly [number, number, number]; contact: string | null }[];
    } | null;
  };
  /**
   * Tells the stage which part of the window nothing covers: the sleeper is put in that part.
   * With nothing, it is the part the still is framed for. The camera goes there by an eased
   * move, or at once where less motion is asked for.
   */
  setFree(free: Free | null): void;
  /** Frames drawn since the stage was made. */
  readonly framesDrawn: number;
  /** What the scene holds on the graphics card, as the renderer counts it: shapes, pictures, and bytes in all. For the checks. */
  readonly held: { shapes: number; pictures: number; bytes: number };
  /** Asks for a frame. Nothing is drawn unless something asks. */
  invalidate(): void;
  /** Keeps the scene moving, or lets it rest. At rest no frame is drawn. */
  setMotion(moving: boolean): void;
  /**
   * Runs after each frame, in the same task, while the canvas still holds it. `quick` says that
   * what moved in the frame is seen to move from one frame to the next: the camera, the light, a
   * sleeper who turns over. A frame in which the sleeper only breathed is not quick.
   */
  onFrame(listener: (quick: boolean) => void): () => void;
  /** Draws one frame more, of a scene in which nothing is seen to move: for whoever keeps a picture of the scene and is owed one. */
  look(): void;
  /** The scene as an image, framed as the still is whatever part of the window is free just now, and drawn afresh for it. */
  capture(type?: string, quality?: number): Promise<Blob>;
  /**
   * The time the GPU took over the frames drawn since this was last asked, in milliseconds:
   * every pass of each, the shadows' among them. Nothing where it is not kept, or the browser will not tell.
   */
  gpuTime(): Promise<number | null>;
  dispose(): void;
}

/**
 * Frames the camera so that the poster, cropped to cover a window, is what the camera sees in it.
 * Gives back the angle of view that does so: the room's own lens, in that window.
 */
function frameCamera(camera: THREE.PerspectiveCamera, aspect: number): number {
  const half = THREE.MathUtils.degToRad(FIELD_OF_VIEW) / 2;
  camera.aspect = aspect;
  camera.fov = aspect <= POSTER_ASPECT ? FIELD_OF_VIEW : THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(half) * POSTER_ASPECT) / aspect));
  camera.updateProjectionMatrix();
  return camera.fov;
}

export async function createStage({
  canvas,
  forceWebGL = false,
  maxPixelRatio = 2,
  populate,
  measure = false,
  onLost,
  tier,
  onTier
}: StageOptions): Promise<Stage> {
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: true,
    // Asking for WebGPU where there is none makes the renderer warn before it falls back.
    forceWebGL: forceWebGL || !('gpu' in navigator),
    trackTimestamp: measure
  });
  await renderer.init();
  // A sleeper's packed pictures are unpacked to what this renderer's graphics card can keep.
  picturesFor(renderer);
  // A machine that has no tier yet is measured for one, before anything of the scene is made.
  let given = tier;
  let took: number | null = null;
  if (!given) {
    took = await measured(renderer);
    given = tierFor(took);
    onTier?.(given, took);
  }
  const how = TIERS[given];
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  const studio = buildStudio(how);
  scene.add(studio.group);
  scene.background = studio.background;
  // The bedroom is built when someone first lies down in it.
  let bedroom: Bedroom | null = null;
  const advanceExtras = populate?.(scene);
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 60);
  camera.position.set(...ROOM.from);
  camera.lookAt(...ROOM.aim);
  // Where the camera is, where it is going, and the part of the window it is to keep its sitter in.
  let framed: Framing = ROOM;
  // The angle of view of the room's own lens, in the window as it is.
  let lens = FIELD_OF_VIEW;
  let framing: Framing = ROOM;
  let free: Free = STILL;
  // Where its place puts it, how far it may be turned from there (not at all, with nobody to turn about), and how far a hand has turned it.
  let composed: Framing = ROOM;
  let limits: Limits | null = null;
  let orbit: Orbit = UNTURNED;
  // How far round the sitter the fitting room's lamps have been carried with the camera, in degrees: they go where a hand takes it.
  let carried = 0;
  const head = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const [mark, outward, toward] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const headIn = new THREE.Matrix4();
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  const listeners = new Set<(quick: boolean) => void>();
  let frames = 0;
  let request = 0;
  // Whether anything has asked for a frame since the last one but the sleeper's breath and body and the hour.
  let rough = true;
  // The GPU can be taken from a page: a driver is started again, a laptop wakes, too many pages
  // ask for it. The stage then draws nothing more and says so, once. Whoever made it makes another.
  let lost = false;
  renderer.onDeviceLost = () => {
    if (lost || disposed) return;
    lost = true;
    cancelAnimationFrame(request);
    onLost?.();
  };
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
    // A place may be looked at through a longer lens than the room's own.
    const through = longer(lens, framed.lens ?? 1);
    if (camera.fov !== through) {
      camera.fov = through;
      camera.updateProjectionMatrix();
    }
    if (framed.shift) camera.setViewOffset(width, height, 0, -framed.shift * height, width, height);
    else camera.clearViewOffset();
  }

  const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Works out where the camera is to be: on the sleeper who sits or lies there, or on the room. `cut` goes there at once. */
  function compose(cut: boolean) {
    const joint = sleeper?.joints.get('head');
    if (joint && sleeper) {
      scene.updateMatrixWorld();
      joint.getWorldPosition(head);
      const at = [head.x, head.y, head.z] as const;
      const mattress = sleeper.mattress;
      const view = views[room];
      if (room === 'bedroom' && mattress) {
        composed =
          view === 'face'
            ? faceOn(at, TURNED[lies] ?? 0, free, lens, camera.aspect)
            : view === 'shoulder'
              ? overShoulder(at, free)
              : bedside({ min: mattress.min.toArray(), max: mattress.max.toArray() }, free, lens, camera.aspect, at);
      } else if (view === 'eyes') {
        // Midway between the two eyes, wherever the head has them just now.
        const [left, right] = [sleeper.joints.get('left_eye'), sleeper.joints.get('right_eye')];
        if (left && right) head.copy(left.getWorldPosition(head)).add(right.getWorldPosition(eye)).multiplyScalar(0.5);
        composed = eyesOn([head.x, head.y, head.z], free, lens);
      } else {
        composed = view === 'side' ? sideOn(at, free, lens) : portrait(at, free, lens, camera.aspect);
      }
      limits = LIMITS[view];
      orbit = held(orbit, composed, limits);
      framing = turned(composed, orbit, limits);
    } else {
      composed = ROOM;
      limits = null;
      orbit = UNTURNED;
      framing = ROOM;
    }
    if (cut || still()) {
      framed = framing;
      carried = orbit.round;
      studio.setRound(carried);
    }
    place();
  }

  // How the frames are coming, and with it the share of the room's most pixels that is drawn.
  let pace = AT_FIRST;
  let drawnAt = 0;
  /** The most device pixels for one CSS pixel the room on show can have, and the share of that it is never drawn below. */
  const most = (): number => Math.min(window.devicePixelRatio || 1, maxPixelRatio, how.pixels[room]);
  const least = (): number => Math.min(1, how.fewest[room] / most());

  function resize() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(most() * Math.max(least(), pace.share));
    renderer.setSize(width, height, false);
    lens = frameCamera(camera, width / height);
    compose(true);
  }

  // Who sits in the room, if anyone, and from where their file was read; who was asked for last, and with what
  // hair: a file that arrives late is not seated.
  let sleeper: Sleeper | null = null;
  let seated: string | null = null;
  let wanted: string | null = null;
  let asked: StageSleeper | null = null;
  // What is still coming for the sleeper that is wanted, when that is done, and who hears how much of it has come.
  let coming: AbortController | null = null;
  let pending: { address: string; done: Promise<void> } | null = null;
  const arriving = new Set<(now: Arriving | null) => void>();
  const arrives = (now: Arriving | null): void => {
    for (const hearer of arriving) hearer(now);
  };
  // The band that is asked for, what puts it on the head of whoever is here, how it is laid there, and when it began to settle.
  let band: AskedBand | null = null;
  let wearer: { of: Sleeper; with: Wearer } | null = null;
  let laid: Laid | null = null;
  // The box a laboratory's leads go to, once one has been asked for: it hangs in whichever room the sleeper is in.
  let headBox: HeadBox | null = null;
  // The clip on a finger of whoever is here, for a kit that reads the blood's oxygen there.
  let oximeter: { of: Sleeper; with: Oximeter } | null = null;
  // Whether the sleeper is said to wear a mask that gives air under pressure, and the pump its hose comes from, once one has been asked for.
  let masked = false;
  let pump: Pump | null = null;
  /**
   * Puts the mask on whoever lies in bed, where they are said to wear one, with its pump on the
   * bedside table and the hose between them, or takes all of it away. A sleeper who sits in the
   * fitting room wears none. It lies over whatever band is worn, so it is put on again after one is.
   */
  function breathe() {
    const on = masked && room === 'bedroom' && Boolean(sleeper?.head);
    if (on && !wearer && sleeper?.head) {
      // A mask is worn on the head as a band is, and there may be no band.
      const made = wearerOf(sleeper.head, how.relief);
      if (made) wearer = { of: sleeper, with: made };
    }
    const leaves = wearer ? wearer.with.mask(on) : null;
    if (!leaves || !wearer || !bedroom) {
      pump?.from(null);
      bedroom?.stand(null);
      return;
    }
    pump ??= buildPump();
    bedroom.stand(pump.group);
    pump.from(wearer.with.worn.group, leaves.at, leaves.out);
  }
  /** Hangs the box where the room has a place for it, with the bundle of leads from the head, or takes both away. */
  function tether() {
    const from = laid?.gathered && wearer ? laid.gathered : null;
    if (!from || !wearer) {
      headBox?.from(null);
      studio.setStand(null);
      bedroom?.hang(null);
      return;
    }
    headBox ??= buildHeadBox();
    if (room === 'bedroom') {
      studio.setStand(null);
      bedroom?.hang(headBox.group);
    } else {
      bedroom?.hang(null);
      studio.setStand(headBox.group);
    }
    headBox.from(wearer.with.worn.group, from.at, from.out);
  }
  let settling = 0;
  // How each electrode touches the head, as it was last said.
  let touching: Touching | null = null;
  // Whether the head is to be looked through, how far it is, and the sites marked on the head of whoever is here.
  let seeThrough = false;
  let through = 0;
  let faded = 0;
  let marked: { of: Sleeper; marks: THREE.Group } | null = null;
  // Whether the head is to be looked into, how far it is, the cortex in the head of whoever is here, and what it is making.
  let seeInside = false;
  let inside = 0;
  let cortex: { of: Sleeper; brain: Brain } | null = null;
  let making: BrainState | null = null;
  const AT_REST = emptyBrain();

  /**
   * Has the hair and the band looked through so far, and the head's sites marked as plainly; and
   * has the head looked into so far: the skin over the skull gives way, and the cortex is there.
   * A head that is looked into is looked through as well, but for its sites, which are not marked
   * for that. The marks and the cortex are made the first time they are wanted.
   */
  function seen(share: number, into = inside) {
    through = share;
    inside = into;
    const faint = Math.max(through, inside);
    sleeper?.setThrough(faint);
    sleeper?.setInside(inside);
    wearer?.with.worn.fade(faint);
    if (cortex && cortex.of !== sleeper) {
      cortex.brain.dispose();
      cortex = null;
    }
    if (!cortex && inside > 0 && sleeper?.head) {
      const brain = brainOn(sleeper.head, CORTEX_PATCHES);
      if (brain) {
        sleeper.head.joint.add(brain.group);
        brain.set(making ?? AT_REST);
        cortex = { of: sleeper, brain };
      }
    }
    if (cortex) cortex.brain.group.visible = inside > 0.01;
    if (marked && marked.of !== sleeper) {
      marked.marks.removeFromParent();
      marked = null;
    }
    const head = sleeper?.head;
    if (!marked && share > 0 && sleeper && head) {
      const marks = marksOf({ sites: head.sites });
      // The sites are where the head's file has them, on the head at rest: handed to the skull's joint, they go where it goes.
      marks.matrixAutoUpdate = false;
      marks.matrix.copy(head.toJoint);
      marks.traverse((part) => {
        const material = (part as THREE.Mesh).material as THREE.Material | undefined;
        if (material) material.transparent = true;
      });
      head.joint.add(marks);
      marked = { of: sleeper, marks };
    }
    if (!marked) return;
    marked.marks.visible = share > 0;
    marked.marks.traverse((part) => {
      const material = (part as THREE.Mesh).material as THREE.Material | undefined;
      if (material) material.opacity = share;
    });
  }

  /** Puts the band that is asked for on the sleeper who is here, or takes off the one that is on. `fresh` for a band that was not there before: it settles. */
  function dress(fresh: boolean) {
    if (wearer && (wearer.of !== sleeper || (!band && !masked))) {
      wearer.with.dispose();
      wearer = null;
    }
    laid = null;
    if (oximeter && (oximeter.of !== sleeper || !band?.pulse)) {
      oximeter.with.dispose();
      oximeter = null;
    }
    if (band?.pulse && sleeper && !oximeter) {
      const made = buildOximeter(sleeper.joints);
      if (made) oximeter = { of: sleeper, with: made };
    }
    if (!band || !sleeper?.head) {
      tether();
      return breathe();
    }
    if (!wearer) {
      const made = wearerOf(sleeper.head, how.relief);
      if (!made) return tether();
      wearer = { of: sleeper, with: made };
    }
    laid = wearer.with.put(band);
    tether();
    breathe();
    wearer.with.worn.touch(touching);
    wearer.with.worn.fade(Math.max(through, inside));
    settling = fresh && !still() ? performance.now() : 0;
    wearer.with.worn.settle(settling ? 0 : 1);
  }
  /** Whoever is in the room leaves it at once, and all that was made of them is let go. */
  function leave() {
    const gone = sleeper;
    if (!gone) return;
    scene.remove(gone.scene);
    sleeper = null;
    seated = null;
    // Nobody is left to turn over, to turn the camera about, or to wear a band.
    roll = null;
    orbit = UNTURNED;
    dress(false);
    studio.setSeat(null);
    compose(true);
    schedule();
    gone.dispose();
  }
  // What the sleeper was last told, to tell it again to one who is seated later.
  let shown: Shown | null = null;
  const tell = (to: Sleeper): void => {
    // With nothing said of the body, the sleeper is awake and still: the eyes are open.
    to.setFaces(shown?.faces ?? AWAKE.faces);
    to.setGaze(...(shown?.gaze ?? [0, 0]));
    to.setTurn(...(shown?.turn ?? [0, 0, 0]));
    to.setFlush(shown?.flush ?? 0);
  };

  // The room that is shown, the pose the sleeper is in or on the way to, and where the camera stands in each room.
  let room: Room = 'studio';
  let lies: BodyPosition = 'upright';
  const views: Record<Room, View> = { studio: 'seated', bedroom: 'bed' };
  // Whose bed the bedroom's frame was last built about, and what time the bedroom was last told.
  let bedOf: Sleeper | null = null;
  let time: StageClock | null = null;
  // The hour the bedroom is lit for and how far on its lamp is: each follows what the clock says, and neither jumps.
  let hour = EVENING.hour;
  let lamp = lampAt(EVENING.since);
  let lit = 0;
  // How much further open the lens is than the room alone asks for.
  let opened = 1;
  // Turning over in bed: from one way of lying to the next, and the ways still to come after that.
  let roll: { from: BodyPosition; to: BodyPosition; then: BodyPosition[]; began: number } | null = null;
  // Going from one room to the other: the picture goes dark, the room is changed, and it comes back.
  let dip: { to: BodyPosition; began: number; from: number; turned: boolean } | null = null;
  let dim = 1;
  // How full the chest and the abdomen are drawn, and how full they are to be: the one follows the other closely, and not in jumps.
  let breath = 0;
  let breathTo = 0;
  let belly = 0;
  let bellyTo = 0;
  let eased = 0;
  // How far a leg is drawn up, and how far it is to be: a limb moves over a moment, and not at once.
  let limb = 0;
  let limbTo = 0;
  let drawn = 0;

  /** How far the hour the room is lit for is from the hour it is told, the short way round the day, and its lamp from where it is to be. */
  const behind = (): [hours: number, lamp: number] => {
    const at = time ?? EVENING;
    return [((((at.hour - hour) % 24) + 36) % 24) - 12, lampAt(at.since) - lamp];
  };

  /**
   * Lights the room that is shown: the bedroom by the clock, the fitting room as it always is.
   * `passed` is the seconds since the bedroom's light last moved toward what the clock says:
   * with nothing, it goes there at once.
   */
  function light(passed?: number) {
    if (room === 'bedroom' && bedroom) {
      const [hours, level] = behind();
      const at = time ?? EVENING;
      const by = passed === undefined || still() ? 1 : 1 - Math.exp(-passed / LIGHTS_IN);
      // Near enough is there: a quarter of a minute of the sky, a hundredth of the lamp.
      hour = Math.abs(hours) * (1 - by) < 0.004 ? at.hour : hour + hours * by;
      lamp = Math.abs(level) * (1 - by) < 0.01 ? lampAt(at.since) : lamp + level * by;
      bedroom.setLight(daylightAt(((hour % 24) + 24) % 24), lamp);
      // For the face the lens opens further, the darker the room is.
      const wide = opening();
      opened = Math.abs(wide - opened) * (1 - by) < 0.004 ? wide : opened + (wide - opened) * by;
    }
    renderer.toneMappingExposure = (room === 'bedroom' && bedroom ? bedroom.exposure * opened : studio.exposure) * dim;
  }
  /** How much further the lens is to be open than the room alone asks for: for the face, by as much as the room is dark. */
  const opening = (): number => {
    return views.bedroom === 'face' && bedroom ? openedFor(bedroom.exposure, sleeper?.skin ?? null) : 1;
  };
  // (Going round the day leaves a hair's breadth of rounding: nothing that small is light still to come.)
  const lighting = (): boolean =>
    room === 'bedroom' && (behind().some((left) => Math.abs(left) > 1e-9) || Math.abs(opening() - opened) > 1e-9);

  /** Puts the sleeper in a pose at once, in the room that goes with it: one who sits in the fitting room, one who lies in the bedroom. */
  function enter(pose: BodyPosition) {
    lies = pose;
    roll = null;
    const was = room;
    room = pose === 'upright' ? 'studio' : 'bedroom';
    // What was learned of one room's frames says nothing of the other's: it is drawn with all its pixels until its own come late.
    if (room !== was) pace = AT_FIRST;
    // The camera is in its place as the place puts it.
    orbit = UNTURNED;
    const told = sleeper?.setPose(pose) ?? null;
    if (room === 'bedroom') {
      bedroom ??= buildBedroom(how);
      if (!bedroom.group.parent) scene.add(bedroom.group);
      if (sleeper?.mattress && bedOf !== sleeper) {
        bedroom.setBed(sleeper.mattress);
        bedOf = sleeper;
      }
    }
    studio.group.visible = room === 'studio';
    if (bedroom) bedroom.group.visible = room === 'bedroom';
    studio.setSeat(room === 'studio' ? (told?.seat ?? null) : null, room === 'studio' ? sleeper?.stands() : undefined);
    scene.background = room === 'bedroom' && bedroom ? bedroom.background : studio.background;
    // The box a laboratory's leads go to hangs in the room the sleeper is in, and a mask is worn in bed.
    tether();
    breathe();
    breath = breathTo;
    belly = bellyTo;
    sleeper?.setBreath(breath, belly);
    limb = limbTo;
    sleeper?.setLimb(limb);
    // The bedroom is drawn with fewer device pixels than the fitting room: see the tiers.
    resize();
    light();
  }

  /** The ways of lying a sleeper passes through from one to another: straight across is by way of the back, or of a side. */
  function routeOf(from: BodyPosition, to: BodyPosition): BodyPosition[] {
    const [a, b] = [ROUND.indexOf(from), ROUND.indexOf(to)];
    if (a < 0 || b < 0 || (b - a + ROUND.length) % ROUND.length !== 2) return [to];
    return [from === 'left' || from === 'right' ? 'back' : 'left', to];
  }

  /**
   * The pose the sleeper is in, or is on the way to. Going dark for the other room, it is that
   * room's. Otherwise it is where the turning over that is under way will end, or how the sleeper
   * lies. A picture that is coming back from the dark says nothing of it: the sleeper it comes back
   * to may already be turning over, and where that turn ends is where they are going.
   */
  const heading = (): BodyPosition => (dip && !dip.turned ? dip.to : roll ? (roll.then[roll.then.length - 1] ?? roll.to) : lies);

  /** Has the sleeper go to a pose: by turning over, where both are ways of lying, and by way of the dark where the room changes. */
  function want(pose: BodyPosition) {
    if (pose === heading()) return;
    if (!sleeper || still()) {
      dip = null;
      dim = 1;
      enter(pose);
    } else if (dip && !dip.turned) {
      // Going dark for a room that is no longer wanted: the picture comes back as it was, from where it has got to.
      dip = pose === lies ? { to: pose, began: performance.now(), from: dim, turned: true } : { ...dip, to: pose };
    } else if ((pose === 'upright') !== (room === 'studio')) {
      dip = { to: pose, began: performance.now(), from: dim, turned: false };
    } else if (roll) {
      // Already turning: this turn is finished, and the way goes on from where it ends.
      roll.then = routeOf(roll.to, pose).filter((next) => next !== roll!.to);
    } else {
      const [next, ...then] = routeOf(lies, pose);
      roll = { from: lies, to: next!, then, began: performance.now() };
    }
    schedule();
  }

  // The band's own light, for a cue: how brightly it shone in the last frame drawn, and each of its two beams.
  let shone = 0;
  const beams = [0, 1].map(() => [new THREE.Vector3(), new THREE.Vector3()] as const);
  const none: readonly (readonly [THREE.Vector3, THREE.Vector3])[] = [];
  const spare = new THREE.Vector3();
  /** Shines the band's own light on the closed eyes, as brightly as the engine has it: from a band that has one, a beam from each of its windows onto the eye nearer it, in bed. */
  function shine() {
    const asked = room === 'bedroom' && bedroom && shown ? shown.light : 0;
    const [left, right] = [sleeper?.joints.get('left_eye'), sleeper?.joints.get('right_eye')];
    const [[one, toOne], [other, toOther]] = beams;
    const from = asked > 0 && left && right && wearer ? wearer.with.worn.lamps(one, other) : false;
    shone = from ? asked : 0;
    wearer?.with.worn.shine(shone);
    if (from) {
      left!.getWorldPosition(toOne);
      right!.getWorldPosition(toOther);
      // Each window lights the eye under it.
      if (
        one.distanceToSquared(toOne) + other.distanceToSquared(toOther) >
        one.distanceToSquared(toOther) + other.distanceToSquared(toOne)
      ) {
        spare.copy(toOne);
        toOne.copy(toOther);
        toOther.copy(spare);
      }
    }
    bedroom?.setCue(shone, from ? beams : none);
  }

  function draw(quick: boolean) {
    scene.updateMatrixWorld();
    shine();
    sleeper?.beforeFrame();
    headBox?.beforeFrame();
    pump?.beforeFrame();
    oximeter?.with.beforeFrame();
    renderer.render(scene, camera);
    frames += 1;
    for (const listener of listeners) listener(quick);
  }

  /** Counts a frame that is about to be drawn, and draws fewer pixels from it on if frames have been coming late, or more again if they have long come on time. */
  function keepPace(now: number) {
    // A frame follows another if it comes within a few of their turns: after a rest, nothing is known.
    const next = paced(pace, drawnAt && now - drawnAt < 100 ? now - drawnAt : null, least());
    drawnAt = now;
    const changed = next.share !== pace.share;
    pace = next;
    if (changed) resize();
  }

  // When the camera last moved toward where it is going, and how fast it closes on it: a camera
  // sent to a place takes a moment over it, and one in a visitor's hand stays close to the hand.
  let moved = 0;
  const CLOSES_IN = 0.16;
  const FOLLOWS_IN = 0.06;
  let closes = CLOSES_IN;
  const smooth = (share: number): number => {
    const by = Math.min(1, Math.max(0, share));
    return by * by * (3 - 2 * by);
  };

  function tick(now: number) {
    request = 0;
    if (disposed) return;
    if (moving) {
      clock += last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      studio.advance(clock);
      advanceExtras?.(clock);
    }
    // From one room to the other: dark, then the other room, then light again.
    const dipping = dip !== null;
    if (dip) {
      const passed = (now - dip.began) / 1000;
      if (!dip.turned) {
        dim = dip.from * (1 - smooth(passed / DIP.out));
        if (passed >= DIP.out) {
          dim = 0;
          enter(dip.to);
          dip = { to: dip.to, began: now, from: 0, turned: true };
        }
      } else {
        // Back from as dark as it had got: from all the way, after a moment of dark.
        const dark = dip.from > 0 ? 0 : DIP.dark;
        dim = dip.from + (1 - dip.from) * smooth((passed - dark) / DIP.back);
        if (passed >= dark + DIP.back) dip = null;
      }
    }
    // The bedroom's light follows the clock: closely while a night plays, and over a moment when the clock is moved by hand.
    if (dipping || lighting()) {
      light(lit ? Math.min(0.1, (now - lit) / 1000) : 1 / 60);
      lit = lighting() ? now : 0;
    }
    // Turning over: part of the way from one way of lying to the next, and on to the one after.
    if (roll && sleeper) {
      const by = smooth((now - roll.began) / 1000 / TURNS_IN);
      if (by < 1) {
        sleeper.setPose(roll.from, roll.to, by);
      } else {
        lies = roll.to;
        const next = roll.then.shift();
        roll = next ? { from: lies, to: next, then: roll.then, began: now } : null;
        sleeper.setPose(lies);
        // The face may now be turned the other way: the camera goes round to it, as its place puts it.
        if (!roll) {
          if (views.bedroom === 'face') orbit = UNTURNED;
          closes = CLOSES_IN;
          compose(false);
        }
      }
    }
    // A band that has just been put on comes down onto the head.
    if (settling && wearer) {
      const share = smooth((now - settling) / 1000 / SETTLES_IN);
      wearer.with.worn.settle(share);
      if (share >= 1) settling = 0;
    }
    // A head that is looked through, or into, fades to it, and back.
    const sought = seeThrough ? 1 : 0;
    const entered = seeInside ? 1 : 0;
    if (through !== sought || inside !== entered) {
      const passed = faded ? Math.min(0.1, (now - faded) / 1000) : 1 / 60;
      const toward = (from: number, to: number): number => {
        const next = still() ? to : from + (to - from) * (1 - Math.exp(-passed / THROUGH_IN));
        return Math.abs(to - next) < 0.01 ? to : next;
      };
      seen(toward(through, sought), toward(inside, entered));
      faded = through === sought && inside === entered ? 0 : now;
    }
    // The chest follows the breath it is told, closely.
    if (breath !== breathTo || belly !== bellyTo) {
      const passed = eased ? Math.min(0.1, (now - eased) / 1000) : 1 / 60;
      const by = 1 - Math.exp(-passed / BREATHES_IN);
      breath += (breathTo - breath) * by;
      belly += (bellyTo - belly) * by;
      if (Math.abs(breathTo - breath) < 0.004) breath = breathTo;
      if (Math.abs(bellyTo - belly) < 0.004) belly = bellyTo;
      eased = breath === breathTo && belly === bellyTo ? 0 : now;
      sleeper?.setBreath(breath, belly);
    }
    // A leg is drawn up, and let down again, over a moment.
    const stirring = limb !== limbTo;
    if (stirring) {
      const passed = drawn ? Math.min(0.1, (now - drawn) / 1000) : 1 / 60;
      // A limb moves all at once and is let go slowly.
      limb += (limbTo - limb) * (1 - Math.exp(-passed / (limbTo > limb ? STIRS.up : STIRS.down)));
      if (Math.abs(limbTo - limb) < 0.004) limb = limbTo;
      drawn = limb === limbTo ? 0 : now;
      sleeper?.setLimb(limb);
    }
    // The camera on its way: it closes most of what is left of the distance in each fraction of a second, and so comes to rest.
    const travelling = framed !== framing || carried !== orbit.round;
    if (travelling) {
      const passed = moved ? Math.min(0.1, (now - moved) / 1000) : 1 / 60;
      const by = 1 - Math.exp(-passed / closes);
      framed = between(framed, framing, by);
      if (apart(framed, framing) < 0.0005) framed = framing;
      // The fitting room's lamps go round with it, the short way, and arrive when it does.
      const left = ((((orbit.round - carried) % 360) + 540) % 360) - 180;
      carried = framed === framing || Math.abs(left) < 0.02 ? orbit.round : carried + left * by;
      studio.setRound(carried);
      moved = framed === framing && carried === orbit.round ? 0 : now;
      place();
    }
    keepPace(now);
    // What moved in this frame is seen to move from one frame to the next, unless it was only the
    // sleeper's breath and body, the room's slow lamp and the hour.
    const quick =
      rough ||
      travelling ||
      dipping ||
      stirring ||
      roll !== null ||
      settling !== 0 ||
      through !== sought ||
      inside !== entered ||
      (moving && advanceExtras !== undefined);
    rough = false;
    draw(quick);
    if (
      framed !== framing ||
      carried !== orbit.round ||
      dip ||
      roll ||
      settling ||
      limb !== limbTo ||
      through !== (seeThrough ? 1 : 0) ||
      inside !== (seeInside ? 1 : 0)
    )
      schedule();
    else if (moving || breath !== breathTo || belly !== bellyTo || lighting()) schedule(true);
  }

  /** Asks for a frame. `gently` says that it is asked for the sleeper's breath or body, or the hour: for nothing that is seen to move from one frame to the next. */
  function schedule(gently = false) {
    if (!gently) rough = true;
    if (!request && !disposed && !lost) request = requestAnimationFrame(tick);
  }

  const watch = new ResizeObserver(() => {
    resize();
    schedule();
  });
  watch.observe(canvas);
  resize();

  return {
    backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2',
    tier: given,
    measured: took,
    get framesDrawn() {
      return frames;
    },
    get held() {
      const { geometries, textures, total } = renderer.info.memory;
      return { shapes: geometries, pictures: textures, bytes: total };
    },
    invalidate: schedule,
    setSleeper(next) {
      asked = next;
      wanted = next?.address ?? null;
      // Whoever is asked for is in the room already: at most their hair is worn another way.
      if (next && sleeper && seated === next.address) {
        // What was coming for someone else is given up.
        coming?.abort();
        coming = null;
        pending = null;
        arrives(null);
        sleeper.setHair(next.hair);
        // A band lies over the hair that is there: over other hair it lies otherwise.
        dress(false);
        schedule();
        return Promise.resolve();
      }
      // They are on their way already: they come with the hair that is asked for now.
      if (next && pending?.address === next.address) return pending.done;
      // What was still coming for someone else is given up.
      coming?.abort();
      coming = null;
      pending = null;
      arrives(null);
      if (!next) {
        // An empty room is asked for: whoever is in it leaves at once.
        leave();
        return Promise.resolve();
      }
      // Whoever is in the room stays until the one asked for is ready: the room is not left empty meanwhile.
      const mine = new AbortController();
      coming = mine;
      const done = loadSleeper(next.address, { arriving: (now) => coming === mine && arrives(now), signal: mine.signal, tier: how })
        .then((made) => {
          // Asked for, and no longer wanted by the time they were made: what was made of them is let go.
          if (disposed || wanted !== next.address) return made.dispose();
          const before = sleeper;
          if (before) scene.remove(before.scene);
          made.setHair(asked?.hair ?? next.hair);
          tell(made);
          scene.add(made.scene);
          sleeper = made;
          seated = next.address;
          // The sleeper sits or lies as the night has it, in the room that goes with that, and
          // the camera is on them from the first frame they are seen in.
          dip = null;
          dim = 1;
          enter(shown?.pose ?? 'upright');
          dress(false);
          // One who is seated while heads are looked through is looked through from the first.
          seen(seeThrough ? 1 : 0, seeInside ? 1 : 0);
          schedule();
          // Whoever they took the place of is let go.
          before?.dispose();
        })
        // No file for this sleeper, or it did not come: the room is empty, and nothing is broken. A load given up
        // for another is no failure: whoever is in the room stays for the one that is coming.
        .catch(() => {
          if (!mine.signal.aborted && wanted === next.address) leave();
        })
        .finally(() => {
          if (coming !== mine) return;
          coming = null;
          pending = null;
          arrives(null);
        });
      pending = { address: next.address, done };
      return done;
    },
    onArriving(hearer) {
      arriving.add(hearer);
      return () => arriving.delete(hearer);
    },
    setBody(body) {
      const next = body ? shownFor(body) : null;
      if (next === shown || (next && shown && sameShown(next, shown))) return;
      shown = next;
      breathTo = next?.breath ?? 0;
      bellyTo = next?.belly ?? 0;
      limbTo = next?.limb ?? 0;
      want(next?.pose ?? 'upright');
      if (Boolean(next?.mask) !== masked) {
        masked = Boolean(next?.mask);
        breathe();
      }
      if (!sleeper) return;
      tell(sleeper);
      // A sleeper who is to sit up, lie down or turn over is seen to move. One who breathes, or whose eyes move under their lids, is not.
      schedule(!dip && !roll);
    },
    setClock(next) {
      if (next === time || (next && time && next.hour === time.hour && next.since === time.since)) return;
      // An hour that goes by as a clock does changes the light too slowly to be seen to. One that is moved by hand does not.
      const gently = Boolean(next && time && Math.abs(next.since - time.since) < CLOCK_GOES_BY);
      time = next;
      // A room that is not on show has nothing to ease: it is lit for the hour it is told when it is next shown.
      if (room === 'bedroom') schedule(gently);
    },
    setBand(next) {
      const fresh = !band && next !== null;
      band = next;
      dress(fresh);
      schedule();
    },
    grab(x, y) {
      if (!laid || !wearer) return null;
      const [width, height] = [Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)];
      const group = wearer.with.worn.group;
      scene.updateMatrixWorld();
      ray.setFromCamera(pointer.set((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
      const [hit] = ray.intersectObject(group, true);
      if (!hit) return null;
      // How many metres a pixel is where the band was taken hold of, and which way round the head that part of it goes as seen.
      const deep = toward.copy(hit.point).sub(camera.position).dot(camera.getWorldDirection(outward));
      const metre = (2 * deep * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / height;
      const upright = mark.set(0, 1, 0).transformDirection(group.matrixWorld).clone();
      const middle = new THREE.Vector3(...wearer.with.middle).applyMatrix4(group.matrixWorld);
      const out = hit.point.clone().sub(middle);
      out.addScaledVector(upright, -out.dot(upright));
      const round = new THREE.Vector3().crossVectors(upright, out).normalize();
      const aside = round.dot(new THREE.Vector3(1, 0, 0).transformDirection(camera.matrixWorld));
      const [mm, degrees] = [metre * 1000, (aside * metre * 180) / (Math.PI * Math.max(0.03, out.length()))];
      return (right, down) => ({ heightMm: -down * mm, turnDeg: right * degrees });
    },
    setThrough(on) {
      if (on === seeThrough) return;
      seeThrough = on;
      schedule();
    },
    setInside(on) {
      if (on === seeInside) return;
      seeInside = on;
      schedule();
    },
    setBrain(state) {
      making = state;
      if (!cortex) return;
      cortex.brain.set(state ?? AT_REST);
      // Tints that follow a night as it plays change too little from one frame to the next to be seen to.
      if (inside > 0) schedule(true);
    },
    setContact(next) {
      touching = next;
      wearer?.with.worn.touch(next);
      schedule();
    },
    marks() {
      if (!laid || !wearer) return [];
      const [width, height] = [Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)];
      const group = wearer.with.worn.group;
      group.updateWorldMatrix(true, false);
      return laid.electrodes.map(({ place, at, out }) => {
        const where = mark.set(...at).applyMatrix4(group.matrixWorld);
        const facing = outward
          .set(...out)
          .transformDirection(group.matrixWorld)
          .dot(toward.copy(camera.position).sub(where).normalize());
        const seen = where.clone().project(camera);
        const [x, y] = [(seen.x * 0.5 + 0.5) * width, (0.5 - seen.y * 0.5) * height];
        return { place, x, y, seen: facing > 0.25 && seen.z < 1 && x >= 0 && x <= width && y >= 0 && y <= height };
      });
    },
    subject() {
      const head = sleeper?.head;
      if (!sleeper || !head) return null;
      const [width, height] = [Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)];
      const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      let behind = false;
      // A point of the head or the shoulders, and how far the flesh about it reaches: across the picture, and up it.
      const take = (point: THREE.Vector3, about = 0): void => {
        for (const [right, up] of about ? ABOUT : HERE) {
          const seen = toward
            .copy(point)
            .addScaledVector(outward.setFromMatrixColumn(camera.matrixWorld, 0), right * about)
            .addScaledVector(outward.setFromMatrixColumn(camera.matrixWorld, 1), up * about)
            .project(camera);
          if (seen.z > 1 || seen.z < -1) behind = true;
          const [x, y] = [(seen.x * 0.5 + 0.5) * width, (0.5 - seen.y * 0.5) * height];
          [box.left, box.right, box.top, box.bottom] = [
            Math.min(box.left, x),
            Math.max(box.right, x),
            Math.min(box.top, y),
            Math.max(box.bottom, y)
          ];
        }
      };
      camera.updateMatrixWorld();
      head.joint.updateWorldMatrix(true, false);
      const onHead = headIn.multiplyMatrices(head.joint.matrixWorld, head.toJoint);
      for (const at of Object.values(head.sites)) take(mark.set(...at).applyMatrix4(onHead));
      // The chin is on no list of sites. It is below the root of the nose by most of the height of the dome above the ears.
      const [root, crown, ear] = [head.sites.Nz, head.sites.Cz, head.sites.M1];
      if (root && crown && ear)
        take(mark.set(root[0], root[1] - CHIN.down * (crown[1] - ear[1]), root[2] - CHIN.back).applyMatrix4(onHead));
      for (const name of SHOULDERS) {
        const joint = sleeper.joints.get(name);
        if (joint) take(joint.getWorldPosition(mark), SHOULDER);
      }
      if (laid && wearer) {
        const group = wearer.with.worn.group;
        group.updateWorldMatrix(true, false);
        for (const { at } of laid.electrodes) take(mark.set(...at).applyMatrix4(group.matrixWorld));
      }
      return behind || box.left > box.right ? null : box;
    },
    setView(next) {
      const of = roomOf(next);
      if (next === views[of]) return;
      views[of] = next;
      // A place in the room that is not on show is where the camera will stand when it is.
      if (of !== room) return;
      orbit = UNTURNED;
      closes = CLOSES_IN;
      compose(false);
      // The lens opens or closes for the new place over the moments that follow.
      schedule();
    },
    turn(by) {
      if (!limits) return;
      const was = orbit;
      orbit = by
        ? { round: orbit.round + (by.round ?? 0), high: orbit.high + (by.high ?? 0), near: orbit.near * (by.near ?? 1) }
        : UNTURNED;
      closes = by ? FOLLOWS_IN : CLOSES_IN;
      compose(false);
      // At a limit nothing has moved, and nothing is drawn.
      if (orbit.round !== was.round || orbit.high !== was.high || orbit.near !== was.near) schedule();
    },
    get showing() {
      return {
        room,
        sleeper: seated,
        pose: heading(),
        view: views[room],
        turned: orbit,
        pixels: renderer.getPixelRatio(),
        through: seeThrough,
        inside: seeInside,
        hair: sleeper?.hair ?? 'none',
        mask: masked && room === 'bedroom',
        light: shone,
        band: laid
          ? {
              kind: band?.kind ?? null,
              clearance: laid.clearance,
              electrodes: laid.electrodes.map(({ place, at }) => ({ place, at, contact: touching?.[place] ?? null }))
            }
          : null
      };
    },
    setFree(next) {
      const now = next ?? STILL;
      if (sameFree(now, free)) return;
      free = now;
      closes = CLOSES_IN;
      compose(false);
      schedule();
    },
    setMotion(next) {
      moving = next;
      last = 0;
      if (moving) schedule(true);
    },
    onFrame(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    look() {
      schedule(true);
    },
    capture(type = 'image/png', quality) {
      // Framed as the still is, with the camera where its place puts it, drawn, and then put back as it was: on its way or at rest.
      const [was, going, left, put, may, hand, lamps] = [framed, framing, free, composed, limits, orbit, carried];
      free = STILL;
      orbit = UNTURNED;
      compose(true);
      draw(true);
      [framed, framing, free, composed, limits, orbit, carried] = [was, going, left, put, may, hand, lamps];
      studio.setRound(carried);
      place();
      return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The canvas gave no image.'))), type, quality);
      });
    },
    async gpuTime() {
      if (!measure) return null;
      return (await renderer.resolveTimestampsAsync('render')) ?? null;
    },
    dispose() {
      disposed = true;
      coming?.abort();
      arriving.clear();
      sleeper?.dispose();
      cancelAnimationFrame(request);
      watch.disconnect();
      listeners.clear();
      wearer?.with.dispose();
      cortex?.brain.dispose();
      studio.dispose();
      bedroom?.dispose();
      headBox?.group.removeFromParent();
      headBox?.dispose();
      pump?.group.removeFromParent();
      pump?.dispose();
      oximeter?.with.dispose();
      renderer.dispose();
    }
  };
}
