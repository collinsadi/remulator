"""Rows of the exports suite: does a file the engine writes read back as what was written?

Two readers are used, MNE-Python and edfio, and the bytes are inspected as well,
because both readers forgive a good deal.
"""

import functools
import subprocess
import tempfile
import time
import warnings
from pathlib import Path

from .. import checks, engine
from .registry import REGISTRY, NotRun, RunContext

suite = REGISTRY.suite("exports")


def _sample(kind: str) -> str:
    """Write the small sample file with known content and check it."""
    with tempfile.TemporaryDirectory(prefix="remulator-edf-") as folder:
        path = Path(folder) / f"sample.{kind}"
        try:
            made = subprocess.run(["node", str(engine.CLI / "edf-sample.ts"), str(path)], capture_output=True, text=True, check=False, cwd=engine.REPOSITORY)
        except FileNotFoundError as error:
            raise NotRun("Node is not on the PATH") from error
        if made.returncode != 0:
            raise RuntimeError(f"the sample was not written: {made.stderr.strip()[-300:]}")
        return checks.run("edf/check_edf.py", str(path))


@functools.cache
def _edf() -> str:
    return _sample("edf")


@functools.cache
def _bdf() -> str:
    return _sample("bdf")


@suite.row("exports.edf.sample_failed", "Checks of a sample EDF+ file that fail (two readers and the bytes)")
def _edf_failed(context: RunContext) -> float:
    return float(checks.failed(_edf()))


@suite.row("exports.edf.sample_passed", "Checks of a sample EDF+ file that pass")
def _edf_passed(context: RunContext) -> float:
    return float(checks.passed(_edf()))


@suite.row("exports.bdf.sample_failed", "Checks of a sample BDF+ file that fail (two readers and the bytes)")
def _bdf_failed(context: RunContext) -> float:
    return float(checks.failed(_bdf()))


@functools.cache
def _night() -> dict[str, float]:
    """Record a whole night with the lab device and read it back."""
    import edfio
    import mne

    began = time.perf_counter()
    with engine.recorded_night(7, 25, "female") as (path, truth), warnings.catch_warnings():
        # The night is written by the time the block is entered.
        seconds_to_write = time.perf_counter() - began
        warnings.simplefilter("ignore")
        raw = mne.io.read_raw_edf(path, preload=False, verbose="error")
        file = edfio.read_edf(path)
        stages = [annotation for annotation in file.annotations if annotation.text.startswith("Sleep stage ")]
        wrong = sum(1 for annotation, stage in zip(stages, truth["stages"], strict=False) if annotation.text != f"Sleep stage {stage}")
        return {
            "channels": float(len(raw.ch_names)),
            "seconds": float(file.duration),
            "stages": float(len(stages)),
            "stages_wrong": float(wrong + abs(len(stages) - len(truth["stages"]))),
            "megabytes": path.stat().st_size / 1048576,
            "seconds_to_write": seconds_to_write,
        }


@suite.row("exports.night.channels", "Channels in a night recorded with the lab device, as MNE-Python reads it")
def _channels(context: RunContext) -> float:
    return _night()["channels"]


@suite.row("exports.night.seconds", "Length of a recorded night, as edfio reads it (s)")
def _seconds(context: RunContext) -> float:
    return _night()["seconds"]


@suite.row("exports.night.stages_wrong", "Stage annotations of a recorded night that differ from the truth")
def _stages_wrong(context: RunContext) -> float:
    return _night()["stages_wrong"]


@suite.row("exports.night.seconds_to_write", "Time to make a night of 8 hours and write it as the lab records it (s)")
def _seconds_to_write(context: RunContext) -> float:
    return _night()["seconds_to_write"]
