"""Rows of the night suite: is a simulated night built, and does it read, like a real one?

Three kinds of row. The structure of the night is measured on hundreds of nights
without their signals, against published figures for healthy sleepers. The
signals are measured on fewer nights, as the sleep laboratory records them: an
automatic stager and event detectors see only the recording. And the engine's
own promises are checked: the same night twice, and fast enough.
"""

import functools
import statistics
from collections.abc import Callable
from typing import Any

import numpy as np
import pandas as pd

from .. import engine, measure, reference
from .registry import REGISTRY, NotRun, RunContext

suite = REGISTRY.suite("night")

AGES = (25, 45, 70)


def _cohort(context: RunContext) -> dict[int, list[dict[str, Any]]]:
    return engine.cohort(AGES, 40 if context.quick else 200)


def _mean(context: RunContext, age: int, read: Callable[[dict[str, Any]], float]) -> float:
    values = [read(night) for night in _cohort(context)[age]]
    return statistics.fmean(value for value in values if value == value)


def _per_decade(context: RunContext, read: Callable[[dict[str, Any]], float]) -> float:
    """The change for each ten years of age, from 25 to 70."""
    return (_mean(context, 70, read) - _mean(context, 25, read)) / 4.5


def _summary(name: str, index: int | None = None) -> Callable[[dict[str, Any]], float]:
    def read(night: dict[str, Any]) -> float:
        value = night["summary"][name]
        value = value if index is None else value[index]
        return float("nan") if value is None else float(value)

    return read


# ---------------------------------------------------------------- the structure of the night

for _id, _metric, _age, _read in (
    ("total_sleep_time_25", "Total sleep time at 25, of 8 h in bed (mean, min)", 25, _summary("totalSleepMinutes")),
    ("sleep_efficiency_25", "Sleep efficiency at 25 (mean, %)", 25, _summary("efficiencyPercent")),
    ("sleep_onset_latency_25", "Time to fall asleep at 25 (mean, min)", 25, _summary("sleepOnsetLatencyMinutes")),
    ("waso_25", "Wake after sleep onset at 25 (mean, min)", 25, _summary("wakeAfterSleepOnsetMinutes")),
    ("n1_share_25", "N1 at 25 (mean, % of sleep)", 25, _summary("stagePercent", 0)),
    ("n2_share_25", "N2 at 25 (mean, % of sleep)", 25, _summary("stagePercent", 1)),
    ("n3_share_25", "N3 at 25 (mean, % of sleep)", 25, _summary("stagePercent", 2)),
    ("rem_share_25", "REM at 25 (mean, % of sleep)", 25, _summary("stagePercent", 3)),
    ("n3_share_70", "N3 at 70 (mean, % of sleep)", 70, _summary("stagePercent", 2)),
    ("rem_periods_25", "REM periods in a night at 25 (mean)", 25, _summary("remPeriods")),
    ("arousal_index_25", "Arousals an hour of sleep at 25 (mean)", 25, _summary("arousalIndex")),
    ("arousal_index_45", "Arousals an hour of sleep at 45 (mean)", 45, _summary("arousalIndex")),
    ("arousal_index_70", "Arousals an hour of sleep at 70 (mean)", 70, _summary("arousalIndex")),
):
    suite.row(f"night.structure.{_id}", _metric)(lambda context, age=_age, read=_read: _mean(context, age, read))


@suite.row("night.structure.rem_latency_25", "Time from sleep onset to the first REM at 25 (median, min)")
def _rem_latency(context: RunContext) -> float:
    values = [night["summary"]["remLatencyMinutes"] for night in _cohort(context)[25]]
    return statistics.median(value for value in values if value is not None)


for _id, _metric, _read in (
    ("total_sleep_time_per_decade", "Change in total sleep time for each decade of age (min)", _summary("totalSleepMinutes")),
    ("sleep_efficiency_per_decade", "Change in sleep efficiency for each decade of age (%)", _summary("efficiencyPercent")),
    ("waso_per_decade", "Change in wake after sleep onset for each decade of age (min)", _summary("wakeAfterSleepOnsetMinutes")),
    ("arousal_index_per_decade", "Change in arousals an hour for each decade of age", _summary("arousalIndex")),
):
    suite.row(f"night.structure.{_id}", _metric)(lambda context, read=_read: _per_decade(context, read))


