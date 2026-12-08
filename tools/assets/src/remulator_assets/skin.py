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
  relief      for a skin that shows its years: how far below the skin each line of age lies

A skin shows its years by rule too. Lines lie where a face folds: across the forehead, up
between the brows, out from the corners of the eyes, under the eyes, from the nose down past the
mouth, up the upper lip, round the neck. Between them the skin is finely creased. It is
blotched more, has brown spots where the sun has been on it, and its lips are paler. A sleeper's
age is the engine's to say: it is given here as a number of years, and nothing else is.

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
    "left_infraorbital_region": (0.10, 0.05, 0.00, 0.5, 0.8),
    "right_infraorbital_region": (0.10, 0.05, 0.00, 0.5, 0.8),
    "chin_region": (0.14, 0.03, -0.03, 0.3, 1.0),
    "upper_lip_region": (0.08, 0.07, 0.00, 0.3, 0.8),
    "lower_lip_region": (0.08, 0.05, 0.00, 0.3, 0.8),
    "nose_region": (0.26, 0.04, -0.12, 0.6, 0.45),
    "left_orbital_region": (0.16, 0.12, -0.04, 0.1, 0.35),
    "right_orbital_region": (0.16, 0.12, -0.04, 0.1, 0.35),
    "ears": (0.34, 0.08, 0.04, 0.7, 0.12),
    "upper_lip": (0.60, -0.20, -0.14, 0.5, 0.5),
    "lower_lip": (0.60, -0.20, -0.14, 0.5, 0.5),
}
# How dull skin is where nothing is said of it, from 0 (a mirror) to 1 (chalk).
DULL = 0.56
# How far the mottling goes each way, in measures of blood and of pigment, and the size of its patches in metres.
MOTTLE_BLOOD, MOTTLE_PIGMENT = 0.10, 0.06
PATCH_BLOOD, PATCH_PIGMENT, SPECK = 0.009, 0.02, 0.0012

# A skin shows its years from about thirty-five, and all of them by eighty.
YOUNG, OLD = 35.0, 80.0
# The deepest line a relief can hold, in metres: its picture's darkest is so far below the skin, its lightest so far above.
RELIEF = 0.001
# Lines of age that run side by side, family by family: the parts of the face they lie in; which way
# they run ("across" the face, "up" it, or "aslant"); how far apart, how deep at eighty, and how wide
# for how far apart; how far they wander from straight, as a share of how far apart they are; and
# from what share of a skin's years they begin to show.
#                         parts                                                          run       apart    deep     wide  wander  from
FAMILIES: tuple[tuple[tuple[str, ...], str, float, float, float, float, float], ...] = (
    (("forehead_region",), "across", 0.0085, 0.00036, 0.15, 1.1, 0.05),
    (("left_infraorbital_region", "right_infraorbital_region"), "across", 0.0036, 0.00006, 0.20, 1.3, 0.20),
    (("upper_lip_region",), "up", 0.0027, 0.00012, 0.20, 0.6, 0.45),
    (("left_cheek_region", "right_cheek_region", "left_parotid_region", "right_parotid_region"), "aslant", 0.0028, 0.00003, 0.25, 1.6, 0.40),
)
# The lines between the brows, which run up the face: how far apart, how deep at eighty, how wide, and how far to each side of the middle of the face they are found, in metres.
BETWEEN_BROWS = (0.0072, 0.00028, 0.16, 0.0075)
# The lines round the neck: as a family above, for skin below the chin by so many metres and more.
NECK = ("across", 0.0115, 0.00048, 0.17, 0.7, 0.20)
NECK_BELOW = 0.012
# The lines out from the corner of each eye: how many to a turn about the corner, how deep at eighty, how wide, and how far from the corner they reach, in metres.
CROWS = (40.0, 0.00020, 0.20, 0.022)
# The folds where one part of the face meets another: from beside the nose down past the mouth, and
# from the corners of the mouth down beside the chin. The parts on each side of the fold, and how deep it is at eighty.
FOLDS: tuple[tuple[tuple[str, ...], tuple[str, ...], float], ...] = (
    (("left_cheek_region", "right_cheek_region", "left_infraorbital_region", "right_infraorbital_region"), ("upper_lip_region",), 0.00014),
    (("left_cheek_region", "right_cheek_region"), ("lower_lip_region", "chin_region"), 0.00009),
)
# How sharply a fold falls away to each side of its middle: more is narrower. A fold is a broad hollow, and not a line.
FOLD_NARROW = 1.0
# The fine creasing of old skin everywhere: how deep, and the size of its grain, in metres.
CREPE, CREPE_GRAIN = 0.00005, 0.0015
# What a line does to the colour at the bottom of it: so much of the light does not come back out of one this deep, in metres, or deeper.
SHADED, SHADED_AT = 0.22, 0.0008
# Brown spots: the size of the cells they are scattered in, in metres, what share of a cell's width a spot is across,
# how many cells in a hundred hold one at eighty, and how much pigment a spot adds.
SPOT_CELL, SPOT_WIDE, SPOTS, SPOT_PIGMENT = 0.011, 0.22, 34, 0.42
# What else a skin's years do, at eighty: blotched so much more, so much duller, the lips so much less red, the skin under the eyes so much darker.
MORE_MOTTLED, DRIER, PALER_LIPS, DARKER_UNDER = 0.9, 0.07, 0.45, 0.10


