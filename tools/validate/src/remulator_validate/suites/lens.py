"""Rows of the lens suite: is the head the electrodes sit on, and conduct through, right?

The checks themselves are scripts in tools/validate/checks/head/. They compare the
engine's electrode sites and scalp potentials with MNE-Python and with brute force.
"""

import functools
import re

from .. import checks
from .registry import REGISTRY, RunContext

suite = REGISTRY.suite("lens")


@functools.cache
def _sites() -> str:
    return checks.run("head/check_sites.py")


@functools.cache
def _sphere() -> str:
    return checks.run("head/check_sphere.py")


@suite.row("lens.head.sites_failed", "Checks of the electrode sites that fail (against a spherical table and their own definition)")
def _sites_failed(context: RunContext) -> float:
    return float(checks.failed(_sites()))


@suite.row("lens.head.site_error", "Largest distance of a generated site from the spherical 10-05 table (degrees)")
def _site_error(context: RunContext) -> float:
    # The lines with a verdict: the construction in the table's own convention, and in the engine's.
    errors = [float(value) for line in checks.judged(_sites()) for value in re.findall(r"max ([0-9.]+) \(", line)]
    if not errors:
        raise ValueError("the site check printed no error")
    return max(errors)


@suite.row("lens.head.potentials_failed", "Checks of the scalp potentials that fail (against brute force and MNE-Python)")
def _potentials_failed(context: RunContext) -> float:
    return float(checks.failed(_sphere()))


@suite.row("lens.head.mne_error", "Largest difference between the shell series and MNE-Python's forward solution (% of a pattern's peak)")
def _mne_error(context: RunContext) -> float:
    errors = [float(value) for value in re.findall(r"model against MNE forward.*?([0-9.]+)% \(", _sphere())]
    if not errors:
        raise ValueError("the potential check printed no comparison with MNE")
    return max(errors)


@suite.row("lens.head.series_error", "Largest difference between the shell series and 400 terms summed by brute force (share of a pattern's peak)")
def _series_error(context: RunContext) -> float:
    found = re.search(r"shell series: model against 400 terms in Python.*?([0-9.]+e[-+][0-9]+)", _sphere())
    if not found:
        raise ValueError("the potential check printed no comparison with brute force")
    return float(found.group(1))
