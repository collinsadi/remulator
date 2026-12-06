"""Measure a simulated night the way a real one would be measured.

A night is written to a file as the sleep laboratory records it, read back with
MNE, staged by an automatic stager and searched by event detectors. Everything
here sees only the recording; the truth is used to judge what was found.
"""

import functools
import hashlib
import warnings
from typing import Any

import numpy as np

from . import engine

STAGES = ("W", "N1", "N2", "N3", "R")
# The channels the measurements use, by the labels of the lab device.
CHANNELS = ("F4-M1", "C4-M1", "O2-M1", "E1-M2", "E2-M2", "Chin")
BANDS = {"delta": (0.5, 4), "theta": (4, 8), "alpha": (8, 12), "sigma": (12, 15), "beta": (15, 30), "gamma": (30, 45)}
# A night of each: seeds in turn, three ages, both sexes.
AGES = (25, 45, 70)


def night_plan(nights: int) -> list[tuple[int, int, str]]:
    """The nights to measure: (seed, age, sex)."""
    return [(1000 + k, AGES[k % 3], "female" if k % 2 == 0 else "male") for k in range(nights)]


def _channel(names: list[str], label: str) -> str:
    """The name in the file of the channel with this label."""
    for name in names:
        if name.endswith(label) or label.lower() in name.lower():
            return name
    raise KeyError(label)


# The spectrum of an epoch, as the reference measures it: windows of 4 s that overlap by half,
# averaged inside the epoch, read every quarter of a hertz up to this frequency.
SPECTRUM_TOP_HZ = 45.0


def _epoch_spectra(signal: np.ndarray, rate: float) -> tuple[np.ndarray, np.ndarray]:
    """Frequencies, and the spectrum of each 30-second epoch in the signal's units squared per hertz."""
    from scipy.signal import welch

    epoch = int(30 * rate)
    count = len(signal) // epoch
    epochs = signal[: count * epoch].reshape(count, epoch)
    frequencies, density = welch(epochs, fs=rate, nperseg=int(4 * rate), axis=1)
    keep = frequencies <= SPECTRUM_TOP_HZ
    return frequencies[keep], density[:, keep]


def _band_powers(frequencies: np.ndarray, density: np.ndarray) -> dict[str, np.ndarray]:
    """Power in each band for each epoch."""
    step = frequencies[1] - frequencies[0]
    return {name: density[:, (frequencies >= low) & (frequencies < high)].sum(axis=1) * step for name, (low, high) in BANDS.items()}


@functools.cache
def measure_night(seed: int, age: int, sex: str, detectors: bool) -> dict[str, Any]:
    """Record one night, stage it, and measure it. Returns plain numbers."""
    import mne
    import yasa

    with engine.recorded_night(seed, age, sex, CHANNELS) as (path, truth), warnings.catch_warnings():
        warnings.simplefilter("ignore")
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        raw = mne.io.read_raw_edf(path, preload=True, verbose="error")
        rate = float(raw.info["sfreq"])
        names = list(raw.ch_names)
        eeg, front, back = (_channel(names, label) for label in ("C4-M1", "F4-M1", "O2-M1"))
        left, right, chin = (_channel(names, label) for label in ("E1-M2", "E2-M2", "Chin"))

        staging = yasa.SleepStaging(raw, eeg_name=eeg, eog_name=left, emg_name=chin, metadata={"age": age, "male": sex == "male"})
        predicted = staging.predict()
        predicted = np.asarray(getattr(predicted, "hypno", predicted)).astype(str)
        spelled = {"WAKE": "W", "REM": "R"}
        predicted = np.array([spelled.get(stage, stage) for stage in predicted])
        true = np.array(truth["stages"][: len(predicted)])

        microvolts = {name: raw.get_data(picks=[name])[0] * 1e6 for name in (eeg, front, back, left, right, chin)}
        result: dict[str, Any] = {
            "seed": seed,
            "age": age,
            "sex": sex,
            "digest": digest,
            "true": true,
            "predicted": predicted,
            "truth": truth,
        }
        result["powers"] = {}
        result["spectra"] = {}
        for label, name in (("C4-M1", eeg), ("F4-M1", front), ("O2-M1", back)):
            frequencies, density = _epoch_spectra(microvolts[name], rate)
            result["frequencies"] = frequencies
            result["powers"][label] = _band_powers(frequencies, density)
            # The night's median spectrum in each stage it has enough of.
            result["spectra"][label] = {stage: np.median(density[true == stage], axis=0) for stage in STAGES if (true == stage).sum() >= 10}
        epoch = int(30 * rate)
        tone = microvolts[chin][: len(true) * epoch].reshape(len(true), epoch)
        result["chin"] = np.sqrt((tone**2).mean(axis=1))

        if detectors:
            numbers = np.array([STAGES.index(stage) for stage in true])
            samples = np.repeat(numbers, epoch)
            padded = np.pad(samples, (0, max(0, raw.n_times - len(samples))), constant_values=0)[: raw.n_times]
            minutes = {stage: 0.5 * float((true == stage).sum()) for stage in STAGES}

            spindles = yasa.spindles_detect(microvolts[eeg], rate, hypno=padded, include=(2,), verbose="error")
            found = spindles.summary() if spindles is not None else None
            result["spindles"] = (
                {"start": np.array([]), "frequency": np.array([]), "amplitude": np.array([]), "duration": np.array([])}
                if found is None
                else {
                    "start": found["Start"].to_numpy(),
                    "frequency": found["Frequency"].to_numpy(),
                    "amplitude": found["Amplitude"].to_numpy(),
                    "duration": found["Duration"].to_numpy(),
                }
            )
            waves = yasa.sw_detect(microvolts[front], rate, hypno=padded, include=(3,), verbose="error")
            found = waves.summary() if waves is not None else None
            result["slow_waves"] = (
                {"start": np.array([]), "ptp": np.array([])} if found is None else {"start": found["Start"].to_numpy(), "ptp": found["PTP"].to_numpy()}
            )
            # Where in a slow wave the spindle band is at its fullest, in N2 at the centre of the head:
            # the phase of the slow wave (0 at its positive peak) when the 12 to 16 Hz activity peaks.
            coupled = yasa.sw_detect(
                microvolts[eeg], rate, hypno=padded, include=(2,), coupling=True, coupling_params={"freq_sp": (12, 16), "time": 1, "p": 0.05}, verbose="error"
            )
            phases = np.array([]) if coupled is None else coupled.summary()["PhaseAtSigmaPeak"].to_numpy(dtype=float)
            result["sigma_phase"] = phases[np.isfinite(phases)]
            eyes = yasa.rem_detect(microvolts[left], microvolts[right], rate, hypno=padded, include=4, verbose="error")
            result["eye_movements"] = 0 if eyes is None else len(eyes.summary())
            result["minutes"] = minutes
        return result


def recording_digest(seed: int, age: int, sex: str) -> str:
    """Record a night again, from nothing and on one thread, and return the digest of its file."""
    with engine.recorded_night(seed, age, sex, CHANNELS, threads=1) as (path, _):
        return hashlib.sha256(path.read_bytes()).hexdigest()


def signal_nights(quick: bool) -> list[dict[str, Any]]:
    """Every measured night of a run. Fewer in a quick run."""
    plan = night_plan(3 if quick else 50)
    with_detectors = 3 if quick else 12
    return [measure_night(seed, age, sex, k < with_detectors) for k, (seed, age, sex) in enumerate(plan)]
