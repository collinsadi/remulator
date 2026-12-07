"""Measure one night of sleep: a per-epoch feature table and a summary.

Usage:
    measure_night.py <psg.edf> <events.tsv> <out_prefix> [<band.edf>]
                     [--band-json <band_eeg.json>] [--channels-tsv <psg_channels.tsv>]
                     [--night-id <id>] [--mains-hz 50]

Writes
    <out_prefix>.epochs.csv.gz   one row per 30-second epoch (see features.py)
    <out_prefix>.events.csv.gz   one row per detected spindle, slow wave and
                                 rapid eye movement
    <out_prefix>.summary.json    spectra and features per stage, the structure
                                 of the night, detected events and automatic
                                 staging compared with the given hypnogram

The first two arguments are a lab recording and its scoring in the layout of
OpenNeuro ds005555. `summarise_night` below does not depend on that layout:
it takes signals in microvolts under generic names, a sampling rate and a
hypnogram, so a simulated night can be measured by the same code.

In the summary, a list that runs along a named axis is written as
{"axis": <name>, "values": [...]} with the axis itself under "axes"; a list of
varying length (run lengths, for example) is written as {"list": [...]}.
Everything else is a number, null where it could not be measured, or text.
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import os
import platform
import sys
import time
import warnings

import numpy as np
import pandas as pd

import features as ft

SCHEMA = "night-summary-1"

# Sampling rate at which events are detected. Signals recorded faster are
# resampled to it first, so that the detectors see the same rate for every
# recording and every simulation.
DETECT_SFREQ = 128.0

# Fixed detector settings (YASA). These are the library's defaults, written
# out so that a change of default in a later version cannot go unnoticed.
SPINDLE_CHANNELS = ("C4", "F4")
SPINDLE_STAGES = (2, 3)
SPINDLE_SETTINGS = {
    "freq_sp": (12, 15),
    "freq_broad": (1, 30),
    "duration": (0.5, 2),
    "min_distance": 500,
    "thresh": {"rel_pow": 0.2, "corr": 0.65, "rms": 1.5},
    "multi_only": False,
    "remove_outliers": False,
}
SLOW_WAVE_CHANNELS = ("F4", "C4")
SLOW_WAVE_STAGES = (2, 3)
SLOW_WAVE_SETTINGS = {
    "freq_sw": (0.3, 1.5),
    "dur_neg": (0.3, 1.5),
    "dur_pos": (0.1, 1),
    "amp_neg": (40, 200),
    "amp_pos": (10, 150),
    "amp_ptp": (75, 350),
    "coupling": True,
    "coupling_params": {"freq_sp": (12, 16), "time": 1, "p": 0.05},
    "remove_outliers": False,
}
COOCCURRENCE_LOOKAROUND_S = 1.2
REM_STAGE = 4
REM_SETTINGS = {
    "amplitude": (50, 325),
    "duration": (0.3, 1.2),
    "relative_prominence": 0.8,
    "freq_rem": (0.5, 5),
    "remove_outliers": False,
}
# A chin EMG above this level in 10-100 Hz during sleep is noise, not muscle tone.
EMG_NOISY_UV = 10.0
EMG_NOISY_SHARE = 0.2

GAP_EDGES_S = np.arange(0.0, 30.0 + 0.25, 0.5)
PHASE_EDGES_DEG = np.arange(-180.0, 180.0 + 1.0, 20.0)
STAGING_LAGS = np.arange(-10, 11)

# Columns of the epoch table that are bookkeeping, not features.
_NOT_FEATURES = ("epoch", "onset_s", "stage", "stage_label", "stage_auto", "flag_unscored", "flag_amplitude", "flag_flat", "artifact")

# Features followed through the night, quarter by quarter of the sleep period.
QUARTER_FEATURES = ("C4_delta_fast_abs", "C4_slow_abs", "C4_sigma_abs", "C4_rms", "C4_slope_2_30", "F4_delta_fast_abs", "F4_rms")
QUARTERS = ("q1", "q2", "q3", "q4")
_NOT_FEATURE_ENDINGS = ("_flat", "_over_limit", "_zero_diff_fraction", "_bad")


def log(message: str) -> None:
    print(message, flush=True)


# --------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------


def versions() -> dict:
    import antropy
    import lightgbm
    import mne
    import scipy
    import sklearn
    import yasa

    return {
        "python": platform.python_version(),
        "numpy": np.__version__,
        "scipy": scipy.__version__,
        "pandas": pd.__version__,
        "mne": mne.__version__,
        "yasa": yasa.__version__,
        "scikit-learn": sklearn.__version__,
        "lightgbm": lightgbm.__version__,
        "antropy": antropy.__version__,
    }


def event_settings() -> dict:
    def plain(value):
        if isinstance(value, dict):
            return {k: plain(v) for k, v in value.items()}
        if isinstance(value, (tuple, list)):
            return [plain(v) for v in value]
        return value

    return {
        "library": "yasa",
        "detect_sfreq_hz": DETECT_SFREQ,
        "resampling": "scipy.signal.resample_poly when the recording is faster than detect_sfreq_hz",
        "mask": "epochs flagged as artifact are excluded, and for eye movements also epochs in which an eye "
        "channel is unusable; densities are per minute of the remaining stage time",
        "spindles": {
            "function": "yasa.spindles_detect",
            "channels": list(SPINDLE_CHANNELS),
            "include": list(SPINDLE_STAGES),
            **plain(SPINDLE_SETTINGS),
        },
        "slow_waves": {
            "function": "yasa.sw_detect",
            "channels": list(SLOW_WAVE_CHANNELS),
            "include": list(SLOW_WAVE_STAGES),
            **plain(SLOW_WAVE_SETTINGS),
            "cooccurrence_lookaround_s": COOCCURRENCE_LOOKAROUND_S,
            "phase": "angle of the analytic 0.3-1.5 Hz signal at the largest 12-16 Hz amplitude within 1 s "
            "of the negative peak; 0 deg is the positive peak, 180 deg the negative peak, "
            "-90 deg the rising zero crossing",
        },
        "rems": {
            "function": "yasa.rem_detect",
            "channels": ["EOG_L", "EOG_R"],
            "include": [REM_STAGE],
            **plain(REM_SETTINGS),
        },
        "gap_rule": "time from the end of one spindle to the start of the next on the same channel, "
        "counted only when the stretch between them is clean and of the same stage",
        "staging": {
            "function": "yasa.SleepStaging",
            "eeg": "C4",
            "eog": "EOG if present, otherwise EOG_L minus EOG_R (the horizontal derivation)",
            "emg": "EMG",
            "metadata": None,
            "classifier": "the pre-trained classifier bundled with the library",
            "lags_epochs": [int(v) for v in STAGING_LAGS],
        },
    }


def quantiles(values, low: float = 10, high: float = 90) -> dict:
    """Median with two percentiles, null when there is nothing to measure."""
    array = np.asarray(values, dtype=float)
    array = array[np.isfinite(array)]
    if array.size == 0:
        return {"median": None, f"p{low:g}": None, f"p{high:g}": None}
    lo, mid, hi = np.percentile(array, [low, 50, high])
    return {"median": float(mid), f"p{low:g}": float(lo), f"p{high:g}": float(hi)}


def vector(axis: str, values) -> dict:
    return {"axis": axis, "values": [None if not np.isfinite(v) else float(v) for v in np.asarray(values, dtype=float)]}


def to_plain(value, digits: int = 6):
    """Turn numpy values into plain JSON data; NaN and infinity become null."""
    if isinstance(value, dict):
        return {str(k): to_plain(v, digits) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_plain(v, digits) for v in value]
    if isinstance(value, np.ndarray):
        return [to_plain(v, digits) for v in value.tolist()]
    if isinstance(value, (bool, np.bool_)):
        return bool(value)
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        number = float(value)
        if not math.isfinite(number):
            return None
        return float(f"{number:.{digits}g}")
    return value


# --------------------------------------------------------------------------
# Per-stage summaries of the epoch table and of the spectra
# --------------------------------------------------------------------------


def feature_columns(table: pd.DataFrame) -> list[str]:
    return [c for c in table.columns if c not in _NOT_FEATURES and not c.endswith(_NOT_FEATURE_ENDINGS)]


def features_by_stage(table: pd.DataFrame, clean: np.ndarray, columns: list[str] | None = None) -> dict:
    """Median, 10th and 90th percentile of every feature over the clean epochs of each stage.

    For the envelope features a relative version is added: the power in a
    modulation band divided by the squared mean envelope of the same epoch.
    """
    columns = columns if columns is not None else feature_columns(table)
    labels = table["stage_label"].to_numpy()
    out = {}
    for label in ft.STAGE_LABELS:
        in_stage = labels == label
        keep = in_stage & clean
        block: dict = {"n_epochs": int(in_stage.sum()), "n_clean": int(keep.sum())}
        for column in columns:
            values = table[column].to_numpy(dtype=float)[keep]
            block[column] = quantiles(values)
            if "_mod_" in column and "_env_" in column:
                mean_column = column.split("_mod_")[0] + "_mean"
                mean = table[mean_column].to_numpy(dtype=float)[keep]
                with np.errstate(divide="ignore", invalid="ignore"):
                    block[column.replace("_mod_", "_modrel_")] = quantiles(values / mean**2)
        out[label] = block
    return out


def spectra_by_stage(signals: dict, sfreq: float, table: pd.DataFrame, clean: np.ndarray, eeg_like=()) -> tuple[dict, list]:
    """Median spectrum per stage and channel over clean epochs, with quartiles.

    Returns the nested summary and the frequency axis. For channels named in
    `eeg_like`, the aperiodic slopes are also fitted on the median spectrum.
    """
    labels = table["stage_label"].to_numpy()
    n_epochs = len(table)
    out: dict = {label: {} for label in ft.STAGE_LABELS}
    axis: list = []
    for name, samples in signals.items():
        freqs, psd = ft.epoch_psd(samples, sfreq, n_epochs)
        step = freqs[1] - freqs[0]
        first = int(round(ft.PSD_FMIN / step))
        last = min(int(round(ft.PSD_FMAX / step)), len(freqs) - 1)
        pick = slice(first, last + 1)
        axis = [float(f) for f in freqs[pick]]
        for label in ft.STAGE_LABELS:
            keep = (labels == label) & clean
            block: dict = {"n": int(keep.sum())}
            if keep.any():
                low, mid, high = np.percentile(psd[keep][:, pick], [25, 50, 75], axis=0)
                block["median"] = vector("freqs_hz", mid)
                block["p25"] = vector("freqs_hz", low)
                block["p75"] = vector("freqs_hz", high)
                if name in eeg_like:
                    full = np.median(psd[keep], axis=0)
                    slope, offset = ft.fit_slope(freqs, full, *ft.SLOPE_LOW, exclude=ft.SLOPE_LOW_EXCLUDE)
                    block["slope_2_30_of_median"] = float(slope)
                    block["offset_2_30_of_median"] = float(offset)
                    slope, offset = ft.fit_slope(freqs, full, *ft.SLOPE_HIGH)
                    block["slope_30_45_of_median"] = float(slope)
                    block["offset_30_45_of_median"] = float(offset)
            else:
                nothing = np.full(len(axis), np.nan)
                block["median"] = vector("freqs_hz", nothing)
                block["p25"] = vector("freqs_hz", nothing)
                block["p75"] = vector("freqs_hz", nothing)
                if name in eeg_like:
                    for key in ("slope_2_30_of_median", "offset_2_30_of_median", "slope_30_45_of_median", "offset_30_45_of_median"):
                        block[key] = None
            out[label][name] = block
    return out, axis


def mains_line_rms(samples: np.ndarray, sfreq: float, keep: np.ndarray, mains_hz: float) -> float | None:
    """Size of the mains hum in microvolts RMS: the power in the median
    spectrum of the kept epochs within 0.5 Hz of the mains frequency, above
    the level of the bins 1.5 to 3 Hz away on either side."""
    if not keep.any() or mains_hz + 3.0 >= 0.5 * sfreq:
        return None
    freqs, psd = ft.epoch_psd(samples, sfreq, len(keep))
    middle = np.median(psd[keep], axis=0)
    step = freqs[1] - freqs[0]
    distance = np.abs(freqs - mains_hz)
    line = distance <= 0.5 + 1e-9
    around = (distance >= 1.5 - 1e-9) & (distance <= 3.0 + 1e-9)
    excess = ((middle[line] - np.median(middle[around])) * step).sum()
    return float(np.sqrt(max(excess, 0.0)))


def quality_block(data_uv: dict, table: pd.DataFrame, hypnogram: np.ndarray, sfreq: float, mains_hz: float | None = None) -> dict:
    per_epoch = int(round(ft.EPOCH_S * sfreq))
    signal_epochs = min(len(v) for v in data_uv.values()) // per_epoch
    codes, counts = np.unique(np.asarray(hypnogram).astype(int), return_counts=True)
    labels = table["stage_label"].to_numpy()
    clean = ~table["artifact"].to_numpy()
    scored = ~table["flag_unscored"].to_numpy()
    channels = {}
    for name, samples in data_uv.items():
        centre = float(np.median(samples))
        entry = {
            "median_uv": centre,
            "robust_sd_uv": 1.4826 * float(np.median(np.abs(samples - centre))),
            "share_samples_at_extremes": float(np.mean((samples == samples.min()) | (samples == samples.max()))),
        }
        if f"{name}_over_limit" in table:
            entry["share_scored_epochs_over_limit"] = float(table[f"{name}_over_limit"].to_numpy()[scored].mean()) if scored.any() else None
            entry["share_scored_epochs_flat"] = float(table[f"{name}_flat"].to_numpy()[scored].mean()) if scored.any() else None
        if mains_hz:
            entry["mains_line_rms_uv"] = mains_line_rms(samples, sfreq, clean, mains_hz)
        unchanging, at_limit, _ = ft.channel_faults(samples, sfreq, len(table))
        entry["share_scored_epochs_unchanging"] = float((unchanging[scored] > ft.FLAT_ZERO_DIFF_FRACTION).mean()) if scored.any() else None
        entry["share_scored_epochs_at_limits"] = float((at_limit[scored] > ft.AT_LIMIT_SHARE).mean()) if scored.any() else None
        channels[name] = entry

    notes = []
    for name, entry in channels.items():
        if (entry["share_scored_epochs_at_limits"] or 0) > 0.05:
            notes.append(f"{name}: at the limits of its range in {entry['share_scored_epochs_at_limits']:.0%} of scored epochs")
        if name not in ft.EEG_NAMES and (entry["share_scored_epochs_unchanging"] or 0) > 0.05:
            notes.append(f"{name}: unchanging in {entry['share_scored_epochs_unchanging']:.0%} of scored epochs")
    chin = None
    column = next((c for c in ("EMG_rms_10_100_no_mains", "EMG_rms_10_100") if c in table), None)
    if column:
        values = table[column].to_numpy(dtype=float)
        stage = table["stage"].to_numpy()
        usable = clean & np.isfinite(values)
        asleep = usable & np.isin(stage, [2, 3, 4])
        awake = usable & (stage == 0)
        chin = {
            "column": column,
            "limit_uv": EMG_NOISY_UV,
            "sleep_median_uv": float(np.median(values[asleep])) if asleep.any() else None,
            "wake_median_uv": float(np.median(values[awake])) if awake.any() else None,
            "share_sleep_epochs_over_limit": float(np.mean(values[asleep] > EMG_NOISY_UV)) if asleep.any() else None,
        }
        if (chin["share_sleep_epochs_over_limit"] or 0) > EMG_NOISY_SHARE:
            notes.append(
                f"chin EMG: above {EMG_NOISY_UV:g} uV in {chin['share_sleep_epochs_over_limit']:.0%} of clean sleep epochs "
                f"(median {chin['sleep_median_uv']:.1f} uV); that is noise, not muscle tone"
            )
    if abs(signal_epochs - len(hypnogram)) > 1:
        notes.append(f"hypnogram has {len(hypnogram)} epochs but the signals hold {signal_epochs}")
    for name, entry in channels.items():
        if name in ft.EEG_NAMES:
            if not 3.0 <= entry["robust_sd_uv"] <= 300.0:
                notes.append(f"{name}: robust SD {entry['robust_sd_uv']:.1f} uV is outside 3-300, check the unit")
            if (entry.get("share_scored_epochs_flat") or 0) > 0.05:
                notes.append(f"{name}: flat in {entry['share_scored_epochs_flat']:.0%} of scored epochs")
            if (entry.get("share_scored_epochs_over_limit") or 0) > 0.30:
                notes.append(f"{name}: over the amplitude limit in {entry['share_scored_epochs_over_limit']:.0%} of scored epochs")
    return {
        "hypnogram_epochs": int(len(hypnogram)),
        "signal_epochs": int(signal_epochs),
        "n_epochs": int(len(table)),
        "stage_code_counts": {str(int(c)): int(n) for c, n in zip(codes, counts)},
        "n_unscored": int(table["flag_unscored"].sum()),
        "n_flag_amplitude": int(table["flag_amplitude"].sum()),
        "n_flag_flat": int(table["flag_flat"].sum()),
        "n_artifact": int(table["artifact"].sum()),
        "n_clean": int(clean.sum()),
        "clean_by_stage": {label: int(((labels == label) & clean).sum()) for label in ft.STAGE_LABELS},
        "channels": channels,
        "chin_emg": chin,
        "notes": notes,
    }


# --------------------------------------------------------------------------
# Events (YASA)
# --------------------------------------------------------------------------


def _detection_inputs(data_uv: dict, sfreq: float, table: pd.DataFrame, names):
    """Signals at the detection rate and a per-sample stage vector in which
    flagged epochs carry -1, so that no detector looks at them."""
    per_epoch = int(round(ft.EPOCH_S * sfreq))
    n_epochs = len(table)
    rate = DETECT_SFREQ if sfreq > DETECT_SFREQ else sfreq
    stage = np.where(table["artifact"].to_numpy(), -1, table["stage"].to_numpy()).astype(int)
    signals = {}
    for name in names:
        if name in data_uv:
            samples = np.asarray(data_uv[name][: n_epochs * per_epoch], dtype=np.float64)
            signals[name] = ft.resample_to(samples - np.median(samples), sfreq, rate)
    per_epoch_out = int(round(ft.EPOCH_S * rate))
    stage_up = np.repeat(stage, per_epoch_out)
    for name, samples in signals.items():
        if len(samples) != len(stage_up):
            signals[name] = samples[: len(stage_up)] if len(samples) > len(stage_up) else np.pad(samples, (0, len(stage_up) - len(samples)))
    return signals, stage, stage_up, rate


def _gap_histogram(starts, ends, same_stage_cumulative, rate: float) -> dict:
    """Histogram of the gaps between successive events that are separated only
    by clean signal of the same stage."""
    gaps, intervals = [], []
    for index in range(len(starts) - 1):
        a = int(round(ends[index] * rate))
        b = int(round(starts[index + 1] * rate))
        if b > a and same_stage_cumulative[b] - same_stage_cumulative[a] == b - a:
            gaps.append(starts[index + 1] - ends[index])
            intervals.append(starts[index + 1] - starts[index])
    gaps = np.asarray(gaps, dtype=float)
    intervals = np.asarray(intervals, dtype=float)
    return {
        "n_gaps": int(gaps.size),
        "n_gaps_over_30s": int((gaps >= GAP_EDGES_S[-1]).sum()),
        "gap_s": quantiles(gaps),
        "gap_hist": vector("gap_bin_start_s", np.histogram(gaps, bins=GAP_EDGES_S)[0]),
        "onset_interval_s": quantiles(intervals),
        "onset_interval_hist": vector("gap_bin_start_s", np.histogram(intervals, bins=GAP_EDGES_S)[0]),
    }


def _empty_frame(columns) -> pd.DataFrame:
    return pd.DataFrame({c: pd.Series(dtype=float) for c in columns})


def detect_events(data_uv: dict, sfreq: float, table: pd.DataFrame):
    """Spindles, slow waves and rapid eye movements with fixed settings.

    Returns `(summary, events)`: the per-stage summary and a table with one
    row per detected event (times in seconds from the start of the night).
    """
    import yasa

    names = sorted(set(SPINDLE_CHANNELS) | set(SLOW_WAVE_CHANNELS) | {"EOG_L", "EOG_R"})
    signals, stage, stage_up, rate = _detection_inputs(data_uv, sfreq, table, names)
    minutes = {code: float((stage == code).sum() * ft.EPOCH_S / 60.0) for code in ft.STAGE_CODES}
    cumulative = {code: np.concatenate(([0], np.cumsum(stage_up == code))) for code in (2, 3)}
    out: dict = {"detect_sfreq_hz": float(rate), "clean_minutes": {ft.STAGE_CODES[c]: m for c, m in minutes.items()}}

    # Spindles
    spindle_events = None
    spindle_columns = ["Start", "Peak", "End", "Duration", "Amplitude", "AmpFiltered", "RMS", "AbsPower", "RelPower", "Frequency", "Oscillations", "Symmetry", "Stage", "Channel"]
    channels = [c for c in SPINDLE_CHANNELS if c in signals]
    if channels and np.isin(stage_up, SPINDLE_STAGES).any():
        result = yasa.spindles_detect(
            np.vstack([signals[c] for c in channels]),
            sf=rate,
            ch_names=channels,
            hypno=stage_up,
            include=SPINDLE_STAGES,
            **SPINDLE_SETTINGS,
        )
        spindle_events = result.summary() if result is not None else None
    frame = spindle_events if spindle_events is not None else _empty_frame(spindle_columns)
    block: dict = {}
    for code in SPINDLE_STAGES:
        label = ft.STAGE_CODES[code]
        block[label] = {}
        for channel in SPINDLE_CHANNELS:
            if channel not in signals:
                continue
            chosen = frame[(frame["Channel"] == channel) & (frame["Stage"] == code)].sort_values("Start")
            entry = {
                "count": int(len(chosen)),
                "minutes": minutes[code],
                "density_per_min": len(chosen) / minutes[code] if minutes[code] > 0 else None,
                "duration_s": quantiles(chosen["Duration"]),
                "amplitude_uv": quantiles(chosen["Amplitude"]),
                "frequency_hz": quantiles(chosen["Frequency"]),
                "amplitude_sigma_uv": quantiles(chosen["AmpFiltered"]),
                "rms_uv": quantiles(chosen["RMS"]),
                "oscillations": quantiles(chosen["Oscillations"]),
                "symmetry": quantiles(chosen["Symmetry"]),
                "rel_power": quantiles(chosen["RelPower"]),
            }
            entry.update(_gap_histogram(chosen["Start"].to_numpy(), chosen["End"].to_numpy(), cumulative[code], rate))
            block[label][channel] = entry
    out["spindles"] = block

    # Slow waves, with coupling to the spindle band
    slow_columns = ["Start", "NegPeak", "MidCrossing", "PosPeak", "End", "Duration", "ValNegPeak", "ValPosPeak", "PTP", "Slope", "Frequency", "SigmaPeak", "PhaseAtSigmaPeak", "ndPAC", "Stage", "Channel", "CooccurringSpindle", "DistanceSpindleToSW"]
    slow_events = None
    channels = [c for c in SLOW_WAVE_CHANNELS if c in signals]
    if channels and np.isin(stage_up, SLOW_WAVE_STAGES).any():
        result = yasa.sw_detect(
            np.vstack([signals[c] for c in channels]),
            sf=rate,
            ch_names=channels,
            hypno=stage_up,
            include=SLOW_WAVE_STAGES,
            **SLOW_WAVE_SETTINGS,
        )
        if result is not None:
            if spindle_events is not None and len(np.intersect1d(result.summary()["Channel"].unique(), spindle_events["Channel"].unique())):
                result.find_cooccurring_spindles(spindle_events, lookaround=COOCCURRENCE_LOOKAROUND_S)
            slow_events = result.summary()
    frame = slow_events if slow_events is not None else _empty_frame(slow_columns)
    for column in ("CooccurringSpindle", "DistanceSpindleToSW"):
        if column not in frame:
            frame[column] = np.nan
    block = {}
    for code in SLOW_WAVE_STAGES:
        label = ft.STAGE_CODES[code]
        block[label] = {}
        for channel in SLOW_WAVE_CHANNELS:
            if channel not in signals:
                continue
            chosen = frame[(frame["Channel"] == channel) & (frame["Stage"] == code)].sort_values("Start")
            phase = chosen["PhaseAtSigmaPeak"].to_numpy(dtype=float)
            phase = phase[np.isfinite(phase)]
            if phase.size:
                resultant = np.exp(1j * phase).mean()
                mean_deg = float(np.degrees(np.angle(resultant)))
                length = float(np.abs(resultant))
            else:
                mean_deg, length = None, None
            together = chosen["CooccurringSpindle"].to_numpy(dtype=float)
            entry = {
                "count": int(len(chosen)),
                "minutes": minutes[code],
                "density_per_min": len(chosen) / minutes[code] if minutes[code] > 0 else None,
                "duration_s": quantiles(chosen["Duration"]),
                "amplitude_ptp_uv": quantiles(chosen["PTP"]),
                "frequency_hz": quantiles(chosen["Frequency"]),
                "neg_peak_uv": quantiles(chosen["ValNegPeak"]),
                "pos_peak_uv": quantiles(chosen["ValPosPeak"]),
                "slope_uv_per_s": quantiles(chosen["Slope"]),
                "sigma_peak_phase_mean_deg": mean_deg,
                "sigma_peak_phase_vector_length": length,
                "sigma_peak_phase_hist": vector("phase_bin_start_deg", np.histogram(np.degrees(phase), bins=PHASE_EDGES_DEG)[0]),
                "ndpac": quantiles(chosen["ndPAC"]),
                "share_with_spindle": float(np.nanmean(together)) if np.isfinite(together).any() else None,
                "spindle_peak_minus_neg_peak_s": quantiles(chosen["DistanceSpindleToSW"]),
            }
            block[label][channel] = entry
    out["slow_waves"] = block

    # Rapid eye movements: needs both eye channels, each against a common
    # reference. Epochs in which an eye channel is unusable are left out too.
    rem_label = ft.STAGE_CODES[REM_STAGE]
    rem_events = None
    if "EOG_L" in signals and "EOG_R" in signals:
        rem_columns = ["Start", "Peak", "End", "Duration", "LOCAbsValPeak", "ROCAbsValPeak", "LOCAbsRiseSlope", "ROCAbsRiseSlope", "LOCAbsFallSlope", "ROCAbsFallSlope", "Stage"]
        frame = _empty_frame(rem_columns)
        eye_stage = np.where(table["EOG_bad"].to_numpy(), -1, stage) if "EOG_bad" in table else stage
        eye_stage_up = np.repeat(eye_stage, len(stage_up) // len(stage))
        eye_minutes = float((eye_stage == REM_STAGE).sum() * ft.EPOCH_S / 60.0)
        eye_cumulative = np.concatenate(([0], np.cumsum(eye_stage_up == REM_STAGE)))
        if (eye_stage_up == REM_STAGE).any():
            result = yasa.rem_detect(signals["EOG_L"], signals["EOG_R"], rate, hypno=eye_stage_up, include=REM_STAGE, **REM_SETTINGS)
            if result is not None:
                frame = result.summary()
                rem_events = frame
        chosen = frame[frame["Stage"] == REM_STAGE].sort_values("Start")
        peaks = chosen["Peak"].to_numpy(dtype=float)
        entry = {
            "available": True,
            "count": int(len(chosen)),
            "minutes": eye_minutes,
            "density_per_min": len(chosen) / eye_minutes if eye_minutes > 0 else None,
            "duration_s": quantiles(chosen["Duration"]),
            "amplitude_uv": quantiles(0.5 * (chosen["LOCAbsValPeak"] + chosen["ROCAbsValPeak"])),
            "amplitude_left_uv": quantiles(chosen["LOCAbsValPeak"]),
            "amplitude_right_uv": quantiles(chosen["ROCAbsValPeak"]),
            "rise_slope_uv_per_s": quantiles(0.5 * (chosen["LOCAbsRiseSlope"] + chosen["ROCAbsRiseSlope"])),
            "fall_slope_uv_per_s": quantiles(0.5 * (chosen["LOCAbsFallSlope"] + chosen["ROCAbsFallSlope"])),
        }
        entry.update(_gap_histogram(peaks, peaks, eye_cumulative, rate))
        for key in ("gap_s", "gap_hist", "n_gaps_over_30s"):
            entry.pop(key)
        entry["peak_interval_s"] = entry.pop("onset_interval_s")
        entry["peak_interval_hist"] = entry.pop("onset_interval_hist")
        entry["n_intervals"] = entry.pop("n_gaps")
        out["rems"] = {rem_label: entry}
    else:
        out["rems"] = {rem_label: {"available": False, "reason": "needs a left and a right eye channel against a common reference; this recording has one bipolar eye channel"}}

    parts = []
    if spindle_events is not None:
        f = spindle_events
        parts.append(pd.DataFrame({
            "kind": "spindle", "channel": f["Channel"], "stage": f["Stage"], "start_s": f["Start"], "peak_s": f["Peak"], "end_s": f["End"],
            "duration_s": f["Duration"], "amplitude_uv": f["Amplitude"], "frequency_hz": f["Frequency"], "amplitude_sigma_uv": f["AmpFiltered"],
            "rms_uv": f["RMS"], "rel_power": f["RelPower"], "oscillations": f["Oscillations"], "symmetry": f["Symmetry"],
        }))
    if slow_events is not None:
        f = slow_events
        parts.append(pd.DataFrame({
            "kind": "slow_wave", "channel": f["Channel"], "stage": f["Stage"], "start_s": f["Start"], "peak_s": f["NegPeak"], "end_s": f["End"],
            "duration_s": f["Duration"], "amplitude_uv": f["PTP"], "frequency_hz": f["Frequency"], "neg_peak_uv": f["ValNegPeak"],
            "pos_peak_uv": f["ValPosPeak"], "slope_uv_per_s": f["Slope"], "mid_crossing_s": f["MidCrossing"], "pos_peak_s": f["PosPeak"],
            "sigma_peak_s": f["SigmaPeak"], "phase_at_sigma_peak_rad": f["PhaseAtSigmaPeak"], "ndpac": f["ndPAC"],
            "with_spindle": f["CooccurringSpindle"] if "CooccurringSpindle" in f else np.nan,
        }))
    if rem_events is not None:
        f = rem_events
        parts.append(pd.DataFrame({
            "kind": "rem", "channel": "EOG_L*EOG_R", "stage": f["Stage"], "start_s": f["Start"], "peak_s": f["Peak"], "end_s": f["End"],
            "duration_s": f["Duration"], "amplitude_uv": 0.5 * (f["LOCAbsValPeak"] + f["ROCAbsValPeak"]),
            "amplitude_left_uv": f["LOCAbsValPeak"], "amplitude_right_uv": f["ROCAbsValPeak"],
            "rise_slope_uv_per_s": 0.5 * (f["LOCAbsRiseSlope"] + f["ROCAbsRiseSlope"]),
            "fall_slope_uv_per_s": 0.5 * (f["LOCAbsFallSlope"] + f["ROCAbsFallSlope"]),
        }))
    base = ["kind", "channel", "stage", "start_s", "peak_s", "end_s", "duration_s", "amplitude_uv", "frequency_hz"]
    if parts:
        events = pd.concat(parts, ignore_index=True, sort=False)
        events = events[base + [c for c in events.columns if c not in base]]
        events["stage"] = events["stage"].astype(int)
        events["epoch"] = np.floor(events["start_s"] / ft.EPOCH_S).astype(int)
    else:
        events = pd.DataFrame({c: pd.Series(dtype=float) for c in base + ["epoch"]})
    return out, events


def quarters_block(table: pd.DataFrame, events: pd.DataFrame) -> dict:
    """How the night changes from its first to its last quarter.

    The sleep period (first to last epoch of sleep) is cut into four equal
    parts. Given per part: minutes of each stage, the median of a few features
    over clean N2 and N3 epochs, and event densities per minute of clean
    stage time (spindles at C4 and slow waves at F4 in N2 and N3 together,
    rapid eye movements in REM with usable eye channels).
    """
    stage = table["stage"].to_numpy().astype(int)
    labels = table["stage_label"].to_numpy()
    clean = ~table["artifact"].to_numpy()
    asleep = np.isin(stage, [1, 2, 3, 4])
    per_min = ft.EPOCH_S / 60.0
    part = np.full(len(stage), -1)
    if asleep.any():
        onset = int(np.argmax(asleep))
        last = int(len(stage) - 1 - np.argmax(asleep[::-1]))
        edges = np.round(np.linspace(onset, last + 1, 5)).astype(int)
        for number in range(4):
            part[edges[number] : edges[number + 1]] = number
    nrem = clean & np.isin(stage, [2, 3])
    rem = clean & (stage == REM_STAGE)
    if "EOG_bad" in table:
        rem &= ~table["EOG_bad"].to_numpy()

    def per_quarter(function) -> dict:
        return {name: function(part == number) for number, name in enumerate(QUARTERS)}

    out: dict = {
        "stage_min": {label: per_quarter(lambda q, label=label: float(((labels == label) & q).sum() * per_min)) for label in ft.STAGE_LABELS},
        "nrem_clean_min": per_quarter(lambda q: float((nrem & q).sum() * per_min)),
        "rem_clean_min": per_quarter(lambda q: float((rem & q).sum() * per_min)),
        "nrem": {},
    }
    for feature in QUARTER_FEATURES:
        if feature in table:
            values = table[feature].to_numpy(dtype=float)
            out["nrem"][feature] = per_quarter(lambda q, values=values: float(np.nanmedian(values[nrem & q])) if (nrem & q).any() else None)

    def density(kind: str, channel: str | None, stages, minutes: dict) -> dict:
        chosen = events[(events["kind"] == kind) & events["stage"].isin(stages)] if len(events) else events
        if channel is not None and len(chosen):
            chosen = chosen[chosen["channel"] == channel]
        where = part[np.clip(chosen["epoch"].to_numpy(dtype=int), 0, len(part) - 1)] if len(chosen) else np.array([], dtype=int)
        return {name: (float((where == number).sum() / minutes[name]) if minutes[name] > 0 else None) for number, name in enumerate(QUARTERS)}

    out["spindles_C4_per_min"] = density("spindle", "C4", SPINDLE_STAGES, out["nrem_clean_min"])
    out["slow_waves_F4_per_min"] = density("slow_wave", "F4", SLOW_WAVE_STAGES, out["nrem_clean_min"])
    if "EOG_corr" in table.columns:  # present only when the night has two eye channels
        out["rems_per_min"] = density("rem", None, [REM_STAGE], out["rem_clean_min"])
    return out


# --------------------------------------------------------------------------
# Automatic staging (YASA) against the given hypnogram
# --------------------------------------------------------------------------


def _agreement(human: np.ndarray, auto: np.ndarray) -> dict:
    from sklearn.metrics import cohen_kappa_score, confusion_matrix, f1_score

    codes = list(ft.STAGE_CODES)
    names = [ft.STAGE_CODES[c] for c in codes]
    matrix = confusion_matrix(human, auto, labels=codes) if len(human) else np.zeros((len(codes), len(codes)), dtype=int)
    out = {"n_epochs": int(len(human)), "accuracy": None, "kappa": None}
    scores = np.full(len(codes), np.nan)
    if len(human):
        out["accuracy"] = float(np.mean(human == auto))
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            kappa = float(cohen_kappa_score(human, auto, labels=codes))
        out["kappa"] = kappa if math.isfinite(kappa) else None
        scores = f1_score(human, auto, labels=codes, average=None, zero_division=0).astype(float)
        scores[matrix.sum(axis=1) == 0] = np.nan  # a stage that was never scored has no F1
    totals = matrix.sum(axis=1)
    recall = np.divide(np.diag(matrix), totals, out=np.full(len(codes), np.nan), where=totals > 0)
    out["f1"] = {name: (float(v) if np.isfinite(v) else None) for name, v in zip(names, scores)}
    out["recall"] = {name: (float(v) if np.isfinite(v) else None) for name, v in zip(names, recall)}
    out["confusion"] = {f"{a}>{b}": int(matrix[i, j]) for i, a in enumerate(names) for j, b in enumerate(names)}
    return out


def _stage_with(eeg: np.ndarray, eye: np.ndarray, chin: np.ndarray, sfreq: float):
    """Run YASA's stager on three signals in microvolts. Returns the predicted
    codes and the probability of the predicted stage, per epoch."""
    import mne
    import yasa

    info = mne.create_info(["eeg", "eog", "emg"], sfreq, ["eeg", "eog", "emg"])
    raw = mne.io.RawArray(np.vstack([eeg, eye, chin]) * 1e-6, info, verbose=False)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        predicted = yasa.SleepStaging(raw, eeg_name="eeg", eog_name="eog", emg_name="emg").predict()
    return predicted.as_int().to_numpy().astype(int), predicted.proba.max(axis=1).to_numpy()


def auto_stage(data_uv: dict, sfreq: float, table: pd.DataFrame):
    """Stage the night with YASA on C4, an eye channel and the chin, and
    compare with the given hypnogram, epoch by epoch.

    The eye channel is the horizontal derivation: the single bipolar channel
    when the recording has one, otherwise left minus right. That keeps
    recordings with one and with two eye channels comparable. When both eye
    channels exist, the result with each of them alone is added for reference.

    Returns `(comparison, predicted codes)`; the second is None when the
    channels needed are not all present.
    """
    two_eyes = "EOG_L" in data_uv and "EOG_R" in data_uv
    if "C4" not in data_uv or "EMG" not in data_uv or not (two_eyes or "EOG" in data_uv):
        return {"available": False, "reason": "needs C4, an eye channel and the chin EMG"}, None
    if "EOG" in data_uv:
        eye, eye_name = data_uv["EOG"], "EOG"
    else:
        eye, eye_name = data_uv["EOG_L"] - data_uv["EOG_R"], "EOG_L - EOG_R"
    auto, confidence = _stage_with(data_uv["C4"], eye, data_uv["EMG"], sfreq)

    n = min(len(auto), len(table))
    human = table["stage"].to_numpy()[:n].astype(int)
    auto = auto[:n]
    scored = np.isin(human, list(ft.STAGE_CODES))
    clean = scored & ~table["artifact"].to_numpy()[:n]

    by_lag = []
    for lag in STAGING_LAGS:
        if lag >= 0:
            a, b = human[: n - lag], auto[lag:]
        else:
            a, b = human[-lag:], auto[: n + lag]
        ok = np.isin(a, list(ft.STAGE_CODES))
        by_lag.append(float(np.mean(a[ok] == b[ok])) if ok.any() else np.nan)
    best = int(STAGING_LAGS[int(np.nanargmax(by_lag))]) if np.isfinite(by_lag).any() else None

    out = {
        "available": True,
        "channels": {"eeg": "C4", "eog": eye_name, "emg": "EMG"},
        "all_scored": _agreement(human[scored], auto[scored]),
        "clean_only": _agreement(human[clean], auto[clean]),
        "mean_confidence": float(np.mean(confidence[:n][scored])) if scored.any() else None,
        "accuracy_by_lag": vector("staging_lag_epochs", by_lag),
        "best_lag_epochs": best,
        "predicted_stage_min": {ft.STAGE_CODES[c]: float((auto == c).sum() * ft.EPOCH_S / 60.0) for c in ft.STAGE_CODES},
    }
    if two_eyes:
        other = {}
        for name in ("EOG_L", "EOG_R"):
            alone, _ = _stage_with(data_uv["C4"], data_uv[name], data_uv["EMG"], sfreq)
            result = _agreement(human[scored], alone[:n][scored])
            other[name] = {"accuracy": result["accuracy"], "kappa": result["kappa"], "recall_R": result["recall"]["R"]}
        out["with_one_eye_channel"] = other
    return out, auto


# --------------------------------------------------------------------------
# The whole night
# --------------------------------------------------------------------------


def summarise_night(data_uv: dict, sfreq: float, hypnogram: np.ndarray, *, mains_hz: float | None = 50.0):
    """Measure a night given as signals in microvolts and a hypnogram.

    Returns `(table, summary, events)`: the per-epoch feature table (with one
    extra column, `stage_auto`, when automatic staging ran), the summary as
    plain data, and the table of detected events.
    """
    started = time.time()
    table = ft.epoch_features(data_uv, sfreq, hypnogram, mains_hz=mains_hz)
    clean = ~table["artifact"].to_numpy()
    log(f"[measure] features: {table.shape[0]} epochs x {table.shape[1]} columns in {time.time() - started:.0f} s")

    eeg = [name for name in ft.EEG_NAMES if name in data_uv]
    spectra, freq_axis = spectra_by_stage(data_uv, sfreq, table, clean, eeg_like=eeg)
    quality = quality_block(data_uv, table, hypnogram, sfreq, mains_hz)

    started = time.time()
    events, event_table = detect_events(data_uv, sfreq, table)
    log(f"[measure] events in {time.time() - started:.0f} s: {event_table['kind'].value_counts().to_dict() if len(event_table) else 'none'}")

    started = time.time()
    staging, auto = auto_stage(data_uv, sfreq, table)
    if auto is not None:
        stage_auto = np.full(len(table), -1)
        stage_auto[: min(len(auto), len(table))] = auto[: len(table)]
        table["stage_auto"] = stage_auto
        if staging["best_lag_epochs"] not in (0, None):
            quality["notes"].append(
                f"automatic staging agrees best when shifted by {staging['best_lag_epochs']} epochs: the hypnogram may be offset from the signals"
            )
    log(f"[measure] staging in {time.time() - started:.0f} s")

    summary = {
        "schema": SCHEMA,
        "sfreq_hz": float(sfreq),
        "channels": list(data_uv),
        "settings": {"features": ft.settings(), "events": event_settings()},
        "software": versions(),
        "axes": {
            "freqs_hz": freq_axis,
            "gap_bin_start_s": [float(v) for v in GAP_EDGES_S[:-1]],
            "phase_bin_start_deg": [float(v) for v in PHASE_EDGES_DEG[:-1]],
            "staging_lag_epochs": [int(v) for v in STAGING_LAGS],
        },
        "quality": quality,
        "hypnogram": ft.hypnogram_stats(np.asarray(hypnogram)[: len(table)]),
        "features": features_by_stage(table, clean),
        "spectra": spectra,
        "events": events,
        "quarters": quarters_block(table, event_table),
        "staging": staging,
    }
    return table, summary, event_table


# --------------------------------------------------------------------------
# The forehead band of ds005555
# --------------------------------------------------------------------------

BAND_LABELS = ("HB_1", "HB_2")
BAND_DIFFERENCE = "HB_1m2"
BAND_MAX_LAG_S = 0.5
BAND_CLEAR_PEAK = 0.3


def _best_lag(a: np.ndarray, b: np.ndarray, max_lag: int):
    """Lag (in samples) and value of the largest normalised cross-correlation of
    each row of `a` with the same row of `b`. A positive lag means `a` is late."""
    a = a - a.mean(axis=1, keepdims=True)
    b = b - b.mean(axis=1, keepdims=True)
    n = a.shape[1]
    size = 2 * n
    fa = np.fft.rfft(a, size, axis=1)
    fb = np.fft.rfft(b, size, axis=1)
    cross = np.fft.irfft(fa * np.conj(fb), size, axis=1)
    lags = np.concatenate((np.arange(0, max_lag + 1), np.arange(-max_lag, 0)))
    window = np.concatenate((cross[:, : max_lag + 1], cross[:, -max_lag:]), axis=1)
    with np.errstate(divide="ignore", invalid="ignore"):
        window = window / np.sqrt((a**2).sum(axis=1) * (b**2).sum(axis=1))[:, None]
    best = np.nanargmax(np.abs(np.nan_to_num(window)), axis=1)
    rows = np.arange(len(best))
    return lags[best], window[rows, best]


def measure_band(band_edf_path, data_uv: dict, sfreq: float, table: pd.DataFrame, band_json_path=None) -> tuple[pd.DataFrame, dict]:
    """Add the forehead band to a measured night.

    Reads HB_1 and HB_2, converts them to microvolts from the unit in the
    header, and measures HB_1, HB_2 and HB_1 minus HB_2 epoch by epoch with the
    same code as an EEG channel, using the lab's stages. Also measures the
    time offset between the two recorders through the night, and compares the
    band with the lab's channels in the slow-wave band once that offset is
    removed, which is what shows how the band's reference relates to the lab's.
    """
    header = ft.read_edf_header(band_edf_path)
    log(f"[band] {os.path.basename(str(band_edf_path))}")
    for line in ft.describe_edf(header):
        log("[band]   " + line)
    by_label = {entry["label"]: entry for entry in header["signals"]}
    missing = [label for label in BAND_LABELS if label not in by_label]
    if missing:
        raise ValueError(f"band file lacks {missing}")
    physical = ft.read_edf_signals(band_edf_path, BAND_LABELS, header)
    band = {}
    for label in BAND_LABELS:
        if by_label[label]["sfreq"] != sfreq:
            raise ValueError("the band and the lab recording have different sampling rates")
        factor = ft.microvolt_factor(by_label[label]["dimension"])
        band[label] = physical[label] * factor
        centre = float(np.median(band[label]))
        log(
            f"[band]   {label}: header unit {by_label[label]['dimension']!r}, x{factor:g} to microvolts; "
            f"median {centre:.1f}, robust SD {1.4826 * float(np.median(np.abs(band[label] - centre))):.1f} uV"
        )
    stated = None
    if band_json_path:
        with open(band_json_path, encoding="utf-8") as handle:
            stated = json.load(handle).get("EEGReference")
    described = {label: {k: by_label[label][k] for k in ("dimension", "physical_min", "physical_max", "prefilter", "sfreq")} for label in BAND_LABELS}
    return measure_band_signals(band, data_uv, sfreq, table, stated=stated, header=described)


def measure_band_signals(band: dict, data_uv: dict, sfreq: float, table: pd.DataFrame, *, stated=None, header=None) -> tuple[pd.DataFrame, dict]:
    """Measure a band whose two channels are already in microvolts, under the names HB_1 and HB_2.

    This is the whole of the measurement: `measure_band` only reads a file for it. A band that
    comes from anywhere else (a simulated night, say) is measured by the same lines.
    """
    band = dict(band)
    per_epoch = int(round(ft.EPOCH_S * sfreq))
    n_epochs = len(table)
    lab_samples = min(len(v) for v in data_uv.values())
    band_samples = len(band[BAND_LABELS[0]])
    log(f"[band]   {band_samples} samples in the band, {lab_samples} in the lab recording")
    if band_samples < n_epochs * per_epoch:
        raise ValueError("the band recording is shorter than the scored epochs")
    band[BAND_DIFFERENCE] = band["HB_1"] - band["HB_2"]

    columns = {}
    over = np.zeros(n_epochs, dtype=bool)
    flat = np.zeros(n_epochs, dtype=bool)
    for name, samples in band.items():
        values = ft.eeg_channel_features(samples, sfreq, n_epochs)
        if name in BAND_LABELS:
            over |= values["over_limit"]
            flat |= values["flat"]
        for key, array in values.items():
            columns[f"{name}_{key}"] = array
    columns["HB_flag_amplitude"] = over
    columns["HB_flag_flat"] = flat
    columns["HB_artifact"] = table["flag_unscored"].to_numpy() | over | flat
    extra = pd.DataFrame(columns)
    band_clean = ~extra["HB_artifact"].to_numpy()
    both_clean = band_clean & ~table["artifact"].to_numpy()

    feature_names = [c for c in extra.columns if not c.startswith("HB_flag") and c != "HB_artifact" and not c.endswith(_NOT_FEATURE_ENDINGS)]
    merged = pd.concat([table[["stage_label"]], extra], axis=1)
    spectra, _ = spectra_by_stage(band, sfreq, table, band_clean, eeg_like=tuple(band))

    labels = table["stage_label"].to_numpy()
    lab_names = [n for n in ("F3", "F4", "C3", "C4", "O1", "O2") if n in data_uv]
    max_lag = int(round(BAND_MAX_LAG_S * sfreq))
    n_samples = n_epochs * per_epoch

    # Time offset between the two recorders, epoch by epoch, from the
    # left-minus-right signals, which do not depend on either reference. The
    # offsets of the epochs with a clear peak are smoothed with a running
    # median and used to line the band up with the lab recording below.
    offset: dict = {"available": False}
    shift = np.zeros(n_epochs, dtype=int)
    if "F3" in data_uv and "F4" in data_uv:
        wide_band = ft.bandpass(band[BAND_DIFFERENCE][:n_samples], sfreq, 1.0, 30.0).reshape(n_epochs, per_epoch)
        wide_lab = ft.bandpass((data_uv["F3"] - data_uv["F4"])[:n_samples], sfreq, 1.0, 30.0).reshape(n_epochs, per_epoch)
        usable = np.flatnonzero(both_clean & np.isin(labels, ("N2", "N3")))
        if len(usable) >= 20:
            lag, value = _best_lag(wide_band[usable], wide_lab[usable], max_lag)
            strong = np.abs(value) >= BAND_CLEAR_PEAK
            if strong.sum() >= 20:
                where = usable[strong]
                smooth = pd.Series(lag[strong].astype(float)).rolling(41, center=True, min_periods=5).median().to_numpy()
                smooth = np.where(np.isfinite(smooth), smooth, np.nanmedian(lag[strong]))
                shift = np.round(np.interp(np.arange(n_epochs), where, smooth)).astype(int)
                quarter = np.array_split(np.arange(len(usable)), 4)
                hours = (where[-1] - where[0]) * ft.EPOCH_S / 3600.0
                offset = {
                    "available": True,
                    "signal": "HB_1 - HB_2 against F3 - F4, 1-30 Hz, clean N2 and N3 epochs",
                    "sign": "positive: the band is late relative to the lab recording",
                    "n_epochs": int(len(usable)),
                    "share_with_clear_peak": float(strong.mean()),
                    "peak_correlation_median": float(np.median(np.abs(value[strong]))),
                    "lag_ms_median": float(np.median(lag[strong]) / sfreq * 1000.0),
                    "lag_ms_first": float(smooth[0] / sfreq * 1000.0),
                    "lag_ms_last": float(smooth[-1] / sfreq * 1000.0),
                    "drift_ms_per_hour": float((smooth[-1] - smooth[0]) / sfreq * 1000.0 / hours) if hours > 0 else None,
                    "lag_ms_by_quarter": {
                        f"q{number + 1}": (float(np.median(lag[q][strong[q]]) / sfreq * 1000.0) if strong[q].any() else None)
                        for number, q in enumerate(quarter)
                    },
                }

    # Slow-wave band comparison with the lab's channels, on epochs that are
    # clean in both recordings, with the band shifted by the offset found above.
    low, high = ft.BANDS["delta"]
    take = np.arange(n_epochs)[:, None] * per_epoch + np.arange(per_epoch)[None, :] + shift[:, None]
    take = np.clip(take, 0, n_samples - 1)
    filtered = {name: ft.bandpass(samples[:n_samples], sfreq, low, high)[take] for name, samples in band.items()}
    for name in lab_names:
        filtered[name] = ft.bandpass(data_uv[name][:n_samples], sfreq, low, high).reshape(n_epochs, per_epoch)
    if "F3" in filtered and "F4" in filtered:
        filtered["F3mF4"] = filtered["F3"] - filtered["F4"]

    def epoch_correlation(a: np.ndarray, b: np.ndarray) -> np.ndarray:
        a = a - a.mean(axis=1, keepdims=True)
        b = b - b.mean(axis=1, keepdims=True)
        with np.errstate(divide="ignore", invalid="ignore"):
            return (a * b).sum(axis=1) / np.sqrt((a**2).sum(axis=1) * (b**2).sum(axis=1))

    comparison: dict = {}
    for label in ("N2", "N3"):
        keep = (labels == label) & both_clean
        block: dict = {"n_epochs": int(keep.sum())}
        if keep.sum() >= 5:
            rms = {name: np.sqrt((values[keep] ** 2).mean(axis=1)) for name, values in filtered.items()}
            block["delta_rms_uv"] = {name: float(np.median(v)) for name, v in rms.items()}
            block["delta_rms_ratio"] = {
                f"{a}/{b}": float(np.median(rms[a] / rms[b]))
                for a, b in (("HB_1", "F3"), ("HB_1", "F4"), ("HB_2", "F4"), ("HB_2", "F3"), ("HB_2", "HB_1"), ("HB_1m2", "F3mF4"), ("HB_1m2", "HB_1"), ("F3mF4", "F3"))
                if a in rms and b in rms
            }
            pairs = (("HB_1", "F3"), ("HB_1", "F4"), ("HB_2", "F4"), ("HB_2", "F3"), ("HB_1", "HB_2"), ("HB_1m2", "F3mF4"), ("HB_1", "C3"), ("HB_2", "C4"), ("HB_1", "O1"), ("HB_2", "O2"), ("F3", "F4"), ("F3", "C3"), ("F4", "C4"), ("F3", "O1"), ("F4", "O2"))
            block["delta_correlation"] = {
                f"{a}~{b}": float(np.nanmedian(epoch_correlation(filtered[a][keep], filtered[b][keep])))
                for a, b in pairs
                if a in filtered and b in filtered
            }
            if len(lab_names) == 6:
                design = np.stack([filtered[n][keep].reshape(-1) for n in lab_names], axis=1)
                fits = {}
                for target in BAND_LABELS:
                    y = filtered[target][keep].reshape(-1)
                    weights, *_ = np.linalg.lstsq(design, y, rcond=None)
                    residual = y - design @ weights
                    fits[target] = {
                        "weights": {n: float(w) for n, w in zip(lab_names, weights)},
                        "weight_sum": float(weights.sum()),
                        "r_squared": float(1.0 - (residual**2).sum() / ((y - y.mean()) ** 2).sum()),
                    }
                block["fit_from_lab_channels"] = fits
        comparison[label] = block

    block = {
        "stated_reference": stated,
        "header": header,
        "n_clean": int(band_clean.sum()),
        "n_flag_amplitude": int(over.sum()),
        "n_flag_flat": int(flat.sum()),
        "n_clean_in_both": int(both_clean.sum()),
        "features": features_by_stage(merged, band_clean, feature_names),
        "spectra": spectra,
        "reference_check": comparison,
        "time_offset": offset,
    }
    return extra, block


# --------------------------------------------------------------------------
# Command line
# --------------------------------------------------------------------------


def write_outputs(prefix: str, table: pd.DataFrame, summary: dict, events: pd.DataFrame | None = None) -> tuple[str, str]:
    folder = os.path.dirname(prefix)
    if folder:
        os.makedirs(folder, exist_ok=True)
    table_path = prefix + ".epochs.csv.gz"
    summary_path = prefix + ".summary.json"
    with gzip.open(table_path, "wt", encoding="utf-8", newline="") as handle:
        table.to_csv(handle, index=False, float_format="%.6g")
    if events is not None:
        with gzip.open(prefix + ".events.csv.gz", "wt", encoding="utf-8", newline="") as handle:
            events.to_csv(handle, index=False, float_format="%.6g")
    with open(summary_path, "w", encoding="utf-8") as handle:
        json.dump(to_plain(summary), handle, separators=(",", ":"), allow_nan=False)
        handle.write("\n")
    return table_path, summary_path


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Measure one night of ds005555.")
    parser.add_argument("psg_edf")
    parser.add_argument("events_tsv")
    parser.add_argument("out_prefix")
    parser.add_argument("band_edf", nargs="?")
    parser.add_argument("--band-json", help="the band's *_eeg.json sidecar, to record the reference it states")
    parser.add_argument("--channels-tsv", help="the lab recording's *_channels.tsv sidecar, to compare its units with the EDF header")
    parser.add_argument("--night-id", help="identifier stored in the summary; defaults to the file name up to the first underscore")
    parser.add_argument("--mains-hz", type=float, default=50.0)
    args = parser.parse_args(argv)

    night_id = args.night_id or os.path.basename(args.psg_edf).split("_")[0]
    raw, hypnogram = ft.load_night(args.psg_edf, args.events_tsv)
    sfreq = float(raw.info["sfreq"])
    data_uv = ft.data_from_raw(raw)
    del raw

    table, summary, event_table = summarise_night(data_uv, sfreq, hypnogram, mains_hz=args.mains_hz)
    header = ft.read_edf_header(args.psg_edf)
    used = {label: name for label, (name, _) in ft.DS005555_CHANNELS.items()}
    summary = {
        "night": night_id,
        "source": {
            "psg_file": os.path.basename(args.psg_edf),
            "events_file": os.path.basename(args.events_tsv),
            "band_file": os.path.basename(args.band_edf) if args.band_edf else None,
            "start": header["start"],
            "duration_s": header["duration_s"],
            "signals": [
                {
                    "label": entry["label"],
                    "used_as": used.get(entry["label"]),
                    "unit": entry["dimension"],
                    "to_microvolts": ft.microvolt_factor(entry["dimension"]) if entry["label"] in used else None,
                    "physical_min": entry["physical_min"],
                    "physical_max": entry["physical_max"],
                    "prefilter": entry["prefilter"],
                    "sfreq_hz": entry["sfreq"],
                }
                for entry in header["signals"]
            ],
        },
        **summary,
    }

    if args.channels_tsv:
        sidecar = pd.read_csv(args.channels_tsv, sep="\t", dtype=str).set_index("name")
        by_label = {entry["label"]: entry for entry in header["signals"]}
        said = {}
        for label in used:
            if label in sidecar.index and label in by_label:
                unit = sidecar.loc[label, "units"]
                rate = float(sidecar.loc[label, "sampling_frequency"])
                said[label] = {"unit": unit, "sfreq_hz": rate}
                if unit.strip().lower() != by_label[label]["dimension"].strip().lower():
                    summary["quality"]["notes"].append(f"{label}: the sidecar says {unit!r} but the EDF header says {by_label[label]['dimension']!r}")
                if rate != by_label[label]["sfreq"]:
                    summary["quality"]["notes"].append(f"{label}: the sidecar says {rate:g} Hz but the EDF header says {by_label[label]['sfreq']:g} Hz")
        summary["source"]["sidecar_channels"] = said
        log(f"[measure] sidecar units: {sorted({v['unit'] for v in said.values()})}, rates: {sorted({v['sfreq_hz'] for v in said.values()})}")

    if args.band_edf:
        extra, block = measure_band(args.band_edf, data_uv, sfreq, table, args.band_json)
        table = pd.concat([table, extra], axis=1)
        summary["band"] = block

    table_path, summary_path = write_outputs(args.out_prefix, table, summary, event_table)

    quality = summary["quality"]
    log(f"[measure] {night_id}: {quality['n_clean']} clean of {quality['n_epochs']} epochs; clean per stage {quality['clean_by_stage']}")
    for note in quality["notes"]:
        log(f"[measure] NOTE {note}")
    log(
        f"[measure] wrote {os.path.basename(table_path)} ({os.path.getsize(table_path) / 1e6:.2f} MB) "
        f"and {os.path.basename(summary_path)} ({os.path.getsize(summary_path) / 1e6:.2f} MB)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
