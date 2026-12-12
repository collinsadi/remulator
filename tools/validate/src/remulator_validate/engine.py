"""Run the engine's command line and read what it writes.

The engine is a Node program. Node 24 or later must be on the PATH.
"""

import contextlib
import csv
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


@contextlib.contextmanager
def rat_recording(seed: int) -> Iterator[tuple[Path, Path]]:
    """A rat's day as a tethered implant records it (EDF+) and its stages (CSV), kept only while in use."""
    with tempfile.TemporaryDirectory() as folder:
        edf = Path(folder) / f"rat-{seed}.edf"
        stages = Path(folder) / f"rat-{seed}.csv"
        _node("rat.ts", "--seed", str(seed), "--edf", str(edf), "--hypnogram", str(stages))
        yield edf, stages


def rat_evidence(seed: int) -> tuple[dict[str, Any], list[str]]:
    """What the scoring rules read of a rat's day, with the stages the engine's rules gave it; and its true stages."""
    with tempfile.TemporaryDirectory() as folder:
        evidence = Path(folder) / f"rat-{seed}.json"
        stages = Path(folder) / f"rat-{seed}.csv"
        _node("rat.ts", "--seed", str(seed), "--evidence", str(evidence), "--hypnogram", str(stages))
        with stages.open(newline="") as file:
            truth = [row["stage"] for row in csv.DictReader(file)]
        return json.loads(evidence.read_text(encoding="utf-8")), truth


@functools.cache
def rat_days(seeds: tuple[int, ...]) -> list[dict[str, Any]]:
    """Rats' days from lights-on, one for each seed: each its stages by epoch of four seconds."""
    days = []
    with tempfile.TemporaryDirectory() as folder:
        for seed in seeds:
            stages = Path(folder) / f"rat-{seed}.csv"
            _node("rat.ts", "--seed", str(seed), "--hypnogram", str(stages))
            with stages.open(newline="") as file:
                rows = list(csv.DictReader(file))
            days.append(
                {
                    "seed": seed,
                    "stage": [row["stage"] for row in rows],
                    "long_wake": [row["long_wake"] == "1" for row in rows],
                    "light": [row["light"] == "1" for row in rows],
                }
            )
    return days


@functools.cache
def cohort(ages: tuple[int, ...], nights: int) -> dict[int, list[dict[str, Any]]]:
    """Score `nights` nights at each age, without signals. Returns each night's figures, by age."""
    printed = _node("cohort.ts", "--ages", ",".join(map(str, ages)), "--nights", str(nights))
    by_age: dict[int, list[dict[str, Any]]] = {age: [] for age in ages}
    for line in printed.splitlines():
        night = json.loads(line)
        by_age[night["age"]].append(night)
    return by_age


@functools.cache
def sound_study(ages: tuple[int, ...], nights: int, loudnesses: tuple[int, ...], every: int) -> list[dict[str, Any]]:
    """Score `nights` nights at each age with a sound played every `every` minutes, each loudness in turn.

    Returns each night's figures. Its "sounds" say of each sound how loud it was, how the epoch
    before it, its own and the next were scored, what it did, the hour, and whether an arousal
    began within a minute; its "quiet" says the same of moments at which nothing was played.
    """
    printed = _node(
        "cohort.ts",
        "--ages",
        ",".join(map(str, ages)),
        "--nights",
        str(nights),
        "--sounds",
        ",".join(map(str, loudnesses)),
        "--every",
        str(every),
    )
    return [json.loads(line) for line in printed.splitlines()]


