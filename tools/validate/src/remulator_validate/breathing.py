"""Score the breathing of a recorded night by the rules a sleep laboratory applies.

What is read is what a scorer of breathing has before her: the thermal airflow sensor, the nasal
pressure cannula and the finger oximeter of the lab device, the stages of the night (for its
hours of sleep) and the marks of its arousals. Nothing else of the engine's truth is read.

The rules, in this tool's own words (American Academy of Sleep Medicine, Summary of updates in
version 2.0 of the scoring manual, VIII, Part 1, C and D):

- an apnea: the peaks of the thermal sensor's signal fall by 90 % or more from where they were
  before the event, for 10 s or more;
- a hypopnea: the peaks of the nasal pressure signal fall by 30 % or more, for 10 s or more, and
  the oxygen falls by 3 % or more from where it was before the event, or the event ends with an
  arousal.

The nasal pressure signal is read through its square root, as the manual allows, which makes it
go as the flow of air.
"""

import functools
import warnings
from dataclasses import dataclass
from typing import Any

import numpy as np

from . import engine

# The channels of the lab device that are read, by the labels they have in the file.
AIRFLOW, NASAL, OXYGEN = "Resp oro-nasal", "Resp nasal", "SaO2"
STAGING = ("C4-M1", "E1-M2", "Chin")


@dataclass(frozen=True)
class Settings:
    """How the rules are applied. The numbers the rules give, and those they leave to the scorer."""

    apnea_drop: float = 0.9
    hypopnea_drop: float = 0.3
    shortest: float = 10.0
    fall: float = 3.0
    # Where the peaks were before an event: the 75th percentile of the breaths of the two minutes
    # before. Where one event follows another it lies among the breaths between them, above the
    # shallow ones however many they are and below the deepest of those that follow each event.
    baseline_seconds: float = 120.0
    baseline_percentile: float = 75.0
    # Where the lowest oxygen of an event is looked for, in seconds after the event's end, and how
    # near the end of an event an arousal has to begin to be the event's own.
    lowest_after: tuple[float, float] = (8.0, 32.0)
    arousal_near: tuple[float, float] = (-6.0, 3.0)


SETTINGS = Settings()


@dataclass(frozen=True)
class Event:
    """One event of breathing, as scored."""

    kind: str  # "apnea" or "hypopnea"
    start: float
    end: float
    fall: float  # of the oxygen, in percent; NaN where none was found
    lowest_at: float  # seconds from the start of the night; NaN where none was found
    aroused: bool


def breaths_of(signal: np.ndarray, rate: float) -> tuple[np.ndarray, np.ndarray]:
    """The breaths of a flow signal: when each is at its fullest flow inward, and how high that is."""
    from scipy.signal import find_peaks

    usual = float(np.percentile(signal, 98)) or 1.0
    peaks, _ = find_peaks(signal, distance=max(1, int(1.5 * rate)), height=0.02 * usual, prominence=0.02 * usual)
    return peaks / rate, signal[peaks]


def _against_baseline(times: np.ndarray, heights: np.ndarray, settings: Settings) -> np.ndarray:
    """Each breath's height as a share of where the peaks were over the two minutes before it."""
    shares = np.ones(len(times))
    overall = float(np.percentile(heights, settings.baseline_percentile)) if len(heights) else 1.0
    first = 0
    for k, time in enumerate(times):
        while times[first] < time - settings.baseline_seconds:
            first += 1
        before = heights[first:k]
        baseline = float(np.percentile(before, settings.baseline_percentile)) if len(before) >= 8 else overall
        shares[k] = heights[k] / baseline if baseline > 0 else 1.0
    return shares


def _stretches(times: np.ndarray, shares: np.ndarray, least: float, period: float, shortest: float) -> list[tuple[float, float]]:
    """Stretches with no breath of at least a share of the baseline, each from the end of the last such breath to the start of the next."""
    full = times[shares >= least]
    found = []
    for last, following in zip(full[:-1], full[1:], strict=True):
        # A breath is at its fullest flow a fifth of the way through it.
        start, end = last + 0.8 * period, following - 0.2 * period
        if end - start >= shortest:
            found.append((float(start), float(end)))
    return found


