"""Reading a glTF file back: small ones made by hand, as one binary file and as a description with its data beside it."""

import json
import struct

import numpy as np
import pytest

from remulator_assets import glb


def make(document: dict, binary: bytes) -> bytes:
    text = json.dumps(document).encode()
    text += b" " * (-len(text) % 4)
    binary += b"\0" * (-len(binary) % 4)
    length = 12 + 8 + len(text) + 8 + len(binary)
    return struct.pack("<III", 0x46546C67, 2, length) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(binary), 0x004E4942) + binary


def test_whole_and_sparse_accessors_are_read(tmp_path):
    positions = np.arange(12, dtype=np.float32).reshape(4, 3)
    places = np.array([1, 3], dtype=np.uint16)
    moved = np.array([[1, 0, 0], [0, 2, 0]], dtype=np.float32)
    binary = positions.tobytes() + places.tobytes() + moved.tobytes()
    document = {
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": 48},
            {"buffer": 0, "byteOffset": 48, "byteLength": 4},
            {"buffer": 0, "byteOffset": 52, "byteLength": 24},
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": 4, "type": "VEC3"},
            # No view of its own: zero, but for the two rows the sparse part names.
            {
                "componentType": 5126,
                "count": 4,
                "type": "VEC3",
                "sparse": {"count": 2, "indices": {"bufferView": 1, "componentType": 5123}, "values": {"bufferView": 2}},
            },
            {"componentType": 5126, "count": 3, "type": "VEC3"},
        ],
    }
    path = tmp_path / "small.glb"
    path.write_bytes(make(document, binary))
    read, data = glb.read(path)
    assert np.array_equal(glb.accessor(read, data, 0), positions)
    assert np.array_equal(glb.accessor(read, data, 1), [[0, 0, 0], [1, 0, 0], [0, 0, 0], [0, 2, 0]])
    assert np.array_equal(glb.accessor(read, data, 2), np.zeros((3, 3)))


def test_what_is_not_a_glb_file_is_refused(tmp_path):
    path = tmp_path / "not.glb"
    path.write_bytes(b"glTF")
    with pytest.raises(glb.NotGlb, match="too short"):
        glb.read(path)
    whole = make({"asset": {"version": "2.0"}}, b"")
    path.write_bytes(whole[:-4])
    with pytest.raises(glb.NotGlb, match="cut short"):
        glb.read(path)


def test_a_description_with_its_data_beside_it_is_read(tmp_path):
    positions = np.arange(12, dtype=np.float32).reshape(4, 3)
    document = {
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": 48, "uri": "small.bin"}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 48}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": 4, "type": "VEC3"}],
    }
    (tmp_path / "small.bin").write_bytes(positions.tobytes())
    path = tmp_path / "small.gltf"
    path.write_text(json.dumps(document), encoding="utf-8")
    read, data = glb.read(path)
    assert read["buffers"][0]["uri"] == "small.bin"
    assert np.array_equal(glb.accessor(read, data, 0), positions)


@pytest.mark.parametrize("uri", ["../small.bin", "deep/small.bin", "https://example.org/small.bin", "data:application/octet-stream;base64,AAAA", ".hidden", ""])
def test_data_that_is_not_one_file_beside_the_description_is_refused(tmp_path, uri):
    (tmp_path / "small.bin").write_bytes(b"\0" * 48)
    path = tmp_path / "inner" / "small.gltf"
    path.parent.mkdir()
    path.write_text(json.dumps({"asset": {"version": "2.0"}, "buffers": [{"byteLength": 48, "uri": uri}]}), encoding="utf-8")
    with pytest.raises(glb.NotGlb, match="beside it"):
        glb.read(path)
    path.write_text("not a description", encoding="utf-8")
    with pytest.raises(glb.NotGlb, match="not a glTF description"):
        glb.read(path)
