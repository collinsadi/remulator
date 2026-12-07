"""The skin of what shows of the body: its hands and its feet, as pictures made by rule.

It is the head's rule (see `skin.py`): the skin's own tone, shifted by blood and by the brown
pigment of skin, and mottled as skin is. What shifts them on a hand and a foot:

  the palm and the sole   have little pigment, on anyone, and more blood showing: less than half
                          of the skin's own pigment, so the darker the skin the more they differ
  the nails               show the blood under them through hardly any pigment, and shine
  the knuckles            are a little darker than the back of the hand

MakeHuman lays its whole body out on one square of texture, where the hands and the feet are a
small corner. They are laid out again here to fill a square of their own.

Numbers here were set by eye against lit pictures. None is a measurement.
"""

from dataclasses import dataclass

import numpy as np

from . import noise
from .bodies import Body, held_together
from .makehuman import Figure
from .skin import BLOOD, DULL, MOTTLE_BLOOD, MOTTLE_PIGMENT, PATCH_BLOOD, PATCH_PIGMENT, PIGMENT, SPECK, for_a_screen
from .uvspace import Layout, lay_out

SIZE = 1024
# The gap left between two pieces on the square, as a share of its side.
GAP = 10 / SIZE
# For each of these: how much more blood shows than in plain skin, how much more pigment, and how much duller it is.
# For the palm and the nail the pigment is a share of the skin's own, taken away.
PALM = (0.32, -0.55, 0.03)
NAIL = (0.50, -0.80, -0.30)
KNUCKLE = (0.04, 0.16, 0.03)
# What skin with no pigment in it reflects of green, in linear light: how much pigment a tone holds is reckoned from it.
BARE = 0.60
# How far round a knuckle its darker skin reaches, in metres.
ROUND_A_KNUCKLE = 0.009


@dataclass(frozen=True)
class LimbSkin:
    """The pictures of the hands' and feet's skin, each N by N with row 0 at the top, and where the mesh lies on them."""

    colour: np.ndarray  # (N, N, 3) 8-bit, as a screen shows colour
    roughness: np.ndarray  # (N, N) 8-bit: 0 a mirror, 255 chalk
    uvs: np.ndarray  # (T, 2) places on the square
    quad_uvs: np.ndarray  # (F, 4) for each quad that is drawn, in the order they are drawn in


