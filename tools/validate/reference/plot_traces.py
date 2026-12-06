"""One page of example traces: a typical 30-second epoch of each stage.

Usage:
    plot_traces.py <psg.edf> <events.tsv> <epochs.csv.gz> <out.png> [--title TEXT]

The epoch shown for a stage is the clean epoch, inside a run of that stage,
whose features lie closest to the stage's own medians (see `typical_epochs`).
Traces are drawn as a sleep lab displays them: EEG and eye channels band-passed
0.3-35 Hz, chin EMG 10-100 Hz, one fixed vertical scale for every panel.

This figure is the only place where recorded samples leave the raw files.
"""

from __future__ import annotations

import argparse
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

import features as ft

INK = "#191919"
SECONDARY = "#666666"
HAIRLINE = "#e7e7e7"
SURFACE = "#ffffff"

ROW_ORDER = ("F4", "C4", "O2", "EOG_L", "EOG_R", "EOG", "EMG")
ROW_LABEL = {"EOG_L": "eye L", "EOG_R": "eye R", "EOG": "eyes", "EMG": "chin"}
ROW_SPACING_UV = 150.0
EMG_GAIN = 5.0
DISPLAY_BAND = {"eeg": (0.3, 35.0), "emg": (10.0, 100.0)}
STAGE_TITLE = {"W": "Wake", "N1": "N1", "N2": "N2", "N3": "N3", "R": "REM"}
TYPICAL_FEATURES = (
    "C4_delta_abs",
    "C4_theta_abs",
    "C4_alpha_abs",
    "C4_sigma_abs",
    "C4_beta_abs",
    "C4_gamma_abs",
    "F4_delta_abs",
    "O2_alpha_abs",
    "C4_rms",
    "EOG_bipolar_rms",
    "EMG_rms_10_100",
)


