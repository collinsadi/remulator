"""The skin of a head laid out on its square of texture: which point of the surface each texel shows.

The model lays each part of a head out in a unit square of its own. This works out once, for
every texel of a picture of the skin's square, which triangle of the mesh the texel lies in and
where in it. Anything known at the vertices (a place, a direction, how much a vertex belongs to
the cheek) can then be had at every texel, and a picture made of it.

A picture's row 0 is its top row, where v is one.
"""

from dataclasses import dataclass

import numpy as np

from . import gnm


@dataclass(frozen=True)
class Layout:
    """For each texel of an N by N picture: the triangle it lies in, as three vertices and how much of each."""

    corners: np.ndarray  # (N, N, 3) vertices of the mesh. Where no skin lies, zeros.
    weights: np.ndarray  # (N, N, 3) they add up to one. Where no skin lies, zeros.
    covered: np.ndarray  # (N, N) true where skin lies

    @property
    def size(self) -> int:
        return len(self.covered)

    def of(self, values: np.ndarray) -> np.ndarray:
        """What is known at the vertices, (V,) or (V, C), at every texel: (N, N) or (N, N, C). Nothing where no skin lies."""
        values = np.asarray(values)
        at_corners = values[self.corners]
        if values.ndim == 1:
            return (at_corners * self.weights).sum(axis=2)
        return (at_corners * self.weights[:, :, :, None]).sum(axis=2)

    def spread(self, picture: np.ndarray, reach: int = 8) -> np.ndarray:
        """A picture with the texels beside the skin filled in from the skin next to them, `reach` texels out.

        A texture is read between its texels, and a picture drawn small is the average of many:
        what lies just off the skin would show at its edges if it were left empty.
        """
        out = np.array(picture, dtype=np.float32)
        known = self.covered.copy()
        for _ in range(reach):
            total = np.zeros_like(out)
            count = np.zeros(known.shape, dtype=np.float32)
            for down, across in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
                beside = _shifted(known, down, across)
                total += _shifted(out, down, across) * (beside if out.ndim == 2 else beside[:, :, None])
                count += beside
            new = ~known & (count > 0)
            if not new.any():
                break
            out[new] = (total[new].T / count[new]).T
            known |= new
        return out


def _shifted(values: np.ndarray, down: int, across: int) -> np.ndarray:
    """An array moved by whole texels, with nothing brought in at the edge it leaves."""
    out = np.zeros_like(values)
    rows, columns = values.shape[:2]
    source = values[max(-down, 0) : rows - max(down, 0), max(-across, 0) : columns - max(across, 0)]
    out[max(down, 0) : rows - max(-down, 0), max(across, 0) : columns - max(-across, 0)] = source
    return out


def lay_out(triangles: np.ndarray, uvs: np.ndarray, size: int) -> Layout:
    """The layout of some triangles: `triangles` is (T, 3) vertices and `uvs` (T, 3, 2) where each corner lies in the square."""
    corners = np.zeros((size, size, 3), dtype=np.int32)
    weights = np.zeros((size, size, 3), dtype=np.float32)
    covered = np.zeros((size, size), dtype=bool)
    # In texels: across from the left, and down from the top. A texel's middle is at a half.
    across = uvs[:, :, 0].astype(np.float64) * size
    down = (1.0 - uvs[:, :, 1].astype(np.float64)) * size
    for triangle, x, y in zip(triangles, across, down, strict=True):
        area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0])
        if abs(area) < 1e-12:
            continue
        left, right = max(int(np.floor(x.min() - 0.5)), 0), min(int(np.ceil(x.max() - 0.5)), size - 1)
        top, bottom = max(int(np.floor(y.min() - 0.5)), 0), min(int(np.ceil(y.max() - 0.5)), size - 1)
        if left > right or top > bottom:
            continue
        px = np.arange(left, right + 1)[None, :] + 0.5
        py = np.arange(top, bottom + 1)[:, None] + 0.5
        # How much of each corner the middle of each texel is made of.
        second = ((px - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (py - y[0])) / area
        third = ((x[1] - x[0]) * (py - y[0]) - (px - x[0]) * (y[1] - y[0])) / area
        first = 1.0 - second - third
        inside = (first >= -1e-9) & (second >= -1e-9) & (third >= -1e-9)
        if not inside.any():
            continue
        rows, columns = np.nonzero(inside)
        corners[top + rows, left + columns] = triangle
        weights[top + rows, left + columns] = np.stack([first[inside], second[inside], third[inside]], axis=1)
        covered[top + rows, left + columns] = True
    return Layout(corners, weights, covered)


def skin_layout(head: gnm.Head, size: int = 2048) -> Layout:
    """Where the skin of a head lies on its square of texture, texel by texel. The same for every head the model makes."""
    skin = head.quad_parts() == gnm.PARTS.index("skin")
    quads, uvs = head.quads[skin], head.quad_uvs[skin]
    triangles = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    return lay_out(triangles, np.concatenate([uvs[:, [0, 1, 2]], uvs[:, [0, 2, 3]]]), size)
