"""Pictures written by this tool are PNG files, and its own reader gives back what was written."""

import struct
import zlib

import numpy as np
import pytest

from remulator_assets import png
from remulator_assets.png import NotAPicture


def a_picture(channels: int, height: int = 37, width: int = 53) -> np.ndarray:
    rng = np.random.default_rng(channels)
    smooth = np.linspace(0, 255, width)[None, :, None] * np.linspace(0.3, 1, height)[:, None, None]
    pixels = (smooth + rng.integers(0, 40, size=(height, width, channels))).clip(0, 255).astype(np.uint8)
    return pixels[:, :, 0] if channels == 1 else pixels


@pytest.mark.parametrize("channels", [1, 3, 4])
def test_a_picture_written_is_the_picture_read(tmp_path, channels):
    pixels = a_picture(channels)
    path = png.write(tmp_path / "deep" / "picture.png", pixels)
    again = png.read(path)
    assert again.dtype == np.uint8 and again.shape == pixels.shape and np.array_equal(again, pixels)


def test_the_file_is_a_png_that_any_reader_would_take(tmp_path):
    pixels = a_picture(3, 5, 7)
    data = png.write(tmp_path / "picture.png", pixels).read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    # A header, the pixels, an end: each with its length before it and its checksum after.
    names, place = [], 8
    while place < len(data):
        (length,) = struct.unpack(">I", data[place : place + 4])
        name, body = data[place + 4 : place + 8], data[place + 8 : place + 8 + length]
        assert struct.unpack(">I", data[place + 8 + length : place + 12 + length])[0] == zlib.crc32(name + body)
        names.append(name)
        if name == b"IHDR":
            assert struct.unpack(">IIBBBBB", body) == (7, 5, 8, 2, 0, 0, 0)
        if name == b"IDAT":
            rows = np.frombuffer(zlib.decompress(body), dtype=np.uint8).reshape(5, 1 + 7 * 3)
            # Every row says how it is stored, and its first pixel is stored as it is.
            assert (rows[:, 0] == 1).all() and np.array_equal(rows[:, 1:4], pixels[:, 0])
        place += 12 + length
    assert names == [b"IHDR", b"IDAT", b"IEND"]


def test_a_smooth_picture_packs_small(tmp_path):
    ramp = np.tile(np.arange(256, dtype=np.uint8), (256, 4))
    assert png.write(tmp_path / "ramp.png", ramp).stat().st_size < ramp.size / 50


def test_what_is_not_a_picture_is_refused(tmp_path):
    for wrong in (np.zeros((4, 4), dtype=np.float32), np.zeros((4, 4, 2), dtype=np.uint8), np.zeros((0, 4), dtype=np.uint8), np.zeros(4, dtype=np.uint8)):
        with pytest.raises(NotAPicture):
            png.write(tmp_path / "wrong.png", wrong)
    assert not (tmp_path / "wrong.png").exists()
    (tmp_path / "words.png").write_bytes(b"not a picture at all")
    with pytest.raises(NotAPicture, match="not a PNG"):
        png.read(tmp_path / "words.png")
    data = bytearray(png.write(tmp_path / "picture.png", a_picture(3)).read_bytes())
    data[60] ^= 1
    (tmp_path / "damaged.png").write_bytes(bytes(data))
    with pytest.raises(NotAPicture, match="damaged"):
        png.read(tmp_path / "damaged.png")


def test_rows_stored_against_the_row_above_are_read_too(tmp_path):
    """A reader of this tool's pictures also reads the two simplest other ways a row may be stored."""
    pixels = a_picture(3, 6, 9)
    rows = pixels.reshape(6, -1)
    packed = np.empty((6, 1 + rows.shape[1]), dtype=np.uint8)
    packed[0, 0], packed[0, 1:] = 0, rows[0]
    packed[1:, 0] = 2
    packed[1:, 1:] = rows[1:] - rows[:-1]

    def chunk(name: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body))

    header = struct.pack(">IIBBBBB", 9, 6, 8, 2, 0, 0, 0)
    (tmp_path / "other.png").write_bytes(
        b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(packed.tobytes())) + chunk(b"IEND", b"")
    )
    assert np.array_equal(png.read(tmp_path / "other.png"), pixels)
    # A way of storing a row that this reader does not undo is said, not guessed at.
    packed[2, 0] = 4
    (tmp_path / "other.png").write_bytes(
        b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(packed.tobytes())) + chunk(b"IEND", b"")
    )
    with pytest.raises(NotAPicture, match="does not undo"):
        png.read(tmp_path / "other.png")
