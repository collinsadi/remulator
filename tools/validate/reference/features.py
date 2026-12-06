"""Measurements of a night of sleep EEG, shared by recorded and simulated nights.

The module has three layers.

1. Reading. `read_edf_header` and `read_edf_signals` read plain EDF files and
   keep the units that the header states. `load_night` reads one night of the
   Bitbrain Open Access Sleep dataset (OpenNeuro ds005555) and returns an MNE
   Raw object with generic channel names plus the scored hypnogram.
2. Per-epoch features. `epoch_features` takes signals in microvolts under
   generic names (F3, F4, C3, C4, O1, O2, EOG_L, EOG_R or EOG, EMG) and returns
   one row per 30-second epoch. Nothing in it knows about a dataset or a file,
   so a simulated night goes through exactly the same code.
3. Night structure. `hypnogram_stats` turns a hypnogram into the usual sleep
   statistics, run lengths and transition counts.

Every constant that shapes a number is defined once below and exported by
`settings()`, so that a result can always be traced to the settings used.

Units: signals in microvolts, power in microvolts squared, power spectral
density in microvolts squared per hertz, time in seconds unless a name says
minutes.
"""

from __future__ import annotations

import datetime as _dt
import os
import warnings
from fractions import Fraction

import numpy as np
import pandas as pd
from scipy import signal, stats

# --------------------------------------------------------------------------
# Settings
# --------------------------------------------------------------------------

EPOCH_S = 30.0

# Stage codes used throughout. Any other code (for example 8, recorder
# disconnected, or -2, artifact, in ds005555) counts as "not scored".
STAGE_CODES = {0: "W", 1: "N1", 2: "N2", 3: "N3", 4: "R"}
STAGE_LABELS = ("W", "N1", "N2", "N3", "R")
UNSCORED_LABEL = "X"

EEG_NAMES = ("F3", "F4", "C3", "C4", "O1", "O2")
EOG_NAMES = ("EOG_L", "EOG_R", "EOG")
EMG_NAME = "EMG"

# Frequency bands in hertz. A band holds the Welch bins with lo <= f < hi, so
# the six bands tile the total band exactly and the shares add up to one.
BANDS = {
    "delta": (0.5, 4.0),
    "theta": (4.0, 8.0),
    "alpha": (8.0, 12.0),
    "sigma": (12.0, 16.0),
    "beta": (16.0, 30.0),
    "gamma": (30.0, 45.0),
}
TOTAL_BAND = (0.5, 45.0)
# The delta band split at 1 Hz. In recordings with a low high-pass corner the
# lower part also takes in power from below 0.5 Hz, because a 4-second window
# cannot tell 0.5 Hz from 0.25 Hz; the upper part does not.
DELTA_PARTS = {"slow": (0.5, 1.0), "delta_fast": (1.0, 4.0)}
# Slow drift: what is left below this frequency, measured in the time domain.
DRIFT_BELOW_HZ = 0.5

# Welch spectrum inside each epoch.
WELCH_WINDOW_S = 4.0
WELCH_OVERLAP = 0.5
PSD_FMIN = 0.25
PSD_FMAX = 64.0

# Time-domain features are taken from a band-passed copy of the signal
# (Butterworth, applied forwards and backwards), resampled to a fixed rate so
# that sample-based measures do not depend on the rate of the recording.
BROADBAND = (0.5, 45.0)
FILTER_ORDER = 4
ANALYSIS_SFREQ = 128.0
PERM_ENTROPY_ORDER = 3
PERM_ENTROPY_DELAY = 1

# An epoch is flagged when the band-passed signal of any EEG channel exceeds
# this absolute value, or when a channel is flat.
ARTIFACT_UV = 500.0
FLAT_RMS_UV = 0.5
FLAT_ZERO_DIFF_FRACTION = 0.5
# An epoch of an eye or chin channel is not used when the channel does not
# change, or when more than this share of its samples sit at the lowest or the
# highest value the channel takes in the whole night (the recorder's limits).
AT_LIMIT_SHARE = 0.01

# Aperiodic slope: straight-line fit of log10(PSD) on log10(f).
SLOPE_LOW = (2.0, 30.0)
SLOPE_LOW_EXCLUDE = (8.0, 16.0)  # alpha and sigma bands left out
SLOPE_HIGH = (30.0, 45.0)

SPECTRAL_EDGE = 0.95

# Spectrum of the amplitude envelope (Hilbert) of three bands, per epoch.
ENVELOPE_BANDS = {"delta": (0.5, 4.0), "alpha": (8.0, 12.0), "sigma": (12.0, 16.0)}
MODULATION_BANDS = {
    "0p05_0p2": (0.05, 0.2),
    "0p2_0p5": (0.2, 0.5),
    "0p5_1": (0.5, 1.0),
    "1_2": (1.0, 2.0),
}

COHERENCE_PAIRS = (("F4", "C4"), ("C4", "O2"), ("F4", "O2"), ("F3", "F4"))

EOG_BAND = (0.3, 35.0)
EMG_BAND = (10.0, 100.0)
MAINS_HALF_WIDTH_HZ = 2.0