@dataclass(frozen=True)
class Skin:
    """The pictures of a skin, each N by N with row 0 at the top."""

    colour: np.ndarray  # (N, N, 3) 8-bit, as a screen shows colour
    roughness: np.ndarray  # (N, N) 8-bit: 0 a mirror, 255 chalk
    flush: np.ndarray  # (N, N) 8-bit: 255 where a flush shows most
    thickness: np.ndarray  # (N, N) 8-bit: 255 where the flesh is thickest
    relief: np.ndarray | None = None  # (N, N) 8-bit: 128 the skin's own level, 0 a line RELIEF deep. None for a skin that shows no years


def years_shown(age: float | None) -> float:
    """How far a skin shows its years, from 0 (not at all) to 1 (all of them). A skin of no stated age shows none."""
    return 0.0 if age is None else float(np.clip((age - YOUNG) / (OLD - YOUNG), 0.0, 1.0))


def _side_by_side(places: np.ndarray, run: str, apart: float, wide: float, wander: float, seed: int) -> np.ndarray:
    """Lines that run side by side, `apart` from one to the next: for each (M, 3) place, from 0 (between lines) to 1 (in one).

    The lines are counted along the way that crosses them: up the face for lines that run across
    it, across it for lines that run up it. They wander from straight, and each fades and comes
    back along its length, as a line of a face does.
    """
    x, y, z = places[:, 0], places[:, 1], places[:, 2]
    counted = {"across": y, "up": x, "aslant": (y + 0.8 * np.abs(x) - 0.3 * z) / 1.3}[run]
    bent = wander * noise.fractal(places, 6 * apart, seed, layers=2)
    turn = counted / apart + bent
    from_line = np.abs(turn - np.round(turn))
    # How strongly each line is drawn where this place is on it: a slow change along it, never quite nothing.
    drawn = 0.55 + 0.45 * noise.smooth(places + np.round(turn)[:, None] * 0.37, 5 * apart, seed + 1)
    return np.exp(-((from_line / wide) ** 2)) * np.clip(drawn, 0.0, 1.0)


