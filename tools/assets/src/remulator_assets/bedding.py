"""A sleeper's bed things: the pillow under the head and the duvet over the body, for each way of lying, made by rule.

A pose sets a lying sleeper down in the bed's own axes: the trunk on the level of Y = 0, which is
the top of the mattress, the head's joint over the origin, and the feet toward +Z. The pillow and
the duvet are worked out in those axes.

  the duvet    is a cloth of its own size, stitched in squares. Over the bed it lies a little
               above whatever is under it (the sleeper, the mattress) where it is held up, and
               between such places it hangs as a heavy cloth does: each point of it wants to be
               the mean of the points about it, less a little for its weight, and is never let
               through what is under it. The cloth is then measured out along that surface,
               row by row, from the middle of the bed outward, over the mattress's edge and
               down its side: a sleeper who lies high under it takes more of it up, and less
               is left to hang. Each square is fuller at its middle than at its stitching, and
               the cloth's edge is rolled under, as thick as the cloth.
  the pillow   stands as high as a plump pillow does, and gives way under the head: it is
               pressed down to just under whatever lies on it, and about that it rises again
               as far as its filling and its cover let it. The cover is what rounds it off at
               its seam, with nothing on it at all.

No cloth is simulated: the rule is the same few lines every time, a body can never come through,
and a test can say so. A duvet is thick and does not crease, which is why a rule this plain
serves for one.

A sheet has the same rows and columns of points for every way of lying, so that one way can be
eased into another.

The soft dark where things meet is worked out here too, once, and not where the bed is drawn: how
open each point of the mattress, the pillow and the duvet is to the light that comes from all
round, with the sleeper lying on them. The bed is seen from above as one surface, the top of
everything, and from each point it is asked, in sixteen ways round, how steeply that surface
rises within a third of a metre. A point with a head beside it gets less of the sky, and a point
with something lying on it gets none.
"""

from dataclasses import dataclass
from functools import cache

import numpy as np

from . import noise

# The mattress: from where to where it reaches to the sleeper's left (X) and toward the feet (Z), and how deep it is. Metres.
MATTRESS = (-0.70, 0.70, -0.44, 1.86)
DEEP = 0.24
# The duvet: how wide and how long the cloth is, where its upper edge lies (at the shoulders),
# how far apart its points are, and the size of the squares it is stitched in.
WIDE = 2.2
LONG = 1.6
EDGE = 0.20
CELL = 0.02
SQUARE = 0.20
# How far its top is above what is under it at its stitching, and how much further at the middle of a square.
THIN = 0.022
FULL = 0.022
# How round a square's filling is: at a half it stands straight up from the stitching, at one it is a low hill.
ROUNDED = 0.6
# How much a point of the duvet comes down for its weight each time it is set between its
# neighbours, how many times that is done at most, and how small a change ends it. Metres.
WEIGHT = 0.00035
TIMES = 4000
SETTLED = 2e-6
# Over the mattress's edge the cloth turns down in a quarter of a circle, of no more than this radius.
TURN = 0.05
# How many points go round the cloth's rolled edge.
LIP = 3
# The pillow: where its middle is, how wide and how long it is, how high it stands with nothing
# on it, how thin it is at its seam, how far its points are apart, and how far under the head it stays.
# It ends at the neck: the shoulders lie on the mattress, not on the pillow.
PILLOW_AT = (0.0, -0.15)
PILLOW_SIZE = (0.70, 0.44)
PLUMP = 0.15
SEAM = 0.018
PILLOW_CELL = 0.01
UNDER = 0.002
# How thin a pillow is where it is pressed as flat as it goes.
FLAT = 0.003
# How far in from its seam the pillow meets the mattress.
TUCK = 0.008
# How much a point of the pillow rises each time, where nothing presses on it.
SPRING = 0.0005
# How far round a point is looked for what stands between it and the light from all round, as
# steps of the grid the bed is seen from above on, and in how many ways out of the point. The
# nearest steps are left out: that close, the grid is too coarse to tell a slope from a wall.
LOOKS = (3, 4, 6, 8, 11, 14, 18, 23, 29, 36)
WAYS = 16
# That grid: how far apart its points are, and how far beside the mattress it reaches. Metres.
SEEN_CELL = 0.01
BESIDE = 0.3
# How far below the top of the mattress the floor is.
FLOOR = 0.5
# How far over a point something has to lie before the point begins to be covered by it, and how much further before it is covered altogether.
CLEAR = 0.012
COVERS = 0.03
# How far up a surface has to face (the upward part of its unit normal) before what is over it begins to cover it, and before it covers it in full.
FACES_UP = (0.2, 0.5)


