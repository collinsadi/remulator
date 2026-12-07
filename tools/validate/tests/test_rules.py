"""The scoring rules applied a second time, on hand-made nights. No engine is needed.

Each night is a few epochs of 30 seconds. Unless a test says otherwise the sleeper shows alpha, is
asleep with the eyes closed and still, holds high chin tone, and nothing happens. Every rule, 0 to
13, has a test of its own, and so has each part of how wake is read in a sleeper who shows no alpha.
"""

import pytest

from remulator_validate import rules

EPOCH = 30
LOW, HIGH = 1.0, 10.0  # chin tone, in microvolts


def table(names, rows):
    """A table of events, as the evidence holds it."""
    return {"names": list(names), "count": len(rows), "columns": {name: [float(row[i]) for row in rows] for i, name in enumerate(names)}}


def track(seconds, spans, on=1.0, off=0.0):
    """One value a second: `on` inside the spans (first second, one past the last), `off` elsewhere."""
    values = [off] * seconds
    for first, end in spans:
        values[first:end] = [on] * (end - first)
    return values


def night(
    epochs,
    *,
    strength=1.0,
    alpha=(),
    alpha_level=1.0,
    eyes_open=(),
    low_tone=(),
    waves=(),
    spindles=(),
    vertex_waves=(),
    rapid=(),
    glances=(),
    rolls=(),
    arousals=(),
):
    """The evidence of a night of `epochs` epochs, followed by one more with low chin tone in which nothing happens.

    Low tone is the level the chin falls to when it is slack, which the evidence gives. `alpha`,
    `eyes_open` and `low_tone` are spans of whole seconds; the times of events are
    in seconds from the start of the night. `waves` are (start, duration, microvolts). `spindles`
    and `vertex_waves` are starts; a spindle is a second long and 20 microvolts high. `rapid` and
    `glances` are starts of eye movements of 10 degrees, or (start, dx, dy). `rolls` are (start,
    duration). `arousals` are starts of arousals of 5 seconds, or (start, duration).
    """
    seconds = (epochs + 1) * EPOCH
    movements = [(start, duration, rules.ROLL, 8.0, 0.0) for start, duration in rolls]
    for kind, items in ((rules.RAPID, rapid), (rules.GLANCE, glances)):
        movements += [(item, 0.05, kind, 10.0, 0.0) if isinstance(item, float) else (item[0], 0.05, kind, item[1], item[2]) for item in items]
    return {
        "alphaStrength": strength,
        "slackTone": LOW,
        "alpha": track(seconds, alpha, on=alpha_level),
        "eyesOpen": track(seconds, eyes_open),
        "tone": track(seconds, [*low_tone, (epochs * EPOCH, seconds)], on=LOW, off=HIGH),
        "slowWaves": table(("start", "duration", "amplitude"), list(waves)),
        "spindles": table(("start", "duration", "amplitude"), [(start, 1.0, 20.0) for start in spindles]),
        "vertexWaves": table(("start", "duration", "amplitude"), [(start, 0.2, 50.0) for start in vertex_waves]),
        "eyeMovements": table(("start", "duration", "kind", "dx", "dy"), sorted(movements)),
        "arousals": table(("start", "duration"), [(item, 5.0) if isinstance(item, float) else item for item in arousals]),
    }


def slow_waves(epoch, count, microvolts=100.0):
    """So many slow waves of one second each in an epoch, three seconds apart. The last ends 21 seconds in at most."""
    return [(epoch * EPOCH + 2.0 + 3.0 * i, 1.0, microvolts) for i in range(count)]


def staged(evidence, epochs):
    """The stage and the rule number of the first epochs of a night."""
    stages, numbers, _ = rules.score(evidence)
    return list(zip(stages, numbers, strict=True))[:epochs]


def scored(evidence):
    """For each arousal of a night, 1 if it is scored."""
    return rules.score(evidence)[2]


# ---------------------------------------------------------------- what comes back


def test_a_night_comes_back_as_a_stage_and_a_rule_for_each_epoch_and_a_mark_for_each_arousal():
    stages, numbers, marks = rules.score(night(3, spindles=[5.0], arousals=[50.0, (70.0, 2.0)]))

    assert stages == ["N2", "N2", "N1", "N1"]
    assert numbers == [3, 4, 2, 2]
    assert marks == [1, 0]