@functools.cache
def breathing_cohort(
    age: int,
    nights: int,
    conditions: str,
    cpap: float | None = None,
    bmi: float | None = None,
    first: int = 1,
    substances: str = "",
    room: str = "",
    after: float | None = None,
    levels: str = "",
) -> list[dict[str, Any]]:
    """Score `nights` nights of sleepers who have `conditions`, without signals. Returns each night's figures.

    `conditions` is as the engine's commands take it: "obstructive-apnea:0.67". `cpap` puts a mask
    with air under pressure on the sleepers from that second of the night, and `bmi` gives them
    that build. `substances` says what every sleeper took, as the commands take it:
    "caffeine:2@21:00". `room` sets the room where it is not quiet, dark and cool, as the
    commands take it ("temperature=32"), and `after` makes each night the one after a night of
    that many hours in bed. `levels` sets groups of neurons to a level between none and twice what
    a healthy sleeper has, as the commands take it: "orexin:0,adenosine:0.7". Each night's
    "breathing" holds the figures of its breathing, its "signs" those a condition or a substance
    is known by, and its "checksum" is the same for two nights only if they are the same night.
    """
    arguments = ["--ages", str(age), "--nights", str(nights), "--first", str(first), "--conditions", conditions]
    if cpap is not None:
        arguments += ["--cpap", f"{cpap:g}"]
    if bmi is not None:
        arguments += ["--bmi", f"{bmi:g}"]
    if substances:
        arguments += ["--substances", substances]
    if room:
        arguments += ["--room", room]
    if after is not None:
        arguments += ["--after", f"{after:g}"]
    if levels:
        arguments += ["--levels", levels]
    return [json.loads(line) for line in _node("cohort.ts", *arguments).splitlines()]


@functools.cache
def dream_cohort(ages: tuple[int, ...], nights: int, every: int, recall: float | None = None, first: int = 1) -> list[dict[str, Any]]:
    """Score `nights` nights at each age, asking the sleeper every `every` minutes what is lived, without waking them.

    Each night's "asks" says of each moment how its epoch was scored (0 W, 1 N1, 2 N2, 3 N3, 4 R), what
    was lived (0 nothing, 1 an experience that would not be recalled, 2 one that would), 1 if the
    sleeper was in truth awake, and the hour of the night. `recall` gives every sleeper that readiness
    to recall a dream, from 0 to 1.
    """
    arguments = ["--ages", ",".join(map(str, ages)), "--nights", str(nights), "--first", str(first), "--asks", str(every)]
    if recall is not None:
        arguments += ["--recall", f"{recall:g}"]
    return [json.loads(line) for line in _node("cohort.ts", *arguments).splitlines()]


@functools.cache
def woken_cohort(ages: tuple[int, ...], nights: int, every: int, first: int = 1) -> list[dict[str, Any]]:
    """Score `nights` nights at each age, with the sleeper called awake every `every` minutes and asked.

    Each night's "reports" says of each call that woke the sleeper, or found them awake, how the epoch
    before it was scored (0 W to 4 R), what was told (0 nothing, 1 a dream that could not be told, 2 one
    that could, 3 they had been awake), how long the dream was told as (0 short, 1 not long, 2 long, -1
    for none), and whether it was told as lived through (1), as thought (0) or not at all (-1).
    """
    arguments = ["--ages", ",".join(map(str, ages)), "--nights", str(nights), "--first", str(first), "--wakes", str(every)]
    return [json.loads(line) for line in _node("cohort.ts", *arguments).splitlines()]


@functools.cache
def asked_cohort(ages: tuple[int, ...], nights: int, every: int) -> list[dict[str, Any]]:
    """Score `nights` nights at each age of sleepers who dream lucidly as readily as can be, a question put every `every` seconds of a lucid dream.

    Each night's "answers" says of each question what came of it: 0 answered rightly, 1 wrongly, 2 not clearly, 3 not at all.
    """
    arguments = ["--ages", ",".join(map(str, ages)), "--nights", str(nights), "--questions", str(every)]
    return [json.loads(line) for line in _node("cohort.ts", *arguments).splitlines()]


@functools.cache
def loop_cohort(ages: tuple[int, ...], nights: int, loop: str = "") -> list[dict[str, Any]]:
    """Score `nights` nights at each age, with a click aimed at each slow oscillation of deep sleep ("up" or "down"), or none ("").

    Each night's "slowWaves", "spindles", "nremHours" and "clicks" count what the night held.
    """
    arguments = ["--ages", ",".join(map(str, ages)), "--nights", str(nights)]
    if loop:
        arguments += ["--loop", loop]
    return [json.loads(line) for line in _node("cohort.ts", *arguments).splitlines()]


