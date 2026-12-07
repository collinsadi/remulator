"""Reads a glTF file back: its description, and the numbers its accessors point at. Enough to check what was written.

The file is one binary .glb, or a .gltf description with its data in one .bin file beside it.
"""

import json
import struct
from pathlib import Path
from typing import Any

import numpy as np

_MAGIC = 0x46546C67  # "glTF"
_JSON = 0x4E4F534A
_BIN = 0x004E4942
_TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
_WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class NotGlb(ValueError):
    """The file is not a glTF file of version 2 that this reads."""


def read(path: Path) -> tuple[dict[str, Any], bytes]:
    """Return the description of a glTF file and its block of binary data."""
    path = Path(path)
    if path.suffix == ".gltf":
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise NotGlb(f"{path} is not a glTF description: {error}") from error
        buffers = document.get("buffers", []) if isinstance(document, dict) else []
        uri = buffers[0].get("uri", "") if len(buffers) == 1 else ""
        # The data is one file, in the same folder, named plainly.
        if not uri or "/" in uri or "\\" in uri or ":" in uri or uri.startswith("."):
            raise NotGlb(f"{path} does not keep its data in one file beside it")
        return document, (path.parent / uri).read_bytes()
    data = path.read_bytes()
    if len(data) < 20:
        raise NotGlb(f"{path} is too short to be a .glb file")
    magic, version, length = struct.unpack_from("<III", data, 0)
    if magic != _MAGIC or version != 2 or length != len(data):
        raise NotGlb(f"{path} is not a .glb file of version 2, or is cut short")
    document: dict[str, Any] | None = None
    binary = b""
    at = 12
    while at < length:
        size, kind = struct.unpack_from("<II", data, at)
        chunk = data[at + 8 : at + 8 + size]
        if kind == _JSON:
            document = json.loads(chunk)
        elif kind == _BIN:
            binary = chunk
        at += 8 + size
    if document is None:
        raise NotGlb(f"{path} holds no description")
    return document, binary


def accessor(document: dict[str, Any], binary: bytes, index: int) -> np.ndarray:
    """The numbers of one accessor, one row for each element.

    An accessor may hold only the rows that differ from zero (a morph target that moves a few
    vertices is written that way): the rest are filled in.
    """
    entry = document["accessors"][index]
    kind = _TYPES[entry["componentType"]]
    width = _WIDTHS[entry["type"]]
    count = entry["count"]
    if "bufferView" in entry:
        values = _rows(document, binary, entry["bufferView"], entry.get("byteOffset", 0), kind, width, count).copy()
    else:
        values = np.zeros((count, width), dtype=kind)
    sparse = entry.get("sparse")
    if sparse:
        places = _rows(document, binary, sparse["indices"]["bufferView"], sparse["indices"].get("byteOffset", 0), _TYPES[sparse["indices"]["componentType"]], 1, sparse["count"])
        values[places[:, 0]] = _rows(document, binary, sparse["values"]["bufferView"], sparse["values"].get("byteOffset", 0), kind, width, sparse["count"])
    return values


def _rows(document: dict[str, Any], binary: bytes, view_index: int, offset: int, kind: type, width: int, count: int) -> np.ndarray:
    view = document["bufferViews"][view_index]
    start = view.get("byteOffset", 0) + offset
    stride = view.get("byteStride")
    size = np.dtype(kind).itemsize * width
    if stride and stride != size:
        return np.stack([np.frombuffer(binary, dtype=kind, count=width, offset=start + i * stride) for i in range(count)])
    return np.frombuffer(binary, dtype=kind, count=count * width, offset=start).reshape(count, width)