def score_breathing(
    airflow: np.ndarray,
    nasal: np.ndarray,
    flow_rate: float,
    oxygen: np.ndarray,
    oxygen_rate: float,
    arousals: np.ndarray,
    settings: Settings = SETTINGS,
) -> list[Event]:
    """Every apnea and hypopnea of a night, in time order.

    `arousals` are the moments at which arousals and awakenings begin, in seconds.
    """
    events: list[Event] = []
    times, heights = breaths_of(airflow, flow_rate)
    if len(times) < 20:
        return events
    period = float(np.median(np.diff(times)))
    apneas = _stretches(times, _against_baseline(times, heights, settings), 1 - settings.apnea_drop, period, settings.shortest)

    opened = np.sign(nasal) * np.sqrt(np.abs(nasal))
    nasal_times, nasal_heights = breaths_of(opened, flow_rate)
    shallow = _stretches(
        nasal_times, _against_baseline(nasal_times, nasal_heights, settings), 1 - settings.hypopnea_drop, period, settings.shortest
    )

    seconds = oxygen[:: max(1, int(round(oxygen_rate)))]

    def oxygen_of(start: float, end: float) -> tuple[float, float]:
        """How far the oxygen fell by an event, and when it was lowest."""
        low, high = (int(end + settings.lowest_after[0]), int(end + settings.lowest_after[1]))
        after = seconds[low : high + 1]
        if len(after) == 0:
            return float("nan"), float("nan")
        lowest = float(after.min())
        # The middle of the stretch over which the sensor read its lowest.
        at = np.flatnonzero(after == lowest)
        lowest_at = low + float(at[0] + at[-1]) / 2
        before = seconds[int(start) : max(int(start) + 1, int(lowest_at) + 1)]
        return float(before.max()) - lowest, lowest_at

    def aroused(end: float) -> bool:
        near = (arousals >= end + settings.arousal_near[0]) & (arousals <= end + settings.arousal_near[1])
        return bool(near.any())

    for start, end in apneas:
        fall, lowest_at = oxygen_of(start, end)
        events.append(Event("apnea", start, end, fall, lowest_at, aroused(end)))
    for start, end in shallow:
        # A stretch in which the air stopped is an apnea, and is already counted.
        if any(a_start < end and a_end > start for a_start, a_end in apneas):
            continue
        fall, lowest_at = oxygen_of(start, end)
        ends_aroused = aroused(end)
        if ends_aroused or fall >= settings.fall:
            events.append(Event("hypopnea", start, end, fall, lowest_at, ends_aroused))
    return sorted(events, key=lambda event: event.start)


def _channel(names: list[str], label: str) -> str:
    """The name in the file of the channel with this label."""
    for name in names:
        if name.endswith(label) or label.lower() in name.lower():
            return name
    raise KeyError(label)


@functools.cache
def scored_night(seed: int, age: int, sex: str, conditions: str, cpap: float | None = None, staged: bool = False) -> dict[str, Any]:
    """Record one night with a condition of breathing, score its breathing, and compare with the truth.

    With `staged`, an automatic stager also stages it from the brain, the eyes and the chin.
    """
    import mne

    channels = (AIRFLOW, NASAL, OXYGEN) + (STAGING if staged else ())
    labels = ("Airflow", "Nasal pressure", "SpO2") + (STAGING if staged else ())
    with (
        engine.recorded_night(seed, age, sex, labels, conditions=conditions, cpap=cpap) as (path, truth),
        warnings.catch_warnings(),
    ):
        warnings.simplefilter("ignore")
        raw = mne.io.read_raw_edf(path, preload=True, verbose="error")
        names = list(raw.ch_names)
        airflow, nasal, oxygen = (_channel(names, label) for label in channels[:3])
        # MNE gives each channel at the file's highest rate; the slow ones are read back at their own.
        rate = float(raw.info["sfreq"])
        flow_rate, oxygen_rate = 32.0, 16.0
        thin = lambda name, to: raw.get_data(picks=[name])[0][:: max(1, int(round(rate / to)))]  # noqa: E731
        made = truth["events"]["arousals"]
        arousals = np.array([row[made["columns"].index("start")] for row in made["rows"]])
        events = score_breathing(thin(airflow, flow_rate), thin(nasal, flow_rate), flow_rate, thin(oxygen, oxygen_rate), oxygen_rate, arousals)

        stages = truth["stages"]
        asleep = [event for event in events if stages[min(len(stages) - 1, int(event.start // 30))] != "W"]
        hours = sum(1 for stage in stages if stage != "W") * 30 / 3600
        result: dict[str, Any] = {
            "seed": seed,
            "events": asleep,
            "hours": hours,
            "index": len(asleep) / hours if hours else float("nan"),
            "truth_index": truth["summary"]["breathingEventsPerHour"],
            "truth": truth,
        }
        if staged:
            import yasa

            eeg, eye, chin = (_channel(names, label) for label in STAGING)
            staging = yasa.SleepStaging(raw, eeg_name=eeg, eog_name=eye, emg_name=chin, metadata={"age": age, "male": sex == "male"})
            predicted = staging.predict()
            predicted = np.asarray(getattr(predicted, "hypno", predicted)).astype(str)
            spelled = {"WAKE": "W", "REM": "R"}
            result["predicted"] = np.array([spelled.get(stage, stage) for stage in predicted])
            result["true"] = np.array(stages[: len(predicted)])
        return result
