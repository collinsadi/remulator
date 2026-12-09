"""Rows of the conditions suite: does what happens to a sleeper do to them what it does to people?

A sound in the night comes first. Laboratories that study noise play recorded sounds to people
asleep, one every few minutes, and count how the epochs after each were scored. The same is
done here: sounds of four loudnesses are played to simulated nights, a moment with no sound is
looked at between each two, and the shares are compared with what those laboratories report.

Then breathing that stops in sleep. Sleepers are given obstructive or central sleep apnea, mild,
moderate or severe. The engine's own count of their events is held to the classes of severity and
to what is published of such events; and nights are recorded as a laboratory records them and
scored from the recording alone, by the rules a laboratory applies.
"""

from typing import Any

import numpy as np

from .. import breathing, engine
from .registry import REGISTRY, RunContext

suite = REGISTRY.suite("conditions")

# ---------------------------------------------------------------- a sound in the night

SOUND_AGES = (25, 45)
LOUDNESSES = (45, 55, 65, 75)
EVERY_MINUTES = 12
# How an epoch is scored, by number, as the engine writes it.
W, N2, N3, R = 0, 2, 3, 4
QUIET = 0


def _played(context: RunContext) -> list[list[float]]:
    """Every sound played and every quiet moment looked at, over all the nights of the study."""
    nights: list[dict[str, Any]] = engine.sound_study(SOUND_AGES, 60 if context.quick else 300, LOUDNESSES, EVERY_MINUTES)
    return [moment for night in nights for moment in night["sounds"] + night["quiet"]]


def _share(context: RunContext, stage: int, loudness: int, what: str) -> float:
    """Of the moments of one loudness that found the sleeper in a stage: the share scored awake after, or with an arousal.

    A moment counts as scored awake when its own epoch or the next is W, as a laboratory screens
    them; and as aroused when an arousal or an awakening began within a minute of it.
    """
    found = [moment for moment in _played(context) if moment[1] == stage and moment[0] == loudness]
    if not found:
        return float("nan")
    if what == "awake":
        hit = sum(1 for moment in found if W in (moment[2], moment[3]))
    else:
        hit = sum(1 for moment in found if moment[6])
    return hit / len(found)


def _odds(context: RunContext, stage: int, loudnesses: tuple[int, ...]) -> float:
    """The odds that a sound of these loudnesses, finding the sleeper in a stage, is followed by an epoch scored awake."""
    found = [moment for moment in _played(context) if moment[1] == stage and moment[0] in loudnesses]
    hit = sum(1 for moment in found if W in (moment[2], moment[3]))
    return hit / (len(found) - hit) if len(found) > hit else float("nan")


@suite.row("conditions.sound.quiet_light", "Scored awake within a minute of a quiet moment in N2")
def _quiet(context: RunContext) -> float:
    return _share(context, N2, QUIET, "awake")


for _loudness in (45, 55, 65):
    suite.row(
        f"conditions.sound.awakening_{_loudness}_light",
        f"Scored awake within a minute of a sound of {_loudness} dB in N2",
    )(lambda context, loudness=_loudness: _share(context, N2, loudness, "awake"))

for _loudness in (45, 65):
    suite.row(
        f"conditions.sound.arousal_{_loudness}_light",
        f"An arousal within a minute of a sound of {_loudness} dB in N2",
    )(lambda context, loudness=_loudness: _share(context, N2, loudness, "arousal"))


@suite.row("conditions.sound.per_10_db", "Odds of being scored awake after a sound of 65 dB against 55 dB, in N2")
def _louder(context: RunContext) -> float:
    return _odds(context, N2, (65,)) / _odds(context, N2, (55,))


@suite.row("conditions.sound.deep_vs_light", "Odds of being scored awake after a sound in N3 against N2")
def _deep(context: RunContext) -> float:
    return _odds(context, N3, LOUDNESSES) / _odds(context, N2, LOUDNESSES)


@suite.row("conditions.sound.rem_vs_light", "Odds of being scored awake after a sound in REM against N2")
def _rem(context: RunContext) -> float:
    return _odds(context, R, LOUDNESSES) / _odds(context, N2, LOUDNESSES)


