"""Run the engine's command line and read what it writes.

The engine is a Node program. Node 24 or later must be on the PATH.
"""

import contextlib
import functools
import json
import subprocess
import tempfile
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

from .suites.registry import NotRun

# The repository: this file sits in tools/validate/src/remulator_validate/.
REPOSITORY = Path(__file__).resolve().parents[4]
CLI = REPOSITORY / "packages" / "engine" / "src" / "cli"


def _node(script: str, *arguments: str) -> str:
    """Run one of the engine's commands and return what it printed."""
    try:
        done = subprocess.run(
            ["node", str(CLI / script), *arguments],
            capture_output=True,
            text=True,
            check=False,
            cwd=REPOSITORY,
        )
    except FileNotFoundError as error:
        raise NotRun("Node is not on the PATH") from error
    if done.returncode != 0:
        raise RuntimeError(f"{script} failed: {done.stderr.strip()[-400:]}")
    return done.stdout


@functools.cache
def cohort(ages: tuple[int, ...], nights: int) -> dict[int, list[dict[str, Any]]]:
    """Score `nights` nights at each age, without signals. Returns each night's figures, by age."""
    printed = _node("cohort.ts", "--ages", ",".join(map(str, ages)), "--nights", str(nights))
    by_age: dict[int, list[dict[str, Any]]] = {age: [] for age in ages}
    for line in printed.splitlines():
        night = json.loads(line)
        by_age[night["age"]].append(night)
    return by_age


@contextlib.contextmanager
def recorded_night(
    seed: int, age: int, sex: str, channels: Sequence[str] = (), device: str = "psg", threads: int | None = None
) -> Iterator[tuple[Path, dict[str, Any]]]:
    """Write one night to a temporary EDF+ file and yield its path and its truth.

    The file is large, so it lives only as long as the `with` block. `threads` says how many
    threads make it; left out, the command uses one for each core.
    """
    with tempfile.TemporaryDirectory(prefix="remulator-night-") as folder:
        path = Path(folder) / f"night-{seed}.edf"
        arguments = ["--seed", str(seed), "--device", device, "--out", str(path), "--age", str(age), "--sex", sex]
        if channels:
            arguments += ["--channels", ",".join(channels)]
        if threads is not None:
            arguments += ["--threads", str(threads)]
        _node("night.ts", *arguments)
        truth = json.loads(path.with_suffix(".truth.json").read_text(encoding="utf-8"))
        yield path, truth


def evidence_of(seed: int, age: int, sex: str, sounds: Sequence[tuple[float, float]] = ()) -> dict[str, Any]:
    """What the scoring rules read of one night, with the engine's own stages and rules, without its signals.

    `sounds` are sounds in the sleeper's room: seconds from lights-out, and decibels.
    """
    with tempfile.TemporaryDirectory(prefix="remulator-night-") as folder:
        path = Path(folder) / f"night-{seed}.edf"
        arguments = ["--seed", str(seed), "--device", "psg", "--out", str(path), "--age", str(age), "--sex", sex, "--truth-only", "--evidence"]
        if sounds:
            arguments += ["--sounds", ",".join(f"{at:g}:{loudness:g}" for at, loudness in sounds)]
        _node("night.ts", *arguments)
        return json.loads(path.with_suffix(".evidence.json").read_text(encoding="utf-8"))


def truth_of(seed: int, age: int, sex: str) -> dict[str, Any]:
    """The truth of one night, without its signals."""
    with tempfile.TemporaryDirectory(prefix="remulator-night-") as folder:
        path = Path(folder) / f"night-{seed}.edf"
        _node("night.ts", "--seed", str(seed), "--device", "psg", "--out", str(path), "--age", str(age), "--sex", sex, "--truth-only")
        return json.loads(path.with_suffix(".truth.json").read_text(encoding="utf-8"))
