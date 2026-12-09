"""Rows of the conditions suite: does what happens to a sleeper do to them what it does to people?

A sound in the night comes first. Laboratories that study noise play recorded sounds to people
asleep, one every few minutes, and count how the epochs after each were scored. The same is
done here: sounds of four loudnesses are played to simulated nights, a moment with no sound is
looked at between each two, and the shares are compared with what those laboratories report.

Then breathing that stops in sleep. Sleepers are given obstructive or central sleep apnea, mild,
moderate or severe. The engine's own count of their events is held to the classes of severity and
to what is published of such events; and nights are recorded as a laboratory records them and
scored from the recording alone, by the rules a laboratory applies.

Then the other conditions, each held to the one or two signs it is known by: what is published of
the sleep of people who have it, measured on the nights of sleepers who are given it, against the
same sleepers' nights without it.

And what a sleeper took: coffee, alcohol, cannabis, a sleeping pill, an antidepressant, melatonin,
and the nights after stopping. Each is given at a dose and a time of day, and held to what is
published of sleep after it, against the same sleepers' nights without.

Last, the room (steady noise, a light left on, heat) and the night after a night that was cut short.
"""

from typing import Any

import numpy as np

from .. import bodily, breathing, engine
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


# ---------------------------------------------------------------- the other conditions

# Who has them: sleepers of 35, men and women in turn.
AGE = 35


def _with(context: RunContext, condition: str, severity: float = 1.0, nights: int = 0) -> list[dict[str, Any]]:
    """The nights of sleepers of 35 with a condition, as severe as is said: with nothing of it, the same sleepers' own nights."""
    return engine.breathing_cohort(AGE, nights or (30 if context.quick else 100), f"{condition}:{severity:.4f}")


def _figure(night: dict[str, Any], name: str) -> float:
    """One figure of a night: of its sleep report, of its stages (as "N1", "N3", "REM"), or of its signs."""
    if name in ("N1", "N2", "N3", "REM"):
        return float(night["summary"]["stagePercent"][("N1", "N2", "N3", "REM").index(name)])
    if name in ("N3 minutes", "REM minutes"):
        return float(night["summary"]["stageMinutes"][3 if name.startswith("N3") else 4])
    value = night["summary"].get(name, night["signs"].get(name, night.get(name)))
    return float("nan") if value is None else float(value)


def _level(context: RunContext, condition: str, name: str, severity: float = 1.0) -> float:
    """The mean of one figure over the nights of sleepers with a condition."""
    return float(np.nanmean([_figure(night, name) for night in _with(context, condition, severity)]))


def _against(context: RunContext, condition: str, name: str) -> float:
    """The mean of one figure with a condition at its most severe, against the same sleepers without it."""
    return _level(context, condition, name) / _level(context, condition, name, 0.0)


def _row(id: str, metric: str, measure: Any) -> None:
    suite.row(id, metric)(measure)


# Insomnia: sleep that is slow to come and does not hold.
_row("conditions.insomnia.onset_latency", "Time to fall asleep in severe insomnia (mean)", lambda c: _level(c, "insomnia", "sleepOnsetLatencyMinutes"))
_row("conditions.insomnia.wake_after_onset", "Wake after sleep onset in severe insomnia, against without it", lambda c: _against(c, "insomnia", "wakeAfterSleepOnsetMinutes"))
_row("conditions.insomnia.deep_sleep", "Minutes of N3 in severe insomnia, against without it", lambda c: _against(c, "insomnia", "N3 minutes"))
_row("conditions.insomnia.rem_sleep", "Minutes of REM sleep in severe insomnia, against without it", lambda c: _against(c, "insomnia", "REM minutes"))


# Narcolepsy: REM sleep within a quarter of an hour of falling asleep, on about every other night.
def _early_rem(context: RunContext, severity: float) -> float:
    nights = _with(context, "narcolepsy", severity, 300)
    return sum(1 for night in nights if (night["summary"]["remLatencyMinutes"] or 1e9) <= 15) / len(nights)


