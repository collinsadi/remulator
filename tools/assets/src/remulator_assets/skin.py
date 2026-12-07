"""The skin of a sleeper's head, as pictures on its square of texture, made by rule.

No photograph of anyone is in it. A sleeper's skin has a tone: the colour of the skin itself, as
a light meter would read it. Over the face that tone shifts, as it does on every face, with two
things under the surface: blood, which reddens the lips, the cheeks, the nose and the ears, and
the brown pigment of skin, of which there is more round the eyes and less on the lips. Each is
given here as so much more or less than the skin's own, part by part of the face, from the parts
the head model marks on its mesh. Fine noise mottles both, as skin is mottled.

The pictures:

  colour      what the skin reflects, with nothing lit or shadowed in it
  roughness   how dull each part is: the nose and forehead shine, the lips are moist
  flush       where a rush of blood shows when the sleeper flushes
  thickness   how much flesh is behind the skin: light comes through an ear and the wing of a nostril

Numbers here were set by eye against lit pictures of the head. None is a measurement.
"""

from dataclasses import dataclass

import numpy as np

from . import gnm, noise
from .uvspace import Layout

# How much each of the three colours of light is taken up by one measure more of blood, and of pigment.
# Blood takes green and blue and leaves red. Pigment takes all three, blue most.
BLOOD = np.array([0.02, 0.55, 0.40])
PIGMENT = np.array([0.45, 0.62, 0.75])
# The wet lining of the mouth and of the lids, which is not skin: what it reflects, in linear light.
LINING = np.array([0.42, 0.11, 0.10])
# How much of what skin reflects the inside of a nostril does: it is skin, deep in a hollow, and a lamp's shadows are too coarse to find it.
NOSTRIL = 0.18

# For each part of the face the model marks: how much more blood shows there, how much more
# pigment, how much duller it is than the rest (less than nothing: shinier), how much it flushes,
# and how thick the flesh behind it is. A part not named here is as the skin itself.
#
# Where two parts overlap the later named is laid over the earlier, so the list runs from the
# broad to the narrow: the lips come after the region of the mouth they lie in.
#                                blood  pigment  dull   flush  thick
PARTS: dict[str, tuple[float, float, float, float, float]] = {
    "forehead_region": (0.05, 0.05, -0.10, 0.3, 1.0),
    "left_cheek_region": (0.30, 0.00, 0.00, 1.0, 1.0),
    "right_cheek_region": (0.30, 0.00, 0.00, 1.0, 1.0),
    "left_zygomatic_region": (0.22, 0.00, -0.04, 0.9, 1.0),
    "right_zygomatic_region": (0.22, 0.00, -0.04, 0.9, 1.0),
    "left_infraorbital_region": (0.10, 0.12, 0.00, 0.5, 0.8),
    "right_infraorbital_region": (0.10, 0.12, 0.00, 0.5, 0.8),
    "chin_region": (0.14, 0.03, -0.03, 0.3, 1.0),
    "upper_lip_region": (0.08, 0.07, 0.00, 0.3, 0.8),
    "lower_lip_region": (0.08, 0.05, 0.00, 0.3, 0.8),
    "nose_region": (0.26, 0.04, -0.12, 0.6, 0.45),
    "left_orbital_region": (0.16, 0.26, -0.04, 0.1, 0.35),
    "right_orbital_region": (0.16, 0.26, -0.04, 0.1, 0.35),
    "ears": (0.34, 0.08, 0.04, 0.7, 0.12),
    "upper_lip": (1.00, -0.50, -0.14, 0.5, 0.5),
    "lower_lip": (1.00, -0.50, -0.14, 0.5, 0.5),
}
# How dull skin is where nothing is said of it, from 0 (a mirror) to 1 (chalk).
DULL = 0.56
# How far the mottling goes each way, in measures of blood and of pigment, and the size of its patches in metres.
MOTTLE_BLOOD, MOTTLE_PIGMENT = 0.10, 0.06
PATCH_BLOOD, PATCH_PIGMENT, SPECK = 0.009, 0.02, 0.0012