@contextlib.contextmanager
def recorded_night(
    seed: int,
    age: int,
    sex: str,
    channels: Sequence[str] = (),
    device: str = "psg",
    threads: int | None = None,
    conditions: str = "",
    cpap: float | None = None,
    after: float | None = None,
    sensors: bool = False,
) -> Iterator[tuple[Path, dict[str, Any]]]:
    """Write one night to a temporary EDF+ file and yield its path and its truth.

    The file is large, so it lives only as long as the `with` block. `threads` says how many
    threads make it; left out, the command uses one for each core. `conditions` says what the
    sleeper has, as the command takes it ("obstructive-apnea:0.67"), and `cpap` from which second
    of the night a mask with air under pressure is worn. `after` makes the night the one after a
    night of that many hours in bed. `sensors` writes the device's other sensors after its
    channels, in a BDF+ file.
    """
    with tempfile.TemporaryDirectory(prefix="remulator-night-") as folder:
        path = Path(folder) / f"night-{seed}.{'bdf' if sensors else 'edf'}"
        arguments = ["--seed", str(seed), "--device", device, "--out", str(path), "--age", str(age), "--sex", sex]
        if channels:
            arguments += ["--channels", ",".join(channels)]
        if threads is not None:
            arguments += ["--threads", str(threads)]
        if conditions:
            arguments += ["--conditions", conditions]
        if cpap is not None:
            arguments += ["--cpap", f"{cpap:g}"]
        if after is not None:
            arguments += ["--after", f"{after:g}"]
        if sensors:
            arguments += ["--sensors"]
        _node("night.ts", *arguments)
        truth = json.loads(path.with_suffix(".truth.json").read_text(encoding="utf-8"))
        yield path, truth


@contextlib.contextmanager
def recorded_device(
    seed: int,
    device: str,
    *,
    sleeper: str = "",
    fit: str = "",
    channels: Sequence[str] = (),
    bedtime: str = "",
    alarm: str = "",
    bdf: bool = False,
    device_file: str = "",
    lucid: float | None = None,
    signal: bool = False,
) -> Iterator[tuple[Path, dict[str, Any], dict[str, Any]]]:
    """Write one night through one device and yield the file, the night's truth and the device's report.

    `sleeper` names one of the six sleepers; left out, the average sleeper of 25 sleeps. `fit` says how
    the device is worn, as the night command takes it: "tension=0.1,height=12". `device_file` is a
    file that describes a device of the caller's own, in place of `device`. `lucid` sets how readily
    the sleeper's dreams turn lucid, and `signal` that they were asked to signal it with the eyes.
    The recording lives only as long as the `with` block.
    """
    with tempfile.TemporaryDirectory(prefix="remulator-device-") as folder:
        path = Path(folder) / f"{device or 'device'}.{'bdf' if bdf else 'edf'}"
        arguments = ["--seed", str(seed), "--out", str(path)]
        arguments += ["--device-file", device_file] if device_file else ["--device", device]
        for name, value in (("sleeper", sleeper), ("fit", fit), ("bedtime", bedtime), ("alarm", alarm)):
            if value:
                arguments += [f"--{name}", value]
        if channels:
            arguments += ["--channels", ",".join(channels)]
        if lucid is not None:
            arguments += ["--lucid", f"{lucid:g}"]
        if signal:
            arguments += ["--signal"]
        _node("night.ts", *arguments)
        truth = json.loads(path.with_suffix(".truth.json").read_text(encoding="utf-8"))
        report = json.loads(path.with_suffix(".device.json").read_text(encoding="utf-8"))
        yield path, truth, report


@contextlib.contextmanager
def recorded_devices(seed: int, sleeper: str = "", fit: str = "") -> Iterator[tuple[Path, dict[str, Any]]]:
    """Write one night through every device of the catalogue and yield the folder and the night's truth.

    The folder holds `<device>.edf` and `<device>.device.json` for each device.
    """
    with tempfile.TemporaryDirectory(prefix="remulator-devices-") as folder:
        arguments = ["--seed", str(seed), "--device", "all", "--out", folder]
        for name, value in (("sleeper", sleeper), ("fit", fit)):
            if value:
                arguments += [f"--{name}", value]
        _node("night.ts", *arguments)
        yield Path(folder), json.loads((Path(folder) / "night.truth.json").read_text(encoding="utf-8"))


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
