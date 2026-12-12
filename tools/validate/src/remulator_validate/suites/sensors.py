"""Rows of the sensors suite: do a band's other sensors read the body as the night made it?

A night of a sleeper with sleep apnea is recorded with the forehead band and its other sensors,
and read back with edfio, each signal at its own rate. The night's truth says when each heartbeat
came, when the sleeper turned over, and how far the blood's oxygen fell with each apnea and
hypopnea. The rows ask whether the light and the motion show the same, read as a program for the
real band would read them: the pulse from the dips in the light, the oxygen as a pulse oximeter
reads it, and a turn from the gyroscope and from where gravity points.
"""

from __future__ import annotations

import functools
import math
from typing import Any

import numpy as np
from scipy.signal import butter, find_peaks, sosfiltfilt

from .. import engine
from .registry import REGISTRY, NotRun, RunContext

suite = REGISTRY.suite("sensors")

# A man of 52 with moderate obstructive sleep apnea: falls in oxygen to read, and a night of turning over.
SEED, AGE, SEX, CONDITIONS = 7, 52, "male", "obstructive-apnea:0.67"
# How long each pulse rate is read over, in seconds.
WINDOW = 30
# A turn: faster than this, in degrees a second, and gravity this far from where it was, in degrees.
TURNING, TURNED = 20.0, 20.0
# A fall in oxygen that counts, in points: the fall that makes a hypopnea in the scoring rules.
FALL = 3.0
# How long after an apnea or hypopnea ends its fall may come, in seconds: a circulation, and more.
FALL_WITHIN = 40.0


def _table(truth: dict[str, Any], name: str) -> dict[str, np.ndarray]:
    """One of the truth's tables of events, as a column for each of its fields."""
    table = truth["events"][name]
    rows = np.array(table["rows"], dtype=float).reshape(-1, len(table["columns"]))
    return {column: rows[:, i] for i, column in enumerate(table["columns"])}


def _smooth(values: np.ndarray, samples: int) -> np.ndarray:
    """A moving average over so many samples, centred."""
    return np.convolve(values, np.ones(samples) / samples, mode="same")


def _pulse_rate(light: np.ndarray, rate: float) -> float:
    """Beats a minute from the dips in the light, one with each swell of blood, over a stretch."""
    pulse = _smooth(light - _smooth(light, int(rate)), 5)
    size = np.percentile(pulse, 95) - np.percentile(pulse, 5)
    dips, _ = find_peaks(-pulse, distance=int(0.33 * rate), prominence=0.3 * size)
    times = dips / rate
    return 60 * (len(times) - 1) / (times[-1] - times[0]) if len(times) > 2 else math.nan


def _oxygen(red: np.ndarray, infrared: np.ndarray, dark: np.ndarray, rate: float) -> np.ndarray:
    """The oxygen, second by second, as a pulse oximeter reads it from the light.

    The dark channel is taken from each light. The pulse alone (0.7 to 4 Hz) is set against the light
    it rides on, and over four seconds the red pulse's slope against the infrared's is the ratio of
    ratios R; the usual line gives the oxygen, 110 − 25·R.
    """
    band = butter(2, [0.7, 4.0], btype="band", fs=rate, output="sos")
    level = int(4 * rate)
    x = sosfiltfilt(band, infrared - dark) / _smooth(infrared - dark, level)
    y = sosfiltfilt(band, red - dark) / _smooth(red - dark, level)
    seconds = np.arange(2.0, len(x) / rate - 2.0, 1.0)
    reading = np.empty(len(seconds))
    for i, at in enumerate(seconds):
        stretch = slice(int((at - 2) * rate), int((at + 2) * rate))
        reading[i] = 110 - 25 * float(np.dot(x[stretch], y[stretch]) / np.dot(x[stretch], x[stretch]))
    return reading


