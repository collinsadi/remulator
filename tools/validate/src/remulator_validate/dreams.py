"""What a sleeper lives through in sleep, and the trace it leaves: measured from the engine's own exports.

The class of report by stage is read from nights in which the sleeper is asked every few minutes what is
being lived, as a laboratory of dreams asks, without being woken. The trace is measured on recordings:
the power under 4 Hz at the back of the head against the front, in the 20 seconds before moments at
which an experience, or none, has held for half a minute, read from the night's truth.
"""

import functools
from typing import Any

import numpy as np

from . import devices, engine

# The stages as the scoring rules number them.
STAGES = ("W", "N1", "N2", "N3", "R")
# What is lived, as the engine numbers it.
NONE, UNRECALLED, RECALLED = 0, 1, 2
AGES = (25, 45, 70)
# Minutes between two asks.
EVERY = 5


@functools.cache
def asked(quick: bool, recall: float | None = None) -> list[tuple[int, int, float]]:
    """Every ask of moments a scorer calls sleep: (scored stage, what is reported, hour).

    A moment the scorer calls sleep at which the sleeper is in truth awake is reported as a waking
    moment, which nearly always holds something: it counts as an experience recalled.
    """
    nights = engine.dream_cohort(AGES, 20 if quick else 70, EVERY, recall)
    out = []
    for night in nights:
        for stage, lived, awake, hour in night["asks"]:
            if stage == 0:
                continue
            out.append((int(stage), RECALLED if awake else int(lived), float(hour)))
    return out


def share(quick: bool, stage: str, lived: int) -> float:
    """Of the moments a scorer calls a stage, the share that report what is said."""
    number = STAGES.index(stage)
    found = [reported for scored, reported, _ in asked(quick) if scored == number]
    return sum(1 for reported in found if reported == lived) / len(found) if found else float("nan")


def later(quick: bool, stages: tuple[str, ...]) -> float:
    """The share recalled in the second half of the night over that in the first, at moments scored as these stages."""
    numbers = {STAGES.index(stage) for stage in stages}
    halves = ([], [])
    for scored, reported, hour in asked(quick):
        if scored in numbers:
            halves[hour >= 4].append(reported == RECALLED)
    early, late = (float(np.mean(half)) if half else float("nan") for half in halves)
    return late / early


def readiness(quick: bool) -> float:
    """The share recalled in N2 by sleepers who nearly always recall a dream, over that by sleepers who hardly ever do."""
    def recalled(recall: float) -> float:
        found = [reported for scored, reported, _ in asked(quick, recall) if scored == 2]
        return sum(1 for reported in found if reported == RECALLED) / len(found)

    return recalled(0.9) / recalled(0.1)


# Minutes between two calls to wake, as in a study of serial awakenings.
WAKE_EVERY = 20


@functools.cache
def woken(quick: bool) -> list[tuple[int, int, int, int]]:
    """Every call that woke a sleeper from an epoch scored as sleep: (scored stage, what was told, length, lived through).

    A sleeper the scorer had asleep who was in truth awake tells a waking moment, which holds something:
    it counts as a dream that could be told, with no shape.
    """
    out = []
    for night in engine.woken_cohort(AGES, 15 if quick else 40, WAKE_EVERY):
        for stage, told, length, story in night["reports"]:
            if stage == 0:
                continue
            out.append((int(stage), RECALLED if told == 3 else int(told), int(length), int(story)))
    return out


def woken_share(quick: bool, stage: str, told: int) -> float:
    """Of the calls that woke a sleeper from a stage, the share that told what is said."""
    number = STAGES.index(stage)
    found = [one for scored, one, _, _ in woken(quick) if scored == number]
    return sum(1 for one in found if one == told) / len(found) if found else float("nan")


def woken_shape(quick: bool, what: str) -> float:
    """Of dreams told from REM over those told from N2: the share told as lived through, or the share told as long."""
    def share(stage: int) -> float:
        found = [(length, story) for scored, told, length, story in woken(quick) if scored == stage and told == RECALLED and length >= 0]
        if not found:
            return float("nan")
        return sum(1 for length, story in found if (story == 1 if what == "story" else length == 2)) / len(found)

    return share(STAGES.index("R")) / share(STAGES.index("N2"))


def _area(lower_with: list[float], without: list[float]) -> float:
    """The chance that a moment with an experience gives a lower value than one without: the area under the curve of the rule."""
    a = np.asarray(lower_with)
    b = np.asarray(without)
    if len(a) == 0 or len(b) == 0:
        return float("nan")
    below = (a[:, None] < b[None, :]).sum() + 0.5 * (a[:, None] == b[None, :]).sum()
    return float(below / (len(a) * len(b)))


def _slow(signal: np.ndarray, rate: float, end: float) -> float:
    """The power from 1 to 4 Hz over the 20 seconds before a moment."""
    window = signal[int((end - 20) * rate) : int(end * rate)]
    window = window - window.mean()
    spectrum = np.abs(np.fft.rfft(window * np.hanning(len(window)))) ** 2
    frequencies = np.fft.rfftfreq(len(window), 1 / rate)
    return float(spectrum[(frequencies >= 1) & (frequencies <= 4)].sum())


# The rule, on each device: power under 4 Hz at its hindmost channel over that at its foremost.
RULES = {"psg": ("O2-M1", "F4-M1"), "forehead-4": ("TP10", "AF8")}