def typical_epochs(table: pd.DataFrame) -> dict:
    """Pick one epoch per stage: the clean epoch whose log features are closest
    to the stage medians, measured in robust standard deviations. Epochs with
    the same stage on both sides are preferred."""
    columns = [c for c in TYPICAL_FEATURES if c in table.columns]
    with np.errstate(divide="ignore", invalid="ignore"):
        logs = np.log10(table[columns].to_numpy(dtype=float))
    labels = table["stage_label"].to_numpy()
    clean = ~table["artifact"].to_numpy() & np.isfinite(logs).all(axis=1)
    inside = np.zeros(len(table), dtype=bool)
    inside[1:-1] = (labels[1:-1] == labels[:-2]) & (labels[1:-1] == labels[2:])
    chosen = {}
    for label in ft.STAGE_LABELS:
        candidates = clean & (labels == label)
        if (candidates & inside).sum() >= 3:
            candidates &= inside
        index = np.flatnonzero(candidates)
        if len(index) == 0:
            continue
        values = logs[index]
        centre = np.median(values, axis=0)
        spread = 1.4826 * np.median(np.abs(values - centre), axis=0) + 1e-9
        distance = (((values - centre) / spread) ** 2).sum(axis=1)
        chosen[label] = int(index[int(np.argmin(distance))])
    return chosen


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Plot one typical epoch of each stage.")
    parser.add_argument("psg_edf")
    parser.add_argument("events_tsv")
    parser.add_argument("epochs_csv")
    parser.add_argument("out_png")
    parser.add_argument("--title", default="")
    args = parser.parse_args(argv)

    table = pd.read_csv(args.epochs_csv)
    raw, _ = ft.load_night(args.psg_edf, args.events_tsv, verbose=False)
    sfreq = float(raw.info["sfreq"])
    data = ft.data_from_raw(raw)
    del raw
    rows = [name for name in ROW_ORDER if name in data]
    shown = {
        name: ft.bandpass(data[name], sfreq, *DISPLAY_BAND["emg" if name == "EMG" else "eeg"])
        for name in rows
    }
    per_epoch = int(round(ft.EPOCH_S * sfreq))
    picks = typical_epochs(table)
    seconds = np.arange(per_epoch) / sfreq

    plt.rcParams.update({"font.family": "sans-serif", "font.size": 8, "axes.unicode_minus": False})
    figure, axes = plt.subplots(len(picks), 1, figsize=(10.0, 2.45 * len(picks) + 0.6), dpi=110, facecolor=SURFACE)
    axes = np.atleast_1d(axes)
    for axis, (label, epoch) in zip(axes, picks.items()):
        start = epoch * per_epoch
        for row, name in enumerate(rows):
            segment = shown[name][start : start + per_epoch]
            gain = EMG_GAIN if name == "EMG" else 1.0
            axis.plot(seconds, segment * gain - row * ROW_SPACING_UV, color=INK, linewidth=0.55, solid_joinstyle="round")
            axis.text(-0.35, -row * ROW_SPACING_UV, ROW_LABEL.get(name, name), ha="right", va="center", color=SECONDARY, fontsize=8)
        clock = ""
        if "onset_s" in table.columns:
            minutes = table["onset_s"].iloc[epoch] / 60.0
            clock = f", {int(minutes // 60)} h {int(minutes % 60):02d} min into the recording"
        axis.set_title(f"{STAGE_TITLE[label]}  (epoch {epoch}{clock})", loc="left", color=INK, fontsize=9, pad=3)
        axis.set_xlim(0, ft.EPOCH_S)
        axis.set_ylim(-(len(rows) - 1) * ROW_SPACING_UV - 0.8 * ROW_SPACING_UV, 1.1 * ROW_SPACING_UV)
        axis.set_yticks([])
        axis.set_xticks(np.arange(0, ft.EPOCH_S + 1, 5))
        axis.set_xticks(np.arange(0, ft.EPOCH_S + 1, 1), minor=True)
        axis.grid(axis="x", which="major", color=HAIRLINE, linewidth=0.6)
        axis.tick_params(axis="x", which="both", colors=SECONDARY, length=2, labelsize=7)
        for side in ("top", "right", "left"):
            axis.spines[side].set_visible(False)
        axis.spines["bottom"].set_color("#c2c2c2")
        # Scale bars at the right edge: 100 uV for EEG and eyes, 20 uV for the chin.
        x_bar = ft.EPOCH_S + 0.45
        axis.plot([x_bar, x_bar], [-50, 50], color=INK, linewidth=1.4, clip_on=False, solid_capstyle="butt")
        axis.text(x_bar + 0.25, 0, "100 µV", va="center", ha="left", color=SECONDARY, fontsize=7, clip_on=False)
        emg_row = rows.index("EMG") if "EMG" in rows else None
        if emg_row is not None:
            centre = -emg_row * ROW_SPACING_UV
            axis.plot([x_bar, x_bar], [centre - 50, centre + 50], color=INK, linewidth=1.4, clip_on=False, solid_capstyle="butt")
            axis.text(x_bar + 0.25, centre, "20 µV\n(chin)", va="center", ha="left", color=SECONDARY, fontsize=7, clip_on=False)
    axes[-1].set_xlabel("seconds", color=SECONDARY, fontsize=8)
    heading = args.title or "Example traces"
    figure.suptitle(heading, x=0.065, y=0.995, ha="left", va="top", color=INK, fontsize=11)
    figure.text(
        0.065,
        0.004,
        "One typical clean epoch per stage. EEG (against the left mastoid) and eye channels 0.3-35 Hz, chin EMG 10-100 Hz. "
        "Rows are 150 µV apart; the chin is drawn five times larger.",
        ha="left",
        va="bottom",
        color=SECONDARY,
        fontsize=7,
    )
    figure.subplots_adjust(left=0.065, right=0.925, top=0.955, bottom=0.055, hspace=0.42)
    figure.savefig(args.out_png, facecolor=SURFACE)
    print(f"[traces] wrote {os.path.basename(args.out_png)}: " + ", ".join(f"{k} epoch {v}" for k, v in picks.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