@dataclass(frozen=True)
class Field:
    """A height over each point of a grid on the bed: the places of its points across (X) and along (Z). Heights are (rows along Z, columns along X)."""

    across: np.ndarray  # (C,) metres
    along: np.ndarray  # (R,) metres
    heights: np.ndarray  # (R, C) metres

    def at(self, points: np.ndarray) -> np.ndarray:
        """How high the field is under or over some points, from the four points of it about each. Nothing (NaN) off the grid."""
        x = (points[:, 0] - self.across[0]) / (self.across[1] - self.across[0])
        z = (points[:, 2] - self.along[0]) / (self.along[1] - self.along[0])
        inside = (x >= 0) & (x <= len(self.across) - 1) & (z >= 0) & (z <= len(self.along) - 1)
        column = np.clip(np.floor(x).astype(int), 0, len(self.across) - 2)
        row = np.clip(np.floor(z).astype(int), 0, len(self.along) - 2)
        fx, fz = x - column, z - row
        near = self.heights[row, column] * (1 - fx) + self.heights[row, column + 1] * fx
        far = self.heights[row + 1, column] * (1 - fx) + self.heights[row + 1, column + 1] * fx
        return np.where(inside, near * (1 - fz) + far * fz, np.nan)


@dataclass(frozen=True)
class Sheet:
    """A surface as rows of points, with the place of each on the cloth itself. Rows run across the bed (X), one after another toward the feet (Z)."""

    points: np.ndarray  # (R, C, 3) metres
    uvs: np.ndarray  # (R, C, 2) metres along the cloth

    def vertices(self) -> np.ndarray:
        """Every point of the sheet, row by row. (R * C, 3)."""
        return self.points.reshape(-1, 3)

    def quads(self) -> np.ndarray:
        """The sheet's quads, each facing up where the sheet lies flat. (F, 4)."""
        rows, columns = self.points.shape[:2]
        first = (np.arange(rows - 1)[:, None] * columns + np.arange(columns - 1)[None, :]).reshape(-1)
        return np.stack([first, first + columns, first + columns + 1, first + 1], axis=1)

    def places(self) -> np.ndarray:
        """Where each point is on a picture that has one pixel for each of the sheet's points: across and down, from 0 to 1, at the middle of its pixel. (R * C, 2)."""
        rows, columns = self.points.shape[:2]
        across, down = np.meshgrid((np.arange(columns) + 0.5) / columns, (np.arange(rows) + 0.5) / rows)
        return np.stack([across, down], axis=-1).reshape(-1, 2)


def _grid(start: float, end: float, cell: float) -> np.ndarray:
    return start + np.arange(int(round((end - start) / cell)) + 1) * cell


def _reaches(points: np.ndarray, across: np.ndarray, along: np.ndarray, highest: bool) -> np.ndarray:
    """For each point of a grid, the highest (or the lowest) of the given points that lie nearest it. Nothing (NaN) where none does."""
    cell_x, cell_z = across[1] - across[0], along[1] - along[0]
    column = np.round((points[:, 0] - across[0]) / cell_x).astype(int)
    row = np.round((points[:, 2] - along[0]) / cell_z).astype(int)
    inside = (column >= 0) & (column < len(across)) & (row >= 0) & (row < len(along))
    out = np.full((len(along), len(across)), -np.inf if highest else np.inf)
    (np.maximum if highest else np.minimum).at(out, (row[inside], column[inside]), points[inside, 1])
    return np.where(np.isfinite(out), out, np.nan)


def _about(values: np.ndarray, pick) -> np.ndarray:
    """Each value replaced by `pick` of itself and the eight about it, the edges standing for what is beyond them."""
    padded = np.pad(values, 1, mode="edge")
    rows, columns = values.shape
    stack = np.stack([padded[r : r + rows, c : c + columns] for r in range(3) for c in range(3)])
    return pick(stack, axis=0)


