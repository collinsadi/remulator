"""A rat's day measured as a laboratory measures one: from the EEG under a frontal and a parietal
screw, the EMG of its neck, and the stage of each epoch of four seconds.

The same code measures a recorded day and a simulated one, so that the two are held against each
other on the same terms: the same epochs, the same classes of epoch, the same filters, and the same
screen for epochs that are broken. It takes signals in microvolts and knows nothing of a file or a
dataset.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
from scipy.signal import butter, find_peaks, get_window, sosfiltfilt

EPOCH = 4
"""Seconds in an epoch."""
LONG_WAKE = 300
"""A run of wake this long or longer, in seconds, is a long wake: the rat is up and about."""
CLASSES = ("active", "quiet", "nrem", "rem")
"""Wake in a long run, wake in a shorter one, NREM sleep and REM sleep."""
BANDS = {"slow": (1.0, 4.0), "theta": (6.0, 9.0), "sigma": (10.0, 16.0), "fast": (15.0, 25.0)}
"""Bands of the EEG, in hertz. The slow band starts at 1 Hz, above the high-pass of most amplifiers."""
EMG_BAND = (10.0, 100.0)
"""What the EMG is filtered to before its spread is measured."""
TOP = 30.0
"""The highest frequency a summary's spectra keep."""
WILD = 5.0
"""An epoch whose EEG power is this many robust deviations from its class's is left out."""
BEAT = (0.12, 0.3)
"""Seconds between heartbeats a rat's heart can keep: 200 to 500 a minute."""
TWITCH = (4.0, 6.0)
"""A twitch: the EMG's spread over 50 ms rises over this many times its median through the epoch (the
lower line), or over the higher line for a large one."""


def classes_of(stages: Sequence[str]) -> dict[str, np.ndarray]:
    """Which epochs are of each class, from their stages: W, NREM or REM."""
    stage = np.asarray(stages)
    long_run = np.zeros(len(stage), dtype=bool)
    start = 0
    for e in range(1, len(stage) + 1):
        if e == len(stage) or stage[e] != stage[start]:
            if stage[start] == "W" and (e - start) * EPOCH >= LONG_WAKE:
                long_run[start:e] = True
            start = e
    wake = stage == "W"
    return {"active": wake & long_run, "quiet": wake & ~long_run, "nrem": stage == "NREM", "rem": stage == "REM"}


def _spectra(x: np.ndarray, rate: int) -> np.ndarray:
    """The Fourier transform of each epoch (rows), each less its mean and under a Hann window, scaled so
    that twice its squared size, past the first bin, is the power density in µV²/Hz."""
    window = get_window("hann", x.shape[1])
    scale = 1.0 / np.sqrt(rate * np.sum(window**2))
    return np.fft.rfft((x - x.mean(axis=1, keepdims=True)) * window, axis=1) * scale


def _density(f: np.ndarray, g: np.ndarray | None = None) -> np.ndarray:
    """One-sided power density from transforms: of one signal, or the cross-density of two."""
    out = f * np.conj(g if g is not None else f)
    out[:, 1:] *= 2
    return out if g is not None else out.real


def broken(
    frontal: np.ndarray, parietal: np.ndarray, neck: np.ndarray, rail: float | None, classes: dict[str, np.ndarray], power: dict[str, np.ndarray]
) -> np.ndarray:
    """Epochs to leave out: where a signal sits at the edge of its range (cut off), where one is flat (the
    rat unplugged), or where the EEG's power is far from that of the other epochs of its class.

    Each signal comes as one row an epoch; `power` holds each EEG channel's power at 1 to 25 Hz, an epoch each.
    """
    out = np.zeros(frontal.shape[0], dtype=bool)
    for x in (frontal, parietal, neck):
        if rail is not None:
            out |= (np.abs(x) >= 0.99 * rail).mean(axis=1) > 0.01
        out |= x.std(axis=1) < 0.05
    for p in power.values():
        level = np.log10(np.maximum(p, 1e-12))
        for mask in classes.values():
            if mask.sum() < 10:
                continue
            middle = np.median(level[mask])
            spread = 1.4826 * np.median(np.abs(level[mask] - middle))
            if spread > 0:
                out |= mask & (np.abs(level - middle) > WILD * spread)
    return out