# ---------------------------------------------------------------- breathing that stops

# Who has it: sleepers of 50, men and women in turn, of the build of people who are sent to a sleep laboratory.
APNEA_AGE = 50
APNEA_BMI = 30.0
# How severe a condition is set to be, for each class: a third, two thirds, and all of the way.
CLASSES = {"mild": (1 / 3, 5.0, 15.0), "moderate": (2 / 3, 15.0, 30.0), "severe": (1.0, 30.0, float("inf"))}


def _nights(context: RunContext, condition: str, severity: float, cpap: float | None = None) -> list[dict[str, Any]]:
    """The nights of sleepers with a condition of breathing, with each night's figures."""
    return engine.breathing_cohort(APNEA_AGE, 30 if context.quick else 100, f"{condition}:{severity:.4f}", cpap, APNEA_BMI)


def _mean(context: RunContext, severity: float, figure: str) -> float:
    """The mean over nights of obstructive sleep apnea of one figure of a night's breathing."""
    values = [night["breathing"][figure] for night in _nights(context, "obstructive-apnea", severity)]
    return float(np.nanmean([value for value in values if value is not None]))


for _name, (_severity, _low, _high) in CLASSES.items():
    suite.row(
        f"conditions.apnea.index_{_name}",
        f"Apneas and hypopneas an hour of sleep, obstructive sleep apnea set to {_name} (mean over nights)",
    )(lambda context, severity=_severity: _mean(context, severity, "index"))


@suite.row("conditions.apnea.index_in_class", "Nights of obstructive or central sleep apnea whose index is in the class it was set to")
def _in_class(context: RunContext) -> float:
    found = [
        low <= night["breathing"]["index"] < high
        for condition in ("obstructive-apnea", "central-apnea")
        for severity, low, high in CLASSES.values()
        for night in _nights(context, condition, severity)
    ]
    return sum(found) / len(found)


@suite.row("conditions.apnea.aroused_share", "Counted events that end with an arousal, moderate obstructive sleep apnea")
def _aroused(context: RunContext) -> float:
    return _mean(context, 2 / 3, "arousedShare")


@suite.row("conditions.apnea.back_vs_side", "Events an hour of sleep on the back against any other way, moderate obstructive sleep apnea")
def _on_back(context: RunContext) -> float:
    nights = [night["breathing"] for night in _nights(context, "obstructive-apnea", 2 / 3)]
    both = [night for night in nights if night["indexBack"] is not None and night["indexOffBack"]]
    return float(np.mean([night["indexBack"] for night in both]) / np.mean([night["indexOffBack"] for night in both]))


@suite.row("conditions.apnea.seconds_apnea", "Mean length of the apneas of NREM sleep, moderate obstructive sleep apnea")
def _apnea_seconds(context: RunContext) -> float:
    return _mean(context, 2 / 3, "apneaSeconds")


@suite.row("conditions.apnea.seconds_hypopnea", "Mean length of the hypopneas of NREM sleep, moderate obstructive sleep apnea")
def _hypopnea_seconds(context: RunContext) -> float:
    return _mean(context, 2 / 3, "hypopneaSeconds")


@suite.row("conditions.apnea.heart_after_aroused", "Heart rate after an event that ends with an arousal, against before it")
def _heart_aroused(context: RunContext) -> float:
    return _mean(context, 2 / 3, "heartAfterAroused")


@suite.row("conditions.apnea.heart_after_quiet", "Heart rate after an event that ends with no arousal, against before it")
def _heart_quiet(context: RunContext) -> float:
    return _mean(context, 2 / 3, "heartAfterQuiet")


def _stage_ratio(context: RunContext, stage: int) -> float:
    """A stage's share of sleep in severe obstructive sleep apnea, against the same sleepers' nights without it."""
    ill = [night["summary"]["stagePercent"][stage] for night in _nights(context, "obstructive-apnea", 1.0)]
    well = [night["summary"]["stagePercent"][stage] for night in _nights(context, "obstructive-apnea", 0.0)]
    return float(np.mean(ill) / np.mean(well))