_row("conditions.narcolepsy.early_rem", "Nights of narcolepsy on which REM sleep comes within 15 minutes of falling asleep", lambda c: _early_rem(c, 1.0))
_row("conditions.narcolepsy.early_rem_healthy", "The same sleepers' nights without it on which it does", lambda c: _early_rem(c, 0.0))
_row("conditions.narcolepsy.broken", "Awakenings in a night of narcolepsy, against without it", lambda c: _against(c, "narcolepsy", "awakenings"))

# Depression: busy eyes in REM sleep, less deep sleep, an early first REM period, waking before morning.
_row("conditions.depression.rem_density", "Eye movements a minute of REM sleep in severe depression, against without it", lambda c: _against(c, "depression", "eyeMovementsPerMinuteRem"))
_row("conditions.depression.deep_sleep", "N3 as a share of sleep in severe depression, against without it", lambda c: _against(c, "depression", "N3"))
_row("conditions.depression.rem_latency", "Time from falling asleep to the first REM sleep in severe depression, against without it", lambda c: _against(c, "depression", "remLatencyMinutes"))
_row("conditions.depression.early_waking", "Wake in the last two hours of the night in severe depression, against without it", lambda c: _against(c, "depression", "wakeLastTwoHoursMinutes"))

# Nightmares: REM sleep in shorter stretches, with awakenings out of it and a racing heart.
_row("conditions.nightmares.rem_stretch", "Length of a stretch of REM sleep with frequent nightmares, against without them", lambda c: _against(c, "nightmares", "remStretchMinutes"))
_row("conditions.nightmares.rem_density", "Eye movements a minute of REM sleep with frequent nightmares, against without them", lambda c: _against(c, "nightmares", "eyeMovementsPerMinuteRem"))
_row("conditions.nightmares.light_sleep", "N1 as a share of sleep with frequent nightmares, against without them", lambda c: _against(c, "nightmares", "N1"))
_row("conditions.nightmares.deep_sleep", "N3 as a share of sleep with frequent nightmares, against without them", lambda c: _against(c, "nightmares", "N3"))
_row("conditions.nightmares.heart", "Rise of the heart rate at an awakening out of REM sleep with frequent nightmares, against without them", lambda c: _against(c, "nightmares", "heartRiseOutOfRem"))

# Jet lag: a day moved forward by six hours.
_row("conditions.jet_lag.sleep", "Total sleep time after a day moved forward by six hours, against at home", lambda c: _against(c, "jet-lag", "totalSleepMinutes"))
_row("conditions.jet_lag.rem_latency", "Time from falling asleep to the first REM sleep after it, against at home", lambda c: _against(c, "jet-lag", "remLatencyMinutes"))


@suite.row("conditions.jet_lag.first_half", "Wake it adds to the first half of the night, less what it adds to the second")
def _first_half(context: RunContext) -> float:
    added = [_level(context, "jet-lag", name) - _level(context, "jet-lag", name, 0.0) for name in ("wakeFirstHalfMinutes", "wakeSecondHalfMinutes")]
    return added[0] - added[1]


# Periodic limb movements: leg movements in series, twenty seconds or so apart.
_row("conditions.limbs.index_severe", "Leg movements in series an hour of sleep, periodic limb movements set to severe (mean)", lambda c: _level(c, "periodic-limb-movements", "limbSeriesPerHour"))
_row("conditions.limbs.index_moderate", "The same, set to moderate (mean)", lambda c: _level(c, "periodic-limb-movements", "limbSeriesPerHour", 2 / 3))
_row("conditions.limbs.interval", "Median time from one movement of a series to the next", lambda c: _level(c, "periodic-limb-movements", "limbIntervalSeconds"))

# The night that is recorded for its legs: (seed, sex, what the sleeper has).
LEGS = (2051, "female", "periodic-limb-movements:1")


