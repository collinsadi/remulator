"""Fetch an outside input into the cache: only what the lock file names, and only if its bytes match."""

import hashlib
import re
import shutil
import stat
import subprocess
import tarfile
import urllib.request
import zipfile
from collections.abc import Callable, Iterable, Mapping
from pathlib import Path
from typing import BinaryIO

from . import disk
from .lock import Source
from .paths import CACHE_DIR

CHUNK = 1 << 20
# The most that is read of a file whose size the lock file does not yet say.
FIRST_READ = 1 << 30


class FetchError(RuntimeError):
    """A download was refused, or what arrived is not what the lock file names."""


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        while chunk := file.read(CHUNK):
            digest.update(chunk)
    return digest.hexdigest()


def _open(url: str) -> BinaryIO:
    # A plain client name: nothing about this machine or its user goes out with the request.
    request = urllib.request.Request(url, headers={"User-Agent": "remulator-assets"})
    return urllib.request.urlopen(request, timeout=60)  # noqa: S310 (the lock file allows https only)


def fetch(
    name: str,
    sources: Mapping[str, Source],
    cache: Path = CACHE_DIR,
    open_url: Callable[[str], BinaryIO] = _open,
    free: Callable[[], int] = disk.free_bytes,
) -> Path:
    """Return the cached file of a source, downloading it first if it is not there or not whole.

    A name the lock file does not hold is refused, and so is one that another tool installs. What
    arrives is checked against the size and the hash in the lock file before it takes its place.
    """
    source = sources.get(name)
    if source is None:
        known = ", ".join(sorted(one.name for one in sources.values() if one.via == "fetch")) or "none"
        raise FetchError(f"'{name}' is not in the lock file, so it is not fetched. Known: {known}.")
    if source.via != "fetch":
        raise FetchError(f"'{name}' is installed by {source.via}, not fetched.")
    target = cache / source.file
    if target.exists() and target.stat().st_size == source.bytes and sha256_of(target) == source.sha256:
        return target
    disk.require_room(source.bytes, f"Fetching {name}", free)
    cache.mkdir(parents=True, exist_ok=True)
    part = target.with_name(target.name + ".part")
    digest = hashlib.sha256()
    size = 0
    try:
        with open_url(source.url) as response, part.open("wb") as out:
            while chunk := response.read(CHUNK):
                size += len(chunk)
                if size > source.bytes:
                    raise FetchError(f"'{name}' is larger than the {source.bytes} bytes the lock file names. Nothing was kept.")
                digest.update(chunk)
                out.write(chunk)
        if size != source.bytes:
            raise FetchError(f"'{name}' came as {size} bytes, not the {source.bytes} the lock file names. Nothing was kept.")
        if digest.hexdigest() != source.sha256:
            raise FetchError(f"'{name}' does not have the hash the lock file names. Nothing was kept.")
        part.replace(target)
    finally:
        part.unlink(missing_ok=True)
    return target


def pin(
    url: str,
    cache: Path = CACHE_DIR,
    open_url: Callable[[str], BinaryIO] = _open,
    free: Callable[[], int] = disk.free_bytes,
    most: int = FIRST_READ,
    name: str | None = None,
) -> tuple[Path, int, str]:
    """Bring a file that the lock file does not name yet into the cache, and say its size and its hash.

    It is how an entry of the lock file is first written: the file is read once, measured, and
    left in the cache under its own name. Nothing of it is unpacked or used. The fetch step takes
    it up only once the lock file names it with that size and that hash, and then without asking
    the network again. The file is kept under the last part of its address, or under `name`
    where that says too little: an archive of a repository at one commit is named by the commit.
    """
    if not url.startswith("https://"):
        raise FetchError("Only an https address is read.")
    name = name or url.rsplit("/", 1)[-1]
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", name):
        raise FetchError(f"'{name}' is not a plain file name.")
    disk.require_room(most, f"Reading {name}", free)
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / name
    part = target.with_name(name + ".part")
    digest = hashlib.sha256()
    size = 0
    try:
        with open_url(url) as response, part.open("wb") as out:
            while chunk := response.read(CHUNK):
                size += len(chunk)
                if size > most:
                    raise FetchError(f"'{name}' is larger than the {most} bytes allowed for a first read. Nothing was kept.")
                digest.update(chunk)
                out.write(chunk)
        if size == 0:
            raise FetchError(f"'{name}' came empty. Nothing was kept.")
        part.replace(target)
    finally:
        part.unlink(missing_ok=True)
    return target, size, digest.hexdigest()


def unpacked(name: str, sources: Mapping[str, Source], cache: Path = CACHE_DIR, free: Callable[[], int] = disk.free_bytes) -> Path:
    """Return the folder a fetched archive is unpacked into, unpacking it first if that has not been done.

    Only plain files and folders are taken out of an archive, and only to places inside that
    folder: no link, no device, no path that climbs out. Nothing taken out is run.
    """
    archive = fetch(name, sources, cache)
    source = sources[name]
    folder = cache / f"{name}-{source.sha256[:12]}"
    done = folder / ".unpacked"
    if done.exists():
        return folder
    folder.mkdir(parents=True, exist_ok=True)
    if archive.suffix == ".pkg":
        _expand(archive, folder)
    elif zipfile.is_zipfile(archive):
        _unzip(archive, folder, free)
    else:
        with tarfile.open(archive) as tar:
            tar.extractall(folder, filter="data")
    done.write_text(source.sha256 + "\n", encoding="utf-8")
    return folder


def _expand(archive: Path, folder: Path) -> None:
    """Lay out what an installer package for macOS holds, as plain files under `expanded` in the folder.

    The system's own tool does it. Nothing is installed, and none of the package's scripts is run.
    """
    # The tool will not write into a folder that is already there: it is given one of its own, inside.
    done = subprocess.run(["/usr/sbin/pkgutil", "--expand-full", str(archive), str(folder / "expanded")], capture_output=True, text=True, check=False)  # noqa: S603
    if done.returncode != 0:
        raise FetchError(f"{archive.name} could not be laid out: {done.stderr.strip() or done.stdout.strip()}")


def _unzip(archive: Path, folder: Path, free: Callable[[], int]) -> None:
    """Take the plain files out of a zip, each to its place inside the folder."""
    inside = folder.resolve()
    with zipfile.ZipFile(archive) as held:
        members = held.infolist()
        disk.require_room(sum(member.file_size for member in members), f"Unpacking {archive.name}", free)
        for member in members:
            name = member.filename
            target = (folder / name).resolve()
            climbs = name.startswith("/") or "\\" in name or ".." in Path(name).parts or inside not in (target, *target.parents)
            if climbs or stat.S_ISLNK(member.external_attr >> 16):
                raise FetchError(f"{archive.name} holds '{name}', which is not a plain file inside it. Nothing more was unpacked.")
            if member.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            # Written as a plain file: whatever rights the archive gave it are left behind.
            with held.open(member) as source, target.open("wb") as out:
                shutil.copyfileobj(source, out, CHUNK)


def fetch_all(names: Iterable[str], sources: Mapping[str, Source]) -> list[Path]:
    return [fetch(name, sources) for name in names]
