// Skin, as a browser can afford it.
//
// The pictures a sleeper's file brings say what the skin reflects, how dull it is and how open
// to the light. Three things are added here that no picture of that size can hold:
//
//   its relief     pores a quarter of a millimetre across and the fine hills between them, as a
//                  bump worked out where it is drawn, and faded out before it is too fine to draw
//   two highlights the broad one of the skin itself, and over it the tighter one of the oil on it
//   light through  where flesh is thin (an ear, the wing of a nostril) a lamp behind it shows red
//   its hollows    the inside of a nostril, the fold of an ear: a lamp does not get in there either
import * as THREE from 'three/webgpu';
import {
  Fn,
  abs,
  cross,
  dFdx,
  dFdy,
  dot,
  float,
  fwidth,
  luminance,
  materialRoughness,
  mix,
  mx_noise_float,
  mx_worley_noise_float,
  normalView,
  normalize,
  positionView,
  sign,
  smoothstep,
  texture,
  uv,
  vec3,
  vec4
} from 'three/tsl';
import { TIERS } from './tiers';
import type { Tier } from './tiers';

/** How many pores lie side by side across the skin's square of texture, and how many of the fine hills between them. */
export const PORES = 3200;
export const HILLS = 260;
/** How deep a pore is and how high a hill stands, in metres. */
const PORE = 0.000007;
const HILL = 0.000014;
/** The grey that stands for the skin's own level in a picture of its lines: what is darker lies below it. */
const LEVEL = 128 / 255;
/** The oil on the skin: how much of a second highlight it gives, and how tight that is. */
const OIL = 0.09;
const OIL_DULL = 0.5;
/** How thin flesh has to be, from 0 (thick) to 1 (none), before a lamp behind it begins to show, and where it shows in full. */
const THIN_FROM = 0.72;
const THIN_TO = 0.92;
/**
 * A hollow of the skin: how little of the light from all round a point gets, by its file's picture
 * of that, before a lamp's light is kept out of it too, where it is kept out most, and what share
 * of a lamp's light is left there. A lamp's shadows are too coarse to find the inside of a nostril.
 */
const HOLLOW = { from: 0.32, to: 0.14, left: 0.25 };
/**
 * Skin is not of one colour or of one dullness. It is blotched, a little: how many blotches lie
 * side by side across the skin's square of texture, broad ones and fine, how much lighter or
 * darker each kind makes it, and how much duller or less dull the broad ones make it.
 */
const UNEVEN = { broad: 34, fine: 150, tone: 0.07, finer: 0.035, dull: 0.07 };
/** Skin throws back less of a light that falls straight on it than most things do: its index of refraction. */
const INDEX = 1.4;
/** How many times duller the skin is drawn than its file's picture says: the picture is of skin under a studio's lamps. */
const DULLER = 1.12;
/** What a flush does to the skin's colour where it is at its fullest: more of the red comes back, and less of the rest. */
const FLUSHED = [1.18, 0.87, 0.85] as const;
/** What comes through thin flesh from a lamp behind it, in red, green and blue. */
const THROUGH = [0.85, 0.2, 0.1] as const;
/** The most of it, seen straight along the lamp's light: an ear with a lamp behind it glows, and is no lamp itself. */
const THROUGH_MOST = 0.2;
/** How many times what skin reflects it lets through, up to all of it: skin that reflects a quarter of the light is fair enough to let all of it through. */
const THROUGH_FAIR = 4;
/** The most of what could come through that the fairest skin lets through. */
const THROUGH_FAIREST = 0.3;

/**
 * The way a surface faces once a relief is laid on it: `height` is how far the relief stands
 * off the surface at each point, in metres. It is worked out from how the height changes from
 * one drawn point to the next, so the relief can be made by rule and needs no picture.
 */
export const relieved = (height: THREE.Node<'float'>): THREE.Node<'vec3'> =>
  Fn(() => {
    const across = dFdx(positionView);
    const down = dFdy(positionView);
    const first = cross(down, normalView);
    const second = cross(normalView, across);
    const area = dot(across, first);
    const slope = first
      .mul(dFdx(height))
      .add(second.mul(dFdy(height)))
      .mul(sign(area));
    return normalize(normalView.mul(abs(area)).sub(slope));
  })();

/**
 * The material that draws skin, from the plain one a file gives it. `thin` is the picture of how
 * much flesh lies behind the skin, where the file has one: white for thick, black for thin.
 * `tone` is what the skin's own colour is to be taken by, red, green and blue: a body whose
 * picture is paler than its head's is toned to the head. `lined` is the picture of the lines of
 * a skin that shows its years, where the file has one: its middle grey is the skin's own level,
 * and its black lies `deep` metres below that.
 */