@dataclass(frozen=True)
class Skin:
    """The pictures of a skin, each N by N with row 0 at the top."""

    colour: np.ndarray  # (N, N, 3) 8-bit, as a screen shows colour
    roughness: np.ndarray  # (N, N) 8-bit: 0 a mirror, 255 chalk
    flush: np.ndarray  # (N, N) 8-bit: 255 where a flush shows most
    thickness: np.ndarray  # (N, N) 8-bit: 255 where the flesh is thickest


def for_a_screen(light: np.ndarray) -> np.ndarray:
    """Linear light, from 0 to 1, as the 8-bit numbers a screen shows it by."""
    light = np.clip(light, 0.0, 1.0)
    curved = np.where(light <= 0.0031308, light * 12.92, 1.055 * np.power(light, 1 / 2.4) - 0.055)
    return np.round(curved * 255).astype(np.uint8)


def in_light(shown: np.ndarray) -> np.ndarray:
    """The 8-bit numbers a screen shows a colour by, as linear light from 0 to 1."""
    curved = np.asarray(shown, dtype=np.float64) / 255
    return np.where(curved <= 0.04045, curved / 12.92, np.power((curved + 0.055) / 1.055, 2.4))


def at_vertices(head: gnm.Head) -> np.ndarray:
    """For every vertex: blood, pigment, dullness, flush and thickness, each as its difference from plain skin. (V, 5)."""
    out = np.zeros((len(head.vertices), 5))
    out[:, 4] = 1.0
    for name, values in PARTS.items():
        share = head.group(name).astype(np.float64)[:, None]
        out = out * (1 - share) + np.array(values) * share
    return out


def skin_of(head: gnm.Head, vertices: np.ndarray, layout: Layout, tone: tuple[float, float, float], seed: int) -> Skin:
    """The pictures of a head's skin.

    `tone` is what the skin itself reflects of red, green and blue, in linear light. `seed`
    decides the mottling, and nothing else.
    """
    covered = layout.covered
    parts = layout.of(at_vertices(head))[covered]
    places = layout.of(np.asarray(vertices, dtype=np.float64))[covered]
    # What is not outer skin: the lining of the mouth and of the lids, which is wet, and the inside of the nostrils, which is skin that no light gets to.
    inner = 1.0 - layout.of(head.group("skin_exterior").astype(np.float64))[covered]
    wet = layout.of(head.within("mouth_sock", "eye_sockets").astype(np.float64))[covered]
    lining = inner * wet
    nostril = inner * (1 - wet)

    blood = parts[:, 0] + MOTTLE_BLOOD * noise.fractal(places, PATCH_BLOOD, seed, layers=3)
    pigment = parts[:, 1] + MOTTLE_PIGMENT * noise.fractal(places, PATCH_PIGMENT, seed + 1, layers=3)
    # A fine speckle in both, the size of a pore's shadow.
    speck = noise.smooth(places, SPECK, seed + 2)
    blood += 0.03 * speck
    pigment += 0.03 * speck
    light = np.asarray(tone, dtype=np.float64) * np.exp(-np.outer(blood, BLOOD) - np.outer(pigment, PIGMENT))
    light = light * (1 - lining[:, None]) + LINING * lining[:, None]
    light *= 1 - (1 - NOSTRIL) * nostril[:, None]

    dull = DULL + parts[:, 2] + 0.04 * noise.smooth(places, 0.004, seed + 3)
    # The lining is wet. The inside of a nostril is not.
    dull = dull * (1 - lining) + 0.2 * lining
    dull = dull * (1 - nostril) + 0.8 * nostril

    size = layout.size
    colour = np.zeros((size, size, 3))
    colour[covered] = light
    pictures = {}
    for name, values in (("roughness", dull), ("flush", parts[:, 3] * (1 - lining)), ("thickness", parts[:, 4])):
        picture = np.zeros((size, size))
        picture[covered] = values
        pictures[name] = np.round(np.clip(layout.spread(picture), 0, 1) * 255).astype(np.uint8)
    return Skin(colour=for_a_screen(layout.spread(colour)), **pictures)