def test_the_engine_s_own_answers_in_the_evidence_are_not_read():
    evidence = night(2, spindles=[5.0])
    answered = {**evidence, "stages": ["W", "W", "W"], "rules": [0, 0, 0], "arousalScored": [], "slowWaveReadsLarger": 30}

    assert rules.score(answered) == rules.score(evidence)


def test_evidence_made_with_another_allowance_for_slow_waves_is_refused():
    with pytest.raises(ValueError, match="25 microvolts"):
        rules.score({**night(1), "slowWaveReadsLarger": 25})


# ---------------------------------------------------------------- rule 0, and the signs of wake


def test_rule_0_alpha_in_more_than_half_the_epoch_is_wake():
    evidence = night(2, alpha=[(0, 16), (30, 45)])

    # 16 seconds of alpha are W; 15 are not, and the epoch after wake is N1.
    assert staged(evidence, 2) == [("W", 0), ("N1", 1)]


def test_rule_0_open_eyes_are_wake_with_alpha_or_without():
    assert staged(night(1, eyes_open=[(0, 16)]), 1) == [("W", 0)]
    assert staged(night(1, strength=0.12, eyes_open=[(0, 16)]), 1) == [("W", 0)]


def test_alpha_shows_from_three_tenths_of_what_the_usual_sleeper_shows():
    faint = night(1, strength=0.6, alpha=[(0, 30)], alpha_level=0.45)  # 0.27 on the trace
    strong = night(1, strength=1.5, alpha=[(0, 30)], alpha_level=0.25)  # 0.375 on the trace

    assert staged(faint, 1) == [("N1", 1)]
    assert staged(strong, 1) == [("W", 0)]


def test_a_sleeper_without_alpha_is_awake_from_the_start_until_the_eyes_first_roll():
    # Alpha is on the track all night, but this sleeper's does not show. The eyes roll from second 32.
    evidence = night(2, strength=0.12, alpha=[(0, 60)], rolls=[(32.0, 3.0)])

    assert staged(evidence, 2) == [("W", 0), ("N1", 1)]


@pytest.mark.parametrize(
    ("sign", "second_epoch"),
    [
        ({"vertex_waves": [32.0]}, ("N1", 1)),
        ({"spindles": [32.0]}, ("N2", 3)),
        ({"waves": [(32.0, 1.0, 60.0)]}, ("N2", 3)),
        ({"rapid": [32.0], "low_tone": [(32, 33)]}, ("N1", 1)),
    ],
)
def test_without_alpha_a_vertex_wave_a_spindle_a_large_slow_wave_or_an_eye_movement_with_the_chin_slack_shows_sleep(sign, second_epoch):
    evidence = night(2, strength=0.12, **sign)

    assert staged(evidence, 2) == [("W", 0), second_epoch]


def test_without_alpha_a_quick_eye_movement_wakes_the_sleeper_while_the_chin_is_not_slack():
    asleep_then_a_glance = night(3, strength=0.12, rolls=[(2.0, 2.0)], glances=[35.0])
    asleep_then_a_rapid_one = night(3, strength=0.12, rolls=[(2.0, 2.0)], rapid=[35.0])
    too_small_to_see = night(3, strength=0.12, rolls=[(2.0, 2.0)], glances=[(35.0, 2.9, 0.0)])

    # Awake from second 35, and for as long as nothing shows sleep again.
    assert staged(asleep_then_a_glance, 3) == [("N1", 1), ("W", 0), ("W", 0)]
    assert staged(asleep_then_a_rapid_one, 3) == [("N1", 1), ("W", 0), ("W", 0)]
    assert staged(too_small_to_see, 3) == [("N1", 1), ("N1", 1), ("N1", 1)]


def test_without_alpha_open_eyes_wake_the_sleeper_and_wake_goes_on_after_they_close():
    evidence = night(3, strength=0.12, rolls=[(2.0, 2.0)], eyes_open=[(40, 41)])

    assert staged(evidence, 3) == [("N1", 1), ("W", 0), ("W", 0)]