@suite.row("night.structure.first_rem_skipped", "Nights at 25 whose first REM period is skipped (share)")
def _first_rem_skipped(context: RunContext) -> float:
    nights = _cohort(context)[25]
    return sum(1 for night in nights if night["firstRemSkipped"]) / len(nights)


# ---------------------------------------------------------------- the rules, applied again


@suite.row("night.rules.n3_follows_slow_waves", "Epochs whose N3 label agrees with slow waves filling a fifth of them (share)")
def _n3_rule(context: RunContext) -> float:
    """Apply the rule for N3 again, in Python, to the events of the truth.

    An epoch of sleep is N3 when waves of 75 microvolts or more, peak to peak at a
    frontal site, take up a fifth of it. A wave is judged as it reads on the trace,
    which is larger than it was drawn by an amount the truth states. Only epochs of
    NREM sleep are judged: wake and REM are decided by other rules first.
    """
    agree = 0
    judged = 0
    for seed, age, sex in ((11, 25, "female"), (12, 45, "male"), (13, 70, "female"))[: 1 if context.quick else 3]:
        truth = engine.truth_of(seed, age, sex)
        table = truth["events"]["slowWaves"]
        start, duration, amplitude = (np.array([row[table["columns"].index(name)] for row in table["rows"]]) for name in ("start", "duration", "amplitude"))
        covered = np.zeros(len(truth["stages"]))
        rule = truth["scoring"]
        counted = amplitude + rule["slowWaveReadsLarger"] >= rule["slowWaveMicrovolts"]
        for begin, length in zip(start[counted], duration[counted], strict=True):
            first = int(begin // 30)
            end = begin + length
            for epoch in range(first, min(len(covered), int(end // 30) + 1)):
                covered[epoch] += max(0.0, min(end, (epoch + 1) * 30) - max(begin, epoch * 30))
        for epoch, stage in enumerate(truth["stages"]):
            if stage not in ("N1", "N2", "N3"):
                continue
            judged += 1
            agree += (covered[epoch] >= 30 * rule["slowWaveShare"]) == (stage == "N3")
    return agree / judged


# ---------------------------------------------------------------- what a stager and detectors make of the signals


def _pooled(context: RunContext) -> tuple[np.ndarray, np.ndarray]:
    nights = measure.signal_nights(context.quick)
    return np.concatenate([night["true"] for night in nights]), np.concatenate([night["predicted"] for night in nights])


@suite.row("night.stager.kappa", "Agreement of an automatic stager with the truth (Cohen's kappa, all nights pooled)")
def _kappa(context: RunContext) -> float:
    from sklearn.metrics import cohen_kappa_score

    true, predicted = _pooled(context)
    return float(cohen_kappa_score(true, predicted, labels=list(measure.STAGES)))


@suite.row("night.stager.accuracy", "Epochs an automatic stager gives the true stage (share, all nights pooled)")
def _accuracy(context: RunContext) -> float:
    true, predicted = _pooled(context)
    return float((true == predicted).mean())


@suite.row("night.stager.kappa_worst_night", "The same agreement on the night it is lowest (Cohen's kappa)")
def _kappa_worst(context: RunContext) -> float:
    from sklearn.metrics import cohen_kappa_score

    return min(float(cohen_kappa_score(night["true"], night["predicted"], labels=list(measure.STAGES))) for night in measure.signal_nights(context.quick))


def _recall(stage: str) -> Callable[[RunContext], float]:
    def measure_recall(context: RunContext) -> float:
        true, predicted = _pooled(context)
        return float((predicted[true == stage] == stage).mean())

    return measure_recall


suite.row("night.stager.rem_found", "Epochs of REM that the stager calls REM (share)")(_recall("R"))
suite.row("night.stager.n3_found", "Epochs of N3 that the stager calls N3 (share)")(_recall("N3"))
suite.row("night.stager.wake_found", "Epochs of wake that the stager calls wake (share)")(_recall("W"))


def _detected(context: RunContext) -> list[dict[str, Any]]:
    nights = [night for night in measure.signal_nights(context.quick) if "spindles" in night]
    if not nights:
        raise NotRun("no night was searched for events")
    return nights


@suite.row("night.events.spindle_density_n2", "Spindles a detector finds at C4-M1 for each minute of N2")
def _spindle_density(context: RunContext) -> float:
    nights = _detected(context)
    return sum(len(night["spindles"]["start"]) for night in nights) / sum(night["minutes"]["N2"] for night in nights)


@suite.row("night.events.spindle_frequency", "Frequency of the spindles a detector finds at C4-M1 (mean, Hz)")
def _spindle_frequency(context: RunContext) -> float:
    return float(np.concatenate([night["spindles"]["frequency"] for night in _detected(context)]).mean())


@suite.row("night.events.spindle_amplitude", "Peak-to-peak size of the spindles a detector finds at C4-M1 (mean, microvolts)")
def _spindle_amplitude(context: RunContext) -> float:
    return float(np.concatenate([night["spindles"]["amplitude"] for night in _detected(context)]).mean())


@suite.row("night.events.spindles_found", "Spindles of the truth that stand clear of slow waves, of half a second and 10 microvolts or more, that the detector finds (share)")
def _spindles_found(context: RunContext) -> float:
    """How many of the spindles a detector could be expected to find, it finds.

    A spindle that rides a large slow wave is left out: the detector asks for the spindle band to
    hold a fifth of the power, and on a K-complex it cannot.
    """
    found = 0
    wanted = 0
    for night in _detected(context):
        table = night["truth"]["events"]["spindles"]
        columns = table["columns"]
        rows = np.array(table["rows"])
        stages = night["true"]
        detected = night["spindles"]["start"]
        waves = night["truth"]["events"]["slowWaves"]
        wave_rows = np.array(waves["rows"])
        large = wave_rows[wave_rows[:, waves["columns"].index("amplitude")] >= 60]
        wave_start = large[:, waves["columns"].index("start")]
        wave_end = wave_start + large[:, waves["columns"].index("duration")]
        for row in rows:
            start, duration, amplitude, fast = (row[columns.index(name)] for name in ("start", "duration", "amplitude", "fast"))
            epoch = int(start // 30)
            if epoch >= len(stages) or stages[epoch] != "N2" or duration < 0.5 or amplitude < 10 or not fast:
                continue
            if np.any((wave_start < start + duration) & (wave_end > start - 0.2)):
                continue
            wanted += 1
            found += bool(np.any((detected > start - 0.5) & (detected < start + duration)))
    return found / wanted


@suite.row("night.events.slow_wave_density_n3", "Slow waves a detector finds at F4-M1 for each minute of N3")
def _slow_wave_density(context: RunContext) -> float:
    nights = [night for night in _detected(context) if night["minutes"]["N3"] > 5]
    return sum(len(night["slow_waves"]["start"]) for night in nights) / sum(night["minutes"]["N3"] for night in nights)


@suite.row("night.events.slow_wave_amplitude", "Peak-to-peak size of the slow waves a detector finds at F4-M1 in N3 (mean, microvolts)")
def _slow_wave_amplitude(context: RunContext) -> float:
    return float(np.concatenate([night["slow_waves"]["ptp"] for night in _detected(context)]).mean())


def _sigma_phase(context: RunContext) -> list[complex]:
    """For each night, the mean direction of the slow wave's phase at the moment the spindle band is fullest.

    The real nights are measured night by night, so the simulated ones are too: a night's mean
    vector, then the middle of the nights.
    """
    means = [complex(np.exp(1j * night["sigma_phase"]).mean()) for night in _detected(context) if len(night["sigma_phase"]) >= 30]
    if not means:
        raise NotRun("too few slow waves were found in N2")
    return means


@suite.row("night.coupling.spindle_phase_n2", "Phase of a slow wave at C4-M1 in N2 when the spindle band is fullest (degrees, 0 at its positive peak; the nights' mean)")
def _spindle_phase(context: RunContext) -> float:
    directions = [mean / abs(mean) for mean in _sigma_phase(context)]
    return float(np.degrees(np.angle(sum(directions))))


@suite.row("night.coupling.spindle_locking_n2", "How tightly the spindle band keeps to that phase (length of a night's mean vector, 0 to 1; the nights' median)")
def _spindle_locking(context: RunContext) -> float:
    return float(np.median([abs(mean) for mean in _sigma_phase(context)]))


@suite.row("night.eyes.movements_in_rem", "Rapid eye movements a detector finds for each minute of REM")
def _eye_movements(context: RunContext) -> float:
    nights = _detected(context)
    return sum(night["eye_movements"] for night in nights) / sum(night["minutes"]["R"] for night in nights)


def _by_stage(context: RunContext, read: Callable[[dict[str, Any]], np.ndarray], stage: str) -> float:
    values = [read(night)[night["true"] == stage] for night in measure.signal_nights(context.quick)]
    return float(np.concatenate(values).mean())


@suite.row("night.muscle.rem_over_n2", "Chin muscle tone in REM over that in N2 (ratio of RMS)")
def _atonia(context: RunContext) -> float:
    return _by_stage(context, lambda night: night["chin"], "R") / _by_stage(context, lambda night: night["chin"], "N2")


def _power_ratio(channel: str, band: str, stage: str, over_band: str, over_stage: str) -> Callable[[RunContext], float]:
    def ratio(context: RunContext) -> float:
        top = _by_stage(context, lambda night: night["powers"][channel][band], stage)
        return top / _by_stage(context, lambda night: night["powers"][channel][over_band], over_stage)

    return ratio


suite.row("night.spectra.delta_n3_over_n2", "Slow activity (0.5 to 4 Hz) at F4-M1 in N3 over that in N2 (ratio of power)")(
    _power_ratio("F4-M1", "delta", "N3", "delta", "N2")
)
suite.row("night.spectra.sigma_n2_over_rem", "Spindle-band activity (12 to 15 Hz) at C4-M1 in N2 over that in REM (ratio of power)")(
    _power_ratio("C4-M1", "sigma", "N2", "sigma", "R")
)
suite.row("night.spectra.alpha_wake_back_over_front", "The alpha rhythm (8 to 12 Hz) in wake at O2-M1 over F4-M1 (ratio of power)")(
    lambda context: _by_stage(context, lambda night: night["powers"]["O2-M1"]["alpha"], "W")
    / _by_stage(context, lambda night: night["powers"]["F4-M1"]["alpha"], "W")
)


def _spectrum_distance(stage: str, label: str, channel: str) -> Callable[[RunContext], float]:
    """How far the simulated spectrum of a stage lies from that of real nights.

    Both are medians: over the epochs of a night, then over nights. The distance is the mean, from
    1 to 25 Hz, of the size of the logarithm (base 10) of their ratio: 0.1 is a quarter off on
    average, 0.3 a factor of two. Above 25 Hz the lab's low-pass filter, which the real recordings
    lack, takes over.
    """

    def distance(context: RunContext) -> float:
        frequencies, real = reference.spectrum(stage, channel)
        nights = [night for night in measure.signal_nights(context.quick) if stage in night["spectra"][label]]
        if not nights:
            raise NotRun(f"no simulated night has enough {stage}")
        simulated = np.median([night["spectra"][label][stage] for night in nights], axis=0)
        grid = nights[0]["frequencies"]
        wanted = (frequencies >= 1) & (frequencies <= 25)
        at = np.searchsorted(grid, frequencies[wanted])
        return float(np.mean(np.abs(np.log10(simulated[at] / real[wanted]))))

    return distance


for _stage, _name in (("W", "wake"), ("N1", "N1"), ("N2", "N2"), ("N3", "N3"), ("R", "REM")):
    suite.row(f"night.spectra.shape_{_name.lower()}", f"Distance of the spectrum at C4-M1 in {_name} from that of real nights")(
        _spectrum_distance(_stage, "C4-M1", "C4")
    )
suite.row("night.spectra.shape_n3_front", "Distance of the spectrum at F4-M1 in N3 from that of real nights")(
    _spectrum_distance("N3", "F4-M1", "F4")
)
suite.row("night.spectra.shape_n2_back", "Distance of the spectrum at O2-M1 in N2 from that of real nights")(
    _spectrum_distance("N2", "O2-M1", "O2")
)


# ---------------------------------------------------------------- the engine's own promises


# The pairs of channels whose likeness is compared with the real nights': near and far, across and along the head.
_PAIRS = ("F4_C4", "F3_F4", "C4_O2", "F4_O2")


@functools.lru_cache(maxsize=2)
def _likeness(quick: bool) -> dict[str, Any]:
    """Real epochs and simulated ones, measured the same way, as the compass measures them.

    The simulated nights are recorded as the real ones were (every channel against the left
    mastoid) for sleepers of the same age and sex as the first few real ones.
    """
    from .. import compass

    try:
        real, people = compass.real_nights()
    except FileNotFoundError as error:
        raise NotRun(str(error)) from error
    chosen = people[: 2 if quick else 6]
    made = [compass.simulated_night(2000 + k, int(round(person["age"])), "female" if person["sex"] == "F" else "male") for k, person in enumerate(chosen)]
    simulated = pd.concat(made, ignore_index=True)
    return {"real": real[~real["artifact"].astype(bool)], "simulated": simulated[~simulated["artifact"].astype(bool)]}


@suite.row("night.likeness.channels_alike", "How far the coherence of four pairs of channels lies from that of real nights (mean difference, theta and alpha, N2)")
def _channels_alike(context: RunContext) -> float:
    tables = _likeness(context.quick)
    apart = []
    for pair in _PAIRS:
        columns = [f"coh_{pair}_theta", f"coh_{pair}_alpha"]
        real = tables["real"][tables["real"]["stage_label"] == "N2"]
        simulated = tables["simulated"][tables["simulated"]["stage_label"] == "N2"]
        # The real figure is the middle of the nights, each night by its own middle epoch.
        of_real = float(np.median([float(np.mean([night[column].median() for column in columns])) for _, night in real.groupby("night")]))
        of_simulated = float(np.mean([simulated[column].median() for column in columns]))
        apart.append(abs(of_simulated - of_real))
    return float(np.mean(apart))


@suite.row("night.likeness.eyes_in_wake", "Size of the difference between the two eye channels in wake (median over epochs, microvolts)")
def _eyes_in_wake(context: RunContext) -> float:
    simulated = _likeness(context.quick)["simulated"]
    return float(simulated.loc[simulated["stage_label"] == "W", "EOG_bipolar_rms"].median())


@functools.lru_cache(maxsize=2)
def _second_reading(quick: bool) -> dict[str, float]:
    """Score nights a second time, from the rules as the page states them, and compare with the engine.

    One night in eight has sounds in it, some too soon after another for the arousal they bring to
    be scored: only there do the rules meet an arousal they must leave out.
    """
    from .. import rules

    epochs = same = arousals = marked = 0
    for index in range(24 if quick else 200):
        sounds = [(at, loudness) for start in range(1200, 27600, 300) for at, loudness in ((start, 58.0), (start + 7.0, 68.0))] if index % 8 == 7 else []
        evidence = engine.evidence_of(3000 + index, (25, 45, 70)[index % 3], ("female", "male")[index % 2], sounds)
        stages, numbers, scored = rules.score(evidence)
        ours = list(zip(stages, numbers, strict=True))
        theirs = list(zip(evidence["stages"], evidence["rules"], strict=True))
        same += sum(1 for one, other in zip(ours, theirs, strict=True) if one == other)
        epochs += len(ours)
        marked += sum(1 for one, other in zip(scored, evidence["arousalScored"], strict=True) if one == other)
        arousals += len(scored)
    return {"epochs": same / epochs, "arousals": marked / arousals}


@suite.row("night.rules.second_reading", "Epochs to which a second reading of the scoring rules gives the engine's stage and rule (share)")
def _same_epochs(context: RunContext) -> float:
    return _second_reading(context.quick)["epochs"]


@suite.row("night.rules.arousals_scored", "Arousals that the second reading scores, or leaves unscored, as the engine does (share)")
def _same_arousals(context: RunContext) -> float:
    return _second_reading(context.quick)["arousals"]


@suite.row("night.determinism.same_recording", "The same night recorded twice, by several threads and then by one, gives the same file (1 if so)")
def _same_recording(context: RunContext) -> float:
    first = measure.signal_nights(context.quick)[0]
    again = measure.recording_digest(first["seed"], first["age"], first["sex"])
    return 1.0 if first["digest"] == again else 0.0


@suite.row("night.speed.score", "Time to work out the score of a night (median, ms)")
def _score_speed(context: RunContext) -> float:
    return statistics.median(night["milliseconds"] for nights in _cohort(context).values() for night in nights)
