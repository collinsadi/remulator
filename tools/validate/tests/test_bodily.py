"""The readers of a recording's legs and chin, on hand-made signals. No engine is needed.

An EMG here is noise of a set size, 256 samples a second: a microvolt at rest, and larger where a
test says the muscle works.
"""

import numpy as np
import pytest

from remulator_validate import bodily

RATE = 256.0


def emg(seconds, bursts=(), resting=1.0, seed=3):
    """Noise of `resting` microvolts, and of each burst's size over its stretch: (start, length, microvolts)."""
    rng = np.random.default_rng(seed)
    size = np.full(int(seconds * RATE), resting)
    for start, length, microvolts in bursts:
        size[int(start * RATE) : int((start + length) * RATE)] = microvolts
    return rng.standard_normal(len(size)) * size


def test_the_size_of_an_emg_is_followed_an_eighth_of_a_second_at_a_time():
    size = bodily.envelope(emg(60, [(20, 5, 30)]), RATE)
    assert len(size) == 60 * 8
    assert size[: 20 * 8].mean() == pytest.approx(1, abs=0.1)
    assert size[21 * 8 : 24 * 8].mean() == pytest.approx(30, rel=0.1)
    # A rate that does not divide into eighths of a second would make every time read from it wrong.
    with pytest.raises(ValueError):
        bodily.envelope(emg(10), 250.0)


def test_a_leg_movement_is_a_rise_of_eight_microvolts_for_half_a_second_to_ten():
    found = bodily.leg_movements(emg(120, [(10, 2, 40), (40, 0.25, 40), (60, 14, 40), (90, 1, 6)]), RATE)
    # The quarter of a second is too short, the fourteen seconds too long, and six microvolts too little.
    assert len(found) == 1
    assert found[0][0] == pytest.approx(10, abs=0.2)
    assert found[0][1] == pytest.approx(2, abs=0.3)


def test_a_series_is_four_movements_or_more_each_five_to_ninety_seconds_after_the_last():
    moves = lambda starts: [(start, 2.0) for start in starts]  # noqa: E731
    members, gaps = bodily.in_series(moves([100, 125, 150, 175, 200]), [])
    assert members == [100, 125, 150, 175, 200]
    assert gaps == [25, 25, 25, 25]
    # Three are no series; nor are four of which one comes too late.
    assert bodily.in_series(moves([100, 125, 150]), [])[0] == []
    assert bodily.in_series(moves([100, 125, 150, 300]), [])[0] == []
    # The two legs moving together count once.
    members, _ = bodily.in_series(moves([100, 125, 150, 175]), moves([101, 126, 151, 176]))
    assert members == [100, 125, 150, 175]


def test_the_chin_is_active_where_it_is_at_twice_its_background_in_a_stretch_of_three_seconds():
    # Ten epochs, the middle four of them REM. In REM: a twitch every thirty seconds, in the first stretch of each epoch.
    stages = ["N2"] * 3 + ["R"] * 4 + ["N2"] * 3
    twitches = [(90 + 30 * k + 1, 0.3, 8) for k in range(4)]
    share = bodily.chin_active_share(emg(300, twitches), RATE, stages)
    assert share == pytest.approx(4 / 40)
    # Tone that is kept for half of each epoch of REM.
    held = [(90 + 30 * k, 15, 4) for k in range(4)]
    assert bodily.chin_active_share(emg(300, held), RATE, stages) == pytest.approx(0.5, abs=0.03)
    # What the chin does outside REM is not counted, and a night with no REM has no share.
    assert bodily.chin_active_share(emg(300, [(10, 20, 30)]), RATE, stages) == 0
    assert np.isnan(bodily.chin_active_share(emg(300), RATE, ["N2"] * 10))


def test_slow_waves_that_go_on_are_as_large_after_a_moment_as_before_it():
    time = np.arange(int(120 * RATE)) / RATE
    waves = 60 * np.sin(2 * np.pi * 1.2 * time)
    assert bodily.slow_share(waves, RATE, 60) == pytest.approx(1, abs=0.05)
    # Slow waves that stop at the moment leave next to nothing.
    stopped = np.where(time < 60, waves, 0)
    assert bodily.slow_share(stopped, RATE, 60) < 0.2
    # A fast rhythm on top does not count.
    assert bodily.slow_share(waves + np.where(time >= 60, 40 * np.sin(2 * np.pi * 10 * time), 0), RATE, 60) == pytest.approx(1, abs=0.05)
