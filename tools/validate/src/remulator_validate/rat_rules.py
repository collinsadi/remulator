"""A rat's scoring rules, applied a second time.

The engine gives every 4-second epoch of a rat's day a stage (W, NREM or REM) and the number of the
rule that decided it. This module does the same again, in other code, from the rules as
docs/science/rat.md states them, to what the engine says the rules read of the day: the tone of the
neck, the power of the slow waves and of theta at the parietal screw, a value a second of each, and
the spindles. Where the two agree on every epoch, the engine applies the rules as the page states
them.

    stages, rules = score(evidence)

`evidence` is the parsed JSON that the rat command writes with --evidence. Its own `stages` and
`rules` are the engine's answers and are not read here. Where the rules draw their lines is the
page's, written out below; the evidence carries the lines the engine drew, and they must be the same.
"""

import math
from typing import Any

import numpy as np

# Where the rules draw their lines, as the page gives them.
RAISED_TIMES = 1.5  # the neck's tone is raised above this many times its tone in NREM sleep
SLACK_TIMES = 0.6  # the neck is slack below this many times its tone in NREM sleep
THETA_OVER = 1.0  # theta outweighs the slow waves where its power is over this many times theirs

W, NREM, REM = "W", "NREM", "REM"


def _check_lines(evidence: dict[str, Any]) -> None:
    for name, ours in (("raised", RAISED_TIMES), ("slack", SLACK_TIMES), ("thetaOver", THETA_OVER)):
        if evidence[name] != ours:
            raise ValueError(f"the engine draws the line '{name}' at {evidence[name]}, and the page at {ours}")


def _epochs_with_spindles(evidence: dict[str, Any], epochs: int, epoch: int) -> np.ndarray:
    """Whether any of a spindle falls in each epoch."""
    touched = np.zeros(epochs, dtype=bool)
    for start, seconds in zip(evidence["spindles"]["start"], evidence["spindles"]["seconds"], strict=True):
        end = start + seconds
        # Epoch k runs from k * epoch up to (k + 1) * epoch; the spindle is in it if it starts before
        # the epoch ends and ends after the epoch starts.
        first = math.floor(start / epoch)
        last = math.ceil(end / epoch) - 1
        touched[max(first, 0) : min(last, epochs - 1) + 1] = True
    return touched


def score(evidence: dict[str, Any]) -> tuple[list[str], list[int]]:
    """The stage of each epoch of the day, and the number of the rule that decided it."""
    _check_lines(evidence)
    epoch = int(evidence["epochSeconds"])
    epochs = int(evidence["seconds"]) // epoch
    raised_above = RAISED_TIMES * evidence["sleepTone"]
    slack_below = SLACK_TIMES * evidence["sleepTone"]
    tone, slow, theta = evidence["tone"], evidence["slow"], evidence["theta"]
    spindles = _epochs_with_spindles(evidence, epochs, epoch)

    stages: list[str] = []
    rules: list[int] = []
    for k in range(epochs):
        seconds = range(k * epoch, (k + 1) * epoch)
        raised = sum(1 for t in seconds if tone[t] > raised_above)
        slack = sum(1 for t in seconds if tone[t] < slack_below)
        slow_power = 0.0
        theta_power = 0.0
        for t in seconds:
            slow_power += slow[t]
            theta_power += theta[t]
        theta_runs = theta_power > THETA_OVER * slow_power

        # More than half the epoch: of four seconds, three or four.
        if raised * 2 > epoch:
            stage, rule = W, 0 if theta_runs else 1
        elif not theta_runs:
            stage, rule = NREM, 2
        elif spindles[k]:
            stage, rule = NREM, 3
        elif slack * 2 > epoch:
            stage, rule = REM, 4
        else:
            stage, rule = W, 5
        stages.append(stage)
        rules.append(rule)
    return stages, rules
