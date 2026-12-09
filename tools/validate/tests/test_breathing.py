"""The rule scorer of breathing, on hand-made recordings. No engine is needed.

A recording here is a breath every four seconds, at 32 samples a second, with the oxygen at 96 %.
Each test changes one thing: the air stops, or grows shallow, the oxygen falls, an arousal comes.
"""

import numpy as np
import pytest

from remulator_validate import breathing

RATE = 32.0
BREATH = 4.0
MINUTES = 12


def recording(depths=None, oxygen=None):
    """Airflow, nasal pressure and oxygen of a night of a few minutes.

    `depths` maps a breath's number to how deep it is, as a share of a usual one; `oxygen` maps a
    second to what the sensor reads from then on, until the next entry.
    """
    seconds = MINUTES * 60
    time = np.arange(int(seconds * RATE)) / RATE
    which = (time // BREATH).astype(int)
    depth = np.ones(int(seconds / BREATH))
    for number, value in (depths or {}).items():
        depth[number] = value
    flow = depth[which] * np.sin(2 * np.pi * time / BREATH)
    read = np.full(seconds, 96.0)
    for second in sorted(oxygen or {}):
        read[second:] = oxygen[second]
    return flow, flow * np.abs(flow), np.repeat(read, 16)


def score(depths=None, oxygen=None, arousals=()):
    flow, nasal, read = recording(depths, oxygen)
    return breathing.score_breathing(flow, nasal, RATE, read, 16.0, np.array(arousals, dtype=float))


def test_a_night_of_even_breathing_has_no_event():
    assert score() == []


def test_breaths_are_found_where_the_air_flows_in_fastest():
    flow, _, _ = recording()
    times, heights = breathing.breaths_of(flow, RATE)
    assert len(times) == MINUTES * 60 / BREATH
    assert np.allclose(np.diff(times), BREATH, atol=1 / RATE)
    assert np.allclose(heights, 1, atol=0.01)


def test_air_that_stops_for_twenty_seconds_is_an_apnea_of_that_length():
    # Breaths 60 to 64 move no air: from 240 s to 260 s.
    events = score({number: 0.0 for number in range(60, 65)})
    assert [event.kind for event in events] == ["apnea"]
    assert events[0].start == pytest.approx(240, abs=0.5)
    assert events[0].end == pytest.approx(260, abs=0.5)


def test_air_that_stops_for_eight_seconds_is_no_event():
    assert score({60: 0.0, 61: 0.0}) == []


def test_a_tenth_of_the_air_is_still_an_apnea_and_a_fifth_is_not():
    assert [event.kind for event in score({number: 0.08 for number in range(60, 65)}, arousals=[260.0])] == ["apnea"]
    assert [event.kind for event in score({number: 0.2 for number in range(60, 65)}, arousals=[260.0])] == ["hypopnea"]


def test_shallow_breathing_is_a_hypopnea_only_with_an_arousal_or_a_fall_of_oxygen():
    shallow = {number: 0.5 for number in range(60, 66)}
    assert score(shallow) == []
    with_arousal = score(shallow, arousals=[263.0])
    assert [event.kind for event in with_arousal] == ["hypopnea"]
    assert with_arousal[0].aroused
    assert with_arousal[0].start == pytest.approx(240, abs=0.5)
    assert with_arousal[0].end == pytest.approx(264, abs=0.5)
    # The oxygen falls by three points, and is lowest twenty seconds after the breath comes back.
    with_fall = score(shallow, oxygen={270: 95.0, 276: 94.0, 282: 93.0, 286: 95.0, 290: 96.0})
    assert [event.kind for event in with_fall] == ["hypopnea"]
    assert not with_fall[0].aroused
    assert with_fall[0].fall == 3
    assert with_fall[0].lowest_at == pytest.approx(283.5, abs=0.6)
    # Two points are not enough.
    assert score(shallow, oxygen={276: 95.0, 282: 94.0, 286: 96.0}) == []


def test_breathing_that_is_a_quarter_less_is_no_hypopnea():
    assert score({number: 0.8 for number in range(60, 66)}, arousals=[263.0]) == []


def test_an_arousal_far_from_the_end_of_an_event_is_not_the_event_s():
    shallow = {number: 0.5 for number in range(60, 66)}
    assert score(shallow, arousals=[245.0]) == []
    assert score(shallow, arousals=[275.0]) == []


def test_the_deep_breaths_after_one_event_do_not_make_the_breathing_after_them_an_event():
    # An apnea, three deep breaths, and even breathing after: one event, and no hypopnea in what follows.
    depths = {number: 0.0 for number in range(60, 65)}
    depths.update({65: 2.3, 66: 1.6, 67: 1.3})
    events = score(depths, arousals=[260.0, 300.0, 340.0])
    assert [event.kind for event in events] == ["apnea"]


def test_events_that_follow_one_another_closely_are_each_counted():
    # Six breaths of nothing, four of recovery, again and again: as breathing is where apnea is severe.
    depths = {}
    for cycle in range(12):
        first = 40 + cycle * 10
        depths.update({first + k: 0.0 for k in range(6)})
        depths.update({first + 6: 2.3, first + 7: 1.6, first + 8: 1.3, first + 9: 1.1})
    events = score(depths)
    assert [event.kind for event in events] == ["apnea"] * 12
    assert all(event.end - event.start == pytest.approx(24, abs=0.7) for event in events)