def _epochs(
    frontal: np.ndarray, parietal: np.ndarray, neck: np.ndarray, rate: int, stages: Sequence[str], rail: float | None
) -> dict[str, Any]:
    """A day cut into epochs: each EEG channel's rows and their transforms, the neck's rows, the class of
    each epoch, and which are broken."""
    size = EPOCH * rate
    count = min(len(stages), len(frontal) // size, len(parietal) // size, len(neck) // size)
    classes = classes_of(list(stages)[:count])
    f_rows = np.asarray(frontal[: count * size], dtype=np.float64).reshape(count, size)
    p_rows = np.asarray(parietal[: count * size], dtype=np.float64).reshape(count, size)
    raw_neck = np.asarray(neck[: count * size], dtype=np.float64)
    frequencies = np.fft.rfftfreq(size, 1 / rate)
    f_spec = _spectra(f_rows, rate)
    p_spec = _spectra(p_rows, rate)
    f_density = _density(f_spec)
    p_density = _density(p_spec)
    wide = (frequencies >= 1) & (frequencies < 25)
    step = frequencies[1]
    power = {"frontal": f_density[:, wide].sum(axis=1) * step, "parietal": p_density[:, wide].sum(axis=1) * step}
    skip = broken(f_rows, p_rows, raw_neck.reshape(count, size), rail, classes, power)
    return {
        "count": count,
        "classes": classes,
        "raw_neck": raw_neck,
        "frequencies": frequencies,
        "f_spec": f_spec,
        "p_spec": p_spec,
        "f_density": f_density,
        "p_density": p_density,
        "skip": skip,
    }


def left_out(
    frontal: np.ndarray, parietal: np.ndarray, neck: np.ndarray, rate: int, stages: Sequence[str], rail: float | None = None
) -> np.ndarray:
    """Which epochs of a day are broken, one a row, as `measure_day` finds them and leaves them out."""
    return _epochs(frontal, parietal, neck, rate, stages, rail)["skip"]


def measure_day(
    frontal: np.ndarray,
    parietal: np.ndarray,
    neck: np.ndarray,
    rate: int,
    stages: Sequence[str],
    rail: float | None = None,
) -> dict[str, Any]:
    """A day's measurements: its EEG's spectra and band powers, how alike its two screws are, and the
    spread of its neck's EMG, for each class of epoch. Signals in microvolts; `rail` is the edge of
    the range the recording keeps, where it is known."""
    size = EPOCH * rate
    cut = _epochs(frontal, parietal, neck, rate, stages, rail)
    count, classes, skip = cut["count"], cut["classes"], cut["skip"]
    f_spec, p_spec, f_density, p_density = cut["f_spec"], cut["p_spec"], cut["f_density"], cut["p_density"]
    frequencies = cut["frequencies"]
    step = frequencies[1]
    sos = butter(4, EMG_BAND, btype="band", fs=rate, output="sos")
    n_rows = sosfiltfilt(sos, cut["raw_neck"]).reshape(count, size)

    kept = frequencies <= TOP + 1e-9
    fast = (frequencies >= BANDS["fast"][0]) & (frequencies < BANDS["fast"][1])
    out: dict[str, Any] = {
        "epochs": {},
        "broken": int(skip.sum()),
        "frequencies": frequencies[kept].tolist(),
        "spectra": {},
        "bands": {},
        "alike": {},
        "emg": {},
    }
    emg_rms = np.sqrt(np.mean(n_rows**2, axis=1))
    for name, mask in classes.items():
        use = mask & ~skip
        out["epochs"][name] = int(use.sum())
        if use.sum() == 0:
            continue
        mean = {"frontal": f_density[use].mean(axis=0), "parietal": p_density[use].mean(axis=0)}
        out["spectra"][name] = {channel: values[kept].tolist() for channel, values in mean.items()}
        out["bands"][name] = {
            channel: {band: float(values[(frequencies >= a) & (frequencies < b)].sum() * step) for band, (a, b) in BANDS.items()}
            for channel, values in mean.items()
        }
        # How alike the two screws are where neither theta nor spindles reach: the real part of their
        # coherency at 15 to 25 Hz, from the epochs' cross-density.
        cross = _density(f_spec[use][:, fast], p_spec[use][:, fast]).mean(axis=0)
        out["alike"][name] = float(np.mean(cross.real / np.sqrt(mean["frontal"][fast] * mean["parietal"][fast])))
        out["emg"][name] = float(np.median(emg_rms[use]))
    out["heart"] = heartbeat(n_rows[classes["rem"] & ~skip], rate)
    out["twitches"] = twitches(n_rows[classes["rem"] & ~skip], rate)
    # How much a rat up and about moves more in one second than in the next: the spread of the
    # logarithm of the EMG's spread over each second of the long wakes.
    active = classes["active"] & ~skip
    if active.any():
        seconds = n_rows[active].reshape(-1, rate)
        out["emg_moving"] = float(np.std(np.log(np.sqrt(np.mean(seconds**2, axis=1)))))
    return out


def heartbeat(rows: np.ndarray, rate: int) -> dict[str, float]:
    """The heartbeat in the EMG of a slack neck, one row an epoch of REM: in each, the peaks that stand
    out three times the EMG's spread, and the time between those a heartbeat apart. Where ten such
    intervals are found, the epoch holds a heartbeat. Gives the share of epochs that hold one, the
    median rate in beats a minute, and the median height of an R wave over its epoch's middle, in µV."""
    found, rates, heights = 0, [], []
    for x in rows:
        middle = np.median(x)
        spread = 1.4826 * np.median(np.abs(x - middle))
        peaks, properties = find_peaks(x, height=middle + 3 * spread, distance=int(BEAT[0] * rate))
        between = np.diff(peaks) / rate
        between = between[(between >= BEAT[0]) & (between <= BEAT[1])]
        if len(between) >= 10:
            found += 1
            rates.append(60 / float(np.median(between)))
            heights.append(float(np.median(properties["peak_heights"])) - middle)
    return {
        "share": found / len(rows) if len(rows) else float("nan"),
        "rate": float(np.median(rates)) if rates else float("nan"),
        "height": float(np.median(heights)) if heights else float("nan"),
    }


HELD = {
    "emg.active": ("The spread of the neck's EMG through a long wake, median over epochs", "µV"),
    "emg.quiet": ("The spread of the neck's EMG in a brief wake, median over epochs", "µV"),
    "emg.nrem": ("The spread of the neck's EMG in NREM sleep, median over epochs", "µV"),
    "emg.rem": ("The spread of the neck's EMG in REM sleep, median over epochs", "µV"),
    "emg.moving": ("How much the neck's EMG in a long wake swells and falls from second to second", "spread of its logarithm"),
    "heart.share": ("Epochs of REM sleep in which the heartbeat stands out of the neck's EMG", "share"),
    "heart.height": ("How high the heartbeat stands in the neck's EMG in REM sleep, median", "µV"),
    "twitch.rate": ("Twitches of the neck in REM sleep: bursts of its EMG over four times the epoch's level", "a minute"),
    "twitch.large": ("Large twitches of the neck in REM sleep: bursts of its EMG over six times the epoch's level", "a minute"),
    "twitch.size": ("How high a twitch's EMG rises, over 50 ms at its peak, median", "µV"),
    "background.wake": ("The EEG's power density at 15 to 25 Hz in a brief wake, the two screws' mean", "µV²/Hz"),
    "background.sleep": ("The EEG's power density at 15 to 25 Hz in REM sleep, the two screws' mean", "µV²/Hz"),
    "slow.wake": ("The EEG's power at 1 to 4 Hz in a brief wake, the two screws' mean", "µV²"),
    "slow.nrem": ("The EEG's power at 1 to 4 Hz in NREM sleep, at the screw where it is greater", "µV²"),
    "theta.rem": ("The EEG's power at 6 to 9 Hz in REM sleep, at the screw where it is greater", "µV²"),
    "theta.active": ("The EEG's power at 6 to 9 Hz through a long wake, at the screw where it is greater", "µV²"),
    "sigma.nrem": ("The EEG's power at 10 to 16 Hz in NREM sleep, at the screw where it is greater", "µV²"),
    "alike.rem": ("How alike the two screws' EEG is at 15 to 25 Hz in REM sleep", "coherency, real part"),
    "alike.quiet": ("How alike the two screws' EEG is at 15 to 25 Hz in a brief wake", "coherency, real part"),
    "broken": ("Epochs left out as broken: cut off at the edge of the range, flat, or far from the power of their class", "share"),
}
"""The measures a simulated rat is held to, each against the recorded days: what it is, and its unit.

Where the simulated rat's form makes a quantity the same at both screws (the background, how alike they
are), the two screws' mean is taken. Where it puts a rhythm under one screw and less of it under the
other (theta, the slow waves, the spindles), the screw where the rhythm is greater is read: which screw
that is in a recording depends on where its screws and their reference are, which the files do not say.
"""


def held(out: dict[str, Any]) -> dict[str, float]:
    """The held measures of one day's measurements, as `measure_day` gives them."""
    bands = out["bands"]

    def mean(name: str, band: str) -> float:
        return (bands[name]["frontal"][band] + bands[name]["parietal"][band]) / 2

    def greater(name: str, band: str) -> float:
        return max(bands[name]["frontal"][band], bands[name]["parietal"][band])

    fast = BANDS["fast"][1] - BANDS["fast"][0]
    return {
        "emg.active": out["emg"]["active"],
        "emg.quiet": out["emg"]["quiet"],
        "emg.nrem": out["emg"]["nrem"],
        "emg.rem": out["emg"]["rem"],
        "emg.moving": out["emg_moving"],
        "heart.share": out["heart"]["share"],
        "heart.height": out["heart"]["height"],
        "twitch.rate": out["twitches"]["rate"],
        "twitch.large": out["twitches"]["large"],
        "twitch.size": out["twitches"]["size"],
        "background.wake": mean("quiet", "fast") / fast,
        "background.sleep": mean("rem", "fast") / fast,
        "slow.wake": mean("quiet", "slow"),
        "slow.nrem": greater("nrem", "slow"),
        "theta.rem": greater("rem", "theta"),
        "theta.active": greater("active", "theta"),
        "sigma.nrem": greater("nrem", "sigma"),
        "alike.rem": out["alike"]["rem"],
        "alike.quiet": out["alike"]["quiet"],
        "broken": out["broken"] / (out["broken"] + sum(out["epochs"].values())),
    }


def twitches(rows: np.ndarray, rate: int) -> dict[str, float]:
    """Twitches in the EMG of a slack neck, one row an epoch of REM: runs in which the EMG's spread over
    50 ms rises over a line, a number of times its median through the epoch, runs less than 0.1 s apart
    taken as one. Gives how many come in a minute at the lower line and at the higher, and the median
    height of the spread at their peaks at the lower line, in µV."""
    window = int(0.05 * rate)
    join = int(0.1 * rate)
    counts = dict.fromkeys(TWITCH, 0)
    sizes: list[float] = []
    for x in rows:
        envelope = np.sqrt(np.convolve(x**2, np.ones(window) / window, mode="same"))
        middle = np.median(envelope)
        for line in TWITCH:
            above = np.concatenate([[0], (envelope > line * middle).astype(int), [0]])
            edges = np.flatnonzero(np.diff(above))
            runs: list[tuple[int, int]] = []
            for a, b in zip(edges[::2], edges[1::2], strict=True):
                if runs and a - runs[-1][1] < join:
                    runs[-1] = (runs[-1][0], b)
                else:
                    runs.append((a, b))
            counts[line] += len(runs)
            if line == TWITCH[0]:
                sizes.extend(float(envelope[a:b].max()) for a, b in runs)
    minutes = len(rows) * EPOCH / 60
    low, high = TWITCH
    return {
        "rate": counts[low] / minutes if minutes else float("nan"),
        "large": counts[high] / minutes if minutes else float("nan"),
        "size": float(np.median(sizes)) if sizes else float("nan"),
    }
