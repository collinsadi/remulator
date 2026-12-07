"""Noise with no state: the same place and the same seed give the same number, on any machine.

A place is a point on the surface of a head, in metres, so a pattern made of this noise runs
unbroken over the surface, whatever the seams of the texture it is drawn into.

Numbers come from a hash of the whole-number corners of a lattice. `smooth` blends them between
the corners. `fractal` adds finer and fainter layers of the same. `cells` scatters one point in
each cell of the lattice and says how far the nearest two are, which draws the fine net of
furrows that skin has, and its pores.
"""

import numpy as np

_CHUNK = 1 << 18


def _hash(x: np.ndarray, y: np.ndarray, z: np.ndarray, seed: int) -> np.ndarray:
    """A well-mixed 32-bit number for each lattice corner. Whole numbers in, whole numbers out, and so the same everywhere."""
    with np.errstate(over="ignore"):
        mixed = (
            x.astype(np.int64).astype(np.uint32) * np.uint32(0x8DA6B343)
            ^ y.astype(np.int64).astype(np.uint32) * np.uint32(0xD8163841)
            ^ z.astype(np.int64).astype(np.uint32) * np.uint32(0xCB1AB31F)
            ^ np.uint32(seed & 0xFFFFFFFF) * np.uint32(0x9E3779B9)
        )
        mixed ^= mixed >> np.uint32(16)
        mixed *= np.uint32(0x7FEB352D)
        mixed ^= mixed >> np.uint32(15)
        mixed *= np.uint32(0x846CA68B)
        mixed ^= mixed >> np.uint32(16)
    return mixed


def _unit(mixed: np.ndarray) -> np.ndarray:
    """A hash as a number from 0 up to, but not reaching, 1."""
    return mixed.astype(np.float64) / 4294967296.0


def smooth(points: np.ndarray, cell: float, seed: int) -> np.ndarray:
    """A number from -1 to 1 for each (M, 3) point, changing smoothly over a distance of about `cell`."""
    scaled = np.asarray(points, dtype=np.float64) / cell
    whole = np.floor(scaled)
    part = scaled - whole
    # An S-shaped blend, level at each corner, so that no lattice line shows.
    blend = part * part * part * (part * (part * 6 - 15) + 10)
    x, y, z = whole[:, 0], whole[:, 1], whole[:, 2]
    out = np.zeros(len(scaled))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                corner = _unit(_hash(x + dx, y + dy, z + dz, seed)) * 2 - 1
                weight = (
                    (blend[:, 0] if dx else 1 - blend[:, 0])
                    * (blend[:, 1] if dy else 1 - blend[:, 1])
                    * (blend[:, 2] if dz else 1 - blend[:, 2])
                )
                out += corner * weight
    return out


def fractal(points: np.ndarray, cell: float, seed: int, layers: int = 4, fainter: float = 0.5) -> np.ndarray:
    """Layers of `smooth`, each half the size of the one before and `fainter` times as strong. From -1 to 1."""
    out = np.zeros(len(points))
    strength, total = 1.0, 0.0
    for layer in range(layers):
        out += strength * smooth(points, cell / 2**layer, seed + 101 * layer)
        total += strength
        strength *= fainter
    return out / total


def cells(points: np.ndarray, cell: float, seed: int) -> tuple[np.ndarray, np.ndarray]:
    """How far each (M, 3) point is from the nearest and the second nearest of points scattered one to a cell.

    Distances are in cells. Their difference is nothing along the walls between two scattered
    points and large in the middle of a cell: a net of fine lines.
    """
    points = np.asarray(points, dtype=np.float64)
    nearest = np.empty(len(points))
    second = np.empty(len(points))
    for start in range(0, len(points), _CHUNK):
        scaled = points[start : start + _CHUNK] / cell
        whole = np.floor(scaled)
        first = np.full(len(scaled), np.inf)
        next_one = np.full(len(scaled), np.inf)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    x, y, z = whole[:, 0] + dx, whole[:, 1] + dy, whole[:, 2] + dz
                    # The cell's own point, somewhere inside it.
                    place = np.stack([x + _unit(_hash(x, y, z, seed)), y + _unit(_hash(x, y, z, seed + 1)), z + _unit(_hash(x, y, z, seed + 2))], axis=1)
                    apart = np.linalg.norm(place - scaled, axis=1)
                    closer = apart < first
                    next_one = np.where(closer, first, np.minimum(next_one, apart))
                    first = np.where(closer, apart, first)
        nearest[start : start + _CHUNK] = first
        second[start : start + _CHUNK] = next_one
    return nearest, second
