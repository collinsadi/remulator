"""A band beside a laboratory: simulated pairs measured as the real pairs were.

The real nights of the reference were each recorded twice at once: by a sleep laboratory, and by
a forehead band with two dry electrodes near AF7 and AF8 against the left mastoid. What the band
shows of a night against what the laboratory shows of it is a property of where a band listens
and how it touches the head, which is what the lens models. The same figures are taken here
from simulated nights recorded through the engine's copies of the two devices, by the same code.
"""

import functools
import importlib.util
import sys
import warnings
from pathlib import Path
from typing import Any

import numpy as np

from . import engine, reference

REFERENCE = Path(__file__).resolve().parents[2] / "reference"
STAGES = ("W", "N1", "N2", "N3", "R")
LAB = {"F3-M1": "F3", "F4-M1": "F4", "C3-M1": "C3", "C4-M1": "C4", "O1-M1": "O1", "O2-M1": "O2", "E1-M1": "EOG_L", "E2-M1": "EOG_R", "Chin": "EMG"}
BAND = {"AF7-M1": "HB_1", "AF8-M1": "HB_2"}

# What is compared, each as (how it is found in a night's summary, what it is).
# A summary has the laboratory's features by stage, the band's features by stage, and the
# comparison of the two in the slow-wave band.


def _both_sides(summary: dict[str, Any], stage: str, feature: str, lab: tuple[str, str]) -> float:
    """A band channel's power over that of the laboratory channel on its side, as the mean of the two sides' logarithms."""
    ratios = []
    for band, site in (("HB_1", lab[0]), ("HB_2", lab[1])):
        ratios.append(summary["band"]["features"][stage][f"{band}_{feature}"]["median"] / summary["features"][stage][f"{site}_{feature}"]["median"])
    return float(np.exp(np.mean(np.log(ratios))))


METRICS = {
    "sigma_n2": lambda s: _both_sides(s, "N2", "sigma_abs", ("C3", "C4")),
    "delta_n2": lambda s: _both_sides(s, "N2", "delta_abs", ("F3", "F4")),
    "gamma_n3": lambda s: _both_sides(s, "N3", "gamma_abs", ("F3", "F4")),
    "alpha_wake": lambda s: _both_sides(s, "W", "alpha_abs", ("O1", "O2")),
    "slow_wake": lambda s: _both_sides(s, "W", "slow_abs", ("F3", "F4")),
    "delta_size_n3": lambda s: float(np.mean([s["band"]["reference_check"]["N3"]["delta_rms_ratio"][pair] for pair in ("HB_1/F3", "HB_2/F4")])),
    "delta_across_n3": lambda s: float(s["band"]["reference_check"]["N3"]["delta_rms_ratio"]["HB_1m2/HB_1"]),
    "delta_alike_n3": lambda s: float(np.mean([s["band"]["reference_check"]["N3"]["delta_correlation"][pair] for pair in ("HB_1~F3", "HB_2~F4")])),
}


def _nested(flat: dict[str, Any], night: str, prefix: str) -> dict[str, Any]:
    """The values of one night under a prefix of the reference's flat names, as nested dictionaries."""
    out: dict[str, Any] = {}
    for name, entry in flat.items():
        if not name.startswith(prefix) or night not in entry.get("per_night", {}):
            continue
        value = entry["per_night"][night]
        if value is None:
            continue
        parts = name[len(prefix) :].split(".")
        # A feature's name may hold a dot of its own only in the pair names of the comparison.
        at = out
        for part in parts[:-1]:
            at = at.setdefault(part, {})
        at[parts[-1]] = value
    return out


@functools.cache
def real() -> dict[str, np.ndarray]:
    """Each figure in every real night that has it."""
    whole = reference.load()
    out: dict[str, list[float]] = {name: [] for name in METRICS}
    for person in whole["nights"]:
        night = person["night"]
        summary = {
            "features": _nested(whole["scalars"], night, "features."),
            "band": {
                "features": _nested(whole["scalars"], night, "band.features."),
                "reference_check": _nested(whole["scalars"], night, "band.reference_check."),
            },
        }
        for name, measure in METRICS.items():
            try:
                value = measure(summary)
            except KeyError:
                continue
            if np.isfinite(value):
                out[name].append(value)
    return {name: np.array(values) for name, values in out.items()}


