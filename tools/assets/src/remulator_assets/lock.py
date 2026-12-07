"""The lock file: every outside input of the asset build, with its address, version, hash and licence.

Nothing is fetched that is not named here, and nothing is used whose bytes do not match.
"""

import json
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .paths import LOCK_PATH

# Licences that allow what is built with an input to go on a public commercial site.
INPUT_LICENCES = frozenset({"CC0-1.0", "Apache-2.0", "MIT", "BSD-2-Clause", "BSD-3-Clause", "CC-BY-4.0"})
# A tool is run at build time and its code is never copied in, so a copyleft licence is no obstacle.
TOOL_LICENCES = INPUT_LICENCES | {"GPL-3.0-or-later"}
ROLES = ("tool", "input")
WAYS = ("fetch", "uv")


class LockError(ValueError):
    """The lock file is missing, unreadable or invalid."""


@dataclass(frozen=True)
class Source:
    """One outside input."""

    name: str
    what: str
    version: str
    url: str
    file: str
    bytes: int
    sha256: str
    licence: str
    role: str  # "tool": run at build time. "input": what is built from it ships.
    via: str  # "fetch": downloaded by this tool. "uv": installed by uv from its own lock file.


def load_lock(path: Path | None = None) -> dict[str, Source]:
    """Read the lock file and return its sources by name. Raises LockError naming everything wrong with it."""
    path = LOCK_PATH if path is None else Path(path)
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except OSError as error:
        raise LockError(f"the lock file {path} cannot be read: {error}") from error
    except json.JSONDecodeError as error:
        raise LockError(f"the lock file {path} is not JSON: {error}") from error
    if not isinstance(document, Mapping) or document.get("version") != 1 or not isinstance(document.get("sources"), list):
        raise LockError(f"the lock file {path} needs a version of 1 and a list of sources")
    sources: dict[str, Source] = {}
    problems: list[str] = []
    for place, entry in enumerate(document["sources"]):
        faults = _faults(entry)
        name = entry.get("name") if isinstance(entry, Mapping) else None
        label = f"source {place} ({name})" if isinstance(name, str) else f"source {place}"
        if not faults and name in sources:
            faults = ["its name is used twice"]
        if faults:
            problems += [f"{label}: {fault}" for fault in faults]
            continue
        sources[name] = Source(**{key: entry[key] for key in Source.__dataclass_fields__})
    if problems:
        raise LockError("; ".join(problems))
    return sources


def _faults(entry: Any) -> list[str]:
    """Everything wrong with one entry."""
    if not isinstance(entry, Mapping):
        return ["is not an object"]
    faults = []
    for key in Source.__dataclass_fields__:
        wanted = int if key == "bytes" else str
        value = entry.get(key)
        if isinstance(value, bool) or not isinstance(value, wanted) or value in ("", 0):
            faults.append(f"'{key}' is missing or not a {'whole number' if wanted is int else 'text'}")
    extra = sorted(set(entry) - set(Source.__dataclass_fields__))
    if extra:
        faults.append(f"has fields that are not known: {', '.join(extra)}")
    if faults:
        return faults
    if not entry["url"].startswith("https://"):
        faults.append("its address is not https")
    if len(entry["sha256"]) != 64 or any(c not in "0123456789abcdef" for c in entry["sha256"]):
        faults.append("its sha256 is not 64 hexadecimal digits in lower case")
    if "/" in entry["file"] or entry["file"].startswith("."):
        faults.append("its file name holds a folder, or starts with a dot")
    if entry["role"] not in ROLES:
        faults.append(f"its role is not one of {', '.join(ROLES)}")
    elif entry["licence"] not in (TOOL_LICENCES if entry["role"] == "tool" else INPUT_LICENCES):
        faults.append(f"the licence {entry['licence']} is not one a {entry['role']} may carry")
    if entry["via"] not in WAYS:
        faults.append(f"'via' is not one of {', '.join(WAYS)}")
    return faults