def settings() -> dict:
    """Return every analysis setting as plain data, for writing next to results."""
    return {
        "epoch_s": EPOCH_S,
        "stage_codes": {str(k): v for k, v in STAGE_CODES.items()},
        "bands_hz": {k: list(v) for k, v in BANDS.items()},
        "band_rule": "bins with lo <= f < hi",
        "total_band_hz": list(TOTAL_BAND),
        "delta_parts_hz": {k: list(v) for k, v in DELTA_PARTS.items()},
        "drift_below_hz": DRIFT_BELOW_HZ,
        "welch": {
            "window": "hann",
            "window_s": WELCH_WINDOW_S,
            "overlap": WELCH_OVERLAP,
            "detrend": "constant",
            "average": "mean over windows inside the epoch",
            "scaling": "density, one-sided",
        },
        "psd_range_hz": [PSD_FMIN, PSD_FMAX],
        "broadband_hz": list(BROADBAND),
        "filters": f"Butterworth order {FILTER_ORDER}, second-order sections, forwards and backwards",
        "analysis_sfreq_hz": ANALYSIS_SFREQ,
        "permutation_entropy": {
            "order": PERM_ENTROPY_ORDER,
            "delay_samples": PERM_ENTROPY_DELAY,
            "at_sfreq_hz": ANALYSIS_SFREQ,
            "normalised": True,
        },
        "artifact": {
            "amplitude_uv": ARTIFACT_UV,
            "amplitude_signal": "band-passed EEG, any channel",
            "flat_rms_uv": FLAT_RMS_UV,
            "flat_zero_difference_fraction": FLAT_ZERO_DIFF_FRACTION,
            "at_limit_share": AT_LIMIT_SHARE,
            "eye_and_chin": "features of an eye or chin channel are left empty in epochs where "
            "that channel does not change or sits at its limits; such epochs are not flagged as artifact",
            "unscored": "any stage code other than 0, 1, 2, 3, 4",
        },
        "slope": {
            "low_range_hz": list(SLOPE_LOW),
            "low_excluded_hz": list(SLOPE_LOW_EXCLUDE),
            "high_range_hz": list(SLOPE_HIGH),
            "fit": "least squares of log10(PSD) on log10(f), every Welch bin equal weight",
            "offset": "fitted log10(PSD) at 1 Hz",
        },
        "spectral_edge": SPECTRAL_EDGE,
        "envelope": {
            "bands_hz": {k: list(v) for k, v in ENVELOPE_BANDS.items()},
            "modulation_bands_hz": {k: list(v) for k, v in MODULATION_BANDS.items()},
            "method": "Hilbert envelope of the band-passed night, then per epoch: "
            "linear detrend, Hann window, periodogram",
        },
        "coherence": {
            "pairs": [list(p) for p in COHERENCE_PAIRS],
            "method": "magnitude-squared coherence from Welch cross-spectra inside the "
            "epoch, averaged over the bins of each band",
        },
        "eog_band_hz": list(EOG_BAND),
        "emg_band_hz": list(EMG_BAND),
        "mains_half_width_hz": MAINS_HALF_WIDTH_HZ,
    }


# --------------------------------------------------------------------------
# EDF reading
# --------------------------------------------------------------------------

_SIGNAL_FIELDS = (
    ("label", 16),
    ("transducer", 80),
    ("dimension", 8),
    ("physical_min", 8),
    ("physical_max", 8),
    ("digital_min", 8),
    ("digital_max", 8),
    ("prefilter", 80),
    ("samples_per_record", 8),
    ("reserved", 32),
)

# Factor that turns a value in the stated unit into microvolts.
UNIT_TO_UV = {"uv": 1.0, "µv": 1.0, "μv": 1.0, "mv": 1e3, "v": 1e6, "nv": 1e-3}


def microvolt_factor(dimension: str) -> float:
    """Return the factor from the unit named in an EDF header to microvolts."""
    key = dimension.strip().lower()
    if key not in UNIT_TO_UV:
        raise ValueError(f"unit {dimension!r} is not a voltage unit that can be converted")
    return UNIT_TO_UV[key]


def read_edf_header(path) -> dict:
    """Read the header of a plain EDF (or continuous EDF+) file.

    Returns the fixed fields and, per signal, the label, the unit as written,
    the physical and digital ranges, the prefilter text and the sampling rate.
    """
    with open(path, "rb") as handle:
        fixed = handle.read(256)
        if len(fixed) < 256:
            raise ValueError("file is too short to be EDF")
        n_signals = int(fixed[252:256].decode("ascii"))
        block = handle.read(256 * n_signals)

    def text(raw: bytes) -> str:
        return raw.decode("latin-1").strip()

    signals = [dict() for _ in range(n_signals)]
    position = 0
    for name, width in _SIGNAL_FIELDS:
        for index in range(n_signals):
            start = position + index * width
            signals[index][name] = text(block[start : start + width])
        position += width * n_signals

    record_duration = float(text(fixed[244:252]))
    for entry in signals:
        for name in ("physical_min", "physical_max", "digital_min", "digital_max"):
            entry[name] = float(entry[name])
        entry["samples_per_record"] = int(entry["samples_per_record"])
        entry["sfreq"] = entry["samples_per_record"] / record_duration
        entry.pop("reserved")

    header_bytes = int(text(fixed[184:192]))
    n_records = int(text(fixed[236:244]))
    record_bytes = 2 * sum(entry["samples_per_record"] for entry in signals)
    if n_records < 0:
        n_records = (os.path.getsize(path) - header_bytes) // record_bytes

    start = None
    try:
        day, month, year = (int(v) for v in text(fixed[168:176]).split("."))
        hour, minute, second = (int(v) for v in text(fixed[176:184]).split("."))
        year += 1900 if year >= 85 else 2000
        start = _dt.datetime(year, month, day, hour, minute, second).isoformat()
    except ValueError:
        pass

    return {
        "version": text(fixed[0:8]),
        "format": text(fixed[192:236]) or "EDF",
        "start": start,
        "header_bytes": header_bytes,
        "n_records": n_records,
        "record_duration_s": record_duration,
        "duration_s": n_records * record_duration,
        "n_signals": n_signals,
        "signals": signals,
        "size_matches": os.path.getsize(path) == header_bytes + n_records * record_bytes,
    }


