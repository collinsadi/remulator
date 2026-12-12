"""A rat's scoring rules applied a second time, on hand-made days. No engine is needed.

Each day is a few epochs of four seconds. Unless a test says otherwise the rat's neck holds its tone
of NREM sleep, theta is weak beside the slow waves, and there are no spindles. Every rule, 0 to 5, has a
test of its own, and so has each line the rules draw.
"""

import pytest

from remulator_validate import rat_rules

EPOCH = 4
SLEEP_TONE = 6.0
RAISED, QUIET, SLACK = 12.0, 6.0, 2.0  # the neck's tone, in microvolts
SLOW, THETA = 1000.0, 50.0  # power in each band in a second of NREM sleep, in µV²


def day(epochs, *, tone=(), theta=(), spindles=()):
    """The evidence of a day of `epochs` epochs.

    `tone` and `theta` are (first second, one past the last, value): the neck's tone, and theta's
    power in place of the slow waves' (the slow waves then fall to a tenth of it). `spindles` are
    (start, seconds).
    """
    seconds = epochs * EPOCH
    tones = [QUIET] * seconds
    slow = [SLOW] * seconds
    thetas = [THETA] * seconds
    for first, end, value in tone:
        tones[first:end] = [value] * (end - first)
    for first, end, value in theta:
        thetas[first:end] = [value] * (end - first)
        slow[first:end] = [value / 10] * (end - first)
    return {
        "seconds": seconds,
        "epochSeconds": EPOCH,
        "sleepTone": SLEEP_TONE,
        "raised": rat_rules.RAISED_TIMES,
        "slack": rat_rules.SLACK_TIMES,
        "thetaOver": rat_rules.THETA_OVER,
        "tone": tones,
        "slow": slow,
        "theta": thetas,
        "spindles": {"start": [start for start, _ in spindles], "seconds": [length for _, length in spindles]},
    }


def scored(evidence):
    stages, rules = rat_rules.score(evidence)
    return list(zip(stages, rules, strict=True))


def test_nrem_when_theta_is_weak_beside_the_slow_waves_and_the_neck_is_not_raised():
    assert scored(day(2)) == [("NREM", 2), ("NREM", 2)]


def test_wake_when_the_neck_is_raised_for_more_than_half_the_epoch():
    assert scored(day(2, tone=[(1, 4, RAISED), (4, 6, RAISED)])) == [("W", 1), ("NREM", 2)]


def test_wake_with_theta_when_the_rat_is_up_and_about():
    assert scored(day(1, tone=[(0, 4, RAISED)], theta=[(0, 4, 500.0)])) == [("W", 0)]


def test_rem_when_theta_runs_and_the_neck_is_slack():
    assert scored(day(1, tone=[(0, 3, SLACK)], theta=[(0, 4, 1000.0)])) == [("REM", 4)]


def test_the_stage_before_rem_is_nrem_while_spindles_come():
    evidence = day(2, tone=[(0, 8, SLACK)], theta=[(0, 8, 600.0)], spindles=[(3.5, 0.6)])
    # The spindle reaches into the second epoch, so both are the stage before REM.
    assert scored(evidence) == [("NREM", 3), ("NREM", 3)]


def test_a_spindle_that_ends_where_an_epoch_starts_is_not_in_it():
    evidence = day(2, tone=[(0, 8, SLACK)], theta=[(0, 8, 600.0)], spindles=[(3.0, 1.0)])
    assert scored(evidence) == [("NREM", 3), ("REM", 4)]


def test_wake_when_theta_runs_and_the_neck_is_neither_slack_nor_raised_for_long():
    assert scored(day(1, tone=[(0, 2, RAISED)], theta=[(0, 4, 500.0)])) == [("W", 5)]


def test_half_the_epoch_is_not_more_than_half():
    assert scored(day(1, tone=[(0, 2, RAISED)])) == [("NREM", 2)]
    assert scored(day(1, tone=[(0, 2, SLACK)], theta=[(0, 4, 1000.0)])) == [("W", 5)]


def test_the_lines_are_drawn_from_the_tone_of_nrem_sleep():
    just_raised = rat_rules.RAISED_TIMES * SLEEP_TONE + 0.01
    just_slack = rat_rules.SLACK_TIMES * SLEEP_TONE - 0.01
    assert scored(day(1, tone=[(0, 4, just_raised)])) == [("W", 1)]
    assert scored(day(1, tone=[(0, 4, rat_rules.RAISED_TIMES * SLEEP_TONE)])) == [("NREM", 2)]
    assert scored(day(1, tone=[(0, 4, just_slack)], theta=[(0, 4, 1000.0)])) == [("REM", 4)]
    assert scored(day(1, tone=[(0, 4, rat_rules.SLACK_TIMES * SLEEP_TONE)], theta=[(0, 4, 1000.0)])) == [("W", 5)]


def test_theta_runs_only_over_its_line():
    evidence = day(1, tone=[(0, 4, SLACK)])
    line = rat_rules.THETA_OVER * 100
    evidence["slow"] = [100.0] * 4
    evidence["theta"] = [line] * 4
    assert scored(evidence) == [("NREM", 2)]
    evidence["theta"] = [line, line, line, line + 0.5]
    assert scored(evidence) == [("REM", 4)]


def test_each_epoch_is_scored_from_its_own_seconds():
    evidence = day(3, tone=[(8, 12, RAISED)])
    assert scored(evidence)[:2] == scored(day(2))


def test_the_engine_s_answers_are_not_read():
    evidence = day(2)
    answered = {**evidence, "stages": ["REM", "REM"], "rules": [4, 4]}
    assert rat_rules.score(answered) == rat_rules.score(evidence)


def test_a_line_drawn_elsewhere_is_refused():
    with pytest.raises(ValueError, match="raised"):
        rat_rules.score({**day(1), "raised": 2.0})