export function skinOf(
  plain: THREE.Material,
  thin: THREE.Texture | null,
  tone?: readonly [number, number, number],
  tier: Pick<Tier, 'relief' | 'through'> = TIERS.fine,
  flush?: { where: THREE.Texture; full: THREE.Node<'float'> },
  lined?: { where: THREE.Texture; deep: number }
): THREE.MeshSSSNodeMaterial {
  const material = new THREE.MeshSSSNodeMaterial();
  for (const key in plain) {
    if (key !== 'type' && key !== 'uuid' && key !== 'id')
      (material as unknown as Record<string, unknown>)[key] = (plain as unknown as Record<string, unknown>)[key];
  }
  material.clearcoat = OIL;
  material.clearcoatRoughness = OIL_DULL;
  material.ior = INDEX;
  // Blotches, by rule: where each is goes with the skin.
  const broad = mx_noise_float(uv().mul(UNEVEN.broad));
  const blotched = broad
    .mul(UNEVEN.tone)
    .add(mx_noise_float(uv().mul(UNEVEN.fine)).mul(UNEVEN.finer))
    .add(1);
  material.roughnessNode = materialRoughness
    .mul(DULLER)
    .add(
      mx_noise_float(
        uv()
          .mul(UNEVEN.broad * 1.7)
          .add(11.3)
      ).mul(UNEVEN.dull)
    )
    .clamp(0.05, 1);
  // The file's picture of how open each point is to the light from all round also says where the skin is hollow.
  const from = plain as THREE.MeshStandardMaterial;
  if (from.map && from.aoMap) {
    const open = texture(from.aoMap, uv()).r;
    material.colorNode = texture(from.map, uv()).mul(
      smoothstep(HOLLOW.to, HOLLOW.from, open)
        .mul(1 - HOLLOW.left)
        .add(HOLLOW.left)
        .mul(blotched)
    );
    if (tone) material.colorNode = material.colorNode.mul(vec4(...tone, 1));
    // A flush: more blood shows where the file's picture says a face flushes, as far as it is flushed now.
    if (flush)
      material.colorNode = material.colorNode.mul(vec4(mix(vec3(1), vec3(...FLUSHED), texture(flush.where, uv()).r.mul(flush.full)), 1));
  } else if (tone) {
    material.color = material.color.clone().multiply(new THREE.Color().setRGB(...tone, THREE.LinearSRGBColorSpace));
  }

  // The relief: pits where the pores are, on low hills. Each is left out once it is finer than the picture can show.
  const pores = uv().mul(PORES);
  const hills = uv().mul(HILLS);
  const shown = (place: THREE.Node<'vec2'>): THREE.Node<'float'> => float(1).sub(fwidth(place).length().mul(0.9)).clamp(0, 1);
  const fine = mx_worley_noise_float(pores)
    .mul(PORE)
    .mul(shown(pores))
    .add(mx_noise_float(hills).mul(HILL).mul(shown(hills)));
  // The lines of age are the file's, a picture of how far below the skin each lies: they are part of the same relief.
  const height = lined
    ? fine.add(
        texture(lined.where, uv())
          .r.sub(LEVEL)
          .mul(lined.deep / LEVEL)
      )
    : fine;
  // A tier that leaves the relief out draws skin as smooth as its file has it.
  if (tier.relief) {
    material.normalNode = relieved(height);
    // The oil lies on the same relief as the skin under it.
    material.clearcoatNormalNode = material.normalNode;
  }

  // Only flesh as thin as an ear lets a lamp behind it through. The rule that draws it does not
  // know what else stands between the lamp and the skin, so thicker flesh is given none of it.
  const thinness = thin ? smoothstep(THIN_FROM, THIN_TO, float(1).sub(texture(thin, uv()).r)) : float(0);
  // What comes through has passed the skin's pigment twice: dark skin lets less of it through than fair.
  // (No more than so much of it, however fair: an ear with a lamp behind it is red at its rim, and is not a lantern.)
  const fair = from.map ? luminance(texture(from.map, uv()).rgb).mul(THROUGH_FAIR).clamp(0.12, THROUGH_FAIREST) : float(THROUGH_FAIREST);
  // A tier that leaves it out lets nothing through: an ear with a lamp behind it is dark.
  material.thicknessColorNode = tier.through
    ? vec3(...THROUGH)
        .mul(thinness)
        .mul(fair)
    : vec3(0);
  material.thicknessDistortionNode = float(0.25);
  material.thicknessAmbientNode = float(0.0);
  material.thicknessAttenuationNode = float(0.6);
  material.thicknessPowerNode = float(4.0);
  material.thicknessScaleNode = float(THROUGH_MOST);
  return material;
}