def _step(low: float, high: float, value: np.ndarray) -> np.ndarray:
    """A smooth rise from 0 at `low` to 1 at `high`."""
    t = np.clip((value - low) / (high - low), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def laid_out_again(figure: Figure, drawn: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The quads that are drawn, on a square of their own: (T, 2) places and, for each quad, its four. One scale for every piece.

    The pieces keep their shapes and their sizes beside one another. They are set in rows, the
    tallest first, as large as still fits.
    """
    quad_uvs = figure.quad_uvs[drawn]
    used, compact = np.unique(quad_uvs, return_inverse=True)
    compact = compact.reshape(-1, 4)
    places = figure.uvs[used]
    piece = held_together(compact)
    of_place = np.zeros(len(used), dtype=np.int64)
    of_place[compact.reshape(-1)] = np.repeat(piece, 4)
    pieces = sorted(np.unique(piece), key=lambda one: (-np.ptp(places[of_place == one][:, 1]), int(one)))
    sizes = [np.ptp(places[of_place == one], axis=0) for one in pieces]

    def rows(scale: float) -> list[tuple[float, float]] | None:
        """Where the lower left corner of each piece goes at a scale, or nothing if they do not all fit."""
        corners, across, up, tallest = [], GAP, GAP, 0.0
        for wide, tall in sizes:
            wide, tall = wide * scale, tall * scale
            if across + wide + GAP > 1.0:
                across, up, tallest = GAP, up + tallest + GAP, 0.0
            if across + wide + GAP > 1.0 or up + tall + GAP > 1.0:
                return None
            corners.append((across, up))
            across, tallest = across + wide + GAP, max(tallest, tall)
        return corners

    low, high = 0.0, 1.0 / max(max(size) for size in sizes)
    for _ in range(30):
        middle = (low + high) / 2
        low, high = (middle, high) if rows(middle) is not None else (low, middle)
    corners = rows(low)
    out = np.zeros_like(places)
    for one, corner in zip(pieces, corners, strict=True):
        mine = of_place == one
        out[mine] = (places[mine] - places[mine].min(axis=0)) * low + corner
    return out, compact


def _normals(vertices: np.ndarray, quads: np.ndarray) -> np.ndarray:
    """A direction of length one out of the surface at every vertex the quads stand on. Nothing elsewhere."""
    corners = vertices[quads]
    across = np.cross(corners[:, 2] - corners[:, 0], corners[:, 3] - corners[:, 1])
    out = np.zeros_like(vertices)
    for corner in range(4):
        np.add.at(out, quads[:, corner], across)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def pigment_in(tone: tuple[float, float, float]) -> float:
    """How many measures of pigment a skin of this tone holds, reckoned from the green it reflects."""
    return max(0.0, float(np.log(BARE / tone[1]) / PIGMENT[1]))


def at_vertices(figure: Figure, body: Body, pigment: float) -> np.ndarray:
    """For every vertex of the figure: blood, pigment and dullness, each as its difference from plain skin. (V, 3).

    `pigment` is how many measures of it the skin itself holds: the palm, the sole and the nails lose a share of that.
    """
    vertices = body.vertices
    palm_skin = (PALM[0], PALM[1] * pigment, PALM[2])
    nail = (NAIL[0], NAIL[1] * pigment, NAIL[2])
    cubes = figure.joints_of(vertices)
    outward = _normals(vertices, figure.quads[figure.quads_of("body")])
    names = body.joint_names
    out = np.zeros((len(vertices), 3))

    def laid_over(share: np.ndarray, values: tuple[float, float, float]) -> None:
        out[:] = out * (1 - share[:, None]) + np.array(values) * share[:, None]

    def tied_to(*parts: str, side: str) -> np.ndarray:
        return body.ties[:, [place for place, name in enumerate(names) if name.startswith(parts) and name.endswith(f"_{side}")]].sum(axis=1)

    for side, sign in (("l", 1.0), ("r", -1.0)):
        upper = side.upper()
        wrist, first, last = cubes[f"{side}-hand"], cubes[f"{side}-finger-2-1"], cubes[f"{side}-finger-5-1"]
        palm = np.cross(last - wrist, first - wrist) * sign
        palm /= np.linalg.norm(palm)
        hand = _step(0.3, 0.7, tied_to("wrist", "metacarpal", "finger", side=upper))
        foot = _step(0.3, 0.7, tied_to("foot", side=upper))
        # The palm, and the sole, which faces the ground at rest.
        laid_over(hand * _step(0.15, 0.55, outward @ palm), palm_skin)
        laid_over(foot * _step(0.25, 0.65, -outward[:, 1]), palm_skin)

        # The last joint of each finger and of each toe, its tip, and the way its nail faces.
        ends = []
        for finger in range(1, 6):
            joint, tip = cubes[f"{side}-finger-{finger}-3"], cubes[f"{side}-finger-{finger}-4"]
            along = (tip - joint) / np.linalg.norm(tip - joint)
            # A finger's nail faces away from the palm. The thumb's faces away from the first finger.
            pad = palm if finger > 1 else cubes[f"{side}-finger-2-1"] - joint
            pad = pad - (pad @ along) * along
            ends.append((joint, tip, -pad / np.linalg.norm(pad), hand))
            for knuckle in (f"{side}-finger-{finger}-2", f"{side}-finger-{finger}-3"):
                near = np.exp(-((np.linalg.norm(vertices - cubes[knuckle], axis=1) / ROUND_A_KNUCKLE) ** 2))
                laid_over(hand * near * _step(0.2, 0.6, -(outward @ palm)), KNUCKLE)
        for toe in range(1, 6):
            joint, tip = (cubes[f"{side}-toe-{toe}-{place}"] for place in ((2, 3) if toe == 1 else (3, 4)))
            ends.append((joint, tip, np.array([0.0, 1.0, 0.0]), foot))
        for joint, tip, faces, part in ends:
            along = tip - joint
            far = (vertices - joint) @ along / (along @ along)
            # A nail covers the far half of the last joint, on its back.
            on_the_end = _step(0.42, 0.55, far) * (1 - _step(0.94, 1.05, far))
            laid_over(part * on_the_end * _step(0.6, 0.85, outward @ faces), nail)
    return out


def skin_of(figure: Figure, body: Body, tone: tuple[float, float, float], seed: int, size: int = SIZE) -> LimbSkin:
    """The pictures of a sleeper's hands and feet. `tone` is what the skin itself reflects, as for the head; `seed` decides the mottling."""
    uvs, quad_uvs = laid_out_again(figure, body.drawn)
    quads = figure.quads[body.drawn]
    triangles = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    corners = uvs[quad_uvs]
    layout: Layout = lay_out(triangles, np.concatenate([corners[:, [0, 1, 2]], corners[:, [0, 2, 3]]]), size)
    covered = layout.covered
    parts = layout.of(at_vertices(figure, body, pigment_in(tone)))[covered]
    places = layout.of(body.vertices)[covered]

    # Mottled as the head is, from other draws of the same seed.
    blood = parts[:, 0] + MOTTLE_BLOOD * noise.fractal(places, PATCH_BLOOD, seed + 20, layers=3)
    pigment = parts[:, 1] + MOTTLE_PIGMENT * noise.fractal(places, PATCH_PIGMENT, seed + 21, layers=3)
    speck = noise.smooth(places, SPECK, seed + 22)
    light = np.asarray(tone, dtype=np.float64) * np.exp(-np.outer(blood + 0.03 * speck, BLOOD) - np.outer(pigment + 0.03 * speck, PIGMENT))
    dull = DULL + parts[:, 2] + 0.04 * noise.smooth(places, 0.004, seed + 23)

    colour = np.zeros((size, size, 3))
    colour[covered] = light
    roughness = np.zeros((size, size))
    roughness[covered] = dull
    return LimbSkin(
        colour=for_a_screen(layout.spread(colour)),
        roughness=np.round(np.clip(layout.spread(roughness), 0, 1) * 255).astype(np.uint8),
        uvs=uvs,
        quad_uvs=quad_uvs,
    )