def _reference_module(name: str) -> Any:
    """One of the scripts that measured the real nights, loaded as a module."""
    if str(REFERENCE) not in sys.path:
        sys.path.insert(0, str(REFERENCE))
    known = sys.modules.get(f"reference_{name}")
    if known is not None:
        return known
    spec = importlib.util.spec_from_file_location(f"reference_{name}", REFERENCE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[f"reference_{name}"] = module
    spec.loader.exec_module(module)
    return module


def _recorded(seed: int, age: int, sex: str, device: str, names: dict[str, str]) -> tuple[dict[str, np.ndarray], float, dict[str, Any]]:
    import mne

    with engine.recorded_night(seed, age, sex, tuple(names), device=device) as (path, truth), warnings.catch_warnings():
        warnings.simplefilter("ignore")
        raw = mne.io.read_raw_edf(path, preload=True, verbose="error")
        data = {}
        for name in raw.ch_names:
            for label, generic in names.items():
                if name.endswith(label) or (label == "Chin" and "chin" in name.lower()):
                    data[generic] = raw.get_data(picks=[name])[0] * 1e6
        return data, float(raw.info["sfreq"]), truth


def _swings(lab: dict[str, np.ndarray], band: dict[str, np.ndarray], rate: float, truth: dict[str, Any]) -> dict[str, float]:
    """How far each band channel is thrown at the movements of the body in sleep: the median of the largest swings.

    As `band_artifacts.py` measures it on a real night: the largest value within six seconds of a
    movement's start, in the trace from 0.3 to 30 Hz.
    """
    from scipy import signal

    table = truth["events"]["positionChanges"]
    starts = np.array([row[table["columns"].index("start")] for row in table["rows"]])
    stages = np.array(truth["stages"])
    asleep = [start for start in starts if stages[min(int(start // 30), len(stages) - 1)] != "W"]
    sos = signal.butter(2, [0.3, 30.0], btype="bandpass", fs=rate, output="sos")
    out = {}
    for name in ("HB_1", "HB_2"):
        x = signal.sosfiltfilt(sos, band[name])
        throws = []
        for start in asleep:
            onset = int(start * rate)
            if 12 * rate < onset < len(x) - 32 * rate:
                throws.append(float(np.abs(x[onset - int(rate) : onset + int(5 * rate)]).max()))
        if throws:
            out[name] = float(np.median(throws))
    return out


@functools.cache
def simulated_night(seed: int, age: int, sex: str) -> dict[str, Any]:
    """One simulated night through the laboratory and the band of the real pairs, summarised as a real pair is."""
    measure = _reference_module("measure_night")
    # The script tells of its progress as it measures a real night. Here that is noise.
    measure.log = lambda message: None
    features = measure.ft
    lab, rate, truth = _recorded(seed, age, sex, "psg-m1", LAB)
    band, band_rate, _ = _recorded(seed, age, sex, "paired-band", BAND)
    if band_rate != rate:
        raise ValueError("the band and the laboratory are sampled at different rates")
    hypnogram = np.array([STAGES.index(stage) for stage in truth["stages"]])
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        table = features.epoch_features(lab, rate, hypnogram)
        clean = ~table["artifact"].to_numpy()
        samples = len(table) * int(round(features.EPOCH_S * rate))
        _, block = measure.measure_band_signals({name: values[:samples] for name, values in band.items()}, lab, rate, table)
        spectra, axis = measure.spectra_by_stage({name: lab[name] for name in ("F3", "F4", "C3", "C4", "O1", "O2")}, rate, table, clean)
    return {"features": measure.features_by_stage(table, clean), "band": block, "spectra": spectra, "axis": axis, "swings": _swings(lab, band, rate, truth)}


@functools.cache
def simulated(quick: bool) -> dict[str, np.ndarray]:
    """Each figure in every simulated night: ages and sexes as the real nights have them."""
    people = reference.load()["nights"]
    chosen = people[:3] if quick else people
    out: dict[str, list[float]] = {name: [] for name in METRICS}
    for k, person in enumerate(chosen):
        summary = simulated_night(3000 + k, int(round(person["age"])), "female" if person["sex"] == "F" else "male")
        for name, measure in METRICS.items():
            try:
                value = measure(summary)
            except KeyError:
                continue
            if np.isfinite(value):
                out[name].append(value)
    return {name: np.array(values) for name, values in out.items()}


def figure(name: str, quick: bool) -> float:
    """One figure of the simulated pairs: the median over the nights."""
    values = simulated(quick)[name]
    if len(values) == 0:
        raise ValueError(f"no simulated night gave {name}")
    return float(np.median(values))


def movement_swing(quick: bool) -> float:
    """How far a simulated band's channels are thrown when the sleeper moves: the median over nights and channels, in microvolts."""
    people = reference.load()["nights"]
    chosen = people[:3] if quick else people
    swings = []
    for k, person in enumerate(chosen):
        night = simulated_night(3000 + k, int(round(person["age"])), "female" if person["sex"] == "F" else "male")
        swings += list(night["swings"].values())
    if not swings:
        raise ValueError("no simulated night had a movement in sleep")
    return float(np.median(swings))
