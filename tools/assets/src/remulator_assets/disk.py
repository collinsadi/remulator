"""Free space. Every fetch and every bake asks here first."""

import shutil
from collections.abc import Callable
from pathlib import Path

from .paths import TOOL_DIR

GIB = 1024**3
# A download or a bake is refused if it would leave less than this free.
FLOOR_BYTES = 5 * GIB


class NoRoom(RuntimeError):
    """There is not enough free space to go on."""


def free_bytes(where: Path = TOOL_DIR) -> int:
    """Free space on the disk that holds a folder, in bytes."""
    return shutil.disk_usage(where).free


def require_room(needed: int, what: str, free: Callable[[], int] = free_bytes) -> int:
    """Raise NoRoom unless `needed` bytes can be written and the floor still be left. Returns the free space."""
    have = free()
    if have - needed < FLOOR_BYTES:
        raise NoRoom(
            f"{what} needs {needed / GIB:.2f} GiB and would leave {(have - needed) / GIB:.2f} GiB free: "
            f"the floor is {FLOOR_BYTES / GIB:.0f} GiB. Nothing was written."
        )
    return have


def folder_bytes(folder: Path) -> int:
    """The size of everything under a folder, in bytes. Links are not followed."""
    total = 0
    stack = [folder]
    while stack:
        here = stack.pop()
        try:
            entries = list(here.iterdir())
        except OSError:
            continue
        for entry in entries:
            try:
                if entry.is_symlink():
                    continue
                if entry.is_dir():
                    stack.append(entry)
                else:
                    total += entry.stat().st_blocks * 512
            except OSError:
                continue
    return total
