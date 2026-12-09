"""Rows of the mechanisms suite: does a group of neurons, turned down or up, do to a night what is known of it?

Five groups can each be set to a level between none and twice what a healthy sleeper has: orexin,
wake tone (the groups that make noradrenaline, serotonin and histamine), the preoptic group,
adenosine and the clock. A level changes named parameters of the one engine, by a table for less
and a table for more.

First, what must hold of any model of this kind. With every group at its healthy level the
nights are the nights with no level set. Narcolepsy is given by the table of orexin gone, so its
nights are those nights. And with no clock, a clock that a journey left behind costs nothing.

Then each group is held to what was read of it: of people or animals who lost it, or of what
acts on it. Where a source gives a direction and no amount, the number is this project's own
floor, and its target says so.

Last, that a strip is a dial and not a switch: one figure of the night is followed through five
levels of each group, and must move the same way at every step.

Sleepers are 35, half of them women. Every comparison is with the same sleepers' own nights.
"""

from typing import Any

import numpy as np

from .. import engine
from .registry import REGISTRY, RunContext

suite = REGISTRY.suite("mechanisms")

AGE = 35
GROUPS = ("orexin", "wake-tone", "preoptic", "adenosine", "clock")
# Every group as a healthy sleeper has it, said outright.
HEALTHY = ",".join(f"{group}:1" for group in GROUPS)
# The levels a strip is followed through.
STEPS = (0.0, 0.5, 1.0, 1.5, 2.0)
# A day moved forward by six hours, as the conditions suite gives it.
JOURNEY = "jet-lag:1.0000"


def _nights(context: RunContext, levels: str = HEALTHY, conditions: str = "", nights: int = 0) -> list[dict[str, Any]]:
    """The nights of sleepers of 35 with groups at the levels said, and every other group as it is."""
    return engine.breathing_cohort(AGE, nights or (30 if context.quick else 100), conditions, levels=levels)


def _figure(night: dict[str, Any], name: str) -> float:
    """One figure of a night: of its sleep report, of its stages (as "N3", "N3 minutes"), or of its signs."""
    if name in ("N1", "N2", "N3", "REM"):
        return float(night["summary"]["stagePercent"][("N1", "N2", "N3", "REM").index(name)])
    if name in ("N3 minutes", "REM minutes"):
        return float(night["summary"]["stageMinutes"][3 if name.startswith("N3") else 4])
    if name == "awakenings an hour":
        return float(night["summary"]["awakenings"]) / (float(night["summary"]["totalSleepMinutes"]) / 60 or float("nan"))
    value = night["summary"].get(name, night["signs"].get(name, night.get(name)))
    return float("nan") if value is None else float(value)


def _mean(context: RunContext, name: str, levels: str = HEALTHY, conditions: str = "") -> float:
    """The mean of one figure over the nights with groups at the levels said."""
    return float(np.nanmean([_figure(night, name) for night in _nights(context, levels, conditions)]))


def _against(context: RunContext, levels: str, name: str) -> float:
    """The mean of one figure with groups at the levels said, against the same sleepers with every group as it is."""
    return _mean(context, name, levels) / _mean(context, name)


def _same(one: list[dict[str, Any]], other: list[dict[str, Any]]) -> float:
    """Of the nights of two studies of the same sleepers, the share that are the same night in both."""
    if len(one) != len(other) or not one:
        return float("nan")
    return sum(1 for a, b in zip(one, other, strict=True) if (a["seed"], a["checksum"]) == (b["seed"], b["checksum"])) / len(one)


def _row(id: str, metric: str, measure: Any) -> None:
    suite.row(id, metric)(measure)


# ---------------------------------------------------------------- what must hold of the model


@suite.row("mechanisms.healthy.same_nights", "Nights with every group at its healthy level that are the nights with no level set")
def _healthy(context: RunContext) -> float:
    return _same(_nights(context), _nights(context, ""))


@suite.row("mechanisms.orexin.is_narcolepsy", "Nights with no orexin that are the same sleepers' nights of narcolepsy at its most severe")
def _is_narcolepsy(context: RunContext) -> float:
    return _same(_nights(context, "orexin:0"), _nights(context, "", "narcolepsy:1.0000"))


@suite.row("mechanisms.clock.no_journey", "Nights after a day moved forward by six hours that, with no clock, are the nights at home with no clock")
def _no_journey(context: RunContext) -> float:
    return _same(_nights(context, "clock:0", JOURNEY), _nights(context, "clock:0"))


# ---------------------------------------------------------------- orexin