def read_edf_signals(path, labels, header: dict | None = None) -> dict:
    """Read the named signals of an EDF file in the units stated by its header.

    Each digital sample d becomes (d - digital_min) * (physical_max - physical_min)
    / (digital_max - digital_min) + physical_min, which is the definition in the
    EDF specification. No unit conversion happens here.
    """
    header = header or read_edf_header(path)
    if header["format"].startswith("EDF+D"):
        raise ValueError("discontinuous EDF+ files are not supported")
    per_record = [entry["samples_per_record"] for entry in header["signals"]]
    all_labels = [entry["label"] for entry in header["signals"]]
    records = np.memmap(
        path,
        dtype="<i2",
        mode="r",
        offset=header["header_bytes"],
        shape=(header["n_records"], sum(per_record)),
    )
    out = {}
    for label in labels:
        if all_labels.count(label) != 1:
            raise ValueError(f"signal {label!r} must appear exactly once, found {all_labels.count(label)}")
        index = all_labels.index(label)
        first = sum(per_record[:index])
        digital = np.asarray(records[:, first : first + per_record[index]], dtype=np.float64).reshape(-1)
        entry = header["signals"][index]
        gain = (entry["physical_max"] - entry["physical_min"]) / (entry["digital_max"] - entry["digital_min"])
        out[label] = (digital - entry["digital_min"]) * gain + entry["physical_min"]
    del records
    return out


def describe_edf(header: dict) -> list[str]:
    """Return printable lines that repeat what an EDF header says."""
    lines = [
        f"format {header['format']}, start {header['start']}, "
        f"{header['n_records']} records of {header['record_duration_s']:g} s "
        f"= {header['duration_s']:g} s ({header['duration_s'] / 3600:.2f} h), "
        f"file size {'matches' if header['size_matches'] else 'DOES NOT match'} the header",
        f"{'label':<12}{'unit':<9}{'physical range':<26}{'digital range':<20}{'rate Hz':<9}prefilter",
    ]
    for entry in header["signals"]:
        physical = f"{entry['physical_min']:g} .. {entry['physical_max']:g}"
        digital = f"{entry['digital_min']:g} .. {entry['digital_max']:g}"
        lines.append(
            f"{entry['label']:<12}{entry['dimension'] or '(blank)':<9}{physical:<26}{digital:<20}"
            f"{entry['sfreq']:<9g}{entry['prefilter'] or '(none stated)'}"
        )
    return lines


# --------------------------------------------------------------------------
# Loading a night of ds005555
# --------------------------------------------------------------------------

# Dataset label -> (generic name, MNE channel type).
DS005555_CHANNELS = {
    "PSG_F3": ("F3", "eeg"),
    "PSG_F4": ("F4", "eeg"),
    "PSG_C3": ("C3", "eeg"),
    "PSG_C4": ("C4", "eeg"),
    "PSG_O1": ("O1", "eeg"),
    "PSG_O2": ("O2", "eeg"),
    "PSG_EOGL": ("EOG_L", "eog"),
    "PSG_EOGR": ("EOG_R", "eog"),
    "PSG_EOG": ("EOG", "eog"),
    "PSG_EMG": ("EMG", "emg"),
}


def read_hypnogram(events_tsv_path, column: str = "stage_hum") -> np.ndarray:
    """Read one stage code per 30-second epoch from a ds005555 events file.

    The file has one row per epoch with `onset` and `duration` in seconds.
    Rows must be contiguous, start at zero and last 30 seconds each; anything
    else raises, because the epochs could then not be laid over the signals.
    """
    table = pd.read_csv(events_tsv_path, sep="\t")
    if column not in table.columns:
        raise ValueError(f"column {column!r} is missing from the events file")
    onset = table["onset"].to_numpy(dtype=float)
    duration = table["duration"].to_numpy(dtype=float)
    if not np.all(duration == EPOCH_S):
        raise ValueError("an epoch in the events file does not last 30 seconds")
    if not np.array_equal(onset, EPOCH_S * np.arange(len(onset))):
        raise ValueError("epochs in the events file are not contiguous from zero")
    return table[column].to_numpy(dtype=int)