def test_without_alpha_the_last_sign_in_a_second_decides_it():
    # A glance and the start of a roll in second 15. Whichever comes later says what the second shows.
    glance_then_roll = night(1, strength=0.12, glances=[15.2], rolls=[(15.7, 2.0)])
    roll_then_glance = night(1, strength=0.12, rolls=[(15.2, 2.0)], glances=[15.7])

    assert staged(glance_then_roll, 1) == [("N1", 1)]  # awake for 15 seconds, which is not more than half
    assert staged(roll_then_glance, 1) == [("W", 0)]


def test_without_alpha_a_roll_shows_sleep_at_its_start_only():
    # The eyes roll from 10.5 to 14.5 seconds. A glance at 11.5 wakes the sleeper, rolling eyes or not.
    evidence = night(1, strength=0.12, rolls=[(10.5, 4.0)], glances=[11.5])

    assert staged(evidence, 1) == [("W", 0)]


def test_without_alpha_open_eyes_are_wake_whatever_else_starts_in_the_second():
    # The eyes are open in second 20, and a roll starts in it. The sleeper stays awake until the next roll.
    evidence = night(2, strength=0.12, eyes_open=[(20, 21)], rolls=[(20.5, 2.0), (40.0, 2.0)])

    assert staged(evidence, 2) == [("W", 0), ("N1", 1)]


# ---------------------------------------------------------------- rules 1 to 5


def test_rule_1_n1_when_wake_no_longer_shows_and_until_something_marks_another_stage():
    evidence = night(3, alpha=[(0, 30)])

    assert staged(evidence, 3) == [("W", 0), ("N1", 1), ("N1", 1)]


def test_rule_1_an_arousal_that_interrupts_no_n2_leaves_it():
    evidence = night(2, arousals=[35.0])

    assert staged(evidence, 2) == [("N1", 1), ("N1", 1)]


def test_rule_2_an_arousal_turns_n2_into_n1_until_the_next_spindle():
    evidence = night(4, spindles=[5.0, 95.0], arousals=[35.0])

    assert staged(evidence, 4) == [("N2", 3), ("N1", 2), ("N1", 2), ("N2", 3)]


def test_rule_2_an_arousal_in_an_n3_epoch_leaves_n1_behind_it():
    evidence = night(2, waves=slow_waves(0, 7), arousals=[25.0])

    assert staged(evidence, 2) == [("N3", 6), ("N1", 2)]


def test_rule_3_a_spindle_in_the_first_half_begins_n2():
    evidence = night(2, spindles=[40.0])

    assert staged(evidence, 2) == [("N1", 1), ("N2", 3)]


def test_rule_3_a_spindle_in_the_second_half_begins_n2_for_the_next_epoch():
    evidence = night(3, spindles=[20.0])

    assert staged(evidence, 3) == [("N1", 1), ("N2", 3), ("N2", 4)]


def test_rule_3_when_n2_begins_again_inside_an_epoch():
    # N2 for 5 seconds, an arousal, N1 for 4 seconds, a spindle, N2 for 21 seconds.
    evidence = night(2, spindles=[5.0, 39.0], arousals=[35.0])

    assert staged(evidence, 2) == [("N2", 3), ("N2", 3)]


def test_rule_3_after_an_arousal_and_then_a_k_complex_in_an_n3_epoch():
    evidence = night(3, waves=[*slow_waves(0, 7), (27.0, 1.0, 100.0)], arousals=[25.0])

    assert staged(evidence, 3) == [("N3", 6), ("N2", 3), ("N2", 4)]


def test_rule_4_n2_goes_on_from_an_epoch_of_n2():
    evidence = night(3, spindles=[5.0])

    assert staged(evidence, 3) == [("N2", 3), ("N2", 4), ("N2", 4)]


def test_rule_4_an_arousal_late_in_the_epoch_leaves_it_n2_and_the_next_n1():
    evidence = night(3, spindles=[5.0], arousals=[50.0])

    assert staged(evidence, 3) == [("N2", 3), ("N2", 4), ("N1", 2)]


def test_rule_5_the_first_epoch_after_n3_only():
    evidence = night(3, waves=slow_waves(0, 7))

    assert staged(evidence, 3) == [("N3", 6), ("N2", 5), ("N2", 4)]


# ---------------------------------------------------------------- rule 6


