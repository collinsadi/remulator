"""What a forehead band picks up of the body: the pulse, the breath and each movement.

Usage:
    band_artifacts.py --nights sub-103 [sub-126 ...] [--raw raw] [--out band_artifacts.json]
                      [--min-free-gb 6] [--keep-raw]

The band of ds005555 carries, beside its two EEG channels, a pulse sensor and a motion sensor
on the same clock. That makes three things measurable that a spectrum cannot show:

  pulse     the average of the band's EEG round each beat of the band's own pulse sensor. The
            brain's activity is not locked to the heart and averages away; what is left is what
            the heart and the pulse put into the electrodes.
  breath    how much of the band's slowest activity moves with the breath, taken from the lab's
            chest belt and from the band's own accelerometer.
  movement  how far the band's EEG is thrown each time the motion sensor shows the head turning,
            and how long it takes to come back.

For each night: check the disk, download the two recordings and their small text files,
measure, write the numbers into the output file, delete what was downloaded. Only numbers are
kept. The lab's frontal channels are measured the same way, for comparison.
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from pathlib import Path

import numpy as np
from scipy import signal

import features as ft
from fetch_and_measure import BUCKET, DATASET, check_licence, fetch, free_gb, show_disk

HERE = Path(__file__).resolve().parent
STAGE_NAMES = {0: "W", 1: "N1", 2: "N2", 3: "N3", 4: "R"}
QUIET = (2, 3)
# An epoch is left out when a band channel goes beyond this, or does not move at all.
EPOCH_LIMIT_UV = 400.0
BEAT_WINDOW_S = (-0.6, 0.9)
BEAT_LIMIT_UV = 150.0


def bandpass(x: np.ndarray, sfreq: float, low: float | None, high: float | None, order: int = 2) -> np.ndarray:
    """Zero-phase Butterworth: band-pass, or high-pass or low-pass when one corner is left out."""
    if low is not None and high is not None:
        sos = signal.butter(order, [low, high], btype="bandpass", fs=sfreq, output="sos")
    elif low is not None:
        sos = signal.butter(order, low, btype="highpass", fs=sfreq, output="sos")
    else:
        sos = signal.butter(order, high, btype="lowpass", fs=sfreq, output="sos")
    return signal.sosfiltfilt(sos, x)


def read(path: Path, wanted: tuple[str, ...]) -> tuple[dict[str, np.ndarray], float, dict]:
    """The channels of a recording that it has, in the units of its header (EEG in microvolts)."""
    header = ft.read_edf_header(path)
    by_label = {entry["label"]: entry for entry in header["signals"]}
    present = [label for label in wanted if label in by_label]
    physical = ft.read_edf_signals(path, present, header)
    out = {}
    for label in present:
        dimension = by_label[label]["dimension"]
        try:
            out[label] = physical[label] * ft.microvolt_factor(dimension)
        except Exception:  # noqa: BLE001  a sensor that is not a voltage keeps its own unit
            out[label] = physical[label]
    rates = {by_label[label]["sfreq"] for label in present}
    if len(rates) != 1:
        raise ValueError(f"channels at different rates: {sorted(rates)}")
    return out, float(rates.pop()), {label: by_label[label]["dimension"] for label in present}


def beats(pulse: np.ndarray, sfreq: float) -> np.ndarray:
    """The samples at which a pulse wave peaks."""
    wave = bandpass(pulse, sfreq, 0.5, 4.0)
    spread = 1.4826 * np.median(np.abs(wave - np.median(wave)))
    peaks, _ = signal.find_peaks(wave, distance=int(0.45 * sfreq), prominence=0.8 * spread)
    return peaks


def locked_average(x: np.ndarray, at: np.ndarray, sfreq: float) -> tuple[np.ndarray, int]:
    """The average of a signal round each of the moments given, leaving out the stretches that hold an outlier."""
    before, after = int(-BEAT_WINDOW_S[0] * sfreq), int(BEAT_WINDOW_S[1] * sfreq)
    at = at[(at > before) & (at < len(x) - after)]
    stretches = x[at[:, None] + np.arange(-before, after)[None, :]]
    stretches = stretches - stretches.mean(axis=1, keepdims=True)
    calm = np.abs(stretches).max(axis=1) < BEAT_LIMIT_UV
    if calm.sum() < 50:
        return np.full(before + after, np.nan), int(calm.sum())
    return stretches[calm].mean(axis=0), int(calm.sum())


def pulse_block(channels: dict[str, np.ndarray], pulse: np.ndarray, sfreq: float, quiet: np.ndarray, rng: np.random.Generator) -> dict:
    """What is locked to the pulse in each channel, over the quiet epochs."""
    per_epoch = int(30 * sfreq)
    found = beats(pulse, sfreq)
    inside = found[quiet[np.minimum(found // per_epoch, len(quiet) - 1)]]
    intervals = np.diff(found) / sfreq
    usual = intervals[(intervals > 0.5) & (intervals < 1.6)]
    block: dict = {
        "beats_in_quiet_epochs": int(len(inside)),
        "beats_a_minute": float(60.0 / np.median(usual)) if len(usual) else None,
        "window_s": list(BEAT_WINDOW_S),
        "channels": {},
    }
    # The same number of moments with nothing to do with the heart: what an average of that many stretches leaves by chance.
    chance = np.sort(rng.integers(per_epoch, len(pulse) - per_epoch, size=len(inside)))
    chance = chance[quiet[np.minimum(chance // per_epoch, len(quiet) - 1)]]
    for name, samples in channels.items():
        x = bandpass(samples, sfreq, 0.3, 20.0)
        average, used = locked_average(x, inside, sfreq)
        by_chance, _ = locked_average(x, chance, sfreq)
        # How much of the activity round the heart's own frequency the average accounts for.
        narrow = bandpass(samples, sfreq, 0.7, 1.7)
        model = np.zeros_like(narrow)
        before = int(-BEAT_WINDOW_S[0] * sfreq)
        shape = bandpass(np.tile(average, 3), sfreq, 0.7, 1.7)[len(average) : 2 * len(average)] if np.isfinite(average).all() else None
        if shape is not None:
            for beat in inside:
                if before < beat < len(model) - len(shape):
                    model[beat - before : beat - before + len(shape)] += shape
        keep = np.repeat(quiet, per_epoch)[: len(narrow)]
        total = float(np.mean(narrow[: len(keep)][keep] ** 2))
        left = float(np.mean((narrow - model)[: len(keep)][keep] ** 2))
        block["channels"][name] = {
            "beats_used": used,
            "peak_to_peak_uv": float(np.ptp(average)),
            "rms_uv": float(np.sqrt(np.mean(average**2))),
            "peak_to_peak_by_chance_uv": float(np.ptp(by_chance)),
            "power_0p7_1p7_hz_uv2": total,
            "share_of_that_power_locked_to_the_pulse": float(1 - left / total) if total > 0 else None,
            "average_uv": [round(float(v), 3) for v in average[:: max(1, int(sfreq // 32))]],
        }
    return block


def breath_block(channels: dict[str, np.ndarray], reference: dict[str, np.ndarray], sfreq: float, quiet: np.ndarray) -> dict:
    """How much of each channel's slowest activity moves with the breath, over the quiet epochs."""
    step = int(sfreq // 8)
    rate = sfreq / step
    per_epoch = int(30 * rate)
    small = lambda x: signal.decimate(signal.decimate(x, 4, zero_phase=True), step // 4, zero_phase=True)  # noqa: E731
    block: dict = {"references": {}}
    for ref_name, ref in reference.items():
        r = small(bandpass(ref, sfreq, 0.05, 2.0))
        epochs = min(len(r) // per_epoch, len(quiet))
        keep = quiet[:epochs]
        rows = r[: epochs * per_epoch].reshape(epochs, per_epoch)[keep]
        frequencies, own = signal.welch(rows, fs=rate, nperseg=per_epoch, axis=1)
        own = own.mean(axis=0)
        band = (frequencies >= 0.12) & (frequencies <= 0.5)
        peak = float(frequencies[band][np.argmax(own[band])])
        entry: dict = {"breaths_a_minute": 60.0 * peak, "channels": {}}
        near = (frequencies >= peak - 0.05) & (frequencies <= peak + 0.05)
        for name, samples in channels.items():
            x = small(bandpass(samples, sfreq, 0.05, 2.0))
            xs = x[: epochs * per_epoch].reshape(epochs, per_epoch)[keep]
            calm = np.abs(xs - xs.mean(axis=1, keepdims=True)).max(axis=1) < EPOCH_LIMIT_UV
            _, pxx = signal.welch(xs[calm], fs=rate, nperseg=per_epoch, axis=1)
            _, pxy = signal.csd(xs[calm], rows[calm], fs=rate, nperseg=per_epoch, axis=1)
            _, pyy = signal.welch(rows[calm], fs=rate, nperseg=per_epoch, axis=1)
            pxx, pxy, pyy = pxx.mean(axis=0), pxy.mean(axis=0), pyy.mean(axis=0)
            coherence = np.abs(pxy) ** 2 / (pxx * pyy)
            width = frequencies[1] - frequencies[0]
            entry["channels"][name] = {
                "coherence_at_the_breath": float(coherence[near].mean()),
                "power_near_the_breath_uv2": float(pxx[near].sum() * width),
                "of_which_moves_with_the_breath_uv2": float((coherence[near] * pxx[near]).sum() * width),
            }
        block["references"][ref_name] = entry
    return block


def movement_block(channels: dict[str, np.ndarray], gyro: np.ndarray, sfreq: float, hypnogram: np.ndarray) -> dict:
    """How far each channel is thrown when the head turns, and how long it takes to come back."""
    per_epoch = int(30 * sfreq)
    turning = bandpass(gyro, sfreq, None, 2.0)
    floor = np.median(turning)
    spread = 1.4826 * np.median(np.abs(turning - floor))
    above = turning > floor + max(8 * spread, 3.0)
    starts = np.flatnonzero(above[1:] & ~above[:-1]) + 1
    # One movement for every stretch of turning, with ten seconds of stillness before it.
    onsets = []
    for start in starts:
        if not onsets or start - onsets[-1] > 10 * sfreq:
            onsets.append(int(start))
    asleep = [onset for onset in onsets if onset // per_epoch < len(hypnogram) and hypnogram[onset // per_epoch] in (1, 2, 3, 4)]
    block: dict = {
        "threshold_deg_per_s": float(floor + max(8 * spread, 3.0)),
        "movements": len(onsets),
        "movements_in_sleep": len(asleep),
        "hours": float(len(gyro) / sfreq / 3600),
        "channels": {},
    }
    for name, samples in channels.items():
        x = bandpass(samples, sfreq, 0.3, 30.0)
        throws, returns, befores = [], [], []
        for onset in asleep:
            if onset < 12 * sfreq or onset > len(x) - 32 * sfreq:
                continue
            before = x[onset - int(12 * sfreq) : onset - int(2 * sfreq)]
            level = 1.4826 * np.median(np.abs(before - np.median(before)))
            after = np.abs(x[onset - int(sfreq) : onset + int(30 * sfreq)])
            throws.append(float(after[: int(6 * sfreq)].max()))
            befores.append(float(level))
            # Seconds until the trace stays inside five times its level before the movement for two seconds.
            wild = after > max(5 * level, 30.0)
            last = np.flatnonzero(wild)
            returns.append(float(last[-1] / sfreq - 1.0) if len(last) else 0.0)
        if throws:
            block["channels"][name] = {
                "movements_measured": len(throws),
                "largest_swing_uv": {"median": float(np.median(throws)), "p25": float(np.percentile(throws, 25)), "p75": float(np.percentile(throws, 75)), "p90": float(np.percentile(throws, 90))},
                "level_before_uv": float(np.median(befores)),
                "seconds_to_settle": {"median": float(np.median(returns)), "p75": float(np.percentile(returns, 75)), "p90": float(np.percentile(returns, 90))},
            }
    return block


def analyse(folder: Path, name: str) -> dict:
    stem = f"{name}_task-Sleep_acq-"
    band, sfreq, band_units = read(folder / f"{stem}headband_eeg.edf", ("HB_1", "HB_2", "HB_PULSE", "HB_IMU_1", "HB_IMU_2", "HB_IMU_3", "HB_IMU_4", "HB_IMU_5", "HB_IMU_6"))
    lab, lab_rate, lab_units = read(folder / f"{stem}psg_eeg.edf", ("PSG_F3", "PSG_F4", "PSG_THOR", "PSG_ABD", "PSG_PULSE"))
    if lab_rate != sfreq:
        raise ValueError("the band and the lab are sampled at different rates")
    hypnogram = ft.read_hypnogram(folder / f"{stem}psg_events.tsv")
    per_epoch = int(30 * sfreq)
    epochs = min(len(hypnogram), len(band["HB_1"]) // per_epoch, len(lab["PSG_F3"]) // per_epoch)
    hypnogram = hypnogram[:epochs]
    band = {key: values[: epochs * per_epoch] for key, values in band.items()}
    lab = {key: values[: epochs * per_epoch] for key, values in lab.items()}

    eeg = {"HB_1": band["HB_1"], "HB_2": band["HB_2"], "HB_1m2": band["HB_1"] - band["HB_2"]}
    front = {"F3": lab["PSG_F3"], "F4": lab["PSG_F4"]}
    clean = np.ones(epochs, dtype=bool)
    for samples in (band["HB_1"], band["HB_2"]):
        rows = bandpass(samples, sfreq, 0.3, 40.0).reshape(epochs, per_epoch)
        clean &= (np.abs(rows).max(axis=1) < EPOCH_LIMIT_UV) & (rows.std(axis=1) > 0.5)
    quiet = clean & np.isin(hypnogram, QUIET)
    rng = np.random.default_rng(20261207)

    out: dict = {
        "night": name,
        "sfreq_hz": sfreq,
        "epochs": int(epochs),
        "quiet_epochs": int(quiet.sum()),
        "what_is_quiet": "N2 and N3 by the human scoring, with both band channels inside 400 uV",
        "units": {**band_units, **lab_units},
    }
    if "HB_PULSE" in band:
        out["pulse_by_the_bands_sensor"] = pulse_block(eeg, band["HB_PULSE"], sfreq, quiet, rng)
    if "PSG_PULSE" in lab:
        out["pulse_by_the_labs_sensor"] = pulse_block({**front, **eeg}, lab["PSG_PULSE"], sfreq, quiet, rng)
    references = {}
    if "PSG_THOR" in lab:
        references["chest_belt"] = lab["PSG_THOR"]
    axes = [band[key] for key in ("HB_IMU_1", "HB_IMU_2", "HB_IMU_3") if key in band]
    if axes:
        # The axis of the accelerometer that moves most with the breath.
        strength = [float(np.var(bandpass(axis, sfreq, 0.15, 0.45))) for axis in axes]
        references["accelerometer"] = axes[int(np.argmax(strength))]
    if references:
        out["breath"] = breath_block({**eeg, **front}, references, sfreq, quiet)
    turns = [band[key] for key in ("HB_IMU_4", "HB_IMU_5", "HB_IMU_6") if key in band]
    if turns:
        out["movement"] = movement_block({**eeg, **front}, np.sqrt(sum(turn**2 for turn in turns)), sfreq, hypnogram)
    return out


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Measure what a band picks up of the pulse, the breath and each movement.")
    parser.add_argument("--nights", nargs="+", required=True)
    parser.add_argument("--raw", type=Path, default=HERE / "raw")
    parser.add_argument("--out", type=Path, default=HERE / "band_artifacts.json")
    parser.add_argument("--min-free-gb", type=float, default=6.0)
    parser.add_argument("--keep-raw", action="store_true")
    args = parser.parse_args(argv)

    args.raw.mkdir(parents=True, exist_ok=True)
    licence = check_licence(args.raw, args.raw)
    (args.raw / "dataset.json").unlink(missing_ok=True)
    known = json.loads(args.out.read_text(encoding="utf-8")) if args.out.exists() else {"nights": {}}
    known["dataset"] = {key: licence[key] for key in ("name", "accession", "version", "doi", "url", "licence")}
    known["what"] = "What the band of each night picks up of the pulse, the breath and each movement. Numbers only: the recordings were deleted."
    for name in args.nights:
        show_disk()
        if free_gb(args.raw) < args.min_free_gb:
            print(f"[stop] less than {args.min_free_gb} GB free", flush=True)
            return 1
        folder = args.raw / name
        folder.mkdir(parents=True, exist_ok=True)
        stem = f"{name}_task-Sleep_acq-"
        started = time.time()
        try:
            for filename in (f"{stem}psg_events.tsv", f"{stem}psg_eeg.edf", f"{stem}headband_eeg.edf"):
                fetch(f"{BUCKET}/{name}/eeg/{filename}", folder / filename)
            megabytes = sum(path.stat().st_size for path in folder.iterdir()) / 1e6
            fetched = time.time() - started
            known["nights"][name] = analyse(folder, name)
            known["nights"][name]["measured_on"] = time.strftime("%Y-%m-%d")
            args.out.write_text(json.dumps(known, indent=2) + "\n", encoding="utf-8")
            print(f"{name} ok: {megabytes:.0f} MB fetched in {fetched:.0f} s, measured in {time.time() - started - fetched:.0f} s", flush=True)
        finally:
            if not args.keep_raw:
                shutil.rmtree(folder, ignore_errors=True)
    assert DATASET["accession"] in BUCKET
    return 0


if __name__ == "__main__":
    sys.exit(main())
