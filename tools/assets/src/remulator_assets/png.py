"""Pictures written and read as PNG, with nothing but NumPy and the standard library.

A picture is an array of 8-bit numbers: (H, W) for grey, (H, W, 3) for colour, (H, W, 4) for
colour with alpha. Row 0 is the top row.

The writer keeps to a small part of the format: no palette, no interlacing, and each row stored as
its differences from the pixel to the left, which packs smooth pictures well. The reader reads
that part and no more: it is for what this tool wrote. Pictures from elsewhere are read by Blender.
"""

import struct
import zlib
from pathlib import Path

import numpy as np

_SIGNATURE = b"\x89PNG\r\n\x1a\n"
# The format's name for each number of channels.
_KINDS = {1: 0, 3: 2, 4: 6}
_LEFT = 1  # the row filter that stores differences from the pixel to the left
_ABOVE = 2  # the one that stores differences from the row above


class NotAPicture(ValueError):
    """The array cannot be written as a picture, or the file is not one this reader reads."""


def _chunk(name: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body))


def write(path: Path, pixels: np.ndarray) -> Path:
    """Write a picture. Returns the path."""
    pixels = np.asarray(pixels)
    if pixels.dtype != np.uint8 or pixels.ndim not in (2, 3) or pixels.size == 0:
        raise NotAPicture("a picture is 8-bit numbers in rows and columns, with one, three or four to a pixel")
    rows = pixels[:, :, None] if pixels.ndim == 2 else pixels
    height, width, channels = rows.shape
    if channels not in _KINDS:
        raise NotAPicture(f"a pixel is one, three or four numbers, not {channels}")
    # Each row as its differences from the pixel to the left, with the filter's number before it.
    left = np.concatenate([np.zeros((height, 1, channels), dtype=np.uint8), rows[:, :-1]], axis=1)
    packed = np.empty((height, 1 + width * channels), dtype=np.uint8)
    packed[:, 0] = _LEFT
    packed[:, 1:] = (rows - left).reshape(height, -1)
    header = struct.pack(">IIBBBBB", width, height, 8, _KINDS[channels], 0, 0, 0)
    body = _SIGNATURE + _chunk(b"IHDR", header) + _chunk(b"IDAT", zlib.compress(packed.tobytes(), 6)) + _chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body)
    return path


def read(path: Path) -> np.ndarray:
    """Read a picture this tool wrote: (H, W) if it is grey, else (H, W, 3) or (H, W, 4)."""
    data = path.read_bytes()
    if data[:8] != _SIGNATURE:
        raise NotAPicture(f"{path.name} is not a PNG")
    place = 8
    header = None
    packed = b""
    while place < len(data):
        (length,) = struct.unpack(">I", data[place : place + 4])
        name, body = data[place + 4 : place + 8], data[place + 8 : place + 8 + length]
        (check,) = struct.unpack(">I", data[place + 8 + length : place + 12 + length])
        if zlib.crc32(name + body) != check:
            raise NotAPicture(f"{path.name} is damaged")
        if name == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif name == b"IDAT":
            packed += body
        place += 12 + length
    if header is None:
        raise NotAPicture(f"{path.name} has no header")
    width, height, depth, kind, _, _, interlace = header
    channels = {value: key for key, value in _KINDS.items()}.get(kind)
    if depth != 8 or channels is None or interlace:
        raise NotAPicture(f"{path.name} is not 8-bit grey or colour in plain rows: this reads only what this tool writes")
    rows = np.frombuffer(zlib.decompress(packed), dtype=np.uint8).reshape(height, 1 + width * channels)
    filters = rows[:, 0]
    out = rows[:, 1:].reshape(height, width, channels).copy()
    if not np.isin(filters, (0, _LEFT, _ABOVE)).all():
        raise NotAPicture(f"{path.name} stores its rows in a way this reader does not undo")
    # Undo the differences from the left, then those from the row above, row by row.
    sideways = filters == _LEFT
    out[sideways] = np.cumsum(out[sideways], axis=1, dtype=np.uint8)
    for row in np.flatnonzero(filters == _ABOVE):
        out[row] += out[row - 1] if row else 0
    return out[:, :, 0] if channels == 1 else out
