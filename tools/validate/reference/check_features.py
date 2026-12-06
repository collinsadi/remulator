"""Checks of features.py on signals whose answers are known, and of the whole
measurement on a small made-up night.

Run: python check_features.py
Prints one line per check and exits non-zero if any check fails. Temporary
files go into a folder next to this script and are removed afterwards.
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

import numpy as np

import features as ft

SFREQ = 256.0
RESULTS: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    RESULTS.append((name, bool(ok), detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name}  {detail}")


def close(value: float, target: float, tolerance: float) -> bool:
    return abs(float(value) - target) <= tolerance


def time_axis(n_epochs: int) -> np.ndarray:
    return np.arange(int(n_epochs * ft.EPOCH_S * SFREQ)) / SFREQ


def test_sine() -> None:
    n = 6
    t = time_axis(n)
    x = 20.0 * np.sin(2 * np.pi * 10.0 * t)
    out = ft.eeg_channel_features(x, SFREQ, n)
    mid = slice(1, n - 1)  # the first and last epoch carry filter edges
    check("sine: alpha power is A^2/2", close(np.median(out["alpha_abs"][mid]), 200.0, 2.0), f"{np.median(out['alpha_abs'][mid]):.2f}")
    check("sine: alpha share is 1", close(np.median(out["alpha_rel"][mid]), 1.0, 1e-3))
    check("sine: rms is A/sqrt(2)", close(np.median(out["rms"][mid]), 20 / np.sqrt(2), 0.1), f"{np.median(out['rms'][mid]):.3f}")
    check("sine: mobility is the frequency", close(np.median(out["hjorth_mobility_hz"][mid]), 10.0, 0.25), f"{np.median(out['hjorth_mobility_hz'][mid]):.3f}")
    check("sine: complexity is 1", close(np.median(out["hjorth_complexity"][mid]), 1.0, 0.02))
    check("sine: 20 zero crossings per second", close(np.median(out["zero_cross_per_s"][mid]), 20.0, 0.1))
    check("sine: spectral edge at the frequency", close(np.median(out["sef95_hz"][mid]), 10.0, 0.3), f"{np.median(out['sef95_hz'][mid]):.3f}")
    check("sine: envelope mean is A", close(np.median(out["env_alpha_mean"][mid]), 20.0, 0.3), f"{np.median(out['env_alpha_mean'][mid]):.3f}")
    check("sine: not flagged", not out["over_limit"].any() and not out["flat"].any())


def test_noise() -> None:
    rng = np.random.default_rng(1)
    n = 40
    white = rng.normal(0.0, 10.0, int(n * ft.EPOCH_S * SFREQ))
    out = ft.eeg_channel_features(white, SFREQ, n)
    check("white noise: slope near 0", close(np.median(out["slope_2_30"]), 0.0, 0.08), f"{np.median(out['slope_2_30']):.3f}")
    check("white noise: high slope near 0", close(np.median(out["slope_30_45"]), 0.0, 0.25), f"{np.median(out['slope_30_45']):.3f}")
    density = 10.0**2 / (SFREQ / 2)  # one-sided density of white noise
    check("white noise: band power is density x width", close(np.median(out["beta_abs"]), density * 14.0, 0.5), f"{np.median(out['beta_abs']):.2f}")
    check("white noise: shares add to 1", close(np.median(sum(out[f"{b}_rel"] for b in ft.BANDS)), 1.0, 1e-9))
    check("white noise: entropy high", 0.9 < np.median(out["perm_entropy"]) <= 1.0, f"{np.median(out['perm_entropy']):.3f}")
    check("white noise: kurtosis near 0", close(np.median(out["kurtosis"]), 0.0, 0.15))

    brown = np.cumsum(rng.normal(0.0, 1.0, len(white)))
    out = ft.eeg_channel_features(brown, SFREQ, n)
    check("brown noise: slope near -2", close(np.median(out["slope_2_30"]), -2.0, 0.1), f"{np.median(out['slope_2_30']):.3f}")

    emg = ft.emg_rms(white, SFREQ, n)
    check("white noise: EMG band rms", close(np.median(emg), np.sqrt(density * 90.0), 0.15), f"{np.median(emg):.3f}")
    hum = white + 30.0 * np.sin(2 * np.pi * 50.0 * time_axis(n))
    with_hum = ft.emg_rms(hum, SFREQ, n)
    without = ft.emg_rms(hum, SFREQ, n, mains_hz=50.0)
    check("hum: raises the plain EMG value", np.median(with_hum) > 20.0, f"{np.median(with_hum):.2f}")
    check("hum: removed from the hum-free value", close(np.median(without), np.sqrt(density * 88.0), 0.2), f"{np.median(without):.3f}")


def test_entropy_against_antropy() -> None:
    try:
        import antropy
    except ImportError:
        check("permutation entropy matches antropy", True, "antropy not installed, skipped")
        return
    rng = np.random.default_rng(2)
    rows = rng.normal(size=(5, 3840)).cumsum(axis=1)
    ours = ft.permutation_entropy(rows)
    theirs = np.array([antropy.perm_entropy(r, order=3, delay=1, normalize=True) for r in rows])
    check("permutation entropy matches antropy", np.allclose(ours, theirs, atol=1e-9), f"max diff {np.abs(ours - theirs).max():.2e}")


def test_coherence() -> None:
    rng = np.random.default_rng(3)
    n = 20
    a = rng.normal(size=int(n * ft.EPOCH_S * SFREQ))
    b = rng.normal(size=len(a))
    same = ft.band_coherence(a, a, SFREQ, n)
    apart = ft.band_coherence(a, b, SFREQ, n)
    mixed = ft.band_coherence(a, a + b, SFREQ, n)
    check("coherence: identical signals give 1", close(np.median(same["alpha"]), 1.0, 1e-9))
    check("coherence: independent signals give little", np.median(apart["beta"]) < 0.15, f"{np.median(apart['beta']):.3f}")
    check("coherence: half shared power gives about 0.5", close(np.median(mixed["beta"]), 0.5, 0.08), f"{np.median(mixed['beta']):.3f}")


def test_envelope_modulation() -> None:
    n = 8
    t = time_axis(n)
    amplitude, depth, rate = 10.0, 0.5, 0.3
    x = amplitude * (1 + depth * np.cos(2 * np.pi * rate * t)) * np.sin(2 * np.pi * 13.5 * t)
    out = ft.eeg_channel_features(x, SFREQ, n)
    mid = slice(1, n - 1)
    expected = (amplitude * depth) ** 2 / 2
    got = np.median(out["env_sigma_mod_0p2_0p5"][mid])
    check("envelope: modulation power in the right band", close(got, expected, 0.15 * expected), f"{got:.2f} against {expected:.2f}")
    other = np.median(out["env_sigma_mod_1_2"][mid])
    check("envelope: little power in another band", other < 0.02 * expected, f"{other:.4f}")


def test_flags_and_table() -> None:
    rng = np.random.default_rng(4)
    n = 6
    samples = int(n * ft.EPOCH_S * SFREQ)
    data = {name: rng.normal(0.0, 10.0, samples) for name in ("F3", "F4", "C4", "O2", "EOG_L", "EOG_R", "EMG")}
    data["C4"][int(2.5 * ft.EPOCH_S * SFREQ)] += 5000.0
    data["O2"][int(4 * ft.EPOCH_S * SFREQ) : int(5 * ft.EPOCH_S * SFREQ)] = 0.0
    data["EOG_R"][int(5 * ft.EPOCH_S * SFREQ) : int(5.2 * ft.EPOCH_S * SFREQ)] = 3200.0  # stuck at a limit
    hypnogram = np.array([0, 2, 2, 8, 3, 4, 4, 4])
    table = ft.epoch_features(data, SFREQ, hypnogram)
    check("table: one row per epoch in both inputs", len(table) == n)
    check("table: spike flagged", bool(table.loc[2, "flag_amplitude"]) and not table.loc[1, "flag_amplitude"])
    check("table: flat stretch flagged", bool(table.loc[4, "flag_flat"]) and not table.loc[1, "flag_flat"])
    check("table: other code flagged as unscored", bool(table.loc[3, "flag_unscored"]) and table.loc[3, "stage_label"] == "X")
    check("table: artifact combines the flags", table["artifact"].tolist() == [False, False, True, True, True, False])
    check("table: eye correlation present", "EOG_corr" in table and abs(table["EOG_corr"].median()) < 0.1)
    check("table: eye channel at its limit is set aside, not flagged", bool(table.loc[5, "EOG_bad"]) and not table.loc[5, "artifact"] and np.isnan(table.loc[5, "EOG_corr"]) and np.isnan(table.loc[5, "EOG_R_rms"]) and np.isfinite(table.loc[5, "EOG_L_rms"]))
    check("table: no missing values in the other clean rows", not table.loc[~table["artifact"] & ~table["EOG_bad"]].isna().any().any())


def test_hypnogram() -> None:
    #        W  W  N1 N2 N2 N3 N3 N2 R  R  W  N2 N2 (61 x N2) R  W  W
    codes = [0, 0, 1, 2, 2, 3, 3, 2, 4, 4, 0, 2, 2] + [2] * 61 + [4, 0, 0]
    s = ft.hypnogram_stats(np.array(codes))
    check("hypnogram: time in bed", close(s["time_in_bed_min"], len(codes) / 2, 1e-9))
    check("hypnogram: latency", close(s["sleep_onset_latency_min"], 1.0, 1e-9))
    check("hypnogram: total sleep time", close(s["total_sleep_time_min"], (len(codes) - 5) / 2, 1e-9))
    check("hypnogram: wake after onset", close(s["wake_after_sleep_onset_min"], 1.5, 1e-9))
    check("hypnogram: parts add to time in bed", close(s["sleep_onset_latency_min"] + s["total_sleep_time_min"] + s["wake_after_sleep_onset_min"], s["time_in_bed_min"], 1e-9))
    check("hypnogram: REM latency", close(s["rem_latency_min"], 3.0, 1e-9))
    check("hypnogram: awakenings", s["n_awakenings"] == 2)
    check("hypnogram: REM periods split by 15 minutes", s["n_rem_periods"] == 2, str(s["n_rem_periods"]))
    check("hypnogram: runs", s["runs_min"]["N3"]["list"] == [1.0] and s["runs_min"]["R"]["list"] == [1.0, 0.5])
    check("hypnogram: transitions", s["transitions"]["N2>N3"] == 1 and s["transitions"]["R>W"] == 2 and sum(s["transitions"].values()) == len(codes) - 1)
    check("hypnogram: shares add to 1", close(sum(s["stage_share_of_tst"].values()), 1.0, 1e-9))
    with_gap = ft.hypnogram_stats(np.array([0, 2, 8, 8, 2, 4, 0]))
    check("hypnogram: unscored epochs count as not asleep", close(with_gap["wake_after_sleep_onset_min"], 1.5, 1e-9) and close(with_gap["unscored_min"], 1.0, 1e-9))


def test_edf_round_trip(folder: Path) -> None:
    folder.mkdir(exist_ok=True)
    path = folder / "tiny.edf"
    n_records, per_record = 4, 8
    labels = ["A", "B"]
    units = ["uV", "mV"]
    physical = [(-3200.0, 3200.0), (-1.0, 1.0)]

    def field(text: str, width: int) -> bytes:
        return text.ljust(width).encode("ascii")

    head = field("0", 8) + field("X", 80) + field("X", 80) + field("01.01.01", 8) + field("00.00.00", 8)
    head += field(str(256 * 3), 8) + field("", 44) + field(str(n_records), 8) + field("1", 8) + field("2", 4)
    for width, values in (
        (16, labels),
        (80, ["", ""]),
        (8, units),
        (8, [str(p[0]) for p in physical]),
        (8, [str(p[1]) for p in physical]),
        (8, ["-32768", "-32768"]),
        (8, ["32767", "32767"]),
        (80, ["HP:0.1Hz", ""]),
        (8, [str(per_record)] * 2),
        (32, ["", ""]),
    ):
        for value in values:
            head += field(value, width)
    digital = np.arange(n_records * per_record * 2, dtype="<i2").reshape(n_records, 2, per_record) * 100
    path.write_bytes(head + digital.tobytes())

    header = ft.read_edf_header(path)
    got = ft.read_edf_signals(path, labels, header)
    check("edf: header fields", header["n_records"] == n_records and header["signals"][1]["dimension"] == "mV" and header["signals"][0]["sfreq"] == 8.0 and header["size_matches"])
    expect_a = (digital[:, 0, :].reshape(-1).astype(float) + 32768) * 6400 / 65535 - 3200
    expect_b = (digital[:, 1, :].reshape(-1).astype(float) + 32768) * 2 / 65535 - 1
    check("edf: samples scaled as the specification says", np.allclose(got["A"], expect_a) and np.allclose(got["B"], expect_b))
    check("edf: unit factors", ft.microvolt_factor("uV") == 1.0 and ft.microvolt_factor("mV") == 1000.0 and ft.microvolt_factor("V") == 1e6)
    try:
        ft.microvolt_factor("bpm")
        check("edf: a unit that is not a voltage is refused", False)
    except ValueError:
        check("edf: a unit that is not a voltage is refused", True)


def made_up_night(rng: np.random.Generator, one_eye_channel: bool = False):
    """A 30-minute night built from shaped noise, sine bursts and bumps. It is
    not meant to look like sleep, only to give every part of the measurement
    something to find."""
    stages = np.array([0] * 10 + [1] * 5 + [2] * 20 + [3] * 10 + [4] * 15)
    per_epoch = int(ft.EPOCH_S * SFREQ)
    n = len(stages) * per_epoch
    t = np.arange(n) / SFREQ
    stage_up = np.repeat(stages, per_epoch)

    def shaped_noise(exponent: float) -> np.ndarray:
        spectrum = np.fft.rfft(rng.normal(size=n))
        freqs = np.fft.rfftfreq(n, 1 / SFREQ)
        spectrum[1:] /= np.maximum(freqs[1:], 0.5) ** (exponent / 2)  # flat below 0.5 Hz
        spectrum[0] = 0
        out = np.fft.irfft(spectrum, n)
        return out / out.std()

    level = np.select([stage_up == 0, stage_up == 1, stage_up == 2, stage_up == 3], [10.0, 8.0, 12.0, 15.0], 9.0)
    slow = 60.0 * np.sin(2 * np.pi * 0.8 * t) * (stage_up == 3)
    burst = (np.sin(2 * np.pi * t / 8.0) > 0.92) * (stage_up == 2)
    spindles = 25.0 * np.sin(2 * np.pi * 13.5 * t) * burst
    data = {}
    for name, gain in (("F3", 1.0), ("F4", 1.0), ("C3", 0.9), ("C4", 0.9), ("O1", 0.6), ("O2", 0.6)):
        data[name] = gain * (level * shaped_noise(1.5) + slow + spindles) + 200.0  # with a constant offset
    bump = np.clip(np.sin(2 * np.pi * t / 5.0), 0.9, 1.0) - 0.9
    bump = 100.0 * bump / bump.max() * (stage_up == 4)
    left = 5.0 * shaped_noise(1.0) + bump
    right = 5.0 * shaped_noise(1.0) - bump
    if one_eye_channel:
        data["EOG"] = left - right
    else:
        data["EOG_L"], data["EOG_R"] = left, right
    tone = np.select([stage_up == 0, stage_up == 4], [8.0, 0.7], 2.0)
    data["EMG"] = tone * rng.normal(size=n)
    return data, stages


def test_pipeline(folder: Path) -> None:
    import json

    import pandas as pd

    import measure_night as mn

    rng = np.random.default_rng(5)
    data, stages = made_up_night(rng)
    table, summary, events = mn.summarise_night(data, SFREQ, stages)
    folder.mkdir(exist_ok=True)
    mn.write_outputs(str(folder / "made_up"), table, summary, events)
    read_back = json.loads((folder / "made_up.summary.json").read_text(encoding="utf-8"))
    check("pipeline: summary has every section", all(k in read_back for k in ("settings", "software", "axes", "quality", "hypnogram", "features", "spectra", "events", "quarters", "staging")))
    check("pipeline: nothing flagged in a clean made-up night", read_back["quality"]["n_clean"] == len(stages), str(read_back["quality"]["n_clean"]))
    check("pipeline: a constant offset does not change the RMS", 8.0 < read_back["features"]["N2"]["C4_rms"]["median"] < 14.0, f"{read_back['features']['N2']['C4_rms']['median']:.2f}")
    check("pipeline: spectrum axis runs 0.25 to 64 Hz", read_back["axes"]["freqs_hz"][0] == 0.25 and read_back["axes"]["freqs_hz"][-1] == 64.0 and len(read_back["spectra"]["N2"]["C4"]["median"]["values"]) == 256)
    spindles = read_back["events"]["spindles"]["N2"]["C4"]
    check("pipeline: spindles found in N2", spindles["count"] >= 20 and close(spindles["frequency_hz"]["median"], 13.5, 0.3), f"{spindles['count']} at {spindles['frequency_hz']['median']}")
    check("pipeline: spindle gaps follow the 8-second rhythm", close(spindles["onset_interval_s"]["median"], 8.0, 0.5), str(spindles["onset_interval_s"]["median"]))
    waves = read_back["events"]["slow_waves"]["N3"]["F4"]
    check("pipeline: slow waves found in N3", waves["count"] >= 100 and close(waves["frequency_hz"]["median"], 0.8, 0.1), f"{waves['count']} at {waves['frequency_hz']['median']}")
    rems = read_back["events"]["rems"]["R"]
    check("pipeline: eye movements found in REM", rems["available"] and rems["count"] >= 30, str(rems.get("count")))
    check("pipeline: staging ran", read_back["staging"]["available"] and read_back["staging"]["all_scored"]["n_epochs"] == len(stages))
    check("pipeline: night structure", close(read_back["hypnogram"]["total_sleep_time_min"], 25.0, 1e-9) and read_back["hypnogram"]["n_rem_periods"] == 1)
    saved = pd.read_csv(folder / "made_up.epochs.csv.gz")
    check("pipeline: epoch table written", len(saved) == len(stages) and "stage_auto" in saved.columns)
    saved_events = pd.read_csv(folder / "made_up.events.csv.gz")
    check("pipeline: event table written", set(saved_events["kind"]) == {"spindle", "slow_wave", "rem"}, str(sorted(set(saved_events["kind"]))))

    data, stages = made_up_night(np.random.default_rng(6), one_eye_channel=True)
    data.pop("O1")
    table, summary, events = mn.summarise_night(data, SFREQ, stages)
    plain = mn.to_plain(summary)
    json.dumps(plain, allow_nan=False)
    check("pipeline: one eye channel and a missing EEG channel are accepted", plain["events"]["rems"]["R"]["available"] is False and plain["staging"]["available"] and "O1" not in plain["spectra"]["N2"])


def main() -> int:
    test_sine()
    test_noise()
    test_entropy_against_antropy()
    test_coherence()
    test_envelope_modulation()
    test_flags_and_table()
    test_hypnogram()
    scratch = Path(__file__).resolve().parent / "_selftest_tmp"
    try:
        test_edf_round_trip(scratch)
        test_pipeline(scratch)
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
    failed = [name for name, ok, _ in RESULTS if not ok]
    print(f"{len(RESULTS) - len(failed)} of {len(RESULTS)} checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
