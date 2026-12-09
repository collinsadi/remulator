"""Read the signs of a condition from a recorded night, as a laboratory would.

Three things are read here, each from the recording alone with the stages of the night beside it:
leg movements and their series from the two leg channels; how much of REM sleep the chin muscle
is active in; and whether slow waves go on through an arousal out of deep sleep.

The rule for leg movements, in this tool's own words (Stefani and others 2017, BMC Neurol 17:42,
which restates version 2 of the scoring manual; the AASM's answers to frequent questions, M.3 to
M.5): a movement begins when the leg's EMG rises 8 microvolts above its resting level and ends
when it has stayed within 2 microvolts of it for half a second; it lasts from half a second to
ten; movements of the two legs that begin within five seconds of each other are one; and a series
is four or more, each from 5 to 90 seconds after the one before.

The measure of the chin in REM sleep is that of Frauscher and others (2012, Sleep 35:835): REM
sleep is cut into stretches of three seconds, and a stretch counts as active when the chin's EMG
is at twice its background or more for a tenth of a second. The EMG is followed here an eighth
of a second at a time, which is a whole number of samples at the rates a laboratory records at.
"""

import functools
import warnings
from typing import Any

import numpy as np

from . import engine

# How finely the size of an EMG is followed: an eighth of a second.
STEP = 0.125


def envelope(emg: np.ndarray, rate: float) -> np.ndarray:
    """The size of an EMG (its root mean square) over each eighth of a second."""
    width = int(round(STEP * rate))
    # Each step has to be a whole number of samples, or the times read from it would run slow or fast.
    if width < 1 or abs(width - STEP * rate) > 1e-9:
        raise ValueError(f"an EMG sampled {rate:g} times a second cannot be followed {STEP:g} s at a time")
    count = len(emg) // width
    return np.sqrt((emg[: count * width].reshape(count, width) ** 2).mean(axis=1))


def leg_movements(emg: np.ndarray, rate: float) -> list[tuple[float, float]]:
    """The movements of one leg: when each begins, and how long it lasts, in seconds."""
    size = envelope(emg, rate)
    resting = float(np.median(size))
    high = size >= resting + 8
    near = size < resting + 2
    quiet = int(round(0.5 / STEP))
    found = []
    k = 0
    while k < len(size):
        if not high[k]:
            k += 1
            continue
        start = k
        # It ends where the EMG has stayed near its resting level for half a second.
        end = start + 1
        while end < len(size) and not near[end : end + quiet].all():
            end += 1
        duration = (end - start) * STEP
        if 0.5 <= duration <= 10:
            found.append((start * STEP, duration))
        k = end + quiet
    return found


def in_series(left: list[tuple[float, float]], right: list[tuple[float, float]]) -> tuple[list[float], list[float]]:
    """The movements that belong to a series, and the times from each to the next within a series."""
    starts = sorted(start for start, _ in left + right)
    # Movements of the two legs that begin within five seconds of each other are one.
    merged: list[float] = []
    for start in starts:
        if not merged or start - merged[-1] >= 5:
            merged.append(start)
    members: list[float] = []
    gaps: list[float] = []
    first = 0
    while first < len(merged):
        last = first
        while last + 1 < len(merged) and 5 <= merged[last + 1] - merged[last] <= 90:
            last += 1
        if last - first + 1 >= 4:
            members.extend(merged[first : last + 1])
            gaps.extend(np.diff(merged[first : last + 1]).tolist())
        first = last + 1
    return members, gaps


def chin_active_share(chin: np.ndarray, rate: float, stages: list[str]) -> float:
    """The share of the three-second stretches of REM sleep in which the chin's EMG is at twice its background or more."""
    size = envelope(chin, rate)
    per_epoch = int(round(30 / STEP))
    per_stretch = int(round(3 / STEP))
    in_rem = [size[e * per_epoch : (e + 1) * per_epoch] for e, stage in enumerate(stages) if stage == "R" and (e + 1) * per_epoch <= len(size)]
    if not in_rem:
        return float("nan")
    rem = np.concatenate(in_rem)
    # The background: what the chin gives when it is slack, which in REM it is most of the time.
    background = float(np.percentile(rem, 20))
    stretches = rem[: len(rem) // per_stretch * per_stretch].reshape(-1, per_stretch)
    return float((stretches >= 2 * background).any(axis=1).mean())


def slow_share(signal: np.ndarray, rate: float, at: float, seconds: float = 20.0) -> float:
    """How large the slow waves (0.5 to 4 Hz) are over the seconds after a moment, against the same number of seconds before it."""
    from scipy.signal import butter, sosfiltfilt

    slow = sosfiltfilt(butter(4, [0.5, 4.0], btype="bandpass", fs=rate, output="sos"), signal)
    middle, span = int(at * rate), int(seconds * rate)
    before, after = slow[max(0, middle - span) : middle], slow[middle : middle + span]
    return float(np.sqrt((after**2).mean()) / np.sqrt((before**2).mean()))


def band_power(signal: np.ndarray, rate: float, stages: list[str], band: tuple[float, float], during: tuple[str, ...]) -> float:
    """The mean power of a signal in a band of frequencies, over the 30-second epochs scored as one of some stages."""
    from scipy.signal import welch

    epoch = int(30 * rate)
    count = min(len(stages), len(signal) // epoch)
    frequencies, density = welch(signal[: count * epoch].reshape(count, epoch), fs=rate, nperseg=int(4 * rate), axis=1)
    inside = (frequencies >= band[0]) & (frequencies <= band[1])
    kept = [e for e in range(count) if stages[e] in during]
    return float(density[kept][:, inside].sum(axis=1).mean() * (frequencies[1] - frequencies[0]))


@functools.cache
def recorded(seed: int, age: int, sex: str, conditions: str, channels: tuple[str, ...], after: float | None = None) -> dict[str, Any]:
    """Record one night of a sleeper with a condition and read back the channels asked for, in microvolts.

    With `after`, the night is the one after a night of that many hours in bed.
    """
    import mne

    with engine.recorded_night(seed, age, sex, channels, conditions=conditions, after=after) as (path, truth), warnings.catch_warnings():
        warnings.simplefilter("ignore")
        raw = mne.io.read_raw_edf(path, preload=True, verbose="error")
        names = list(raw.ch_names)

        def named(label: str) -> str:
            for name in names:
                if name.endswith(label) or label.lower() in name.lower():
                    return name
            raise KeyError(label)

        return {
            "rate": float(raw.info["sfreq"]),
            "signals": {label: raw.get_data(picks=[named(label)])[0] * 1e6 for label in channels},
            "truth": truth,
        }