def load_night(psg_edf_path, events_tsv_path, *, stage_column: str = "stage_hum", verbose: bool = True):
    """Load one night of ds005555: `(raw, hypnogram)`.

    `raw` is an MNE RawArray holding the EEG, EOG and chin EMG channels that
    the file contains, renamed to generic names and typed, at the file's own
    sampling rate. MNE keeps volts internally; `data_from_raw` gives the
    microvolt arrays that `epoch_features` expects. Each channel is converted
    to microvolts explicitly from the unit written in the EDF header, and a
    unit that is not a voltage raises instead of being guessed.

    `hypnogram` is the dataset's code per 30-second epoch, unchanged: 0 wake,
    1 N1, 2 N2, 3 N3, 4 REM, 8 recorder disconnected (and -2, artifact, in the
    automatic scoring only).
    """
    import mne

    header = read_edf_header(psg_edf_path)
    if verbose:
        print(f"[load] {os.path.basename(str(psg_edf_path))}")
        for line in describe_edf(header):
            print("[load]   " + line)

    present = [entry["label"] for entry in header["signals"]]
    wanted = [label for label in DS005555_CHANNELS if label in present]
    if not wanted:
        raise ValueError("none of the expected channels is in the file")
    by_label = {entry["label"]: entry for entry in header["signals"]}
    rates = {by_label[label]["sfreq"] for label in wanted}
    if len(rates) != 1:
        raise ValueError(f"channels have different sampling rates: {sorted(rates)}")
    sfreq = rates.pop()

    physical = read_edf_signals(psg_edf_path, wanted, header)
    names, kinds, arrays = [], [], []
    for label in wanted:
        name, kind = DS005555_CHANNELS[label]
        factor = microvolt_factor(by_label[label]["dimension"])
        microvolts = physical.pop(label) * factor
        if verbose:
            centre = float(np.median(microvolts))
            spread = 1.4826 * float(np.median(np.abs(microvolts - centre)))
            note = "" if 1.0 <= spread <= 300.0 else "  <-- unusual size, check the unit"
            print(
                f"[load]   {label} -> {name}: header unit {by_label[label]['dimension']!r}, "
                f"x{factor:g} to microvolts; median {centre:.1f}, robust SD {spread:.1f} uV{note}"
            )
        names.append(name)
        kinds.append(kind)
        arrays.append(microvolts * 1e-6)

    info = mne.create_info(names, sfreq, kinds)
    raw = mne.io.RawArray(np.vstack(arrays), info, verbose=False)
    del arrays

    hypnogram = read_hypnogram(events_tsv_path, stage_column)
    if verbose:
        n_signal_epochs = int(raw.n_times // int(round(EPOCH_S * sfreq)))
        codes, counts = np.unique(hypnogram, return_counts=True)
        tally = ", ".join(f"{int(c)}: {int(n)}" for c, n in zip(codes, counts))
        print(
            f"[load]   {raw.n_times} samples at {sfreq:g} Hz = {raw.n_times / sfreq / 3600:.2f} h, "
            f"{n_signal_epochs} whole epochs in the signals, {len(hypnogram)} scored epochs"
        )
        print(f"[load]   epochs per stage code ({stage_column}): {tally}")
        if abs(n_signal_epochs - len(hypnogram)) > 1:
            print("[load]   WARNING: the hypnogram and the signals differ by more than one epoch")
    return raw, hypnogram


def data_from_raw(raw) -> dict:
    """Return `{channel name: samples in microvolts}` from an MNE Raw object."""
    return {name: raw.get_data(picks=[name])[0] * 1e6 for name in raw.ch_names}


# --------------------------------------------------------------------------
# Signal helpers
# --------------------------------------------------------------------------


def _samples_per_epoch(sfreq: float) -> int:
    n = EPOCH_S * sfreq
    if abs(n - round(n)) > 1e-9:
        raise ValueError("an epoch must hold a whole number of samples")
    return int(round(n))


def _as_epochs(x: np.ndarray, n_epochs: int, per_epoch: int) -> np.ndarray:
    return x[: n_epochs * per_epoch].reshape(n_epochs, per_epoch)


def bandpass(x: np.ndarray, sfreq: float, low: float, high: float) -> np.ndarray:
    """Zero-phase Butterworth band-pass. Falls back to a high-pass when the
    upper edge is at or above the Nyquist frequency."""
    x = np.asarray(x, dtype=np.float64)
    x = x - np.median(x)
    if high >= 0.5 * sfreq * 0.98:
        sos = signal.butter(FILTER_ORDER, low, btype="highpass", fs=sfreq, output="sos")
    else:
        sos = signal.butter(FILTER_ORDER, [low, high], btype="bandpass", fs=sfreq, output="sos")
    return signal.sosfiltfilt(sos, x)


def lowpass(x: np.ndarray, sfreq: float, high: float) -> np.ndarray:
    """Zero-phase Butterworth low-pass of the signal with its median removed."""
    x = np.asarray(x, dtype=np.float64)
    sos = signal.butter(FILTER_ORDER, high, btype="lowpass", fs=sfreq, output="sos")
    return signal.sosfiltfilt(sos, x - np.median(x))


def resample_to(x: np.ndarray, sfreq: float, target: float) -> np.ndarray:
    """Resample by a rational factor with a polyphase filter. Returns the input
    unchanged when the rates already match."""
    if abs(sfreq - target) < 1e-9:
        return x
    ratio = Fraction(target / sfreq).limit_denominator(1000)
    return signal.resample_poly(x, ratio.numerator, ratio.denominator)


def epoch_psd(x_uv: np.ndarray, sfreq: float, n_epochs: int | None = None):
    """Welch spectrum of every 30-second epoch.

    Returns `(freqs, psd)` with `psd` of shape (n_epochs, n_freqs) in microvolts
    squared per hertz, at 0.25 Hz steps from 0 to the Nyquist frequency.
    """
    per_epoch = _samples_per_epoch(sfreq)
    if n_epochs is None:
        n_epochs = len(x_uv) // per_epoch
    window = int(round(WELCH_WINDOW_S * sfreq))
    freqs, psd = signal.welch(
        _as_epochs(np.asarray(x_uv, dtype=np.float64), n_epochs, per_epoch),
        fs=sfreq,
        window="hann",
        nperseg=window,
        noverlap=int(round(window * WELCH_OVERLAP)),
        detrend="constant",
        scaling="density",
        axis=-1,
    )
    return freqs, psd


def _bin_slice(freqs: np.ndarray, low: float, high: float, closed: bool = False) -> slice:
    """Bins with low <= f < high (or <= high when `closed`), by bin number so
    that rounding of floating-point frequencies cannot move an edge."""
    step = freqs[1] - freqs[0]
    first = int(np.ceil(low / step - 1e-9))
    last = int(np.floor(high / step + 1e-9)) + 1 if closed else int(np.ceil(high / step - 1e-9))
    return slice(max(first, 0), min(last, len(freqs)))


def band_power(freqs: np.ndarray, psd: np.ndarray, low: float, high: float) -> np.ndarray:
    """Power in a band: the sum of the bins with low <= f < high times the bin width."""
    step = freqs[1] - freqs[0]
    return psd[..., _bin_slice(freqs, low, high)].sum(axis=-1) * step


def fit_slope(freqs: np.ndarray, psd: np.ndarray, low: float, high: float, exclude=None):
    """Least-squares line through log10(PSD) against log10(f) over low..high
    (both ends included), leaving out the half-open range `exclude` if given.

    Returns `(slope, offset)`; the offset is the fitted log10(PSD) at 1 Hz.
    Works on one spectrum or on a stack of spectra (last axis is frequency).
    """
    keep = np.zeros(len(freqs), dtype=bool)
    keep[_bin_slice(freqs, low, high, closed=True)] = True
    if exclude is not None:
        keep[_bin_slice(freqs, exclude[0], exclude[1])] = False
    logf = np.log10(freqs[keep])
    centred = logf - logf.mean()
    with np.errstate(divide="ignore", invalid="ignore"):  # a flat epoch has no spectrum to fit
        logp = np.log10(psd[..., keep])
        slope = (logp * centred).sum(axis=-1) / (centred**2).sum()
        offset = logp.mean(axis=-1) - slope * logf.mean()
    bad = ~np.isfinite(logp).all(axis=-1)
    slope = np.where(bad, np.nan, slope)
    offset = np.where(bad, np.nan, offset)
    return slope, offset


def spectral_edge(freqs: np.ndarray, psd: np.ndarray, fraction: float = SPECTRAL_EDGE) -> np.ndarray:
    """Frequency below which `fraction` of the power in the total band lies."""
    pick = _bin_slice(freqs, *TOTAL_BAND)
    f = freqs[pick]
    cumulative = np.cumsum(psd[..., pick], axis=-1)
    total = cumulative[..., -1:]
    with np.errstate(divide="ignore", invalid="ignore"):
        share = cumulative / total
    index = (share < fraction).sum(axis=-1)
    index = np.clip(index, 1, len(f) - 1)
    lower = np.take_along_axis(share, (index - 1)[..., None], axis=-1)[..., 0]
    upper = np.take_along_axis(share, index[..., None], axis=-1)[..., 0]
    with np.errstate(divide="ignore", invalid="ignore"):
        part = (fraction - lower) / (upper - lower)
    edge = f[index - 1] + np.clip(part, 0.0, 1.0) * (f[index] - f[index - 1])
    return np.where(np.isfinite(total[..., 0]) & (total[..., 0] > 0), edge, np.nan)


def permutation_entropy(epochs: np.ndarray) -> np.ndarray:
    """Normalised permutation entropy of order 3 and delay 1, per row.

    Each run of three successive samples is one of six orderings; the entropy
    of their frequencies is divided by log2(6). Ties are rare in real data and
    fall into the nearest ordering.
    """
    a, b, c = epochs[:, :-2], epochs[:, 1:-1], epochs[:, 2:]
    code = (a < b).astype(np.int8) * 4 + (b < c).astype(np.int8) * 2 + (a < c).astype(np.int8)
    counts = np.stack([(code == k).sum(axis=1) for k in range(8)], axis=1).astype(np.float64)
    share = counts / counts.sum(axis=1, keepdims=True)
    with np.errstate(divide="ignore", invalid="ignore"):
        terms = np.where(share > 0, share * np.log2(share), 0.0)
    return -terms.sum(axis=1) / np.log2(6.0)


def hjorth(epochs: np.ndarray, sfreq: float):
    """Hjorth mobility (as a frequency in hertz) and complexity, per row.

    Mobility is sqrt(var(dx/dt) / var(x)) / (2 pi): the frequency of a sine
    with the same ratio. Complexity is the mobility of the derivative divided
    by the mobility of the signal, and has no unit.
    """
    first = np.diff(epochs, axis=1)
    second = np.diff(first, axis=1)
    v0 = epochs.var(axis=1)
    v1 = first.var(axis=1)
    v2 = second.var(axis=1)
    with np.errstate(divide="ignore", invalid="ignore"):
        mobility = np.sqrt(v1 / v0)
        complexity = np.sqrt(v2 / v1) / mobility
    return mobility * sfreq / (2.0 * np.pi), complexity


def _modulation_power(envelope_epochs: np.ndarray, sfreq: float) -> dict:
    """Power of the envelope's own spectrum in each modulation band, per epoch."""
    n = envelope_epochs.shape[1]
    window = signal.get_window("hann", n)
    detrended = signal.detrend(envelope_epochs, axis=1, type="linear")
    spectrum = np.fft.rfft(detrended * window, axis=1)
    highest = int(np.ceil(max(high for _, high in MODULATION_BANDS.values()) * n / sfreq)) + 1
    psd = 2.0 * (np.abs(spectrum[:, :highest]) ** 2) / (sfreq * (window**2).sum())
    freqs = np.arange(highest) * sfreq / n
    return {name: band_power(freqs, psd, low, high) for name, (low, high) in MODULATION_BANDS.items()}


# --------------------------------------------------------------------------
# Per-epoch features
# --------------------------------------------------------------------------


def eeg_channel_features(x_uv: np.ndarray, sfreq: float, n_epochs: int) -> dict:
    """Features of one EEG channel, one value per epoch.

    Keys (all arrays of length n_epochs):
      <band>_abs, <band>_rel   power in the band (uV^2) and its share of 0.5-45 Hz
      total_abs                power in 0.5-45 Hz (uV^2)
      slow_abs, delta_fast_abs the delta band split at 1 Hz (uV^2)
      rms, p99_abs, absmax     of the 0.5-45 Hz signal (uV)
      sd_raw                   standard deviation of the unfiltered epoch (uV)
      drift_sd                 standard deviation of what lies below 0.5 Hz (uV)
      kurtosis, skewness       of the 0.5-45 Hz signal (excess kurtosis)
      hjorth_mobility_hz, hjorth_complexity
      zero_cross_per_s         sign changes of the 0.5-45 Hz signal per second
      slope_2_30, offset_2_30, slope_30_45, offset_30_45
      sef95_hz                 spectral edge frequency
      perm_entropy             normalised permutation entropy
      env_<band>_mean          mean Hilbert envelope of the band (uV)
      env_<band>_mod_<range>   power of the envelope in a modulation band (uV^2)
      zero_diff_fraction       share of samples equal to the one before
      flat, over_limit         booleans used for the artifact flags
    """
    per_epoch = _samples_per_epoch(sfreq)
    x = np.asarray(x_uv, dtype=np.float64)[: n_epochs * per_epoch]
    raw_epochs = _as_epochs(x, n_epochs, per_epoch)
    out: dict[str, np.ndarray] = {}

    freqs, psd = epoch_psd(x, sfreq, n_epochs)
    total = band_power(freqs, psd, *TOTAL_BAND)
    for name, (low, high) in BANDS.items():
        power = band_power(freqs, psd, low, high)
        out[f"{name}_abs"] = power
        with np.errstate(divide="ignore", invalid="ignore"):
            out[f"{name}_rel"] = power / total
    out["total_abs"] = total
    for name, (low, high) in DELTA_PARTS.items():
        out[f"{name}_abs"] = band_power(freqs, psd, low, high)

    broad = bandpass(x, sfreq, *BROADBAND)
    broad_epochs = _as_epochs(broad, n_epochs, per_epoch)
    out["absmax"] = np.abs(broad_epochs).max(axis=1)
    out["sd_raw"] = raw_epochs.std(axis=1)
    out["drift_sd"] = _as_epochs(lowpass(x, sfreq, DRIFT_BELOW_HZ), n_epochs, per_epoch).std(axis=1)

    analysed = resample_to(broad, sfreq, ANALYSIS_SFREQ)
    per_analysis = _samples_per_epoch(ANALYSIS_SFREQ)
    a_epochs = _as_epochs(analysed, n_epochs, per_analysis)
    out["rms"] = np.sqrt((a_epochs**2).mean(axis=1))
    out["p99_abs"] = np.percentile(np.abs(a_epochs), 99, axis=1)
    with np.errstate(divide="ignore", invalid="ignore"), warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # a flat epoch has no shape to measure
        out["kurtosis"] = stats.kurtosis(a_epochs, axis=1, fisher=True, bias=True)
        out["skewness"] = stats.skew(a_epochs, axis=1, bias=True)
    out["hjorth_mobility_hz"], out["hjorth_complexity"] = hjorth(a_epochs, ANALYSIS_SFREQ)
    out["zero_cross_per_s"] = (a_epochs[:, :-1] * a_epochs[:, 1:] < 0).sum(axis=1) / EPOCH_S
    out["perm_entropy"] = permutation_entropy(a_epochs)

    out["slope_2_30"], out["offset_2_30"] = fit_slope(freqs, psd, *SLOPE_LOW, exclude=SLOPE_LOW_EXCLUDE)
    out["slope_30_45"], out["offset_30_45"] = fit_slope(freqs, psd, *SLOPE_HIGH)
    out["sef95_hz"] = spectral_edge(freqs, psd)

    for name, (low, high) in ENVELOPE_BANDS.items():
        narrow = bandpass(x, sfreq, low, high)
        padded = signal.hilbert(narrow, N=_fast_length(len(narrow)))[: len(narrow)]
        envelope = _as_epochs(np.abs(padded), n_epochs, per_epoch)
        out[f"env_{name}_mean"] = envelope.mean(axis=1)
        for mod_name, power in _modulation_power(envelope, sfreq).items():
            out[f"env_{name}_mod_{mod_name}"] = power

    out["zero_diff_fraction"] = (np.diff(raw_epochs, axis=1) == 0).mean(axis=1)
    out["flat"] = (out["rms"] < FLAT_RMS_UV) | (out["zero_diff_fraction"] > FLAT_ZERO_DIFF_FRACTION)
    out["over_limit"] = out["absmax"] > ARTIFACT_UV
    return out


def channel_faults(x_uv: np.ndarray, sfreq: float, n_epochs: int):
    """Per epoch: the share of samples equal to the one before, the share of
    samples at the lowest or highest value of the whole signal, and whether
    the epoch is unusable for either reason (see FLAT_ZERO_DIFF_FRACTION and
    AT_LIMIT_SHARE). A signal that is never clipped reaches each of its two
    extremes once, so nothing is marked."""
    per_epoch = _samples_per_epoch(sfreq)
    x = np.asarray(x_uv, dtype=np.float64)[: n_epochs * per_epoch]
    epochs = _as_epochs(x, n_epochs, per_epoch)
    unchanging = (np.diff(epochs, axis=1) == 0).mean(axis=1)
    at_limit = ((epochs == x.min()) | (epochs == x.max())).mean(axis=1)
    return unchanging, at_limit, (unchanging > FLAT_ZERO_DIFF_FRACTION) | (at_limit > AT_LIMIT_SHARE)


def _fast_length(n: int) -> int:
    from scipy.fft import next_fast_len

    return int(next_fast_len(n))


def band_coherence(x_uv: np.ndarray, y_uv: np.ndarray, sfreq: float, n_epochs: int) -> dict:
    """Magnitude-squared coherence of two channels in each band, per epoch."""
    per_epoch = _samples_per_epoch(sfreq)
    window = int(round(WELCH_WINDOW_S * sfreq))
    with np.errstate(divide="ignore", invalid="ignore"):
        freqs, coherence = signal.coherence(
            _as_epochs(np.asarray(x_uv, dtype=np.float64), n_epochs, per_epoch),
            _as_epochs(np.asarray(y_uv, dtype=np.float64), n_epochs, per_epoch),
            fs=sfreq,
            window="hann",
            nperseg=window,
            noverlap=int(round(window * WELCH_OVERLAP)),
            detrend="constant",
            axis=-1,
        )
    return {name: coherence[:, _bin_slice(freqs, low, high)].mean(axis=1) for name, (low, high) in BANDS.items()}


def emg_rms(x_uv: np.ndarray, sfreq: float, n_epochs: int, mains_hz: float | None = None) -> np.ndarray:
    """Root of the power in the EMG band, per epoch, from the Welch spectrum.

    With `mains_hz`, the bins within 2 Hz of the mains frequency and of its
    multiples are replaced by the mean of the bins just outside (or dropped
    when they touch the edge of the band), so that hum does not count as
    muscle activity.
    """
    freqs, psd = epoch_psd(x_uv, sfreq, n_epochs)
    step = freqs[1] - freqs[0]
    pick = _bin_slice(freqs, EMG_BAND[0], min(EMG_BAND[1], 0.5 * sfreq))
    band = psd[:, pick].copy()
    f = freqs[pick]
    if mains_hz:
        multiple = mains_hz
        while multiple - MAINS_HALF_WIDTH_HZ < f[-1]:
            inside = np.abs(f - multiple) <= MAINS_HALF_WIDTH_HZ + 1e-9
            if inside.any():
                first, last = np.flatnonzero(inside)[[0, -1]]
                sides = []
                if first > 0:
                    sides.append(band[:, max(first - 4, 0) : first].mean(axis=1))
                if last < len(f) - 1:
                    sides.append(band[:, last + 1 : last + 5].mean(axis=1))
                band[:, inside] = np.mean(sides, axis=0)[:, None] if len(sides) == 2 else 0.0
            multiple += mains_hz
    return np.sqrt(band.sum(axis=1) * step)


def epoch_features(
    data_uv: dict,
    sfreq: float,
    hypnogram: np.ndarray,
    *,
    mains_hz: float | None = 50.0,
) -> pd.DataFrame:
    """One row of features per 30-second epoch.

    Parameters
    ----------
    data_uv : dict of str -> array
        Signals in microvolts under generic names. EEG: any of F3, F4, C3, C4,
        O1, O2. Eyes: EOG_L and EOG_R (each against a mastoid), or EOG (one
        bipolar channel). Chin: EMG. Missing channels are skipped.
    sfreq : float
        Sampling rate of every signal, in hertz.
    hypnogram : array of int
        One stage code per epoch: 0 wake, 1 N1, 2 N2, 3 N3, 4 REM. Any other
        value marks an epoch that was not scored.
    mains_hz : float or None
        Mains frequency, used only for the hum-free EMG column.

    Returns
    -------
    pandas.DataFrame
        Columns: epoch, onset_s, stage, stage_label, the flags
        (flag_unscored, flag_amplitude, flag_flat, artifact), then per EEG
        channel `<channel>_<feature>` (see `eeg_channel_features`), then
        `coh_<a>_<b>_<band>`, the eye columns and the chin columns. `EOG_bad`
        and `EMG_bad` mark epochs in which an eye channel or the chin channel
        does not change or sits at its limits; the features of that channel are
        empty there, and the epoch is not flagged as artifact for it.

    The table covers the epochs present in both the signals and the hypnogram.
    """
    per_epoch = _samples_per_epoch(sfreq)
    lengths = {len(v) for v in data_uv.values()}
    if len(lengths) != 1:
        raise ValueError("all signals must have the same number of samples")
    hypnogram = np.asarray(hypnogram).astype(int)
    n_epochs = min(lengths.pop() // per_epoch, len(hypnogram))
    stage = hypnogram[:n_epochs]

    columns: dict[str, np.ndarray] = {
        "epoch": np.arange(n_epochs),
        "onset_s": np.arange(n_epochs) * EPOCH_S,
        "stage": stage,
        "stage_label": np.array([STAGE_CODES.get(int(code), UNSCORED_LABEL) for code in stage], dtype=object),
    }
    flag_unscored = ~np.isin(stage, list(STAGE_CODES))
    flag_amplitude = np.zeros(n_epochs, dtype=bool)
    flag_flat = np.zeros(n_epochs, dtype=bool)

    features: dict[str, np.ndarray] = {}
    eeg_present = [name for name in EEG_NAMES if name in data_uv]
    for name in eeg_present:
        values = eeg_channel_features(data_uv[name], sfreq, n_epochs)
        flag_amplitude |= values["over_limit"]
        flag_flat |= values["flat"]
        for key, array in values.items():
            features[f"{name}_{key}"] = array

    for first, second in COHERENCE_PAIRS:
        if first in data_uv and second in data_uv:
            for band, array in band_coherence(data_uv[first], data_uv[second], sfreq, n_epochs).items():
                features[f"coh_{first}_{second}_{band}"] = array

    eyes = {}
    faulty = {}
    for name in EOG_NAMES:
        if name in data_uv:
            eyes[name] = bandpass(data_uv[name][: n_epochs * per_epoch], sfreq, *EOG_BAND)
            faulty[name] = channel_faults(data_uv[name], sfreq, n_epochs)[2]
            features[f"{name}_rms"] = np.sqrt((_as_epochs(eyes[name], n_epochs, per_epoch) ** 2).mean(axis=1))
    if "EOG_L" in eyes and "EOG_R" in eyes:
        left = _as_epochs(eyes["EOG_L"], n_epochs, per_epoch)
        right = _as_epochs(eyes["EOG_R"], n_epochs, per_epoch)
        left_c = left - left.mean(axis=1, keepdims=True)
        right_c = right - right.mean(axis=1, keepdims=True)
        with np.errstate(divide="ignore", invalid="ignore"):
            features["EOG_corr"] = (left_c * right_c).sum(axis=1) / np.sqrt(
                (left_c**2).sum(axis=1) * (right_c**2).sum(axis=1)
            )
        # The difference of the two eye channels is the horizontal derivation,
        # comparable with a single bipolar eye channel.
        features["EOG_bipolar_rms"] = np.sqrt(((left - right) ** 2).mean(axis=1))
    elif "EOG" in eyes:
        features["EOG_bipolar_rms"] = features["EOG_rms"].copy()
    if faulty:
        any_eye = np.any(list(faulty.values()), axis=0)
        for name, bad in faulty.items():
            features[f"{name}_rms"] = np.where(bad, np.nan, features[f"{name}_rms"])
        for key in ("EOG_corr", "EOG_bipolar_rms"):
            if key in features:
                features[key] = np.where(any_eye, np.nan, features[key])
        features["EOG_bad"] = any_eye

    if EMG_NAME in data_uv:
        chin_bad = channel_faults(data_uv[EMG_NAME], sfreq, n_epochs)[2]
        features["EMG_rms_10_100"] = np.where(chin_bad, np.nan, emg_rms(data_uv[EMG_NAME], sfreq, n_epochs))
        if mains_hz:
            features["EMG_rms_10_100_no_mains"] = np.where(chin_bad, np.nan, emg_rms(data_uv[EMG_NAME], sfreq, n_epochs, mains_hz))
        features["EMG_bad"] = chin_bad

    columns["flag_unscored"] = flag_unscored
    columns["flag_amplitude"] = flag_amplitude
    columns["flag_flat"] = flag_flat
    columns["artifact"] = flag_unscored | flag_amplitude | flag_flat
    columns.update(features)
    return pd.DataFrame(columns)


# --------------------------------------------------------------------------
# Night structure
# --------------------------------------------------------------------------


def _runs(labels: np.ndarray):
    """Yield (label, start index, length) for each run of equal labels."""
    if len(labels) == 0:
        return
    change = np.flatnonzero(labels[1:] != labels[:-1]) + 1
    starts = np.concatenate(([0], change))
    ends = np.concatenate((change, [len(labels)]))
    for start, end in zip(starts, ends):
        yield labels[start], int(start), int(end - start)


def hypnogram_stats(hypnogram: np.ndarray, epoch_s: float = EPOCH_S, rem_gap_min: float = 15.0) -> dict:
    """Sleep statistics of one night from its hypnogram.

    Definitions (all times in minutes):
      time_in_bed            the whole hypnogram, since lights-off and lights-on
                             are not known
      sleep_onset_latency    start of the hypnogram to the first epoch of any
                             sleep stage
      total_sleep_time       epochs scored N1, N2, N3 or REM
      wake_after_sleep_onset every epoch that is not sleep, from sleep onset to
                             the end, so that latency + sleep + this = time in bed
      sleep_efficiency       total sleep time / time in bed
      stage_share_of_tst     minutes of N1, N2, N3, R divided by total sleep time
      rem_latency            sleep onset to the first REM epoch
      n_awakenings           runs of non-sleep epochs that begin after sleep onset
      n_rem_periods          REM epochs separated by `rem_gap_min` or more of
                             anything else start a new period
      runs_min               length of every run of each stage, in order
      transitions            counts of stage at epoch t -> stage at epoch t+1,
                             including staying in the same stage; X is unscored
    """
    codes = np.asarray(hypnogram).astype(int)
    per_min = epoch_s / 60.0
    labels = np.array([STAGE_CODES.get(int(code), UNSCORED_LABEL) for code in codes], dtype=object)
    asleep = np.isin(codes, [1, 2, 3, 4])
    n = len(codes)

    out: dict = {
        "epoch_s": epoch_s,
        "n_epochs": int(n),
        "time_in_bed_min": n * per_min,
        "total_sleep_time_min": float(asleep.sum() * per_min),
        "unscored_min": float((labels == UNSCORED_LABEL).sum() * per_min),
        "stage_min": {label: float((labels == label).sum() * per_min) for label in STAGE_LABELS},
    }
    tst = out["total_sleep_time_min"]
    out["sleep_efficiency"] = tst / out["time_in_bed_min"] if n else None
    out["stage_share_of_tst"] = {
        label: (out["stage_min"][label] / tst if tst > 0 else None) for label in ("N1", "N2", "N3", "R")
    }
    out["wake_share_of_time_in_bed"] = out["stage_min"]["W"] / out["time_in_bed_min"] if n else None

    if asleep.any():
        onset = int(np.argmax(asleep))
        last = int(n - 1 - np.argmax(asleep[::-1]))
        out["sleep_onset_latency_min"] = onset * per_min
        out["wake_after_sleep_onset_min"] = float((~asleep[onset:]).sum() * per_min)
        out["wake_within_sleep_period_min"] = float((~asleep[onset : last + 1]).sum() * per_min)
        out["sleep_period_min"] = (last - onset + 1) * per_min
        rem = np.flatnonzero(codes == 4)
        out["rem_latency_min"] = float((rem[0] - onset) * per_min) if len(rem) else None
        awake_runs = [
            length for label, start, length in _runs(asleep) if (not label) and start > onset
        ]
        out["n_awakenings"] = len(awake_runs)
        gap = int(round(rem_gap_min / per_min))
        starts, ends = [], []
        for index in rem:
            if not starts or index - ends[-1] - 1 >= gap:
                starts.append(int(index))
                ends.append(int(index))
            else:
                ends[-1] = int(index)
        out["n_rem_periods"] = len(starts)
        out["rem_period_start_min"] = {"list": [(s - onset) * per_min for s in starts]}
        out["rem_period_span_min"] = {"list": [(e - s + 1) * per_min for s, e in zip(starts, ends)]}
    else:
        for key in (
            "sleep_onset_latency_min",
            "wake_after_sleep_onset_min",
            "wake_within_sleep_period_min",
            "sleep_period_min",
            "rem_latency_min",
        ):
            out[key] = None
        out["n_awakenings"] = 0
        out["n_rem_periods"] = 0
        out["rem_period_start_min"] = {"list": []}
        out["rem_period_span_min"] = {"list": []}

    runs: dict[str, list] = {label: [] for label in STAGE_LABELS}
    for label, _, length in _runs(labels):
        if label in runs:
            runs[label].append(length * per_min)
    out["runs_min"] = {label: {"list": values} for label, values in runs.items()}

    order = STAGE_LABELS + (UNSCORED_LABEL,)
    transitions = {f"{a}>{b}": 0 for a in order for b in order}
    for a, b in zip(labels[:-1], labels[1:]):
        transitions[f"{a}>{b}"] += 1
    out["transitions"] = transitions
    return out
