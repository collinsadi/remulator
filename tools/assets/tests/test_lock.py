"""The lock file of outside inputs: what it must hold, and what it refuses."""

import json

import pytest

from remulator_assets.lock import LockError, load_lock

GOOD = {
    "name": "a-head",
    "what": "A head",
    "version": "1.0",
    "url": "https://example.org/head.npz",
    "file": "head.npz",
    "bytes": 12,
    "sha256": "0" * 64,
    "licence": "Apache-2.0",
    "role": "input",
    "via": "fetch",
}


def write(tmp_path, *entries):
    path = tmp_path / "sources.lock.json"
    path.write_text(json.dumps({"version": 1, "sources": list(entries)}), encoding="utf-8")
    return path


def test_the_lock_file_of_this_tool_is_valid():
    sources = load_lock()
    assert "bpy" in sources
    # Blender is a tool, installed by uv, and the only source that may carry a copyleft licence.
    assert sources["bpy"].role == "tool" and sources["bpy"].via == "uv"
    for source in sources.values():
        assert source.url.startswith("https://")


def test_a_good_entry_is_read(tmp_path):
    sources = load_lock(write(tmp_path, GOOD))
    assert sources["a-head"].bytes == 12


@pytest.mark.parametrize(
    ("change", "says"),
    [
        ({"url": "http://example.org/head.npz"}, "not https"),
        ({"sha256": "abc"}, "sha256"),
        ({"sha256": "A" * 64}, "sha256"),
        ({"file": "../head.npz"}, "file name"),
        ({"file": ".head"}, "file name"),
        ({"bytes": 0}, "'bytes'"),
        ({"bytes": True}, "'bytes'"),
        ({"licence": "CC-BY-NC-4.0"}, "licence"),
        # What is built from an input ships, so an input may not be copyleft. A tool may.
        ({"licence": "GPL-3.0-or-later"}, "licence"),
        ({"role": "asset"}, "role"),
        ({"via": "pip"}, "'via'"),
        ({"extra": 1}, "not known"),
    ],
)
def test_a_bad_entry_is_refused_and_named(tmp_path, change, says):
    with pytest.raises(LockError, match=says):
        load_lock(write(tmp_path, {**GOOD, **change}))


def test_a_tool_may_be_copyleft(tmp_path):
    sources = load_lock(write(tmp_path, {**GOOD, "role": "tool", "licence": "GPL-3.0-or-later"}))
    assert sources["a-head"].role == "tool"


def test_every_fault_is_named_at_once(tmp_path):
    with pytest.raises(LockError) as caught:
        load_lock(write(tmp_path, {**GOOD, "url": "ftp://x"}, {**GOOD, "name": "b", "via": "hand"}, GOOD, GOOD))
    said = str(caught.value)
    assert "not https" in said and "'via'" in said and "used twice" in said


def test_a_missing_or_broken_file_says_so(tmp_path):
    with pytest.raises(LockError, match="cannot be read"):
        load_lock(tmp_path / "none.json")
    broken = tmp_path / "broken.json"
    broken.write_text("{", encoding="utf-8")
    with pytest.raises(LockError, match="not JSON"):
        load_lock(broken)