def test_rule_6_slow_waves_over_a_fifth_of_the_epoch_are_n3():
    evidence = night(2, waves=[*slow_waves(0, 7), *slow_waves(1, 5)])

    # Seven seconds of 30 are N3; five are not.
    assert staged(evidence, 2) == [("N3", 6), ("N2", 5)]


def test_a_slow_wave_counts_for_n3_from_45_microvolts_as_drawn_which_read_as_75():
    assert staged(night(1, waves=slow_waves(0, 7, microvolts=45.0)), 1) == [("N3", 6)]
    assert staged(night(1, waves=slow_waves(0, 7, microvolts=44.0)), 1) == [("N1", 1)]


def test_a_slow_wave_counts_for_the_part_of_it_that_lies_in_the_epoch():
    # Five seconds of waves in each epoch, and a wave of two seconds across the line between them:
    # half a second of it lies in epoch 0 (5.5 seconds, not N3) and the rest in epoch 1 (6.5 seconds, N3).
    evidence = night(2, waves=[*slow_waves(0, 5), (29.5, 2.0, 100.0), *slow_waves(1, 5)])

    assert staged(evidence, 2) == [("N2", 3), ("N3", 6)]


# ---------------------------------------------------------------- rules 7 to 9


def test_rule_7_quick_eye_movements_in_low_tone_are_definite_r():
    assert staged(night(1, low_tone=[(0, 30)], rapid=[10.0]), 1) == [("R", 7)]
    # A scorer cannot tell a glance from a rapid eye movement: with the chin slack it counts the same.
    assert staged(night(1, low_tone=[(0, 30)], glances=[10.0]), 1) == [("R", 7)]


def test_a_quick_eye_movement_shows_from_3_degrees():
    assert staged(night(1, low_tone=[(0, 30)], rapid=[(10.0, 3.0, 0.0)]), 1) == [("R", 7)]
    assert staged(night(1, low_tone=[(0, 30)], rapid=[(10.0, 2.9, 0.0)]), 1) == [("N1", 1)]
    assert staged(night(1, low_tone=[(0, 30)], rapid=[(10.0, 2.4, 2.4)]), 1) == [("R", 7)]  # sideways and upward together


def test_rule_7_needs_low_tone_in_the_second_of_the_eye_movement_and_for_more_than_half_the_epoch():
    at_high_tone = night(1, low_tone=[(0, 20)], rapid=[25.0])
    half_low = night(1, low_tone=[(0, 15)], rapid=[10.0])

    assert staged(at_high_tone, 1) == [("N1", 1)]
    assert staged(half_low, 1) == [("N1", 1)]


def test_rule_7_an_arousal_and_rolling_eyes_do_not_take_definite_r_away_but_they_end_r_there():
    evidence = night(2, low_tone=[(0, 60)], rapid=[10.0], arousals=[15.0], rolls=[(20.0, 2.0)])
    without_the_roll = night(2, low_tone=[(0, 60)], rapid=[10.0], arousals=[15.0])

    assert staged(evidence, 2) == [("R", 7), ("N1", 11)]
    assert staged(without_the_roll, 2) == [("R", 7), ("R", 8)]


def test_rule_8_r_runs_on_without_eye_movements_and_through_an_arousal():
    evidence = night(3, low_tone=[(0, 90)], rapid=[10.0], arousals=[65.0])

    assert staged(evidence, 3) == [("R", 7), ("R", 8), ("R", 8)]


def test_rule_9_r_reaches_back_over_quiet_epochs_with_low_tone():
    evidence = night(4, low_tone=[(30, 120)], spindles=[5.0], rapid=[100.0])

    assert staged(evidence, 4) == [("N2", 3), ("R", 9), ("R", 9), ("R", 7)]


def test_rule_9_stops_at_an_epoch_that_follows_a_spindle_late_in_the_one_before():
    evidence = night(4, low_tone=[(30, 120)], spindles=[20.0], rapid=[100.0])

    assert staged(evidence, 4) == [("N1", 1), ("N2", 3), ("R", 9), ("R", 7)]


