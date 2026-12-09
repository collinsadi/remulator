// A shot: everything that decides one picture of a built asset, read from the page's address. The
// same address always gives the same frame, so a picture can be taken again and compared.

import { OPEN_LIDS } from '../stage/binding';
import { VIEWS } from '../stage/framing';
import type { View } from '../stage/framing';
import type { Hair } from '../stage/hair';

export const LIGHTS = ['studio', 'raking', 'lamp', 'moon', 'dawn', 'room'] as const;
export type Light = (typeof LIGHTS)[number];
const TYPES = ['straight', 'wavy', 'curly', 'coily'] as const;
const STYLES = ['shaved', 'short-crop', 'loose', 'braids', 'cornrows', 'locs'] as const;

export interface Shot {
  /** The file to show, under the folder the asset build writes to. */
  asset: string;
  /** How far each face the head can make is turned up: its name and a weight from 0 to 1. */
  faces: Readonly<Record<string, number>>;
  /** Where the eyes look, in degrees: to the sleeper's left, and up. */
  gaze: readonly [left: number, up: number];
  /** How the head is turned on the neck, in degrees: to the sleeper's left, and up. */
  turn: readonly [left: number, up: number];
  /** How the head is tilted toward the left shoulder, in degrees. */
  tilt: number;
  /** How full the chest and the abdomen are, each from 0 to 1. */
  breath: readonly [chest: number, belly: number];
  /** How far the face is flushed, from 0 to 1. */
  flush: number;
  /** How far a leg is drawn up, from 0 to 1. */
  limb: number;
  /** The head looked into, with its cortex making this: `rest`, `slow` (a slow wave crossing it), `spindle` or `alpha`. Not looked into, where nothing is said. */
  inside: 'rest' | 'slow' | 'spindle' | 'alpha' | null;
  /** The pose a whole sleeper is shown in, by its name in the file of poses beside the sleeper's own. At rest, if nothing is said. */
  pose: string | null;
  /**
   * The hair the head is shown with: `cast` for the hair the engine's cast gives the sleeper the
   * file is of, `none` for a bare head, or a kind, a style, how full it is and its length in centimetres.
   */
  hair: 'cast' | 'none' | Hair;
  /** Where the camera stands: degrees round to the sleeper's left, degrees above, and metres away. */
  view: readonly [round: number, above: number, away: number];
  /** What the camera looks at, in the asset's own axes in metres. The middle of what is shown, if nothing is said. */
  aim: readonly [x: number, y: number, z: number] | null;
  /**
   * One of the places the site's own camera has, for a sleeper who sits or lies: the camera then
   * stands where the site would put it with the whole picture free, and `view` and `aim` are left aside.
   */
  place: View | null;
  /** How far the camera is turned by hand from that place: degrees round, degrees up, and how many times nearer. */
  orbit: readonly [round: number, high: number, near: number];
  /** The device a whole sleeper wears on the head, by the name the engine's catalogue has it under. None, if nothing is said. */
  band: string | null;
  /** How the device is worn: millimetres above where it was designed to sit, degrees tilted, degrees turned. */
  fit: readonly [heightMm: number, tiltDeg: number, turnDeg: number];
  /** True to put a mask that gives air under pressure on the head, and, for one who lies in the bedroom, its pump on the bedside table. */
  mask: boolean;
  /** True to mark the electrode sites the file carries for its head. */
  sites: boolean;
  /** True to have the head looked through: its hair thinned away and the skin over the skull drawn faint. */
  through: boolean;
  /** With no perspective, as a contact sheet wants: how many metres of the scene the picture is tall. */
  flat: number | null;
  /**
   * How the scene is lit. `studio`: a soft lamp from the upper left. `raking`: a lamp low at the
   * camera's side, so that a low swell of the surface shows. `lamp`, `moon`, `dawn`: a bedside
   * lamp, moonlight from a window, and first light, as a sleeper is seen through a night. `room`:
   * for one who sits, the fitting room as the site has it, with its lamps, its wall and its stool.
   */
  light: Light;
  /**
   * The hour of the day, counted from midnight, to show a sleeper who lies in bed at: the bed
   * then stands in its bedroom, lit as the sky is at that hour, and `light` is left aside.
   */
  clock: number | null;
  /** In the bedroom: how far on the bedside lamp is, from 0 to 1. */
  lamp: number;
  /** False to draw the lids as the faces alone leave them, without keeping them out of the eyes. */
  lids: boolean;
  /** True to draw with WebGL 2 even where WebGPU is there. */
  webgl: boolean;
}

export const FIRST_SHOT: Shot = {
  asset: 'heads/middle.gltf',
  faces: {},
  gaze: [0, 0],
  turn: [0, 0],
  tilt: 0,
  breath: [0, 0],
  flush: 0,
  limb: 0,
  inside: null,
  pose: null,
  hair: 'cast',
  view: [28, 6, 0.62],
  aim: null,
  place: null,
  orbit: [0, 0, 1],
  band: null,
  fit: [0, 0, 0],
  mask: false,
  sites: false,
  through: false,
  flat: null,
  light: 'studio',
  clock: null,
  lamp: 0,
  lids: true,
  webgl: false
};

const numbers = (text: string | null, count: number): number[] | null => {
  if (text === null) return null;
  const values = text.split(',').map(Number);
  return values.length === count && values.every(Number.isFinite) ? values : null;
};

