"""Rows of the rat suite: is a simulated rat's day a laboratory rat's?

Twenty rats' days are made from lights-on, on 12 hours of light and 12 of dark, and read as a
laboratory reads its own: stages by epoch of four seconds, wake, NREM and REM. Three of them are
also recorded through the tethered implant, written as EDF+ and read back from the files. The rows
ask what papers on laboratory rats report: how much of each phase goes to each state, how long the
bouts of NREM and REM are, how long the NREM-REM cycle usually is, about which hour of the day
each state gathers, how strong the slow waves of NREM are at lights-on and at the end of the
light, the frequency of theta, the spindles, and the heart's rate. The days are also scored by a
laboratory's rules, from what a scorer sees, and the rules are applied a second time in other code.
These rows hold published figures, each paper's own epochs used where they matter. The rows
rat.recorded.* hold the recorded days against three days of real laboratory rats, measured by the
same code (reference/rats): each between the least and the greatest of the three.
"""

from __future__ import annotations

import csv
import functools
import math
from typing import Any

import numpy as np

from .. import engine, rat_measure
from .registry import REGISTRY, NotRun, RunContext

suite = REGISTRY.suite("rat")

SEEDS = tuple(range(1, 21))
# The days that are also recorded through the implant.
RECORDED = (1, 2, 3)
EPOCH = 4
HOUR = 3600 // EPOCH
LIGHT = 12 * HOUR


def _runs(stages: list[str]) -> list[tuple[int, int, str]]:
    """The bouts of a day: each run of epochs of one stage, as its first epoch, its length in epochs and its stage."""
    runs: list[tuple[int, int, str]] = []
    start = 0
    for e in range(1, len(stages) + 1):
        if e == len(stages) or stages[e] != stages[start]:
            runs.append((start, e - start, stages[start]))
            start = e
    return runs


