"""The fetch step: only what the lock file names, and only if its bytes match. No network is used."""

import hashlib
import io
import subprocess
from pathlib import Path

import pytest

import stat
import zipfile

from remulator_assets import disk
from remulator_assets.fetch import FetchError, fetch, pin, unpacked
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


def test_a_file_not_yet_locked_is_read_once_measured_and_then_taken_up(tmp_path):
    asked: list[str] = []
    path, size, digest = pin("https://example.org/packs/head.npz", tmp_path, serving(BODY, asked), ROOMY)
    assert (path, size, digest) == (tmp_path / "head.npz", len(BODY), hashlib.sha256(BODY).hexdigest())
    # Once the lock file names it with that size and hash, it is found there and the network is not asked.
    assert fetch("a-head", {"a-head": source(bytes=size, sha256=digest)}, tmp_path, serving(b"", asked), ROOMY) == path
    assert asked == ["https://example.org/packs/head.npz"]


@pytest.mark.parametrize(
    ("url", "says"),
    [
        ("http://example.org/head.npz", "https"),
        ("https://example.org/", "plain file name"),
        ("https://example.org/a%2F..%2Fb", "plain file name"),
        ("https://example.org/.hidden", "plain file name"),
    ],
)
def test_a_first_read_takes_only_a_plain_file_from_an_https_address(tmp_path, url, says):
    asked: list[str] = []
    with pytest.raises(FetchError, match=says):
        pin(url, tmp_path, serving(BODY, asked), ROOMY)
    assert asked == [] and list(tmp_path.iterdir()) == []


def test_a_first_read_may_be_kept_under_a_name_of_its_own(tmp_path):
    asked: list[str] = []
    path, size, _ = pin("https://example.org/archive/0123abcd.tar.gz", tmp_path, serving(BODY, asked), ROOMY, name="tool-0123abc.tar.gz")
    assert path == tmp_path / "tool-0123abc.tar.gz" and size == len(BODY)
    with pytest.raises(FetchError, match="plain file name"):
        pin("https://example.org/archive/0123abcd.tar.gz", tmp_path, serving(BODY, asked), ROOMY, name="../out.tar.gz")
    assert [one.name for one in tmp_path.iterdir()] == ["tool-0123abc.tar.gz"]


def test_a_first_read_stops_at_its_limit_and_keeps_nothing(tmp_path):
    with pytest.raises(FetchError, match="larger than"):
        pin("https://example.org/head.npz", tmp_path, serving(BODY, []), ROOMY, most=100)
    with pytest.raises(FetchError, match="empty"):
        pin("https://example.org/head.npz", tmp_path, serving(b"", []), ROOMY)
    with pytest.raises(disk.NoRoom):
        pin("https://example.org/head.npz", tmp_path, serving(BODY, []), lambda: disk.FLOOR_BYTES + 10)
    assert list(tmp_path.iterdir()) == []


def zipped(members: list[tuple[zipfile.ZipInfo | str, bytes]]) -> bytes:
    held = io.BytesIO()
    with zipfile.ZipFile(held, "w") as archive:
        for name, body in members:
            archive.writestr(name, body)
    return held.getvalue()


def test_a_zip_is_unpacked_as_plain_files(tmp_path):
    runnable = zipfile.ZipInfo("pack/tool.sh")
    runnable.external_attr = (stat.S_IFREG | 0o755) << 16
    body = zipped([("pack/skin.png", b"a picture"), ("pack/notes/readme.txt", b"words"), (runnable, b"#!/bin/sh")])
    sources = {"a-pack": source(name="a-pack", file="pack.zip", bytes=len(body), sha256=hashlib.sha256(body).hexdigest())}
    (tmp_path / "pack.zip").write_bytes(body)
    folder = unpacked("a-pack", sources, tmp_path, ROOMY)
    assert (folder / "pack" / "skin.png").read_bytes() == b"a picture"
    assert (folder / "pack" / "notes" / "readme.txt").read_bytes() == b"words"
    # What the archive marked as a program is written as a plain file.
    assert not (folder / "pack" / "tool.sh").stat().st_mode & 0o111
    # The second time it is found as it was left.
    assert unpacked("a-pack", sources, tmp_path, ROOMY) == folder


@pytest.mark.parametrize("name", ["../outside.txt", "/tmp/outside.txt", "pack/../../outside.txt", "pack\\..\\outside.txt"])
def test_a_zip_that_reaches_outside_its_folder_is_refused(tmp_path, name):
    body = zipped([("pack/skin.png", b"a picture"), (name, b"out")])
    sources = {"a-pack": source(name="a-pack", file="pack.zip", bytes=len(body), sha256=hashlib.sha256(body).hexdigest())}
    (tmp_path / "pack.zip").write_bytes(body)
    with pytest.raises(FetchError, match="not a plain file inside"):
        unpacked("a-pack", sources, tmp_path, ROOMY)
    assert not (tmp_path / "outside.txt").exists() and not (tmp_path.parent / "outside.txt").exists()


def test_a_zip_with_a_link_in_it_is_refused(tmp_path):
    link = zipfile.ZipInfo("pack/link")
    link.external_attr = (stat.S_IFLNK | 0o777) << 16
    body = zipped([(link, b"/etc/passwd")])
    sources = {"a-pack": source(name="a-pack", file="pack.zip", bytes=len(body), sha256=hashlib.sha256(body).hexdigest())}
    (tmp_path / "pack.zip").write_bytes(body)
    with pytest.raises(FetchError, match="not a plain file inside"):
        unpacked("a-pack", sources, tmp_path, ROOMY)


def test_an_installer_package_is_laid_out_by_the_systems_tool_and_not_installed(tmp_path, monkeypatch):
    body = b"a package, as far as this test goes"
    sources = {"a-tool": source(name="a-tool", file="Tool-1.pkg", bytes=len(body), sha256=hashlib.sha256(body).hexdigest())}
    (tmp_path / "Tool-1.pkg").write_bytes(body)
    asked = []

    def ran(command, **_):
        asked.append(command)
        Path(command[-1]).mkdir()
        return subprocess.CompletedProcess(command, 0, "", "")

    monkeypatch.setattr(subprocess, "run", ran)
    folder = unpacked("a-tool", sources, tmp_path, ROOMY)
    # The system's tool is asked to expand the package into a folder of its own inside the cache, and for nothing else.
    assert asked == [["/usr/sbin/pkgutil", "--expand-full", str(tmp_path / "Tool-1.pkg"), str(folder / "expanded")]]
    assert folder.parent == tmp_path and (folder / "expanded").is_dir()
    # Done once: the second asking finds it there.
    assert unpacked("a-tool", sources, tmp_path, ROOMY) == folder and len(asked) == 1


def test_a_package_that_cannot_be_laid_out_says_so(tmp_path, monkeypatch):
    body = b"not a package"
    sources = {"a-tool": source(name="a-tool", file="Tool-1.pkg", bytes=len(body), sha256=hashlib.sha256(body).hexdigest())}
    (tmp_path / "Tool-1.pkg").write_bytes(body)
    monkeypatch.setattr(subprocess, "run", lambda command, **_: subprocess.CompletedProcess(command, 1, "", "Could not open package"))
    with pytest.raises(FetchError, match="could not be laid out: Could not open package"):
        unpacked("a-tool", sources, tmp_path, ROOMY)
