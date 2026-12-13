"""The measurements of a rat's day, on signals whose answers are known."""

import numpy as np
import pytest
from scipy.signal import welch

from remulator_validate import rat_measure as rm

RATE = 250
EPOCH = rm.EPOCH * RATE


def _stages(*runs: tuple[str, int]) -> list[str]:
    return [stage for stage, epochs in runs for _ in range(epochs)]


def test_classes_split_wake_at_five_minutes() -> None:
    stages = _stages(("W", 75), ("NREM", 10), ("W", 74), ("REM", 3))
    classes = rm.classes_of(stages)
    assert classes["active"].sum() == 75
    assert classes["quiet"].sum() == 74
    assert classes["nrem"].sum() == 10
    assert classes["rem"].sum() == 3
    assert not (classes["active"] & classes["quiet"]).any()


def test_spectra_match_welch_with_one_window_an_epoch() -> None:
    rng = np.random.default_rng(1)
    x = rng.normal(0, 5, (3, EPOCH))
    mine = rm._density(rm._spectra(x, RATE))
    _, theirs = welch(x, fs=RATE, nperseg=EPOCH, axis=-1)
    # Welch also doubles the last bin; the measurements never reach it.
    assert np.allclose(mine[:, :-1], theirs[:, :-1])


def _day(epochs: int, frontal: np.ndarray | None = None, seed: int = 2) -> dict[str, np.ndarray]:
    rng = np.random.default_rng(seed)
    n = epochs * EPOCH
    return {
        "frontal": rng.normal(0, 10, n) if frontal is None else frontal,
        "parietal": rng.normal(0, 10, n),
        "neck": rng.normal(0, 4, n),
    }


def test_white_noise_has_its_level_in_every_band() -> None:
    epochs = 400
    signals = _day(epochs)
    out = rm.measure_day(signals["frontal"], signals["parietal"], signals["neck"], RATE, ["NREM"] * epochs)
    # Noise of variance 100 spread evenly up to 125 Hz: 0.8 µV²/Hz.
    for band, (a, b) in rm.BANDS.items():
        assert out["bands"]["nrem"]["frontal"][band] == pytest.approx(0.8 * (b - a), rel=0.05), band
    assert out["alike"]["nrem"] == pytest.approx(0, abs=0.05)
    assert out["broken"] == 0


def test_a_sine_puts_its_power_in_its_band() -> None:
    epochs = 100
    t = np.arange(epochs * EPOCH) / RATE
    sine = 20 * np.sin(2 * np.pi * 7.25 * t)
    signals = _day(epochs, frontal=sine + np.random.default_rng(3).normal(0, 1, len(t)))
    out = rm.measure_day(signals["frontal"], signals["parietal"], signals["neck"], RATE, ["REM"] * epochs)
    # A sine of amplitude 20 has a power of 200 µV².
    assert out["bands"]["rem"]["frontal"]["theta"] == pytest.approx(200, rel=0.05)


def test_shared_noise_is_as_alike_as_it_is_made() -> None:
    epochs = 300
    rng = np.random.default_rng(4)
    n = epochs * EPOCH
    shared, own = rng.normal(0, 10, n), rng.normal(0, 10, n)
    alike = 0.6
    parietal_ = alike * shared + np.sqrt(1 - alike**2) * own
    out = rm.measure_day(shared, parietal_, rng.normal(0, 4, n), RATE, ["W"] * epochs)
    assert out["alike"]["active"] == pytest.approx(alike, abs=0.03)


def test_the_emg_spread_is_measured_in_its_band() -> None:
    epochs = 200
    signals = _day(epochs)
    out = rm.measure_day(signals["frontal"], signals["parietal"], signals["neck"], RATE, ["REM"] * epochs)
    # White noise of spread 4 at 250 samples a second keeps 90 of its 125 Hz in the 10 to 100 Hz band.
    assert out["emg"]["rem"] == pytest.approx(4 * np.sqrt(90 / 125), rel=0.05)


def test_broken_epochs_are_left_out() -> None:
    epochs = 200
    signals = _day(epochs)
    frontal = signals["frontal"].copy()
    frontal[10 * EPOCH : 11 * EPOCH] = 0  # unplugged
    frontal[20 * EPOCH : 21 * EPOCH] *= 40  # a burst far above the rest
    parietal_ = signals["parietal"].copy()
    parietal_[30 * EPOCH : 31 * EPOCH] = 500  # at the edge of the range
    out = rm.measure_day(frontal, parietal_, signals["neck"], RATE, ["NREM"] * epochs, rail=500)
    assert out["broken"] == 3
    assert out["epochs"]["nrem"] == epochs - 3
    # The same epochs, for a reader that measures the day otherwise, and their share of the day.
    skip = rm.left_out(frontal, parietal_, signals["neck"], RATE, ["NREM"] * epochs, rail=500)
    assert np.flatnonzero(skip).tolist() == [10, 20, 30]


def test_a_moving_rat_spreads_its_emg_from_second_to_second() -> None:
    epochs = 150
    rng = np.random.default_rng(5)
    level = np.exp(0.5 * rng.normal(size=epochs * rm.EPOCH))
    neck = rng.normal(0, 1, epochs * EPOCH) * np.repeat(level, RATE)
    signals = _day(epochs)
    out = rm.measure_day(signals["frontal"], signals["parietal"], neck, RATE, ["W"] * epochs)
    assert out["emg_moving"] == pytest.approx(0.5, abs=0.05)


def test_a_heartbeat_is_found_in_a_slack_neck() -> None:
    epochs = 60
    rng = np.random.default_rng(6)
    n = epochs * EPOCH
    neck = rng.normal(0, 1, n)
    beat = int(0.2 * RATE)  # 300 a minute
    neck[beat // 2 :: beat] += 8
    out = rm.heartbeat(neck.reshape(epochs, EPOCH), RATE)
    assert out["share"] == 1
    assert out["rate"] == pytest.approx(300, abs=1)
    assert out["height"] == pytest.approx(8, abs=0.5)
    quiet = rm.heartbeat(rng.normal(0, 1, (epochs, EPOCH)), RATE)
    assert quiet["share"] < 0.1


def test_twitches_are_counted_at_both_lines() -> None:
    epochs = 60
    rng = np.random.default_rng(8)
    rows = rng.normal(0, 1, (epochs, EPOCH))
    # A burst of steady size: its spread over 50 ms is its size.
    burst = np.resize([1.0, -1.0], int(0.05 * RATE))
    for e in range(epochs):
        rows[e, 200 : 200 + len(burst)] = 12 * burst  # one large twitch an epoch: 15 a minute
        if e % 2 == 0:
            rows[e, 700 : 700 + len(burst)] = 5 * burst  # and a small one every other epoch: 7.5 a minute more
    out = rm.twitches(rows, RATE)
    assert out["rate"] == pytest.approx(22.5, abs=1)
    assert out["large"] == pytest.approx(15, abs=1)
    assert out["size"] == pytest.approx(12, abs=0.5)
    quiet = rm.twitches(rng.normal(0, 1, (epochs, EPOCH)), RATE)
    assert quiet["rate"] < 0.5
