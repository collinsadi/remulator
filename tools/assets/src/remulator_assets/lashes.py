"""The lashes of a head: a fringe along the edge of each lid, made by rule.

A fringe is a narrow band of quads that begins on a lid's edge and runs out along the lashes: a
root, a middle and a tip for each vertex of the edge. The lashes themselves are drawn on it where
a head is shown, as fine lines from root to tip. Each lid has two such bands, one curling away
from the other lid more than the other does: lashes are not all in one sheet, and a single band
seen from the side, along the lid, would be seen edge on and not at all.

A lash grows out from the eye, as seen from the eye's own middle, and forward, and curls away from
the other lid: an upper lash upward, a lower one downward. Because the way out from the eye is
taken at the lid's edge wherever that edge is, the lashes of a closed lid point a little down,
clear of the cheek, and those of an open one a little up, with nothing more said.
"""

from dataclasses import dataclass

import numpy as np

from . import gnm
from .expressions import Eye, eyes

# How long the longest lashes of an upper lid and of a lower one are, in metres.
UPPER, LOWER = 0.0085, 0.0052
# How far off the lid's edge a lash is rooted, so that the two are never drawn in one place.
OFF = 0.0002
# For each of a lid's two bands, how much a lash leans away from the other lid at its root and at
# its tip. And how much the lashes at the two ends of a lid lean toward those ends. Each as so much
# of the way out from the eye.
LEAN = {"upper": ((0.1, 0.55), (-0.3, -0.5)), "lower": ((0.2, 0.45), (-0.2, -0.3))}
FAN = 0.45
# How much a lash heads the way the face looks, against the way out from the eye: enough that the
# lashes of a closed lid stand clear of the lid below it.
AHEAD = 0.9
ROWS = 3
# How many lashes are drawn across a band where a head is shown: a lid's second band is set half a lash along from its first.
ACROSS = 64


@dataclass(frozen=True)
class Fringe:
    """The lashes of a head at rest, and what each face does to them."""

    vertices: np.ndarray  # (N, 3)
    quads: np.ndarray  # (F, 4), counted from the fringe's own first vertex
    uvs: np.ndarray  # (N, 2): along the lid from the nose outward, and from root (0) to tip (1)
    grows_from: np.ndarray  # (N,) the vertex of the head, on a lid's edge, that each belongs to
    faces: dict[str, np.ndarray]  # for each face the head can make, (N, 3) offsets from rest


def _lid(vertices: np.ndarray, centre: np.ndarray, edge: np.ndarray, which: str, leans: tuple[float, float], off: float, outward: float) -> np.ndarray:
    """One band of one lid's fringe for a head in some shape: (ROWS, n, 3), root to tip. Its lashes are rooted `off` from the lid's edge."""
    points = vertices[edge]
    out = points - centre
    out = out / np.linalg.norm(out, axis=1, keepdims=True)
    along = np.linspace(0.0, 1.0, len(edge))
    # Longest a little past the middle of the lid, short at both ends.
    long = (UPPER if which == "upper" else LOWER) * (0.4 + 0.6 * np.sin(np.pi * along**0.8))
    up = np.array([0.0, 1.0 if which == "upper" else -1.0, 0.0])
    aside = np.outer((along - 0.5) * 2 * FAN, [outward, 0.0, 0.0])
    rows = [points + off * out]
    for lean in leans:
        heading = out + [0.0, 0.0, AHEAD] + lean * up + aside
        heading = heading / np.linalg.norm(heading, axis=1, keepdims=True)
        rows.append(rows[-1] + heading * (long / (ROWS - 1))[:, None])
    return np.stack(rows)


def _fringe(head: gnm.Head, both: tuple[Eye, Eye], vertices: np.ndarray, joints: np.ndarray) -> np.ndarray:
    """Every vertex of the lashes for a head in some shape: lid by lid, row by row. (N, 3)."""
    parts = []
    for eye in both:
        centre = np.asarray(joints[eye.joint], dtype=np.float64)
        outward = 1.0 if eye.side == "left" else -1.0
        for which, edge in (("upper", eye.upper), ("lower", eye.lower)):
            # A lid's second band is rooted a little further out than its first: no two lashes grow from one point.
            for band, leans in enumerate(LEAN[which]):
                parts.append(_lid(vertices, centre, edge, which, leans, OFF * (band + 1), outward).reshape(-1, 3))
    return np.concatenate(parts)


def of(head: gnm.Head, vertices: np.ndarray, joints: np.ndarray, faces: dict[str, np.ndarray]) -> Fringe:
    """The lashes of a head: where they are at rest, and how each face of the head moves them."""
    vertices = np.asarray(vertices, dtype=np.float64)
    both = eyes(head)
    rest = _fringe(head, both, vertices, joints)
    quads, uvs, grows_from, first = [], [], [], 0
    for eye in both:
        for which, edge in (("upper", eye.upper), ("lower", eye.lower)):
            count = len(edge)
            for band in range(len(LEAN[which])):
                grows_from += [edge] * ROWS
                for row in range(ROWS - 1):
                    for place in range(count - 1):
                        here = first + row * count + place
                        quads.append([here, here + 1, here + count + 1, here + count])
                # The second band's lashes fall between the first's: its square is set half a lash along.
                for row in range(ROWS):
                    uvs += [[place / (count - 1) + band * 0.5 / ACROSS, row / (ROWS - 1)] for place in range(count)]
                first += ROWS * count
    moved = {name: _fringe(head, both, vertices + offsets, joints) - rest for name, offsets in faces.items()}
    return Fringe(rest, np.array(quads, dtype=np.int64), np.array(uvs, dtype=np.float64), np.concatenate(grows_from), moved)