def test_rule_9_does_not_start_from_an_epoch_whose_first_event_is_an_arousal():
    evidence = night(3, low_tone=[(0, 90)], rapid=[70.0], arousals=[62.0])
    quiet = night(3, low_tone=[(0, 90)], rapid=[70.0])

    assert staged(evidence, 3) == [("N1", 1), ("N1", 1), ("R", 7)]
    assert staged(quiet, 3) == [("R", 9), ("R", 9), ("R", 7)]


def test_rule_9_stops_at_an_epoch_in_which_the_eyes_roll():
    in_the_epoch_before = night(3, low_tone=[(0, 90)], rapid=[70.0], rolls=[(40.0, 2.0)])
    ended_two_epochs_before = night(3, low_tone=[(0, 90)], rapid=[70.0], rolls=[(26.0, 2.5)])

    assert staged(in_the_epoch_before, 3) == [("N1", 1), ("N1", 1), ("R", 7)]
    assert staged(ended_two_epochs_before, 3) == [("N1", 1), ("R", 9), ("R", 7)]


# ---------------------------------------------------------------- rules 10 to 13


def test_rule_10_a_spindle_in_the_first_half_of_an_epoch_r_ran_into_ends_r_in_n2():
    evidence = night(3, low_tone=[(0, 90)], rapid=[10.0], spindles=[35.0])

    assert staged(evidence, 3) == [("R", 7), ("N2", 10), ("N2", 4)]


def test_rule_10_a_spindle_late_in_an_epoch_of_r_makes_the_next_epoch_n2():
    evidence = night(4, low_tone=[(0, 120)], rapid=[10.0], spindles=[50.0])

    assert staged(evidence, 4) == [("R", 7), ("R", 8), ("N2", 10), ("N2", 4)]


def test_rule_10_after_a_definite_r_epoch_whose_last_eye_movement_is_followed_by_a_spindle():
    evidence = night(2, low_tone=[(0, 60)], rapid=[10.0], spindles=[20.0])

    assert staged(evidence, 2) == [("R", 13), ("N2", 10)]


def test_rule_10_a_spindle_ends_r_whatever_the_eyes_do_once_the_chin_is_no_longer_slack_for_most_of_the_epoch():
    # Chin tone is low for 10 seconds of the second epoch, so the eye movement in it does not make
    # it an epoch judged alone, and the spindle in its first half ends R.
    evidence = night(2, low_tone=[(0, 30), (40, 50)], rapid=[10.0, 45.0], spindles=[35.0])

    assert staged(evidence, 2) == [("R", 7), ("N2", 10)]


def test_after_the_last_eye_movement_of_definite_r_an_arousal_interrupts_the_n2_a_spindle_began():
    # A spindle after the last eye movement hands on N2. An arousal after that spindle interrupts
    # it as anywhere: the next epoch is N1 by rule 2, with rolling eyes or without.
    with_rolling_eyes = night(2, low_tone=[(0, 60)], rapid=[5.0], spindles=[10.0], arousals=[20.0], rolls=[(25.0, 2.0)])
    without = night(2, low_tone=[(0, 60)], rapid=[5.0], spindles=[10.0], arousals=[20.0])

    assert staged(with_rolling_eyes, 2) == [("R", 13), ("N1", 2)]
    assert staged(without, 2) == [("R", 13), ("N1", 2)]


def test_an_arousal_before_the_last_eye_movement_of_definite_r_changes_nothing():
    evidence = night(2, low_tone=[(0, 60)], spindles=[3.0], arousals=[12.0], rolls=[(14.0, 2.0)], rapid=[22.0])

    assert staged(evidence, 2) == [("R", 13), ("R", 8)]


def test_rule_11_r_ends_in_n1_when_chin_tone_rises_and_n1_carries_the_rule_until_n2_begins():
    evidence = night(4, low_tone=[(0, 30)], rapid=[10.0], spindles=[100.0])

    assert staged(evidence, 4) == [("R", 7), ("N1", 11), ("N1", 11), ("N2", 3)]


def test_rule_11_r_ends_in_n1_when_the_eyes_roll_after_an_arousal():
    evidence = night(2, low_tone=[(0, 60)], rapid=[10.0], arousals=[35.0], rolls=[(47.0, 2.0)])

    assert staged(evidence, 2) == [("R", 7), ("N1", 11)]