def _lines_of_age(
    head: gnm.Head, vertices: np.ndarray, layout: Layout, places: np.ndarray, shown: float, seed: int
) -> tuple[np.ndarray, np.ndarray]:
    """How far below the skin each covered texel lies, in metres (nothing or more), for a skin that shows `shown` of its years.

    Two answers: with everything in it (the lines, the folds, the fine creasing), and with the
    lines alone, which are narrow enough to keep the light out of their bottoms.
    """
    covered = layout.covered
    outer = layout.of(head.group("skin_exterior").astype(np.float64))[covered]

    def share(*names: str) -> np.ndarray:
        both = np.clip(sum(head.group(name).astype(np.float64) for name in names), 0.0, 1.0)
        return layout.of(both)[covered]

    def grown(since: float) -> float:
        # A family of lines begins to show at some share of a skin's years, and is in full at all of them.
        return float(np.clip((shown - since) / (1 - since), 0.0, 1.0))

    deep = np.zeros(len(places))
    for index, (parts, run, apart, depth, wide, wander, since) in enumerate(FAMILIES):
        deep += depth * grown(since) * share(*parts) * _side_by_side(places, run, apart, wide, wander, seed + 20 + 3 * index)

    # Round the neck: the skin below the chin that is no part of the face.
    lowest = float(vertices[head.group("chin_region") > 0.5][:, 1].min())
    face = layout.of(head.group("hockey_mask").astype(np.float64))[covered]
    below = np.clip((lowest - NECK_BELOW - places[:, 1]) / 0.01, 0.0, 1.0) * (1 - face)
    run, apart, depth, wide, wander, since = NECK
    deep += depth * grown(since) * below * _side_by_side(places, run, apart, wide, wander, seed + 60)

    # Out from the corner of each eye: lines that fan toward the temple, in the flat of the side of the head.
    count, depth, wide, reach = CROWS
    sockets = head.group("eye_sockets") > 0.5
    for side in (1.0, -1.0):
        corner = vertices[sockets & (vertices[:, 0] * side > 0)]
        corner = corner[np.argmax(corner[:, 0] * side)]
        out = (places[:, 0] - corner[0]) * side
        back, up = corner[2] - places[:, 2], places[:, 1] - corner[1]
        far = np.sqrt(out**2 + back**2 + up**2)
        turn = np.arctan2(up, np.maximum(back + 0.6 * out, 1e-6)) * count / (2 * np.pi) + 0.4 * noise.smooth(places, 0.006, seed + 70)
        fan = np.exp(-((np.abs(turn - np.round(turn)) / wide) ** 2))
        # Within reach of the corner, behind it and not in front, and no more than a hand's breadth above or below level.
        near = np.clip(far / 0.007, 0.0, 1.0) * np.clip(1 - far / reach, 0.0, 1.0) * np.clip((back + 0.6 * out) / 0.004, 0.0, 1.0)
        level = np.clip(1 - np.abs(np.arctan2(up, np.maximum(back + 0.6 * out, 1e-6))) / 0.9, 0.0, 1.0)
        deep += depth * grown(0.1) * fan * near * level

    # Up between the brows: two or three lines, close to the middle of the face.
    apart, depth, wide, beside = BETWEEN_BROWS
    middle = np.exp(-((places[:, 0] / beside) ** 2))
    deep += depth * grown(0.2) * share("middle_brow_region") * middle * _side_by_side(places, "up", apart, wide, 0.6, seed + 50)

    lines = deep.copy()
    # Where two parts of the face meet, the skin folds: deepest along the meeting, and falling away to each side.
    for one, other, depth in FOLDS:
        deep += depth * grown(0.0) * np.clip(4 * share(*one) * share(*other), 0.0, 1.0) ** FOLD_NARROW

    # And everywhere a fine creasing, deeper for more years.
    deep += CREPE * shown * (0.5 + 0.5 * noise.fractal(places, CREPE_GRAIN, seed + 80, layers=2)) ** 2
    return deep * outer, lines * outer


def _spots(places: np.ndarray, shown: float, seed: int) -> np.ndarray:
    """Brown spots, as the sun leaves them on old skin: for each place, from 0 (none) to 1 (the middle of one)."""
    near, _ = noise.cells(places, SPOT_CELL, seed + 90)
    # One cell in so many holds a spot: which, is told by a slow noise, so that spots gather where they do and are few elsewhere.
    many = np.clip((noise.smooth(places, 4 * SPOT_CELL, seed + 91) + 1) / 2, 0.0, 1.0)
    held = many > 1 - SPOTS * shown / 100
    return np.where(held, np.clip(1 - near / SPOT_WIDE, 0.0, 1.0) ** 0.7, 0.0)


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