suite.row("conditions.apnea.stages_n1", "N1 as a share of sleep in severe obstructive sleep apnea, against without it")(
    lambda context: _stage_ratio(context, 0)
)
suite.row("conditions.apnea.stages_n3", "N3 as a share of sleep in severe obstructive sleep apnea, against without it")(
    lambda context: _stage_ratio(context, 2)
)
suite.row("conditions.apnea.stages_rem", "REM as a share of sleep in severe obstructive sleep apnea, against without it")(
    lambda context: _stage_ratio(context, 3)
)


@suite.row("conditions.apnea.cpap_index", "Events an hour in severe obstructive sleep apnea under a mask with air under pressure, all night")
def _cpap(context: RunContext) -> float:
    return float(np.mean([night["breathing"]["index"] for night in _nights(context, "obstructive-apnea", 1.0, 0.0)]))


@suite.row("conditions.apnea.cpap_central", "Events an hour in severe central sleep apnea under the mask, against without it")
def _cpap_central(context: RunContext) -> float:
    under = np.mean([night["breathing"]["index"] for night in _nights(context, "central-apnea", 1.0, 0.0)])
    without = np.mean([night["breathing"]["index"] for night in _nights(context, "central-apnea", 1.0)])
    return float(under / without)


# The nights that are recorded and scored from the recording: (seed, sex, what the sleeper has).
RECORDED = (
    (2041, "female", "obstructive-apnea:1"),
    (2042, "male", "obstructive-apnea:0.6667"),
    (2043, "female", "obstructive-apnea:0.3333"),
    (2044, "male", "central-apnea:0.6667"),
    (2045, "female", "obstructive-apnea:0.6667"),
    (2046, "male", "obstructive-apnea:1"),
)


def _recorded(context: RunContext) -> list[dict[str, Any]]:
    """Each recorded night, scored from its recording and staged by an automatic stager."""
    return [breathing.scored_night(seed, APNEA_AGE, sex, has, None, True) for seed, sex, has in RECORDED[: 2 if context.quick else len(RECORDED)]]


@suite.row("conditions.apnea.index_recovered", "Events a rule scorer counts on the recordings, against the events that were made (all nights pooled)")
def _recovered(context: RunContext) -> float:
    nights = _recorded(context)
    return sum(len(night["events"]) for night in nights) / sum(night["truth_index"] * night["hours"] for night in nights)


@suite.row("conditions.apnea.index_recovered_worst", "The same on the night it is furthest off: how far the scored index is from the true one")
def _recovered_worst(context: RunContext) -> float:
    return max(abs(night["index"] / night["truth_index"] - 1) for night in _recorded(context))


@suite.row("conditions.apnea.oxygen_delay", "From the breath that ends an apnea to the lowest oxygen at the fingertip, on the recordings (mean)")
def _oxygen_delay(context: RunContext) -> float:
    delays = [
        event.lowest_at - event.end
        for night in _recorded(context)
        for event in night["events"]
        if event.kind == "apnea" and event.end - event.start >= 20 and event.fall >= 3
    ]
    return float(np.mean(delays)) if delays else float("nan")


@suite.row("conditions.apnea.cpap_scored", "Events an hour a rule scorer counts on a recording of severe apnea under the mask")
def _cpap_scored(context: RunContext) -> float:
    seed, sex, has = RECORDED[0]
    return float(breathing.scored_night(seed, APNEA_AGE, sex, has, 0.0)["index"])


@suite.row("conditions.apnea.stager_kappa", "Agreement of an automatic stager with the truth on nights of sleep apnea (Cohen's kappa, pooled)")
def _apnea_kappa(context: RunContext) -> float:
    from sklearn.metrics import cohen_kappa_score

    nights = _recorded(context)
    true = np.concatenate([night["true"] for night in nights])
    predicted = np.concatenate([night["predicted"] for night in nights])
    return float(cohen_kappa_score(true, predicted, labels=["W", "N1", "N2", "N3", "R"]))