@functools.cache
def _night() -> dict[str, float]:
    import edfio

    with engine.recorded_night(SEED, AGE, SEX, device="forehead-4", conditions=CONDITIONS, sensors=True) as (path, truth):
        file = edfio.read_bdf(path)
        signals = {signal.label: signal for signal in file.signals}

        def read(label: str) -> np.ndarray:
            return np.asarray(signals[label].data, dtype=np.float64)

        motion = np.array([read(label) for label in ("ACC X", "ACC Y", "ACC Z", "GYRO X", "GYRO Y", "GYRO Z")])
        motion_rate = float(signals["ACC X"].sampling_frequency)
        infrared, red, dark = read("Optic LI 850"), read("Optic LI 660"), read("Optic LI amb")
        light_rate = float(signals["Optic LI 850"].sampling_frequency)
        seconds = len(infrared) / light_rate

    moves = _table(truth, "positionChanges")
    beats = _table(truth, "heartbeats")["start"]
    breathing = _table(truth, "breathing")
    turning = (moves["start"], moves["start"] + moves["duration"])

    # The pulse rate, over each stretch of 30 seconds in which the sleeper did not turn over.
    errors = []
    for start in np.arange(0, seconds - WINDOW, WINDOW):
        end = start + WINDOW
        if np.any((turning[0] < end + 5) & (turning[1] > start - 5)):
            continue
        inside = beats[(beats >= start) & (beats < end)]
        if len(inside) < 3:
            continue
        heart = 60 * (len(inside) - 1) / (inside[-1] - inside[0])
        errors.append(abs(_pulse_rate(infrared[int(start * light_rate) : int(end * light_rate)], light_rate) - heart))

    # Each change of position: a burst of turning, and gravity somewhere new once it is over.
    spin = np.linalg.norm(motion[3:], axis=0)

    def gravity(start: float, end: float) -> np.ndarray:
        stretch = motion[:3, int(start * motion_rate) : int(end * motion_rate)].mean(axis=1)
        return stretch / np.linalg.norm(stretch)

    seen = 0
    for begins, ends in zip(*turning, strict=True):
        fastest = spin[int((begins - 1) * motion_rate) : int((ends + 1) * motion_rate)].max()
        angle = math.degrees(math.acos(float(np.clip(gravity(begins - 15, begins - 5) @ gravity(ends + 5, ends + 15), -1, 1))))
        seen += fastest > TURNING and angle > TURNED

    # The falls in oxygen the light shows, as an oximeter's index counts them: each dip of 3 points or
    # more below the oxygen either side of it. Against them, the truth's apneas and hypopneas with a
    # fall of 3 points or more.
    oxygen = _smooth(_oxygen(red, infrared, dark, light_rate), 3)
    dips = find_peaks(-oxygen, prominence=FALL, distance=10)[0] + 2.0
    falls = breathing["fall"] >= FALL
    shown = [bool(np.any((dips >= start) & (dips <= start + lasts + FALL_WITHIN))) for start, lasts in zip(breathing["start"][falls], breathing["duration"][falls], strict=True)]

    return {
        "pulse_error": float(np.nanmedian(errors)) if errors else math.nan,
        "pulse_stretches": float(len(errors)),
        "moves_seen": seen / len(turning[0]) if len(turning[0]) else math.nan,
        "moves": float(len(turning[0])),
        "falls_ratio": len(dips) / int(falls.sum()) if falls.any() else math.nan,
        "falls_shown": float(np.mean(shown)) if shown else math.nan,
        "falls": float(falls.sum()),
    }


def _measured(key: str, counted: str, least: int) -> float:
    """A row's number, unless the night had too little of what it reads."""
    night = _night()
    if night[counted] < least:
        raise NotRun(f"only {night[counted]:.0f} {counted} in the night")
    return night[key]


@suite.row("sensors.pulse.rate_error", "Pulse rate read from the dips in the forehead's light, against the heart's: median difference")
def _pulse(context: RunContext) -> float:
    return _measured("pulse_error", "pulse_stretches", 100)


@suite.row("sensors.motion.changes_seen", "Changes of position the motion shows: a burst of turning, and gravity somewhere new after it")
def _moves(context: RunContext) -> float:
    return _measured("moves_seen", "moves", 5)


@suite.row("sensors.oxygen.falls_ratio", "Falls in oxygen of 3 points or more read from the forehead's light, against the truth's")
def _falls(context: RunContext) -> float:
    return _measured("falls_ratio", "falls", 20)


@suite.row("sensors.oxygen.falls_shown", "The truth's falls in oxygen of 3 points or more that the light shows")
def _shown(context: RunContext) -> float:
    return _measured("falls_shown", "falls", 20)