@suite.row("mechanisms.orexin.early_rem", "Nights with no orexin on which REM sleep comes within 15 minutes of falling asleep")
def _early_rem(context: RunContext) -> float:
    nights = _nights(context, "orexin:0", nights=300)
    return sum(1 for night in nights if (night["summary"]["remLatencyMinutes"] or 1e9) <= 15) / len(nights)


_row("mechanisms.orexin.broken", "Awakenings in a night with no orexin, against the same sleepers", lambda c: _against(c, "orexin:0", "awakenings"))

# ---------------------------------------------------------------- wake tone

_row("mechanisms.wake_tone.rem", "Minutes of REM sleep with wake tone doubled, against the same sleepers", lambda c: _against(c, "wake-tone:2", "REM minutes"))
_row("mechanisms.wake_tone.onset", "Time to fall asleep with wake tone doubled, against the same sleepers", lambda c: _against(c, "wake-tone:2", "sleepOnsetLatencyMinutes"))

# ---------------------------------------------------------------- the preoptic group

_row("mechanisms.preoptic.sleep_kept", "Total sleep time with the preoptic group gone, against the same sleepers", lambda c: _against(c, "preoptic:0", "totalSleepMinutes"))
_row("mechanisms.preoptic.broken", "Awakenings an hour of sleep with the preoptic group gone, against the same sleepers", lambda c: _against(c, "preoptic:0", "awakenings an hour"))


@suite.row("mechanisms.preoptic.still_sleeps", "Nights with the preoptic group gone on which the sleeper still sleeps an hour or more")
def _still_sleeps(context: RunContext) -> float:
    nights = _nights(context, "preoptic:0")
    return sum(1 for night in nights if night["summary"]["totalSleepMinutes"] >= 60) / len(nights)


# ---------------------------------------------------------------- adenosine

_row("mechanisms.adenosine.onset_less", "Time to fall asleep with adenosine's signal at half, against the same sleepers", lambda c: _against(c, "adenosine:0.5", "sleepOnsetLatencyMinutes"))
_row("mechanisms.adenosine.deep_less", "N3 as a share of sleep with adenosine's signal at half, against the same sleepers", lambda c: _against(c, "adenosine:0.5", "N3"))
_row("mechanisms.adenosine.deep_more", "Minutes of N3 in the first half of the night with adenosine doubled, against the same sleepers", lambda c: _against(c, "adenosine:2", "n3FirstHalfMinutes"))
_row("mechanisms.adenosine.onset_more", "Time to fall asleep with adenosine doubled, against the same sleepers", lambda c: _against(c, "adenosine:2", "sleepOnsetLatencyMinutes"))

# ---------------------------------------------------------------- the clock


def _lost(context: RunContext, clock: float) -> float:
    """The sleep a day moved forward by six hours costs, in minutes, with the clock at a level."""
    return _mean(context, "totalSleepMinutes", f"clock:{clock:g}") - _mean(context, "totalSleepMinutes", f"clock:{clock:g}", JOURNEY)


_row("mechanisms.clock.journey_more", "Sleep lost to a day moved forward by six hours with the clock doubled, against with the clock as it is", lambda c: _lost(c, 2) / _lost(c, 1))

# ---------------------------------------------------------------- a strip is a dial


def _steps(context: RunContext, group: str, name: str, rises: bool) -> float:
    """Of the four steps from none to twice of one group, the share at which a figure moves the way it should."""
    course = [_mean(context, name, f"{group}:{level:g}") for level in STEPS]
    moved = [later > earlier if rises else later < earlier for earlier, later in zip(course, course[1:], strict=False)]
    return sum(moved) / len(moved)


_row("mechanisms.orexin.graded", "Steps of orexin from none to twice at which awakenings fall", lambda c: _steps(c, "orexin", "awakenings", False))
_row("mechanisms.wake_tone.graded", "Steps of wake tone from none to twice at which the time to fall asleep rises", lambda c: _steps(c, "wake-tone", "sleepOnsetLatencyMinutes", True))
_row("mechanisms.preoptic.graded", "Steps of the preoptic group from none to twice at which total sleep time rises", lambda c: _steps(c, "preoptic", "totalSleepMinutes", True))
_row("mechanisms.adenosine.graded", "Steps of adenosine from none to twice at which minutes of N3 rise", lambda c: _steps(c, "adenosine", "N3 minutes", True))
_row("mechanisms.clock.graded", "Steps of the clock from none to twice at which the time to fall asleep rises", lambda c: _steps(c, "clock", "sleepOnsetLatencyMinutes", True))
