"""The fetch step: only what the lock file names, and only if its bytes match. No network is used."""

import hashlib
import io

import pytest

from remulator_assets import disk
from remulator_assets.fetch import FetchError, fetch
from remulator_assets.lock import Source

BODY = b"a head, in numbers" * 100
ROOMY = lambda: 100 * disk.GIB  # noqa: E731


def source(**changes) -> Source:
    values = {
        "name": "a-head",
        "what": "A head",
        "version": "1.0",
        "url": "https://example.org/head.npz",
        "file": "head.npz",
        "bytes": len(BODY),
        "sha256": hashlib.sha256(BODY).hexdigest(),
        "licence": "Apache-2.0",
        "role": "input",
        "via": "fetch",
    }
    return Source(**{**values, **changes})


def serving(body: bytes, asked: list[str]):
    def open_url(url: str):
        asked.append(url)
        return io.BytesIO(body)

    return open_url


def test_a_named_source_is_downloaded_once_and_then_found(tmp_path):
    asked: list[str] = []
    sources = {"a-head": source()}
    path = fetch("a-head", sources, tmp_path, serving(BODY, asked), ROOMY)
    assert path.read_bytes() == BODY and asked == ["https://example.org/head.npz"]
    # The second time nothing is asked of the network.
    assert fetch("a-head", sources, tmp_path, serving(b"", asked), ROOMY) == path
    assert len(asked) == 1
    assert [one.name for one in tmp_path.iterdir()] == ["head.npz"]


def test_a_name_that_is_not_locked_is_refused(tmp_path):
    asked: list[str] = []
    with pytest.raises(FetchError, match="not in the lock file"):
        fetch("another-head", {"a-head": source()}, tmp_path, serving(BODY, asked), ROOMY)
    assert asked == []


def test_what_another_tool_installs_is_not_fetched(tmp_path):
    with pytest.raises(FetchError, match="installed by uv"):
        fetch("a-head", {"a-head": source(via="uv")}, tmp_path, serving(BODY, []), ROOMY)


@pytest.mark.parametrize(
    ("body", "says"),
    [(BODY[:-1] + b"!", "hash"), (BODY[:-5], "came as"), (BODY + b"more", "larger")],
)
def test_bytes_that_do_not_match_are_not_kept(tmp_path, body, says):
    with pytest.raises(FetchError, match=says):
        fetch("a-head", {"a-head": source()}, tmp_path, serving(body, []), ROOMY)
    assert list(tmp_path.iterdir()) == []


def test_a_file_that_was_cut_short_is_fetched_again(tmp_path):
    (tmp_path / "head.npz").write_bytes(BODY[:10])
    asked: list[str] = []
    assert fetch("a-head", {"a-head": source()}, tmp_path, serving(BODY, asked), ROOMY).read_bytes() == BODY
    assert len(asked) == 1


def test_nothing_is_fetched_without_room(tmp_path):
    asked: list[str] = []
    with pytest.raises(disk.NoRoom, match="floor"):
        fetch("a-head", {"a-head": source()}, tmp_path, serving(BODY, asked), lambda: disk.FLOOR_BYTES + 10)
    assert asked == []


def test_the_floor_is_held():
    assert disk.require_room(10, "a thing", lambda: disk.FLOOR_BYTES + 10) == disk.FLOOR_BYTES + 10
    with pytest.raises(disk.NoRoom):
        disk.require_room(11, "a thing", lambda: disk.FLOOR_BYTES + 10)


def test_the_size_of_a_folder_is_counted(tmp_path):
    (tmp_path / "deep").mkdir()
    (tmp_path / "deep" / "a").write_bytes(b"x" * 10_000)
    assert disk.folder_bytes(tmp_path) >= 8192
