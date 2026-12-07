"""MakeHuman's clothes, read from their files and fitted to a body of any build.

A garment of MakeHuman's is two files. One is its mesh, in quads, with its places on a square of
texture. The other says how it hangs on the figure: each vertex of the garment lies between three
vertices of the figure's base mesh, so much of each, and a little way off them. Shape the figure
and the garment follows. The same file lists the vertices of the figure that the garment covers,
which need not be drawn while it is worn.

Only the shape of a garment is taken from MakeHuman. Its pictures (a printed shirt, denim) are not
used: what a sleeper wears is plain cloth, coloured and woven by rule.

The files are CC0, as the figure is. They are read here by this project's own code.
"""

from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .makehuman import DECIMETRE, Figure, NotAFigure

_AXES = ("x_scale", "y_scale", "z_scale")


@dataclass(frozen=True)
class Garment:
    """A garment as read: its mesh, and how each of its vertices hangs on the figure."""

    name: str
    hangs_from: np.ndarray  # (N, 3) the three vertices of the figure each vertex lies between
    shares: np.ndarray  # (N, 3) how much of each
    offsets: np.ndarray  # (N, 3) how far off them, in metres on a figure of the size the garment was cut for
    measures: tuple[tuple[int, int, float], ...]  # for each axis: two vertices of the figure, and how far apart they were in metres
    quads: np.ndarray  # (F, 4)
    uvs: np.ndarray  # (T, 2)
    quad_uvs: np.ndarray  # (F, 4)
    covers: np.ndarray  # (V,) which vertices of the figure the garment hides

    def fitted(self, vertices: np.ndarray) -> np.ndarray:
        """Where the garment's vertices lie on a figure of this shape. (N, 3) in metres."""
        # A figure broader, taller or deeper than the one the garment was cut for stands the cloth that much further off.
        by = np.array([abs(vertices[a][axis] - vertices[b][axis]) / apart for axis, (a, b, apart) in enumerate(self.measures)])
        between = np.einsum("nk,nkd->nd", self.shares, vertices[self.hangs_from])
        return between + self.offsets * by

    def weights(self, weights: np.ndarray) -> np.ndarray:
        """What ties the garment to the joints: for each vertex, the mix of what ties the three it hangs from. (N, joints)."""
        return np.einsum("nk,nkj->nj", self.shares, weights[self.hangs_from])

    def pieces(self) -> list[np.ndarray]:
        """The garment's quads sorted into the pieces it is sewn from: each a list of quads that hold together."""
        # Vertices joined by a quad are of one piece.
        piece = np.arange(len(self.hangs_from))
        while True:
            lowest = piece[self.quads].min(axis=1)
            before = piece.copy()
            np.minimum.at(piece, self.quads.reshape(-1), np.repeat(lowest, 4))
            piece = piece[piece]
            if np.array_equal(piece, before):
                break
        of_quad = piece[self.quads[:, 0]]
        return [np.flatnonzero(of_quad == one) for one in np.unique(of_quad)]


def _numbers(words: list[str]) -> bool:
    try:
        [float(word) for word in words]
    except ValueError:
        return False
    return True


def load(folder: Path, figure: Figure) -> Garment:
    """Read the garment a folder holds: its fitting file and the mesh that file names."""
    found = sorted(folder.glob("*.mhclo"))
    if len(found) != 1:
        raise NotAFigure(f"{folder.name} holds {len(found)} fitting files where one was expected")
    count = len(figure.vertices)
    mesh = None
    measures: dict[str, tuple[int, int, float]] = {}
    hangs: list[list[int]] = []
    shares: list[list[float]] = []
    offsets: list[list[float]] = []
    covers = np.zeros(count, dtype=bool)
    part = ""
    for line in found[0].read_text(encoding="utf-8").splitlines():
        words = line.split()
        if not words or words[0].startswith("#"):
            continue
        if words[0] in ("verts", "delete_verts"):
            part = words[0]
        elif words[0] == "obj_file":
            mesh = folder / words[1]
        elif words[0] in _AXES:
            measures[words[0]] = (int(words[1]), int(words[2]), float(words[3]) * DECIMETRE)
        elif part == "verts" and len(words) == 9 and _numbers(words):
            hangs.append([int(word) for word in words[:3]])
            shares.append([float(word) for word in words[3:6]])
            offsets.append([float(word) for word in words[6:]])
        elif part == "verts" and len(words) == 1 and _numbers(words):
            # A vertex that sits exactly on one of the figure's.
            hangs.append([int(words[0])] * 3)
            shares.append([1.0, 0.0, 0.0])
            offsets.append([0.0, 0.0, 0.0])
        elif part == "delete_verts" and all(word == "-" or word.isdigit() for word in words):
            # Vertices one by one, and runs of them written as 'first - last'.
            at = 0
            while at < len(words):
                run = at + 2 < len(words) and words[at + 1] == "-"
                first, last = int(words[at]), int(words[at + 2] if run else words[at])
                at += 3 if run else 1
                if not 0 <= first <= last < count:
                    raise NotAFigure(f"{found[0].name} covers a vertex the figure does not have")
                covers[first : last + 1] = True
        elif part and _numbers(words):
            raise NotAFigure(f"{found[0].name}: a line of {len(words)} numbers under '{part}' is not understood")
        else:
            part = ""
    if mesh is None or not mesh.is_file() or set(measures) != set(_AXES) or not hangs:
        raise NotAFigure(f"{found[0].name} names no mesh, or lacks its measures or its vertices")
    hangs_from = np.array(hangs, dtype=np.int64)
    if hangs_from.min() < 0 or hangs_from.max() >= count:
        raise NotAFigure(f"{found[0].name} hangs from a vertex the figure does not have")

    uvs: list[list[str]] = []
    quads: list[list[int]] = []
    quad_uvs: list[list[int]] = []
    seen = 0
    for line in mesh.read_text(encoding="utf-8").splitlines():
        kind, _, rest = line.partition(" ")
        if kind == "v":
            seen += 1
        elif kind == "vt":
            uvs.append(rest.split()[:2])
        elif kind == "f":
            corners = [corner.split("/") for corner in rest.split()]
            if len(corners) != 4 or any(len(corner) < 2 or not corner[1] for corner in corners):
                raise NotAFigure(f"{mesh.name} is not quads with their places on the texture")
            quads.append([int(corner[0]) - 1 for corner in corners])
            quad_uvs.append([int(corner[1]) - 1 for corner in corners])
    if seen != len(hangs) or not quads or np.max(quads) >= seen or np.max(quad_uvs) >= len(uvs):
        raise NotAFigure(f"{mesh.name} and {found[0].name} do not tell of the same garment")
    return Garment(
        name=folder.name,
        hangs_from=hangs_from,
        shares=np.array(shares, dtype=np.float64),
        offsets=np.array(offsets, dtype=np.float64) * DECIMETRE,
        measures=tuple(measures[axis] for axis in _AXES),
        quads=np.array(quads, dtype=np.int64),
        uvs=np.array(uvs, dtype=np.float64),
        quad_uvs=np.array(quad_uvs, dtype=np.int64),
        covers=covers,
    )