def _coarser(stages: list[str], by: int) -> list[str]:
    """Stages in epochs `by` times as long: each the stage most of its epochs had, or its middle one's where none did."""
    out = []
    for e in range(0, len(stages) - by + 1, by):
        part = stages[e : e + by]
        most = max(set(part), key=part.count)
        out.append(most if part.count(most) * 2 > by else part[by // 2])
    return out


def _centre(hours: list[float]) -> tuple[float, float]:
    """The circular mean of times of day, in hours, and the length of its vector: how near to it they gather."""
    angles = np.array(hours) * 2 * math.pi / 24
    x, y = np.cos(angles).mean(), np.sin(angles).mean()
    return (math.atan2(y, x) / (2 * math.pi)) % 1 * 24, math.hypot(x, y)


@functools.cache
def _days() -> dict[str, float]:
    days = engine.rat_days(SEEDS)
    shares: dict[str, list[float]] = {}
    bouts: dict[str, list[float]] = {}
    gaps: list[float] = []
    times: dict[str, list[float]] = {"W": [], "NREM": [], "REM": []}
    for day in days:
        stages: list[str] = day["stage"]
        for phase, epochs in (("light", range(0, LIGHT)), ("dark", range(LIGHT, 2 * LIGHT))):
            for stage in ("W", "NREM", "REM"):
                shares.setdefault(f"{phase}_{stage}", []).append(100 * sum(stages[e] == stage for e in epochs) / len(epochs))
        # Bouts as a laboratory scoring in epochs of 12 s finds them: a bout counts in the phase it
        # begins in, and the first and the last of a day, cut by its ends, are left out.
        coarse = _coarser(stages, 3)
        coarse_light = LIGHT // 3
        for start, length, stage in _runs(coarse)[1:-1]:
            phase = "light" if start < coarse_light else "dark"
            bouts.setdefault(f"{stage}_{phase}", []).append(length * 3 * EPOCH)
        # The cycle: from the start of one REM bout to the next, in the first eight hours of the light.
        rem_starts = [start for start, _, stage in _runs(stages) if stage == "REM" and start < 8 * HOUR]
        gaps.extend((b - a) * EPOCH / 60 for a, b in zip(rem_starts, rem_starts[1:], strict=False))
        for e, stage in enumerate(stages):
            times[stage].append((e + 0.5) * EPOCH / 3600)
    within = [gap for gap in gaps if gap < 60]
    counts, edges = np.histogram(within, bins=np.arange(0, 61, 1.0))
    result: dict[str, float] = {key: float(np.mean(values)) for key, values in shares.items()}
    result.update({f"bout_{key}": float(np.mean(values)) for key, values in bouts.items()})
    result.update({f"bouts_{key}": float(len(values)) for key, values in bouts.items()})
    result["cycle_mode"] = float(edges[int(np.argmax(counts))] + 0.5)
    result["cycles"] = float(len(within))
    for stage, hours in times.items():
        result[f"centre_{stage}"], result[f"gathered_{stage}"] = _centre(hours)
    return result


@functools.cache
def _recorded() -> dict[str, float]:
    """Days as the tethered implant records them, read from their files as a laboratory reads its own."""
    import edfio
    import mne
    import yasa
    from scipy.signal import find_peaks, welch

    spectra: dict[str, dict[str, list[np.ndarray]]] = {kind: {"frontal": [], "parietal": []} for kind in ("active", "quiet", "nrem", "rem")}
    lights_on: list[float] = []
    end_of_light: list[float] = []
    spindles = 0
    spindle_hz: list[float] = []
    nrem_minutes = 0.0
    heart: list[float] = []
    held: list[dict[str, float]] = []
    frequencies = np.zeros(0)
    for seed in RECORDED:
        with engine.rat_recording(seed) as (path, stages_path):
            with stages_path.open(newline="") as file:
                rows = list(csv.DictReader(file))
            raw = mne.io.read_raw_edf(path, preload=False, verbose="error")
            rate = int(raw.info["sfreq"])
            epoch = EPOCH * rate
            count = min(len(rows), raw.n_times // epoch)
            stage = np.array([row["stage"] for row in rows[:count]])
            long_wake = np.array([row["long_wake"] == "1" for row in rows[:count]])
            # Epochs that are broken (cut off, flat, or far from their class's power) are left out of
            # every row, as a laboratory leaves out what it marks as artefact.
            labels = ("EEG Frontal", "EEG Parietal", "EMG Neck")
            rail = min(signal.physical_max for signal in edfio.read_edf(path, lazy_load_data=True).signals if signal.label in labels)
            frontal, parietal, neck = (raw.get_data(picks=[label])[0] * 1e6 for label in labels)
            skip = np.zeros(count, dtype=bool)
            marked = rat_measure.left_out(frontal, parietal, neck, rate, stage.tolist(), rail=rail)
            skip[: len(marked)] = marked[:count]
            kinds = {
                "active": (stage == "W") & long_wake & ~skip,
                "quiet": (stage == "W") & ~long_wake & ~skip,
                "nrem": (stage == "NREM") & ~skip,
                "rem": (stage == "REM") & ~skip,
            }
            for channel, label in (("frontal", "EEG Frontal"), ("parietal", "EEG Parietal")):
                signal = raw.get_data(picks=[label])[0, : count * epoch] * 1e6
                frequencies, density = welch(signal.reshape(count, epoch), fs=rate, nperseg=epoch, axis=-1)
                for kind, mask in kinds.items():
                    spectra[kind][channel].append(density[mask].mean(axis=0))
                if channel != "frontal":
                    continue
                # Slow-wave activity: power at 0.5 to 4 Hz in each epoch of NREM, against the day's mean.
                slow = (frequencies >= 0.5) & (frequencies < 4)
                swa = density[:, slow].sum(axis=1) * (frequencies[1] - frequencies[0])
                nrem = kinds["nrem"]
                whole = swa[nrem].mean()
                first = np.arange(count) < HOUR
                last = (np.arange(count) >= LIGHT - 3 * HOUR) & (np.arange(count) < LIGHT)
                lights_on.extend((100 * swa[nrem & first] / whole).tolist())
                end_of_light.extend((100 * swa[nrem & last] / whole).tolist())
                # Spindles, as a detector finds them in NREM, in the band and lengths of a rat's.
                hypno = np.repeat(np.where(nrem, 2, np.where(kinds["rem"], 4, 0)), epoch)
                found = yasa.spindles_detect(signal, rate, hypno=hypno, include=(2,), freq_sp=(10, 16), duration=(0.4, 2.0), verbose="error")
                if found is not None:
                    summary = found.summary()
                    spindles += len(summary)
                    spindle_hz.extend(summary["Frequency"].to_numpy().tolist())
                nrem_minutes += float(nrem.sum()) * EPOCH / 60
            # The heart's rate in REM, from the heartbeat that shows in the slack neck: in each epoch,
            # the peaks that stand well out of the neck's spread, and the median time between those
            # that are a heartbeat apart (from 200 to 500 a minute).
            for e in np.flatnonzero(kinds["rem"]):
                x = neck[e * epoch : (e + 1) * epoch]
                spread = 1.4826 * np.median(np.abs(x - np.median(x)))
                peaks, _ = find_peaks(x, height=3 * spread, distance=int(0.12 * rate))
                between = np.diff(peaks) / rate
                between = between[(between >= 0.12) & (between <= 0.3)]
                if len(between) >= 10:
                    heart.append(60 / float(np.median(between)))
            # The day measured as the recorded days of real rats are, by the same code.
            measured = rat_measure.measure_day(frontal, parietal, neck, rate, [row["stage"] for row in rows], rail=rail)
            held.append(rat_measure.held(measured))
    mean = {kind: {channel: np.mean(values, axis=0) for channel, values in by.items()} for kind, by in spectra.items()}

    def peak(spectrum: np.ndarray, low: float, high: float) -> float:
        band = (frequencies >= low) & (frequencies < high)
        return float(frequencies[band][np.argmax(spectrum[band])])

    return {
        "swa_lights_on": float(np.mean(lights_on)),
        "swa_end_of_light": float(np.mean(end_of_light)),
        "theta_rem": peak(mean["rem"]["parietal"], 4, 10),
        "theta_wake": peak(mean["active"]["parietal"], 4, 10),
        "spindles_per_minute": spindles / nrem_minutes,
        "spindle_hz": float(np.mean(spindle_hz)) if spindle_hz else math.nan,
        "spindles": float(spindles),
        "heart_rem": float(np.median(heart)) if heart else math.nan,
        "heart_epochs": float(len(heart)),
        **{f"held.{key}": float(np.median([day[key] for day in held])) for key in rat_measure.HELD},
    }


def _value(key: str, counted: str | None = None, least: int = 0) -> Any:
    days = _days()
    if counted is not None and days.get(counted, 0) < least:
        raise NotRun(f"only {days.get(counted, 0):.0f} {counted} in the days")
    return days[key]


@suite.row("rat.share.light_wake", "Share of the light a rat spends awake")
def _light_wake(context: RunContext) -> float:
    return _value("light_W")


@suite.row("rat.share.light_nrem", "Share of the light a rat spends in NREM sleep")
def _light_nrem(context: RunContext) -> float:
    return _value("light_NREM")


@suite.row("rat.share.light_rem", "Share of the light a rat spends in REM sleep")
def _light_rem(context: RunContext) -> float:
    return _value("light_REM")


@suite.row("rat.share.dark_wake", "Share of the dark a rat spends awake")
def _dark_wake(context: RunContext) -> float:
    return _value("dark_W")


@suite.row("rat.share.dark_nrem", "Share of the dark a rat spends in NREM sleep")
def _dark_nrem(context: RunContext) -> float:
    return _value("dark_NREM")


@suite.row("rat.share.dark_rem", "Share of the dark a rat spends in REM sleep")
def _dark_rem(context: RunContext) -> float:
    return _value("dark_REM")


@suite.row("rat.bout.nrem_light", "Mean length of a bout of NREM sleep begun in the light, scored in epochs of 12 s")
def _nrem_light(context: RunContext) -> float:
    return _value("bout_NREM_light", "bouts_NREM_light", 500)


@suite.row("rat.bout.nrem_dark", "Mean length of a bout of NREM sleep begun in the dark, scored in epochs of 12 s")
def _nrem_dark(context: RunContext) -> float:
    return _value("bout_NREM_dark", "bouts_NREM_dark", 300)


@suite.row("rat.bout.rem_light", "Mean length of a bout of REM sleep begun in the light, scored in epochs of 12 s")
def _rem_light(context: RunContext) -> float:
    return _value("bout_REM_light", "bouts_REM_light", 200)


@suite.row("rat.bout.rem_dark", "Mean length of a bout of REM sleep begun in the dark, scored in epochs of 12 s")
def _rem_dark(context: RunContext) -> float:
    return _value("bout_REM_dark", "bouts_REM_dark", 50)


@suite.row("rat.cycle.mode", "The commonest time from the start of one REM bout to the next, in the first eight hours of the light")
def _cycle(context: RunContext) -> float:
    return _value("cycle_mode", "cycles", 200)


@suite.row("rat.clock.wake", "The hour after lights-on about which a rat's wake gathers over the day: its circular mean")
def _wake_centre(context: RunContext) -> float:
    return _value("centre_W")


@suite.row("rat.clock.nrem", "The hour after lights-on about which its NREM sleep gathers")
def _nrem_centre(context: RunContext) -> float:
    return _value("centre_NREM")


@suite.row("rat.clock.rem", "The hour after lights-on about which its REM sleep gathers")
def _rem_centre(context: RunContext) -> float:
    return _value("centre_REM")


@suite.row("rat.swa.lights_on", "Slow-wave activity of NREM in the first hour of the light, against the day's, from the frontal EEG")
def _swa_on(context: RunContext) -> float:
    return _recorded()["swa_lights_on"]


@suite.row("rat.swa.end_of_light", "Slow-wave activity of NREM in the last three hours of the light, against the day's")
def _swa_end(context: RunContext) -> float:
    return _recorded()["swa_end_of_light"]


@suite.row("rat.theta.rem_peak", "The frequency at which theta peaks under the parietal screw in REM sleep")
def _theta_rem(context: RunContext) -> float:
    return _recorded()["theta_rem"]


@suite.row("rat.theta.wake_peak", "The frequency at which theta peaks under the parietal screw in active wake")
def _theta_wake(context: RunContext) -> float:
    return _recorded()["theta_wake"]


@suite.row("rat.spindle.per_minute", "Spindles a minute of NREM sleep, as a detector finds them at the frontal screw")
def _spindles(context: RunContext) -> float:
    recorded = _recorded()
    if recorded["spindles"] < 300:
        raise NotRun(f"only {recorded['spindles']:.0f} spindles found")
    return recorded["spindles_per_minute"]


@suite.row("rat.spindle.frequency", "The mean frequency of the spindles the detector finds")
def _spindle_hz(context: RunContext) -> float:
    recorded = _recorded()
    if recorded["spindles"] < 300:
        raise NotRun(f"only {recorded['spindles']:.0f} spindles found")
    return recorded["spindle_hz"]


@suite.row("rat.heart.rem", "The heart's rate in REM sleep, from the heartbeat in the neck's EMG")
def _heart_rem(context: RunContext) -> float:
    recorded = _recorded()
    if recorded["heart_epochs"] < 100:
        raise NotRun(f"the heartbeat was clear in only {recorded['heart_epochs']:.0f} epochs of REM")
    return recorded["heart_rem"]


def _held(key: str) -> Any:
    def value(context: RunContext) -> float:
        return _recorded()[f"held.{key}"]

    return value


# The recorded days against real ones: the median of the three, measured as the real days are.
for _key, (_what, _unit) in rat_measure.HELD.items():
    suite.row(f"rat.recorded.{_key.replace('.', '_')}", _what)(_held(_key))


def _kappa(one: list[str], other: list[str]) -> float:
    """Cohen's kappa: how far two stagings agree beyond what their shares would give by chance."""
    names = sorted(set(one) | set(other))
    a, b = np.array(one), np.array(other)
    seen = float(np.mean(a == b))
    chance = sum(float(np.mean(a == name)) * float(np.mean(b == name)) for name in names)
    return (seen - chance) / (1 - chance)


@functools.cache
def _scored() -> dict[str, float]:
    """The days as the rules score them: by the engine, and again by the rules as the rat's page states them."""
    from .. import rat_rules

    same = epochs = 0
    truth: list[str] = []
    scored: list[str] = []
    for seed in SEEDS:
        evidence, true_stages = engine.rat_evidence(seed)
        stages, rules = rat_rules.score(evidence)
        ours = zip(stages, rules, strict=True)
        theirs = zip(evidence["stages"], evidence["rules"], strict=True)
        same += sum(1 for one, other in zip(ours, theirs, strict=True) if one == other)
        epochs += len(stages)
        truth.extend(true_stages)
        scored.extend(evidence["stages"])
    return {"second_reading": same / epochs, "kappa": _kappa(truth, scored)}


@suite.row("rat.rules.second_reading", "Epochs to which a second reading of the rat's scoring rules gives the engine's stage and rule")
def _second_reading(context: RunContext) -> float:
    return _scored()["second_reading"]


@suite.row("rat.rules.truth", "Agreement of the rules' stages with the true ones, epoch by epoch, beyond chance")
def _against_truth(context: RunContext) -> float:
    return _scored()["kappa"]
