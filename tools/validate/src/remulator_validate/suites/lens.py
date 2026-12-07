"""Rows of the lens suite: is the head the electrodes sit on right, and does a device record as it is described?

The checks of the head are scripts in tools/validate/checks/head/. They compare the engine's
electrode sites and scalp potentials with MNE-Python and with brute force. The rows of the
devices are measured from recordings the night command writes: see `devices.py`.
"""

import functools
import re

from .. import checks, devices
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


# ---------------------------------------------------------------- contact


@suite.row("lens.contact.noise_follows_impedance", "Noise of a loose band over that of one worn as designed, against what the impedance of its electrodes gives")
def _noise_follows_impedance(context: RunContext) -> float:
    return devices.noise_against_impedance()


@suite.row("lens.contact.hum_follows_imbalance", "Mains hum a channel gains for each kilohm its two contacts differ by, over what the rule gives")
def _hum_follows_imbalance(context: RunContext) -> float:
    return devices.hum_against_imbalance()


@suite.row("lens.contact.bad_reference", "Channels of a band that grow noisier when only the electrode they are measured against touches worse")
def _bad_reference(context: RunContext) -> float:
    return devices.bad_reference()


# ---------------------------------------------------------------- hardware


@suite.row("lens.hardware.step", "Largest difference between the step of a converter in a recording and in the device's description")
def _step(context: RunContext) -> float:
    return devices.step_error()


@suite.row("lens.hardware.band", "Largest difference between an edge of the band in a recording and in the device's description")
def _band(context: RunContext) -> float:
    # Two recordings of a night for each device: with --quick, two devices stand for the five.
    return devices.band_error(("frontal-2", "dry-headband")) if context.quick else devices.band_error()


@suite.row("lens.hardware.clock", "A band's clock as the mains hum in its recording gives it, over what its report says")
def _clock(context: RunContext) -> float:
    return devices.clock_error()


@suite.row("lens.hardware.battery", "Hours recorded on a night longer than the battery lasts, over the hours of the battery")
def _battery(context: RunContext) -> float:
    return devices.battery_hours()


# ---------------------------------------------------------------- what the devices show of one night


@suite.row("lens.catalogue.spindles_forehead", "Spindles a detector finds through the forehead band, over those it finds at the centre of the head")
def _spindles_forehead(context: RunContext) -> float:
    return devices.spindles_seen()


@suite.row("lens.catalogue.saline_minutes", "Minutes until half the felts of a saline headset no longer touch well")
def _saline_minutes(context: RunContext) -> float:
    return devices.saline_minutes()


@suite.row("lens.devices.stages_wrong", "Devices whose recording of a night gives another stage for an epoch than the truth")
def _stages_wrong(context: RunContext) -> float:
    return devices.stages_wrong()


@suite.row("lens.devices.same_again", "The same night recorded twice through every device gives the same files")
def _same_again(context: RunContext) -> float:
    return devices.same_again()


@suite.row("lens.devices.seconds", "Time to record one night through the five devices")
def _seconds(context: RunContext) -> float:
    return float(devices.every_device()["seconds"])
