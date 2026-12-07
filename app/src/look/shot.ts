// A shot: everything that decides one picture of a built asset, read from the page's address. The
// same address always gives the same frame, so a picture can be taken again and compared.

export const LIGHTS = ['studio', 'raking', 'lamp', 'moon', 'dawn'] as const;
export type Light = (typeof LIGHTS)[number];

export interface Shot {
  /** The file to show, under the folder the asset build writes to. */
  asset: string;
  /** How far each face the head can make is turned up: its name and a weight from 0 to 1. */
  faces: Readonly<Record<string, number>>;
  /** Where the eyes look, in degrees: to the sleeper's left, and up. */
  gaze: readonly [left: number, up: number];
  /** How the head is turned on the neck, in degrees: to the sleeper's left, and up. */
  turn: readonly [left: number, up: number];
  /** The pose a whole sleeper is shown in, by its name in the file of poses beside the sleeper's own. At rest, if nothing is said. */
  pose: string | null;
  /** Where the camera stands: degrees round to the sleeper's left, degrees above, and metres away. */
  view: readonly [round: number, above: number, away: number];
  /** What the camera looks at, in the asset's own axes in metres. The middle of what is shown, if nothing is said. */
  aim: readonly [x: number, y: number, z: number] | null;
  /** True to mark the electrode sites the file carries for its head. */
  sites: boolean;
  /** With no perspective, as a contact sheet wants: how many metres of the scene the picture is tall. */
  flat: number | null;
  /**
   * How the scene is lit. `studio`: a soft lamp from the upper left. `raking`: a lamp low at the
   * camera's side, so that a low swell of the surface shows. `lamp`, `moon`, `dawn`: a bedside
   * lamp, moonlight from a window, and first light, as a sleeper is seen through a night.
   */
  light: Light;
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
  pose: null,
  view: [28, 6, 0.62],
  aim: null,
  sites: false,
  flat: null,
  light: 'studio',
  lids: true,
  webgl: false
};

const numbers = (text: string | null, count: number): number[] | null => {
  if (text === null) return null;
  const values = text.split(',').map(Number);
  return values.length === count && values.every(Number.isFinite) ? values : null;
};

/** The shot an address asks for. What it leaves out, or gets wrong, is as in the first shot. */
export function shotOf(search: string): Shot {
  const asked = new URLSearchParams(search);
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
    pose: /^[a-z]+$/.test(asked.get('pose') ?? '') ? asked.get('pose') : null,
    view: (numbers(asked.get('view'), 3) as [number, number, number] | null) ?? FIRST_SHOT.view,
    aim: numbers(asked.get('aim'), 3) as [number, number, number] | null,
    sites: asked.get('sites') === '1',
    flat: (numbers(asked.get('flat'), 1) ?? []).find((tall) => tall > 0) ?? null,
    light: LIGHTS.find((light) => light === asked.get('light')) ?? FIRST_SHOT.light,
    lids: asked.get('lids') !== '0',
    webgl: asked.get('webgl') === '1'
  };
}