@suite.row("conditions.limbs.index_recovered", "Leg movements in series a rule scorer counts on a recording, against those that were made")
def _legs(context: RunContext) -> float:
    seed, sex, has = LEGS
    night = bodily.recorded(seed, AGE, sex, has, ("Leg L", "Leg R"))
    rate, stages = night["rate"], night["truth"]["stages"]
    members, _ = bodily.in_series(*(bodily.leg_movements(night["signals"][leg], rate) for leg in ("Leg L", "Leg R")))
    asleep = [start for start in members if stages[min(len(stages) - 1, int(start // 30))] != "W"]
    hours = sum(1 for stage in stages if stage != "W") * 30 / 3600
    made = engine.breathing_cohort(AGE, 1, has, first=seed)[0]["signs"]["limbSeriesPerHour"]
    return len(asleep) / hours / made


# Bruxism: episodes of grinding, each a handful of closings of the jaw, in sleep that is otherwise as anyone's.
_row("conditions.bruxism.episodes", "Episodes of teeth grinding an hour of sleep, bruxism set to severe (mean)", lambda c: _level(c, "bruxism", "grindingPerHour"))
_row("conditions.bruxism.closings", "Closings of the jaw in an episode (mean)", lambda c: _level(c, "bruxism", "grindingClosings"))
_row("conditions.bruxism.sleep", "Sleep efficiency with severe bruxism, against without it", lambda c: _against(c, "bruxism", "efficiencyPercent"))

# REM sleep behaviour disorder: a chin that is active in REM sleep, and movement there.
_row("conditions.rem_behaviour.chin_active", "Three-second stretches of REM sleep with the chin active, REM sleep behaviour disorder set to severe", lambda c: _level(c, "rem-behaviour-disorder", "chinActiveShareRem"))
_row("conditions.rem_behaviour.chin_active_healthy", "The same in the same sleepers without it", lambda c: _level(c, "rem-behaviour-disorder", "chinActiveShareRem", 0.0))
_row("conditions.rem_behaviour.movement", "Limb movements and utterances an hour of REM sleep", lambda c: _level(c, "rem-behaviour-disorder", "actsPerHourRem"))

# The night that is recorded for its chin, with the disorder and without it.
CHIN = (2061, "male")


def _chin(has: str) -> float:
    seed, sex = CHIN
    night = bodily.recorded(seed, AGE, sex, has, ("Chin",))
    return bodily.chin_active_share(night["signals"]["Chin"], night["rate"], night["truth"]["stages"])


_row("conditions.rem_behaviour.chin_recorded", "The same share, read from a recording of the chin, with the disorder", lambda c: _chin("rem-behaviour-disorder:1"))
_row("conditions.rem_behaviour.chin_recorded_healthy", "And read from a recording of the same sleeper without it", lambda c: _chin("rem-behaviour-disorder:0"))

# Sleepwalking and sleep terrors: the body roused out of deep sleep, early in the night, while the slow waves go on.
_row("conditions.sleepwalking.from_deep_sleep", "Arousals of the body that begin in an epoch of N3", lambda c: _level(c, "sleepwalking", "partialsFromN3"))
_row("conditions.sleepwalking.first_third", "Arousals of the body that begin in the first third of the night", lambda c: _level(c, "sleepwalking", "partialsInFirstThird"))
_row("conditions.sleepwalking.sleep", "Sleep efficiency with severe sleepwalking, against without it", lambda c: _against(c, "sleepwalking", "efficiencyPercent"))

# The nights that are recorded for their slow waves: (seed, sex).
WALKS = ((2071, "female"), (2072, "male"), (2073, "female"), (2074, "male"))


def _walks(context: RunContext) -> list[tuple[float, float]]:
    """Of each arousal of the body on the recorded nights: the slow waves after it against before, and the chin after it against before."""
    found = []
    for seed, sex in WALKS[: 2 if context.quick else len(WALKS)]:
        night = bodily.recorded(seed, AGE, sex, "sleepwalking:1", ("F4-M1", "Chin"))
        table = night["truth"]["events"]["partialArousals"]
        for row in table["rows"]:
            at = row[table["columns"].index("start")]
            chin = bodily.envelope(night["signals"]["Chin"], night["rate"])
            k = int(at / bodily.STEP)
            span = int(15 / bodily.STEP)
            found.append((bodily.slow_share(night["signals"]["F4-M1"], night["rate"], at), float(chin[k : k + span].mean() / chin[max(0, k - span) : k].mean())))
    return found


@suite.row("conditions.sleepwalking.slow_waves_persist", "Slow waves over the 20 s after the body rouses, against the 20 s before, on recordings (median)")
def _slow_waves(context: RunContext) -> float:
    return float(np.median([slow for slow, _ in _walks(context)]))


@suite.row("conditions.sleepwalking.body_rouses", "Chin EMG over the 15 s after the body rouses, against the 15 s before, on recordings (median)")
def _body(context: RunContext) -> float:
    return float(np.median([chin for _, chin in _walks(context)]))


# ---------------------------------------------------------------- what the sleeper took

# A night with nothing taken and no condition: a condition set to none, so that the engine gives the night's signs.
NOTHING = "insomnia:0.0000"
INSOMNIA = "insomnia:0.6667"


def _after(context: RunContext, substances: str, conditions: str = NOTHING) -> list[dict[str, Any]]:
    """The nights of sleepers of 35 who took something, or (with nothing named) the same sleepers' nights without."""
    return engine.breathing_cohort(AGE, 30 if context.quick else 100, conditions, substances=substances)


def _mean_after(context: RunContext, substances: str, name: str, conditions: str = NOTHING) -> float:
    return float(np.nanmean([_figure(night, name) for night in _after(context, substances, conditions)]))


def _times(context: RunContext, substances: str, name: str, conditions: str = NOTHING) -> float:
    """The mean of one figure after something was taken, against the same sleepers without it."""
    return _mean_after(context, substances, name, conditions) / _mean_after(context, "", name, conditions)


def _more(context: RunContext, substances: str, name: str, conditions: str = NOTHING) -> float:
    """How much larger the mean of one figure is after something was taken than without it."""
    return _mean_after(context, substances, name, conditions) - _mean_after(context, "", name, conditions)


# Coffee: four cups six hours before bed, two cups at nine in the evening, and two cups at seven in the morning.
_row("conditions.caffeine.sleep", "Total sleep time after four cups of coffee six hours before bed, against without", lambda c: _times(c, "caffeine:4@17:00", "totalSleepMinutes"))
_row("conditions.caffeine.onset", "Time to fall asleep after two cups at nine in the evening, against without", lambda c: _times(c, "caffeine:2@21:00", "sleepOnsetLatencyMinutes"))
_row("conditions.caffeine.deep_sleep", "N3 as a share of sleep after two cups at nine in the evening, against without", lambda c: _times(c, "caffeine:2@21:00", "N3"))


@suite.row("conditions.caffeine.fades", "Sleep lost to two cups at seven in the morning, against sleep lost to the same at nine in the evening")
def _fades(context: RunContext) -> float:
    return _more(context, "caffeine:2@07:00", "totalSleepMinutes") / _more(context, "caffeine:2@21:00", "totalSleepMinutes")


# Alcohol: three drinks at ten.
DRINKS = "alcohol:3@22:00"
_row("conditions.alcohol.onset", "Time to fall asleep after three drinks at ten, against without", lambda c: _times(c, DRINKS, "sleepOnsetLatencyMinutes"))
_row("conditions.alcohol.first_half", "Wake in the first half of the night after three drinks, against without", lambda c: _times(c, DRINKS, "wakeFirstHalfMinutes"))
_row("conditions.alcohol.second_half", "Wake in the second half of the night after three drinks, against without", lambda c: _times(c, DRINKS, "wakeSecondHalfMinutes"))
_row("conditions.alcohol.deep_first_half", "Minutes of N3 in the first half of the night after three drinks, against without", lambda c: _times(c, DRINKS, "n3FirstHalfMinutes"))
_row("conditions.alcohol.rem", "REM as a share of sleep after three drinks, against without", lambda c: _times(c, DRINKS, "REM"))
_row("conditions.alcohol.rem_latency", "Time from falling asleep to the first REM sleep after three drinks, against without", lambda c: _times(c, DRINKS, "remLatencyMinutes"))


@suite.row("conditions.alcohol.apnea", "Apneas and hypopneas an hour in moderate obstructive sleep apnea after three drinks, against without")
def _drinks_and_apnea(context: RunContext) -> float:
    has = "obstructive-apnea:0.6667"
    index = lambda substances: float(np.mean([night["breathing"]["index"] for night in _after(context, substances, has)]))  # noqa: E731
    return index(DRINKS) / index("")


# Cannabis: a dose half an hour before bed.
_row("conditions.cannabis.onset", "Time to fall asleep after cannabis, against without", lambda c: _times(c, "cannabis:1@22:30", "sleepOnsetLatencyMinutes"))
_row("conditions.cannabis.rem", "REM as a share of sleep after cannabis, against without", lambda c: _times(c, "cannabis:1@22:30", "REM"))

# A sleeping pill: a tablet a quarter of an hour before bed, in healthy sleepers and in sleepers with moderate insomnia.
PILL = "sleeping-pill:1@22:45"
_row("conditions.sleeping_pill.rem", "REM as a share of sleep after a sleeping pill, against without", lambda c: _times(c, PILL, "REM"))
_row("conditions.sleeping_pill.spindles", "Spindles a minute of N2 after a sleeping pill, against without", lambda c: _times(c, PILL, "spindlesPerMinuteN2"))
_row("conditions.sleeping_pill.slow_waves", "Size of the slow waves of the first four hours after a sleeping pill, against without", lambda c: _times(c, PILL, "slowWaveMicrovoltsEarly"))
_row("conditions.sleeping_pill.awakenings", "Awakenings in a night after a sleeping pill, against without", lambda c: _times(c, PILL, "awakenings"))
_row("conditions.sleeping_pill.onset", "Minutes sooner that sleep comes with a sleeping pill, in moderate insomnia", lambda c: -_more(c, PILL, "sleepOnsetLatencyMinutes", INSOMNIA))
_row("conditions.sleeping_pill.sleep", "Minutes more sleep with a sleeping pill, in moderate insomnia", lambda c: _more(c, PILL, "totalSleepMinutes", INSOMNIA))

# An antidepressant, taken every day.
DAILY = "antidepressant:1@08:00"
_row("conditions.antidepressant.rem", "REM as a share of sleep on an antidepressant, against without", lambda c: _times(c, DAILY, "REM"))
_row("conditions.antidepressant.rem_latency", "Time from falling asleep to the first REM sleep on an antidepressant, against without", lambda c: _times(c, DAILY, "remLatencyMinutes"))
_row("conditions.antidepressant.eyes", "Rapid eye movements a minute of N1 and N2 on an antidepressant", lambda c: _mean_after(c, DAILY, "eyeMovementsPerMinuteLight"))
_row("conditions.antidepressant.limbs", "Leg movements in series an hour of sleep on an antidepressant", lambda c: _mean_after(c, DAILY, "limbSeriesPerHour"))
_row("conditions.antidepressant.chin", "Three-second stretches of REM sleep with the chin active on an antidepressant, against without", lambda c: _times(c, DAILY, "chinActiveShareRem"))

# Melatonin: a tablet at nine in the evening, in sleepers with moderate insomnia.
_row("conditions.melatonin.onset", "Minutes sooner that sleep comes with melatonin, in moderate insomnia", lambda c: -_more(c, "melatonin:1@21:00", "sleepOnsetLatencyMinutes", INSOMNIA))
_row("conditions.melatonin.sleep", "Minutes more sleep with melatonin, in moderate insomnia", lambda c: _more(c, "melatonin:1@21:00", "totalSleepMinutes", INSOMNIA))

# The nights after stopping what held REM sleep down.
STOPPED = "withdrawal:1@08:00"
_row("conditions.withdrawal.rem_latency", "Time from falling asleep to the first REM sleep in the nights after stopping, against without", lambda c: _times(c, STOPPED, "remLatencyMinutes"))
_row("conditions.withdrawal.rem", "REM as a share of sleep in the nights after stopping, against without", lambda c: _times(c, STOPPED, "REM"))
_row("conditions.withdrawal.onset", "Time to fall asleep in the nights after stopping, against without", lambda c: _times(c, STOPPED, "sleepOnsetLatencyMinutes"))
_row("conditions.withdrawal.deep_sleep", "N3 as a share of sleep in the nights after stopping, against without", lambda c: _times(c, STOPPED, "N3"))
_row("conditions.withdrawal.efficiency", "Sleep efficiency in the nights after stopping, against without", lambda c: _times(c, STOPPED, "efficiencyPercent"))


# ---------------------------------------------------------------- the room


def _in_room(context: RunContext, room: str, name: str) -> float:
    """The mean of one figure over nights in a room that is loud, lit or hot, against the same sleepers' nights in a quiet, dark, cool one."""
    there = engine.breathing_cohort(AGE, 30 if context.quick else 100, NOTHING, room=room)
    return float(np.nanmean([_figure(night, name) for night in there])) / _mean_after(context, "", name)


_row("conditions.room.noise_arousals", "Arousals an hour of sleep in a room with a steady 55 dB, against a quiet one", lambda c: _in_room(c, "noise=55", "arousalIndex"))
_row("conditions.room.noise_awake", "Awakenings in a night in a room with a steady 55 dB, against a quiet one", lambda c: _in_room(c, "noise=55", "awakenings"))
_row("conditions.room.light_n1", "N1 as a share of sleep with a light on by the bed, against a dark room", lambda c: _in_room(c, "light=40", "N1"))
_row("conditions.room.light_deep", "N3 as a share of sleep with a light on by the bed, against a dark room", lambda c: _in_room(c, "light=40", "N3"))
_row("conditions.room.light_arousals", "Arousals an hour of sleep with a light on by the bed, against a dark room", lambda c: _in_room(c, "light=40", "arousalIndex"))
_row("conditions.room.dim_awake", "Wake after sleep onset in a room lit at 5 lux, against a dark room", lambda c: _in_room(c, "light=5", "wakeAfterSleepOnsetMinutes"))
_row("conditions.room.heat_awake", "Wake after sleep onset in a room at 32 degrees, against a cool one", lambda c: _in_room(c, "temperature=32", "wakeAfterSleepOnsetMinutes"))
_row("conditions.room.heat_deep", "N3 as a share of sleep in a room at 32 degrees, against a cool one", lambda c: _in_room(c, "temperature=32", "N3"))
_row("conditions.room.heat_rem", "REM as a share of sleep in a room at 32 degrees, against a cool one", lambda c: _in_room(c, "temperature=32", "REM"))
_row("conditions.room.cold", "Sleep efficiency in a room at 10 degrees, under bedding, against a cool one", lambda c: _in_room(c, "temperature=10", "efficiencyPercent"))

# ---------------------------------------------------------------- the night after a night


def _owing(context: RunContext, hours: float, name: str) -> float:
    """The mean of one figure over the nights that follow a night of so many hours in bed."""
    nights = engine.breathing_cohort(AGE, 30 if context.quick else 100, NOTHING, after=hours)
    return float(np.nanmean([_figure(night, name) for night in nights]))


def _short_against_full(context: RunContext, name: str) -> float:
    return _owing(context, 4, name) / _owing(context, 8, name)


_row("conditions.debt.deep_sleep", "Minutes of N3 in the first half of the night after four hours in bed, against after eight", lambda c: _short_against_full(c, "n3FirstHalfMinutes"))
_row("conditions.debt.onset", "Time to fall asleep on the night after four hours in bed, against after eight", lambda c: _short_against_full(c, "sleepOnsetLatencyMinutes"))
_row("conditions.debt.sleep", "Total sleep time on the night after four hours in bed, against after eight", lambda c: _short_against_full(c, "totalSleepMinutes"))

# The sleepers whose nights after are recorded for their slow waves: (seed, sex).
OWING = ((2081, "female"), (2082, "male"), (2083, "female"))


@suite.row("conditions.debt.slow_waves", "Slow wave activity (0.75 to 4.5 Hz) in NREM sleep on recordings of the night after four hours in bed, against after eight")
def _slow_wave_activity(context: RunContext) -> float:
    ratios = []
    for seed, sex in OWING[: 1 if context.quick else len(OWING)]:
        power = []
        for hours in (4.0, 8.0):
            night = bodily.recorded(seed, AGE, sex, "", ("F4-M1",), hours)
            power.append(bodily.band_power(night["signals"]["F4-M1"], night["rate"], night["truth"]["stages"], (0.75, 4.5), ("N2", "N3")))
        ratios.append(power[0] / power[1])
    return float(np.mean(ratios))