def _between(values: np.ndarray, free: bool = False) -> np.ndarray:
    """Each value set to the mean of the four beside it.

    At an edge there is nothing beyond. A cloth that is `free` there goes on as it was going, so
    that its edge can hang; otherwise the edge stands for what is beyond it.
    """
    padded = np.pad(values, 1, mode="edge")
    if free:
        padded[0, 1:-1], padded[-1, 1:-1] = 2 * values[0] - values[1], 2 * values[-1] - values[-2]
        padded[1:-1, 0], padded[1:-1, -1] = 2 * values[:, 0] - values[:, 1], 2 * values[:, -1] - values[:, -2]
    return (padded[:-2, 1:-1] + padded[2:, 1:-1] + padded[1:-1, :-2] + padded[1:-1, 2:]) / 4


def _unit(vectors: np.ndarray) -> np.ndarray:
    return vectors / np.maximum(np.linalg.norm(vectors, axis=-1, keepdims=True), 1e-12)


def _normals(points: np.ndarray) -> np.ndarray:
    """The way out of the top of a sheet at each of its points. (R, C, 3)."""
    return _unit(np.cross(np.gradient(points, axis=0), np.gradient(points, axis=1)))


def spread(vertices: np.ndarray, quads: np.ndarray, each: int) -> np.ndarray:
    """Points all over some quads: `each` to a side of every quad, its corners among them. (F * each * each, 3).

    A mesh is known at its vertices, and those of cloth lie centimetres apart: what is laid over
    a mesh has to be held up between them as well.
    """
    corners = vertices[quads]
    one = np.linspace(0.0, 1.0, each)
    u, v = (side.reshape(-1) for side in np.meshgrid(one, one))
    shares = np.stack([(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v], axis=1)
    return np.einsum("sk,fkd->fsd", shares, corners).reshape(-1, 3)


def draped(points: np.ndarray) -> Field:
    """How high the duvet's cloth lies over the mattress, at its stitching, with a sleeper under it. `points` is every point of the sleeper as posed and set down, (N, 3)."""
    left, right, _, _ = MATTRESS
    across = _grid(left, right, CELL)
    along = _grid(EDGE, EDGE + LONG, CELL)
    # What holds the cloth up: the sleeper where there is one, and the mattress.
    sleeper = _reaches(points, across, along, highest=True)
    # A sleeper is known at points, which are sparser than the grid in places: each also stands for those about it.
    sleeper = _about(np.where(np.isnan(sleeper), -np.inf, sleeper), np.max)
    floor = np.maximum(sleeper, 0.0) + THIN
    cloth = _about(floor, np.max)
    for _ in range(TIMES):
        settled = np.maximum(floor, _between(cloth, free=True) - WEIGHT)
        moved = float(np.abs(settled - cloth).max())
        cloth = settled
        if moved < SETTLED:
            break
    return Field(across, along, cloth)


def measured(field: Field, wide: float = WIDE) -> np.ndarray:
    """A cloth so `wide`, laid along a field row by row from the middle of the bed outward. (R, C, 3).

    Where the field ends, at the mattress's edge, the cloth turns down in a quarter of a circle
    and hangs. Its points are as far apart along it as the field's are across the bed.
    """
    rows = len(field.along)
    cell = field.across[1] - field.across[0]
    angles = np.radians([30.0, 60.0, 90.0])
    hung = int(np.ceil(wide / 2 / cell)) + 1
    xs, ys = [np.tile(field.across, (rows, 1))], [field.heights]
    for column, way in ((0, -1.0), (-1, 1.0)):
        high = field.heights[:, column]
        turn = np.minimum(high, TURN)
        round_x = field.across[column] + way * turn[:, None] * np.sin(angles)
        round_y = high[:, None] - turn[:, None] * (1 - np.cos(angles))
        down_x = np.repeat(round_x[:, -1:], hung, axis=1)
        down_y = round_y[:, -1:] - cell * np.arange(1, hung + 1)
        beyond_x, beyond_y = np.concatenate([round_x, down_x], axis=1), np.concatenate([round_y, down_y], axis=1)
        if way < 0:
            xs.insert(0, beyond_x[:, ::-1])
            ys.insert(0, beyond_y[:, ::-1])
        else:
            xs.append(beyond_x)
            ys.append(beyond_y)
    x, y = np.concatenate(xs, axis=1), np.concatenate(ys, axis=1)
    along = np.concatenate([np.zeros((rows, 1)), np.cumsum(np.hypot(np.diff(x, axis=1), np.diff(y, axis=1)), axis=1)], axis=1)
    middle = len(angles) + hung + int(np.argmin(np.abs(field.across)))
    along -= along[:, [middle]]
    columns = int(round(wide / cell)) + 1
    want = (np.arange(columns) - (columns - 1) / 2) * cell
    out = np.empty((rows, columns, 3))
    for row in range(rows):
        out[row, :, 0] = np.interp(want, along[row], x[row])
        out[row, :, 1] = np.interp(want, along[row], y[row])
    out[:, :, 2] = field.along[:, None]
    return out


def quilted(points: np.ndarray, seed: int) -> np.ndarray:
    """A cloth stitched in squares: each point moved out of the cloth's top, by nothing at the stitching and most at the middle of a square. (R, C, 3)."""
    rows, columns = points.shape[:2]
    to_a_square = int(round(SQUARE / CELL))
    a = (np.arange(columns) % to_a_square) / to_a_square
    b = (np.arange(rows) % to_a_square) / to_a_square
    full = (16 * (a * (1 - a))[None, :] * (b * (1 - b))[:, None]) ** ROUNDED
    # No two squares are filled alike.
    on_cloth = np.stack(np.meshgrid(np.arange(columns) * CELL, [0.0], np.arange(rows) * CELL, indexing="ij"), axis=-1)
    uneven = noise.fractal(on_cloth.reshape(-1, 3), 2.5 * SQUARE, seed + 61, layers=2).reshape(columns, rows).T
    return points + (FULL * full * (1 + 0.3 * uneven))[:, :, None] * _normals(points)


def _rolled(points: np.ndarray, uvs: np.ndarray, normals: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """A sheet with its first and last columns rolled under: LIP more columns at each side, going half-way round a circle as thick as the cloth."""
    radius = THIN / 2
    angles = np.pi * np.arange(1, LIP + 1) / LIP
    strips = []
    for edge, inner in ((0, 1), (-1, -2)):
        out = _unit(points[:, edge] - points[:, inner])
        up = normals[:, edge]
        up = _unit(up - (up * out).sum(axis=-1, keepdims=True) * out)
        strip = points[:, edge, None, :] + radius * (np.sin(angles)[None, :, None] * out[:, None, :] - (1 - np.cos(angles))[None, :, None] * up[:, None, :])
        on = uvs[:, edge, None, :] + radius * angles[None, :, None] * _unit(uvs[:, edge] - uvs[:, inner])[:, None, :]
        strips.append((strip, on))
    (first, first_on), (last, last_on) = strips
    return np.concatenate([first[:, ::-1], points, last], axis=1), np.concatenate([first_on[:, ::-1], uvs, last_on], axis=1)


def hemmed(points: np.ndarray, uvs: np.ndarray) -> Sheet:
    """A cloth with its edge rolled under all the way round."""
    points, uvs = _rolled(points, uvs, _normals(points))
    normals = _normals(points)
    turned = _rolled(points.transpose(1, 0, 2), uvs.transpose(1, 0, 2), normals.transpose(1, 0, 2))
    return Sheet(turned[0].transpose(1, 0, 2), turned[1].transpose(1, 0, 2))


def duvet(points: np.ndarray, seed: int) -> Sheet:
    """The duvet over a lying sleeper. `points` is every point of the sleeper as posed and set down, (N, 3)."""
    cloth = quilted(measured(draped(points)), seed)
    rows, columns = cloth.shape[:2]
    on_cloth = np.stack(np.meshgrid((np.arange(columns) - (columns - 1) / 2) * CELL, np.arange(rows) * CELL), axis=-1)
    return hemmed(cloth, on_cloth)


def _filled(x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """How high a pillow's filling would hold its cover, at places on it: full in the middle, down to its seam at the edge, rounder at its corners."""
    across = 2 * (x - PILLOW_AT[0]) / PILLOW_SIZE[0]
    along = 2 * (z - PILLOW_AT[1]) / PILLOW_SIZE[1]
    full = np.clip(1 - np.abs(across) ** 2.6, 0.0, 1.0) ** 0.42 * np.clip(1 - np.abs(along) ** 2.6, 0.0, 1.0) ** 0.42
    return SEAM + (PLUMP - SEAM) * full


@cache
def _unpressed() -> Field:
    return pressed(np.zeros((0, 3)))


def stands(x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """How high the pillow stands with nothing on it, at places on the bed. Nothing off the pillow."""
    x, z = np.broadcast_arrays(np.asarray(x, dtype=float), np.asarray(z, dtype=float))
    high = _unpressed().at(np.stack([x.reshape(-1), np.zeros(x.size), z.reshape(-1)], axis=1))
    return np.nan_to_num(high, nan=0.0).reshape(x.shape)


def pressed(points: np.ndarray) -> Field:
    """The top of the pillow under a lying sleeper's head. `points` is every point of the sleeper as posed and set down, (N, 3)."""
    across = _grid(PILLOW_AT[0] - PILLOW_SIZE[0] / 2, PILLOW_AT[0] + PILLOW_SIZE[0] / 2, PILLOW_CELL)
    along = _grid(PILLOW_AT[1] - PILLOW_SIZE[1] / 2, PILLOW_AT[1] + PILLOW_SIZE[1] / 2, PILLOW_CELL)
    rest = _filled(across[None, :], along[:, None])
    # What presses on it: the underside of whatever of the sleeper is over it. It can be pressed all but flat.
    over = _reaches(points, across, along, highest=False)
    over = _about(np.where(np.isnan(over), np.inf, over), np.min)
    cap = np.minimum(rest, np.maximum(over - UNDER, FLAT))
    top = cap.copy()
    for _ in range(TIMES):
        risen = np.minimum(cap, _between(top) + SPRING)
        moved = float(np.abs(risen - top).max())
        top = risen
        if moved < SETTLED:
            break
    return Field(across, along, top)


def pillow(points: np.ndarray) -> Sheet:
    """The pillow under a lying sleeper's head: its top, and its side from the seam down to the mattress."""
    top = pressed(points)
    x, z = np.meshgrid(top.across, top.along)
    # One more ring of points about it, down on the mattress and drawn in a little: under its seam a pillow turns in.
    sheet = np.pad(np.stack([x, top.heights, z], axis=-1), ((1, 1), (1, 1), (0, 0)), mode="edge")
    on = np.pad(np.stack([x, z], axis=-1), ((1, 1), (1, 1), (0, 0)), mode="edge")
    ring = np.ones(sheet.shape[:2], dtype=bool)
    ring[1:-1, 1:-1] = False
    middle, size = np.array(PILLOW_AT), np.array(PILLOW_SIZE)
    sheet[ring] = np.stack(
        [
            middle[0] + (sheet[ring, 0] - middle[0]) * (1 - 2 * TUCK / size[0]),
            np.zeros(int(ring.sum())),
            middle[1] + (sheet[ring, 2] - middle[1]) * (1 - 2 * TUCK / size[1]),
        ],
        axis=-1,
    )
    # At each corner three points of the ring have come from one point of the top: the two beside the corner are set a little along the ring from it.
    half = PILLOW_CELL / 2
    for row in (0, -1):
        sheet[row, 1, 0] += half
        sheet[row, -2, 0] -= half
    for column in (0, -1):
        sheet[1, column, 2] += half
        sheet[-2, column, 2] -= half
    # On the cloth the side goes on outward from the seam, as long as it is.
    on[ring] = middle + (on[ring] - middle) * (1 + 2 * np.hypot(SEAM, TUCK) / size)
    return Sheet(sheet, on)



def seen_from_above(sleeper: np.ndarray | None = None, *sheets: np.ndarray) -> Field:
    """The top of everything on the bed, seen from above: the mattress, a sleeper, and sheets, each as (N, 3) points. Beside the mattress it is the floor.

    A sleeper's points are sparser than the grid in places, and each also stands for the cells
    about it. A sheet's points are to be as close together as the grid is: see `spread`.
    """
    left, right, head, foot = MATTRESS
    across = _grid(left - BESIDE, right + BESIDE, SEEN_CELL)
    along = _grid(head - BESIDE, foot + BESIDE, SEEN_CELL)
    x, z = np.meshgrid(across, along)
    top = np.where((x >= left - 1e-9) & (x <= right + 1e-9) & (z >= head - 1e-9) & (z <= foot + 1e-9), 0.0, -FLOOR)
    if sleeper is not None and len(sleeper):
        over = _reaches(sleeper, across, along, highest=True)
        top = np.maximum(top, _about(np.where(np.isnan(over), -np.inf, over), np.max))
    for points in sheets:
        over = _reaches(points, across, along, highest=True)
        top = np.maximum(top, np.where(np.isnan(over), -np.inf, over))
    return Field(across, along, top)


def open_to(top: Field, points: np.ndarray, normals: np.ndarray) -> np.ndarray:
    """How open each of some points of the bed is to the light that comes from all round, from 0 to 1. (N,).

    `top` is the bed seen from above, `points` are (N, 3) and `normals` the way out of the surface
    at each. In each of sixteen ways round a point the surface that is seen from above rises
    more or less steeply: the steepest rise within reach is where the sky begins that way. How
    the point's own surface slopes is left out of it, since a slope is not in its own way. And a
    point with something lying right over it is covered.
    """
    cell = float(top.across[1] - top.across[0])

    def high(x: np.ndarray, z: np.ndarray) -> np.ndarray:
        return np.nan_to_num(top.at(np.stack([x, np.zeros_like(x), z], axis=1)), nan=-FLOOR)

    # A surface that faces sideways or down is taken as one that leans very steeply.
    up = np.maximum(normals[:, 1], 0.05)
    total = np.zeros(len(points))
    for angle in 2 * np.pi * (np.arange(WAYS) + 0.5) / WAYS:
        way = np.array([np.cos(angle), np.sin(angle)])
        # The angle the surface itself rises at, that way, and the angle to the highest thing seen that way.
        own = np.arctan(-(normals[:, 0] * way[0] + normals[:, 2] * way[1]) / up)
        rise = np.full(len(points), -np.inf)
        for steps in LOOKS:
            far = steps * cell
            rise = np.maximum(rise, (high(points[:, 0] + far * way[0], points[:, 2] + far * way[1]) - points[:, 1]) / far)
        total += np.cos(np.maximum(np.arctan(rise) - own, 0.0)) ** 2
    # What is seen from above at a point of a steep surface may be the surface itself a little way up, which does not cover it.
    # And a surface that faces sideways, as a cloth does where it hangs, is beside what is over it and not under it.
    steep = np.sqrt(np.maximum(1 - up**2, 0.0)) / up
    over = high(points[:, 0], points[:, 2]) - points[:, 1] - cell * steep
    under = np.clip((over - CLEAR) / COVERS, 0.0, 1.0) * np.clip((normals[:, 1] - FACES_UP[0]) / (FACES_UP[1] - FACES_UP[0]), 0.0, 1.0)
    return total / WAYS * (1 - under)


def shades(sleeper: dict[str, np.ndarray], sheets: dict[str, dict[str, Sheet]]) -> dict[str, np.ndarray]:
    """For the mattress and for each sheet of a bed, a grey picture of how open its points are to the light from all round.

    `sleeper` is, for each way of lying, every point of the sleeper as posed and set down, and
    `sheets` is, for each sheet by name, the sheet for each way of lying. A picture has one tile
    for each way of lying, one under another in the order given, and in a tile one pixel for
    each point of the sheet: white where a point is open, black where it is covered. The
    mattress's tile has a pixel for each centimetre of its top.
    """
    left, right, head, foot = MATTRESS
    x, z = np.meshgrid(_grid(left, right, SEEN_CELL), _grid(head, foot, SEEN_CELL))
    top_of_mattress = np.stack([x, np.zeros_like(x), z], axis=-1)
    tiles: dict[str, list[np.ndarray]] = {"mattress": [], **{name: [] for name in sheets}}
    for pose, points in sleeper.items():
        lying = {name: by_pose[pose] for name, by_pose in sheets.items()}
        top = seen_from_above(points, *(spread(sheet.vertices(), sheet.quads(), 3) for sheet in lying.values()))
        flat = top_of_mattress.reshape(-1, 3)
        tiles["mattress"].append(open_to(top, flat, np.tile([0.0, 1.0, 0.0], (len(flat), 1))).reshape(x.shape))
        for name, sheet in lying.items():
            tiles[name].append(open_to(top, sheet.vertices(), _normals(sheet.points).reshape(-1, 3)).reshape(sheet.points.shape[:2]))
    return {name: np.round(255 * np.concatenate(of, axis=0)).astype(np.uint8) for name, of in tiles.items()}

