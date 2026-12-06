"""The reference: measurements of recorded nights of sleep, to compare simulated nights with.

The numbers come from an open dataset and are kept in tools/validate/reference/reference.json,
beside the scripts that made them. Only measurements are kept; no recording is.
"""

import functools
import json
from pathlib import Path
from typing import Any

import numpy as np

from .suites.registry import NotRun

REFERENCE_PATH = Path(__file__).resolve().parents[2] / "reference" / "reference.json"


@functools.cache
def load() -> dict[str, Any]:
    """The whole reference. A row that needs it is not run when the file is missing."""
    if not REFERENCE_PATH.exists():
        raise NotRun(f"the reference measurements are missing: {REFERENCE_PATH}")
    return json.loads(REFERENCE_PATH.read_text(encoding="utf-8"))


def spectrum(stage: str, channel: str) -> tuple[np.ndarray, np.ndarray]:
    """Frequencies in hertz, and the median over the real nights of each night's median spectrum."""
    reference = load()
    entry = reference["vectors"][f"spectra.{stage}.{channel}.median"]
    return np.array(reference["axes"][entry["axis"]], dtype=float), np.array(entry["median"], dtype=float)


def scalar(path: str) -> dict[str, Any]:
    """One measured quantity: its unit, its value in each night, and the median, least and most."""
    return load()["scalars"][path]
