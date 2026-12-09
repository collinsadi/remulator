"""Rows of the conditions suite: does what happens to a sleeper do to them what it does to people?

A sound in the night comes first. Laboratories that study noise play recorded sounds to people
asleep, one every few minutes, and count how the epochs after each were scored. The same is
done here: sounds of four loudnesses are played to simulated nights, a moment with no sound is
looked at between each two, and the shares are compared with what those laboratories report.
"""

from typing import Any

from .. import engine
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