@functools.cache
def hot_zone(quick: bool) -> dict[tuple[str, str], float]:
    """For each device and each of NREM and REM: how well the rule tells a moment with an experience from one without."""
    found: dict[tuple[str, str], tuple[list[float], list[float]]] = {}
    sleepers = ("sam", "maya", "kai") if quick else ("sam", "maya", "kai", "noa", "leo", "ada")
    for k, sleeper in enumerate(sleepers):
        seed = 800 + k
        for device, (back, front) in RULES.items():
            with engine.recorded_device(seed, device, sleeper=sleeper, channels=(back, front)) as (path, truth, _):
                channels, rate = devices.read(path)
                moments = _moments(truth)
            for t, kind, lived in moments:
                value = np.log(_slow(channels[back], rate, t) / _slow(channels[front], rate, t))
                with_, without = found.setdefault((device, kind), ([], []))
                (with_ if lived else without).append(value)
    return {key: _area(with_, without) for key, (with_, without) in found.items()}


def _moments(truth: dict[str, Any]) -> list[tuple[float, str, bool]]:
    """Moments every four minutes at which what is lived has held for half a minute: (second, NREM or REM, an experience or not)."""
    table = truth["events"]["experiences"]
    column = {name: i for i, name in enumerate(table["columns"])}
    stretches = [(row[column["start"]], row[column["start"]] + row[column["duration"]], row[column["lived"]]) for row in table["rows"]]
    stages = truth["stages"]
    out = []
    for t in range(600, int(truth["seconds"]) - 30, 240):
        stage = stages[t // 30]
        if stage not in ("N1", "N2", "N3", "R"):
            continue
        for start, end, lived in stretches:
            if start + 30 <= t < end:
                out.append((float(t), "REM" if stage == "R" else "NREM", lived != NONE))
                break
    return out


# What a detector of the lucid signal looks for, on a band with electrodes at F7 and F8.
SIGNAL_MICROVOLTS = 100  # how far the left-right difference must move in 0.3 s: a movement of the eyes made on purpose
SIGNAL_GAPS = (0.25, 0.9)  # seconds between one movement of the signal and the next
SIGNAL_NEAR = 3.0  # seconds: a detection this near a signal of the truth finds it


def detect_signals(left: np.ndarray, right: np.ndarray, rate: float) -> list[float]:
    """When a simple detector finds the left-right signal: three or more large movements of the eyes, each the other way from the one before."""
    from scipy.signal import butter, filtfilt, find_peaks

    b, a = butter(2, 3 / (rate / 2))
    across = filtfilt(b, a, left - right)
    lag = int(0.15 * rate)
    moved = across[2 * lag :] - across[: -2 * lag]
    peaks, _ = find_peaks(np.abs(moved), height=SIGNAL_MICROVOLTS, distance=int(0.2 * rate))
    movements = [((peak + lag) / rate, float(np.sign(moved[peak]))) for peak in peaks]
    found = []
    i = 0
    while i < len(movements):
        j = i
        while (
            j + 1 < len(movements)
            and SIGNAL_GAPS[0] <= movements[j + 1][0] - movements[j][0] <= SIGNAL_GAPS[1]
            and movements[j + 1][1] == -movements[j][1]
        ):
            j += 1
        if j - i + 1 >= 3:
            found.append(movements[i][0])
            i = j + 1
        else:
            i += 1
    return found


@functools.cache
def lucid_signals(quick: bool) -> dict[str, float]:
    """Nights of sleepers whose dreams readily turn lucid, asked to signal it, through the frontal band.

    Returns the share of the truth's signals the detector finds, its detections that are no signal by
    the hour of REM sleep, and the share of lucid dreams that began in the second half of the night.
    """
    sleepers = ("sam", "maya", "kai", "noa", "leo", "ada")
    seeds = range(820, 828 if quick else 840)
    given, found, false, rem_hours, onsets, late = 0, 0, 0, 0.0, 0, 0
    for k, seed in enumerate(seeds):
        with engine.recorded_device(seed, "frontal-2", sleeper=sleepers[k % len(sleepers)], lucid=1, signal=True) as (path, truth, _):
            channels, rate = devices.read(path)
        detected = detect_signals(channels["F7-Fpz"], channels["F8-Fpz"], rate)
        table = truth["events"]["lucidity"]
        column = {name: i for i, name in enumerate(table["columns"])}
        signals = [row[column["signal"]] for row in table["rows"] if row[column["signal"]] >= 0]
        for row in table["rows"]:
            onsets += 1
            late += row[column["start"]] >= 4 * 3600
        given += len(signals)
        found += sum(1 for at in signals if any(abs(t - at) <= SIGNAL_NEAR for t in detected))
        false += sum(1 for t in detected if not any(abs(t - at) <= SIGNAL_NEAR for at in signals))
        rem_hours += sum(1 for stage in truth["stages"] if stage == "R") * 30 / 3600
    return {
        "found": found / given if given else float("nan"),
        "false": false / rem_hours if rem_hours else float("nan"),
        "late": late / onsets if onsets else float("nan"),
    }


# What came of a question, as the engine numbers it.
ANSWERS = ("correct", "incorrect", "unclear", "none")


@functools.cache
def answered(quick: bool) -> list[int]:
    """What came of each question put while a dream was lucid, one every 30 seconds of it."""
    nights = engine.asked_cohort(AGES, 60 if quick else 200, 30)
    return [int(outcome) for night in nights for outcome in night["answers"]]


def answer_share(quick: bool, outcome: str) -> float:
    """Of the questions put while a dream was lucid: the share with this outcome."""
    found = answered(quick)
    return sum(1 for one in found if one == ANSWERS.index(outcome)) / len(found) if found else float("nan")


def looped(quick: bool, loop: str, what: str) -> float:
    """Slow waves or spindles by the hour of NREM sleep with clicks aimed at the slow oscillations, over the same nights with none."""
    nights = 20 if quick else 60

    def rate(aim: str) -> float:
        found = engine.loop_cohort(AGES, nights, aim)
        return sum(night[what] for night in found) / sum(night["nremHours"] for night in found)

    return rate(loop) / rate("")