def skin_of(
    head: gnm.Head, vertices: np.ndarray, layout: Layout, tone: tuple[float, float, float], seed: int, age: float | None = None
) -> Skin:
    """The pictures of a head's skin.

    `tone` is what the skin itself reflects of red, green and blue, in linear light. `seed`
    decides the mottling, where the lines of age wander and where the spots fall, and nothing
    else. `age` is the sleeper's, in years: a skin of thirty-five or less, or of no stated age,
    shows none of it and has no relief.
    """
    shown = years_shown(age)
    covered = layout.covered
    parts = layout.of(at_vertices(head))[covered]
    places = layout.of(np.asarray(vertices, dtype=np.float64))[covered]
    # What is not outer skin: the lining of the mouth and of the lids, which is wet, and the inside of the nostrils, which is skin that no light gets to.
    inner = 1.0 - layout.of(head.group("skin_exterior").astype(np.float64))[covered]
    wet = layout.of(head.within("mouth_sock", "eye_sockets").astype(np.float64))[covered]
    lining = inner * wet
    nostril = inner * (1 - wet)

    blood = parts[:, 0] + MOTTLE_BLOOD * (1 + MORE_MOTTLED * shown) * noise.fractal(places, PATCH_BLOOD, seed, layers=3)
    pigment = parts[:, 1] + MOTTLE_PIGMENT * (1 + MORE_MOTTLED * shown) * noise.fractal(places, PATCH_PIGMENT, seed + 1, layers=3)
    deep = narrow = None
    if shown > 0:
        outer = 1 - inner
        lips = layout.of(np.clip(head.group("upper_lip") + head.group("lower_lip"), 0, 1).astype(np.float64))[covered]
        under = layout.of(np.clip(head.group("left_infraorbital_region") + head.group("right_infraorbital_region"), 0, 1).astype(np.float64))[covered]
        blood -= PALER_LIPS * shown * lips * parts[:, 0]
        pigment += DARKER_UNDER * shown * under + SPOT_PIGMENT * _spots(places, shown, seed) * outer * (1 - lips)
        deep, narrow = _lines_of_age(head, np.asarray(vertices, dtype=np.float64), layout, places, shown, seed)
    # A fine speckle in both, the size of a pore's shadow.
    speck = noise.smooth(places, SPECK, seed + 2)
    blood += 0.03 * speck
    pigment += 0.03 * speck
    light = np.asarray(tone, dtype=np.float64) * np.exp(-np.outer(blood, BLOOD) - np.outer(pigment, PIGMENT))
    if narrow is not None:
        # Less light comes back out of the bottom of a line than off the skin beside it.
        light *= (1 - SHADED * np.clip(narrow / SHADED_AT, 0.0, 1.0))[:, None]
    light = light * (1 - lining[:, None]) + LINING * lining[:, None]
    light *= 1 - (1 - NOSTRIL) * nostril[:, None]

    dull = DULL + DRIER * shown + parts[:, 2] + 0.04 * noise.smooth(places, 0.004, seed + 3)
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
    if deep is not None:
        # The skin's own level is the middle of the picture: a line is darker than that by how deep it is.
        level = np.full((size, size), 128 / 255)
        level[covered] = 128 / 255 - np.clip(deep / RELIEF, 0.0, 1.0) * 128 / 255
        spread = layout.spread(np.where(covered, level, 0.0))
        pictures["relief"] = np.round(np.clip(np.where(covered, level, np.where(spread > 0, spread, 128 / 255)), 0, 1) * 255).astype(np.uint8)
    return Skin(colour=for_a_screen(layout.spread(colour)), **pictures)