@pytest.mark.parametrize(
    ("roll", "second_epoch"),
    [
        ((54.5, 1.0), ("N1", 11)),  # starts 19.5 seconds after the arousal
        ((55.5, 1.0), ("R", 8)),  # starts 20.5 seconds after it
        ((33.0, 3.0), ("N1", 11)),  # under way as the arousal starts
        ((31.0, 3.0), ("R", 8)),  # over a second before it starts
    ],
)
def test_the_eyes_roll_after_an_arousal_if_they_roll_within_20_seconds_of_its_start(roll, second_epoch):
    evidence = night(2, low_tone=[(0, 60)], rapid=[10.0], arousals=[35.0], rolls=[roll])

    assert staged(evidence, 2) == [("R", 7), second_epoch]


def test_rule_12_n2_when_more_than_half_the_epoch_lies_between_spindles():
    evidence = night(1, low_tone=[(0, 30)], spindles=[2.0, 20.0], rapid=[25.0])

    assert staged(evidence, 1) == [("N2", 12)]


def test_rule_13_r_when_half_the_epoch_or_less_lies_between_spindles():
    ten_seconds_between = night(1, low_tone=[(0, 30)], spindles=[2.0, 12.0], rapid=[25.0])
    an_eye_movement_between = night(1, low_tone=[(0, 30)], spindles=[2.0, 20.0], rapid=[10.0])

    assert staged(ten_seconds_between, 1) == [("R", 13)]
    assert staged(an_eye_movement_between, 1) == [("R", 13)]


def test_rule_13_counts_as_definite_r_and_r_reaches_back_from_it():
    eye_movement_first = night(2, low_tone=[(0, 60)], rapid=[35.0], spindles=[50.0])
    spindle_first = night(2, low_tone=[(0, 60)], spindles=[32.0], rapid=[50.0])

    assert staged(eye_movement_first, 2) == [("R", 9), ("R", 13)]
    assert staged(spindle_first, 2) == [("N1", 1), ("R", 13)]


# ---------------------------------------------------------------- what counts, and what an epoch hands on


def test_a_k_complex_is_a_slow_wave_of_60_microvolts_and_a_spindle_needs_half_a_second_and_6_microvolts():
    short, faint, enough = night(1), night(1), night(1)
    short["spindles"] = table(("start", "duration", "amplitude"), [(5.0, 0.49, 20.0)])
    faint["spindles"] = table(("start", "duration", "amplitude"), [(5.0, 1.0, 5.9)])
    enough["spindles"] = table(("start", "duration", "amplitude"), [(5.0, 0.5, 6.0)])

    assert staged(night(1, waves=[(5.0, 1.0, 60.0)]), 1) == [("N2", 3)]
    assert staged(night(1, waves=[(5.0, 1.0, 59.0)]), 1) == [("N1", 1)]
    assert staged(short, 1) == [("N1", 1)]
    assert staged(faint, 1) == [("N1", 1)]
    assert staged(enough, 1) == [("N2", 3)]


def test_low_tone_is_counted_from_the_level_the_chin_falls_to_when_slack():
    # The slack level is 1.0, so low is up to 1.7. The eye movement is in a second of 1.7, then in one of 1.8.
    evidence = night(1, rapid=[10.0])
    evidence["tone"] = [1.7] * 30 + [10.0] * 30
    assert staged(evidence, 1) == [("R", 7)]
    evidence["tone"] = [1.8] * 30 + [10.0] * 30
    assert staged(evidence, 1) == [("N1", 1)]


def test_what_the_night_holds_later_does_not_move_what_low_tone_is():
    # Two minutes of far lower tone at the end: the first epoch is scored as it was without them.
    evidence = night(5, rapid=[10.0])
    evidence["tone"] = [1.8] * 30 + [10.0] * 30 + [0.2] * 120
    assert staged(evidence, 1) == [("N1", 1)]
    evidence["tone"] = [1.7] * 30 + [10.0] * 30 + [0.2] * 120
    assert staged(evidence, 1) == [("R", 7)]


def test_an_arousal_is_scored_if_it_lasts_3_seconds_and_no_wake_shows_in_the_10_seconds_before_it():
    evidence = night(8, alpha=[(92, 95)], arousals=[5.0, 100.5, 200.0, (230.0, 2.9), (260.0, 3.0)])

    # Too near the start of the record; alpha in the ten seconds before; scored; too short; long enough.
    assert scored(evidence) == [0, 0, 1, 0, 1]


