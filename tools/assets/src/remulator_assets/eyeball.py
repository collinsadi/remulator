"""The picture of an eye: its pupil, its iris and its white, made by rule.

The model draws both eyes from one square of texture, the front of the eye at its middle. An iris
is painted here as an iris is built: fibres that run out from the pupil, a paler ring a third of
the way out where they bunch, a dark edge where the white begins. The white is not white: it is
warmer and redder away from the front, with a few fine vessels.

Numbers here were set by eye against lit pictures. None is a measurement.
"""

import numpy as np

from . import gnm, noise
from .skin import for_a_screen
from .uvspace import Layout, lay_out

# What a dark brown iris reflects of red, green and blue, in linear light: every sleeper's, for now.
IRIS = (0.105, 0.045, 0.02)
# What the white of the eye reflects at the front of the eye, and how much less of green and blue it
# reflects for each measure of blood showing through it.
WHITE = np.array([0.82, 0.78, 0.74])
VESSEL = np.array([0.05, 0.85, 0.70])
# How soft the edges of the pupil and of the iris are, in metres.
SOFT = 0.00022


def eye_layout(head: gnm.Head, size: int) -> Layout:
    """Where the inside of the eye (its white, its iris, its pupil) lies on its square of texture."""
    part = head.quad_parts() == gnm.PARTS.index("eye")
    quads, uvs = head.quads[part], head.quad_uvs[part]
    triangles = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    return lay_out(triangles, np.concatenate([uvs[:, [0, 1, 2]], uvs[:, [0, 2, 3]]]), size)


def _step(low: float, high: float, value: np.ndarray) -> np.ndarray:
    """A smooth rise from 0 at `low` to 1 at `high`."""
    t = np.clip((value - low) / (high - low), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def picture(head: gnm.Head, vertices: np.ndarray, joints: np.ndarray, layout: Layout, seed: int, iris: tuple[float, float, float] = IRIS) -> np.ndarray:
    """The colour of an eye, texel by texel: (N, N, 3) 8-bit, as a screen shows colour. Row 0 is the top."""
    vertices = np.asarray(vertices, dtype=np.float64)
    covered = layout.covered
    places = layout.of(vertices)[covered]
    # Each texel is of one eye or the other. Measured from that eye's own middle, the two are one eye.
    left, right = (np.asarray(joints[head.joint_names.index(name)], dtype=np.float64) for name in ("left_eye", "right_eye"))
    away = np.where((places[:, 0] > 0)[:, None], places - left, (places - right) * [-1.0, 1.0, 1.0])
    out = np.hypot(away[:, 0], away[:, 1])
    round_ = np.arctan2(away[:, 1], away[:, 0])

    def reach(group: str) -> float:
        """How far from the eye's axis the vertices of a group reach."""
        inside = head.within(group) & (vertices[:, 0] > 0)
        return float(np.hypot(*(vertices[inside] - left)[:, :2].T).max())

    pupil_edge, iris_edge = reach("pupils"), reach("irises")
    # How far out a texel is across the iris: 0 at the pupil's edge, 1 where the white begins.
    across = np.clip((out - pupil_edge) / (iris_edge - pupil_edge), 0.0, 1.0)

    # Fibres: fine and many round the pupil, long from the pupil outward.
    fibres = noise.fractal(np.stack([14 * np.cos(round_), 14 * np.sin(round_), 1.6 * across], axis=1), 1.0, seed, layers=4)
    bunched = np.exp(-(((across - 0.32 - 0.04 * noise.smooth(np.stack([3 * np.cos(round_), 3 * np.sin(round_), across * 0], axis=1), 1.0, seed + 7)) / 0.09) ** 2))
    shade = np.exp(0.55 * fibres) * (1.2 - 0.35 * across) * (1 + 0.45 * bunched)
    # Dark at the pupil's own edge and darker toward the edge of the iris.
    shade *= (0.55 + 0.45 * _step(0.0, 0.08, across)) * (1 - 0.62 * _step(0.8, 1.0, across))
    coloured = np.asarray(iris, dtype=np.float64) * shade[:, None]

    # The white: redder away from the front, with a few vessels, which are the walls between scattered points.
    front = np.clip(away[:, 2] / max(float(away[:, 2].max()), 1e-9), 0.0, 1.0)
    nearest, second = noise.cells(places, 0.0022, seed + 11)
    lines = np.exp(-(((second - nearest) / 0.05) ** 2))
    some = _step(0.1, 0.5, noise.fractal(places, 0.006, seed + 12, layers=2))
    blood = 0.10 * (1 - front) + 0.55 * lines * some * _step(iris_edge + 0.0015, iris_edge + 0.006, out)
    white = WHITE * np.exp(-np.outer(blood, VESSEL))

    is_white = _step(iris_edge - SOFT, iris_edge + SOFT, out)
    light = coloured * (1 - is_white[:, None]) + white * is_white[:, None]
    # A grey ring where the iris gives way to the white, and the pupil itself, which reflects nothing.
    light *= (1 - 0.35 * np.exp(-(((out - iris_edge) / 0.0004) ** 2)))[:, None]
    light *= _step(pupil_edge - SOFT, pupil_edge + SOFT, out)[:, None]

    colour = np.zeros((layout.size, layout.size, 3))
    colour[covered] = light
    return for_a_screen(layout.spread(colour))
