"""The tool that cuts Real or Remulator's real pages: its filters are the engine's, and its pick follows its rule."""

import importlib.util
import sys
from pathlib import Path

import numpy as np
import pytest
from scipy import signal

REFERENCE = Path(__file__).resolve().parents[1] / "reference"


def _excerpts():
    spec = importlib.util.spec_from_file_location("reference_excerpts", REFERENCE / "excerpts.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules["reference_excerpts"] = module
    spec.loader.exec_module(module)
    return module


excerpts = _excerpts()


def _gain(section, hz, rate=256.0):
    b0, b1, b2, a1, a2 = section
    _, response = signal.sosfreqz([[b0, b1, b2, 1.0, a1, a2]], worN=[hz], fs=rate)
    return abs(response[0])


def test_the_high_passes_are_the_engines_butterworth_of_order_1_below_1_hz_and_of_order_2_above():
    for hz, order in ((0.15, 1), (10.0, 2)):
        b0, b1, b2, a1, a2 = excerpts.high_pass(hz, 256.0)
        b, a = signal.butter(order, hz, btype="highpass", fs=256.0)
        np.testing.assert_allclose([b0, b1, b2][: order + 1], b, rtol=1e-12, atol=1e-15)
        np.testing.assert_allclose([1.0, a1, a2][: order + 1], a, rtol=1e-12, atol=1e-15)
        assert _gain((b0, b1, b2, a1, a2), hz) == pytest.approx(2**-0.5, rel=1e-6)


def test_the_notch_takes_out_the_mains_and_leaves_the_rest():
    section = excerpts.notch(50.0, 256.0)
    assert _gain(section, 50.0) < 1e-9
    for hz in (30.0, 40.0, 60.0, 80.0):
        assert _gain(section, hz) == pytest.approx(1.0, abs=0.02)


def test_a_channel_is_shown_about_zero_whatever_its_standing_offset():
    rate = 256
    t = np.arange(120 * rate) / rate
    head = -530.0 + 20.0 * np.sin(2 * np.pi * 1.5 * t)
    chin = 200.0 + 5.0 * np.sin(2 * np.pi * 50.0 * t) + 3.0 * np.sin(2 * np.pi * 30.0 * t)
    late = slice(60 * rate, None)
    assert abs(excerpts.shown("F4-M1", head, rate, 50)[late].mean()) < 0.5
    shown = excerpts.shown("Chin", chin, rate, 50)[late]
    assert abs(shown.mean()) < 0.5
    # What is left of the chin is its 30 Hz, and none of the mains.
    assert np.sqrt(np.mean(shown**2)) == pytest.approx(3.0 / np.sqrt(2), rel=0.05)


def test_the_pick_takes_four_of_each_stage_at_random_and_none_faulty_first_or_last():
    stages = np.array([0, 1, 2, 3, 4] * 40)
    faulty = np.zeros(len(stages), dtype=bool)
    faulty[[5, 6, 7, 8, 9, 50, 51]] = True
    chosen = excerpts.pick(stages, faulty)
    assert [stage for stage, _ in chosen] == [name for name in ("W", "N1", "N2", "N3", "R") for _ in range(4)]
    for stage, epoch in chosen:
        assert excerpts.STAGES[stages[epoch]] == stage
        assert not faulty[epoch]
        assert 0 < epoch < len(stages) - 1
    assert excerpts.pick(stages, faulty) == chosen
    assert excerpts.pick(stages, faulty, seed=104) != chosen
    # The one epoch of N3 is the night's first: none is left to pick.
    with pytest.raises(SystemExit, match="only 0 usable epochs of N3"):
        excerpts.pick(np.array([3, 1, 2, 0, 4, 0, 1, 2, 4, 0]), np.zeros(10, dtype=bool), per_stage=1)


def test_only_the_nights_own_files_are_deleted_and_the_folder_once_empty(tmp_path):
    raw = tmp_path / "raw"
    raw.mkdir()
    for name in ("night.edf", "night.tsv", "kept.txt"):
        (raw / name).write_text("x")
    excerpts.forget(raw, ["night.edf", "night.tsv"])
    assert sorted(path.name for path in raw.iterdir()) == ["kept.txt"]
    (raw / "kept.txt").unlink()
    (raw / "other.edf").write_text("x")
    excerpts.forget(raw, ["other.edf", "absent.tsv"])
    assert not raw.exists()