/** Hair as an address writes it: `coily,short-crop,0.8,2`. */
const hairOf = (text: string | null): Shot['hair'] => {
  if (text === 'none') return 'none';
  const [type, style, density, lengthCm] = (text ?? '').split(',');
  const kind = TYPES.find((one) => one === type);
  const worn = STYLES.find((one) => one === style);
  const full = Number(density);
  const long = Number(lengthCm);
  if (!kind || !worn || density === undefined || lengthCm === undefined || !(full >= 0 && full <= 1) || !(long >= 0 && long <= 100))
    return 'cast';
  return { type: kind, style: worn, density: full, lengthCm: long };
};

/** The hour of the night shots: in the small hours, when the moon's light through the window has reached the pillow. */
const SMALL_HOURS = 3.2;
/** The band the sleeper of a standard shot wears: the first of the catalogue. */
const BAND = 'forehead-4';

/**
 * The six standard shots a sleeper is judged by, each as the address that makes it: the fitting
 * room at three-quarter view; close on the side of the head, where a band passes the hairline and
 * the ear; the eyes, open as an awake sitter's are; the bed at night; the sleeping face, close;
 * the same face at dawn. An address that names one may say more, and what it says is taken over
 * the shot's own.
 */
export const SHOTS: Readonly<Record<string, string>> = {
  'fitting-room': `pose=upright&light=room&place=seated&orbit=-38,6,0.45&face=lids_up:${OPEN_LIDS}&band=${BAND}`,
  band: `pose=upright&light=room&place=side&face=lids_up:${OPEN_LIDS}&band=${BAND}`,
  eyes: `pose=upright&light=room&place=eyes&orbit=0,0,1.6&face=lids_up:${OPEN_LIDS}&band=${BAND}`,
  'bed-at-night': `pose=back&clock=${SMALL_HOURS}&place=bed&face=eyes_closed:1&band=${BAND}`,
  'sleeping-face': `pose=back&clock=${SMALL_HOURS}&place=face&face=eyes_closed:1&band=${BAND}`,
  'face-at-dawn': `pose=back&clock=6.3&place=face&face=eyes_closed:1&band=${BAND}`
};
/** Whose shots they are until an address says otherwise: the sleeper who is built first. */
const SITTER = 'sleepers/sam/sleeper.gltf';
const PLACES: readonly View[] = [...VIEWS.studio, ...VIEWS.bedroom];

/** The shot an address asks for. What it leaves out, or gets wrong, is as in the first shot. */
export function shotOf(search: string): Shot {
  const said = new URLSearchParams(search);
  const name = said.get('shot') ?? '';
  const named = Object.hasOwn(SHOTS, name) ? SHOTS[name] : undefined;
  // A standard shot is its own address, with whatever this one says laid over it.
  const asked = new URLSearchParams(named ? `asset=${SITTER}&${named}` : '');
  for (const [name, value] of said) asked.set(name, value);
  const faces: Record<string, number> = {};
  for (const part of (asked.get('face') ?? '').split(',')) {
    const [name, weight] = part.split(':');
    const value = Number(weight ?? 1);
    if (name && Number.isFinite(value)) faces[name] = Math.min(1, Math.max(0, value));
  }
  const asset = asked.get('asset');
  return {
    // A plain path under the build's folder: nothing that climbs out of it, and no address of another place.
    asset: asset && /^[\w-]+(\/[\w.-]+)+$/.test(asset) && !asset.includes('..') ? asset : FIRST_SHOT.asset,
    faces,
    gaze: (numbers(asked.get('gaze'), 2) as [number, number] | null) ?? FIRST_SHOT.gaze,
    turn: (numbers(asked.get('turn'), 2) as [number, number] | null) ?? FIRST_SHOT.turn,
    tilt: numbers(asked.get('tilt'), 1)?.[0] ?? FIRST_SHOT.tilt,
    breath: (numbers(asked.get('breath'), 2) as [number, number] | null) ?? FIRST_SHOT.breath,
    flush: numbers(asked.get('flush'), 1)?.[0] ?? FIRST_SHOT.flush,
    limb: numbers(asked.get('limb'), 1)?.[0] ?? FIRST_SHOT.limb,
    inside: (['rest', 'slow', 'spindle', 'alpha'] as const).find((name) => name === asked.get('inside')) ?? null,
    pose: /^[a-z]+$/.test(asked.get('pose') ?? '') ? asked.get('pose') : null,
    hair: hairOf(asked.get('hair')),
    view: (numbers(asked.get('view'), 3) as [number, number, number] | null) ?? FIRST_SHOT.view,
    aim: numbers(asked.get('aim'), 3) as [number, number, number] | null,
    place: PLACES.find((place) => place === asked.get('place')) ?? null,
    orbit: (numbers(asked.get('orbit'), 3)?.[2] ?? 0) > 0 ? (numbers(asked.get('orbit'), 3) as [number, number, number]) : FIRST_SHOT.orbit,
    band: /^[a-z0-9-]+$/.test(asked.get('band') ?? '') ? asked.get('band') : null,
    fit: (numbers(asked.get('fit'), 3) as [number, number, number] | null) ?? FIRST_SHOT.fit,
    mask: asked.get('mask') === '1',
    sites: asked.get('sites') === '1',
    through: asked.get('through') === '1',
    flat: (numbers(asked.get('flat'), 1) ?? []).find((tall) => tall > 0) ?? null,
    light: LIGHTS.find((light) => light === asked.get('light')) ?? FIRST_SHOT.light,
    clock: (numbers(asked.get('clock'), 1) ?? []).find((hour) => hour >= 0 && hour < 24) ?? null,
    lamp: Math.min(1, Math.max(0, (numbers(asked.get('lamp'), 1) ?? [FIRST_SHOT.lamp])[0]!)),
    lids: asked.get('lids') !== '0',
    webgl: asked.get('webgl') === '1'
  };
}