def test_an_arousal_is_not_scored_within_10_seconds_of_the_end_of_another_scored_or_not():
    # The second begins 9 seconds after the first ends; the fourth 9 seconds after the third, which
    # was too short to be scored itself; the fifth a full 10 seconds after the fourth.
    evidence = night(8, arousals=[(60.0, 5.0), (74.0, 5.0), (120.0, 2.0), (131.0, 5.0), (146.0, 5.0)])

    assert scored(evidence) == [1, 0, 0, 0, 1]


def test_an_arousal_that_is_not_scored_does_not_turn_n2_into_n1():
    after_alpha = night(3, spindles=[5.0], alpha=[(62, 65)], arousals=[70.0])
    too_short = night(3, spindles=[5.0], arousals=[(70.0, 2.9)])
    scored_one = night(3, spindles=[5.0], arousals=[70.0])

    assert staged(after_alpha, 3) == [("N2", 3), ("N2", 4), ("N2", 4)]
    assert staged(too_short, 3) == [("N2", 3), ("N2", 4), ("N2", 4)]
    assert staged(scored_one, 3) == [("N2", 3), ("N2", 4), ("N1", 2)]


def test_a_k_complex_is_tied_to_an_arousal_that_starts_in_it_or_less_than_a_second_after_its_end():
    # A K-complex from 35 to 36 seconds, in N1. Tied, it begins no N2. Untied, it does, and the arousal ends it.
    during = night(2, waves=[(35.0, 1.0, 100.0)], arousals=[35.5])
    just_after = night(2, waves=[(35.0, 1.0, 100.0)], arousals=[36.5])
    later = night(2, waves=[(35.0, 1.0, 100.0)], arousals=[38.0])
    not_scored = night(2, waves=[(35.0, 1.0, 100.0)], arousals=[(36.5, 2.0)])

    assert staged(during, 2) == [("N1", 1), ("N1", 1)]
    assert staged(just_after, 2) == [("N1", 1), ("N1", 1)]
    assert staged(later, 2) == [("N1", 1), ("N1", 2)]
    assert staged(not_scored, 2) == [("N1", 1), ("N2", 3)]


def test_a_spindle_is_never_tied_to_an_arousal():
    evidence = night(2, spindles=[35.0], arousals=[36.5])

    # The spindle begins N2 and the arousal interrupts it.
    assert staged(evidence, 2) == [("N1", 1), ("N1", 2)]


def test_a_tied_k_complex_does_not_speak_against_r():
    in_definite_r = night(1, low_tone=[(0, 30)], rapid=[10.0], waves=[(15.0, 1.0, 100.0)], arousals=[16.5])
    tied = night(2, low_tone=[(0, 60)], rapid=[10.0], waves=[(35.0, 1.0, 100.0)], arousals=[36.5])
    untied = night(2, low_tone=[(0, 60)], rapid=[10.0], waves=[(35.0, 1.0, 100.0)], arousals=[39.0])

    assert staged(in_definite_r, 1) == [("R", 7)]
    assert staged(tied, 2) == [("R", 7), ("R", 8)]
    assert staged(untied, 2) == [("R", 7), ("N2", 10)]


def test_a_w_epoch_hands_on_n2_for_a_spindle_in_its_second_half_after_its_last_second_of_wake():
    after_the_wake = night(2, alpha=[(0, 16)], spindles=[20.0])
    before_the_wake = night(3, spindles=[2.0], arousals=[10.0], alpha=[(10, 30)])
    between_two_stretches_of_wake = night(2, alpha=[(0, 10), (22, 30)], spindles=[18.0])
    # An arousal after that spindle, still in the W epoch, is not looked at.
    then_an_arousal = night(2, alpha=[(0, 16)], spindles=[18.0], arousals=[27.0])

    assert staged(after_the_wake, 2) == [("W", 0), ("N2", 3)]
    assert staged(before_the_wake, 3) == [("W", 0), ("N1", 1), ("N1", 1)]
    assert staged(between_two_stretches_of_wake, 2) == [("W", 0), ("N1", 1)]
    assert staged(then_an_arousal, 2) == [("W", 0), ("N2", 3)]
