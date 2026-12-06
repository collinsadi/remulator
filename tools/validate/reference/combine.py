"""Combine the night summaries into one reference file and one figure.

Usage:
    combine.py [--nights nights.tsv] [--summaries out/nights] [--out out]

Reads the summary of every night marked `use = yes` and writes

    <out>/reference.json            every quantity, per night and across nights
    <out>/spectra_c4_by_stage.png   median spectrum per stage at C4, all nights

Layout of reference.json (see README.md for the full description):

    scalars[path] = {unit, per_night{night: number|null}, n, median, min, max}
    vectors[path] = {unit, axis, per_night{night: [..]|null}, n, median[..], min[..], max[..]}
    lists[path]   = {unit, per_night{night: [..]|null}, pooled{n, median, p10, p90, min, max}}
    text[path]    = {night: text or flag}

A path is the place of the quantity in a night summary, joined with dots, for
example `features.N2.C4_rms.median` or `events.spindles.N2.C4.density_per_min`.
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import math
import re
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SCHEMA = "sleep-reference-1"
SECTIONS = ("quality", "hypnogram", "features", "spectra", "events", "quarters", "staging", "band")
STAT_ENDING = re.compile(r"\.(median|p10|p25|p75|p90)$")

# First match wins. Applied to the path with a trailing statistic removed.
UNIT_RULES = [
    (r"(^|\.)n_(epochs|clean|clean_in_both|unscored|flag_\w+|artifact)$", "epochs"),
    (r"\.n$", "epochs"),
    (r"^quality\.(hypnogram_epochs|signal_epochs)$", "epochs"),
    (r"^quality\.(stage_code_counts|clean_by_stage)\.", "epochs"),
    (r"\.share_\w+$", "fraction"),
    (r"^quality\.chin_emg\.\w+_uv$", "uV"),
    (r"^hypnogram\.transitions\.", "count"),
    (r"^hypnogram\.(n_awakenings|n_rem_periods)$", "count"),
    (r"^hypnogram\.(sleep_efficiency|wake_share_of_time_in_bed)$", "fraction"),
    (r"^hypnogram\.stage_share_of_tst\.", "fraction"),
    (r"^hypnogram\.epoch_s$", "s"),
    (r"^hypnogram\.", "min"),
    (r"^staging\..*kappa$", "kappa"),
    (r"^staging\..*(confusion\..*|n_epochs|best_lag_epochs)$", "epochs"),
    (r"^staging\.predicted_stage_min\.", "min"),
    (r"^staging\.", "fraction"),
    (r"^events\.clean_minutes\.", "min"),
    (r"^events\..*\.minutes$", "min"),
    (r"^quarters\.(stage_min|nrem_clean_min|rem_clean_min)\.", "min"),
    (r"^quarters\.\w+_per_min\.", "1/min"),
    (r"^quarters\.nrem\.\w+_abs\.", "uV^2"),
    (r"^quarters\.nrem\.\w+_rms\.", "uV"),
    (r"^quarters\.nrem\.\w+slope_\d+_\d+\.", "exponent"),
    (r"(\.count|\.n_gaps|\.n_gaps_over_30s|\.n_intervals|\.oscillations)$", "count"),
    (r"_hist$", "count"),
    (r"density_per_min$", "1/min"),
    (r"_uv_per_s$", "uV/s"),
    (r"_modrel_", "ratio"),
    (r"_mod_", "uV^2"),
    (r"(delta_rms_ratio\.)", "ratio"),
    (r"(delta_correlation\.|peak_correlation_median$|EOG_corr$)", "correlation"),
    (r"(\.weights\.|weight_sum$)", "weight"),
    (r"(r_squared|symmetry|rel_power)$", "fraction"),
    (r"drift_ms_per_hour$", "ms/h"),
    (r"lag_ms", "ms"),
    (r"(_p99_abs|_absmax|_rms|_sd_raw|_drift_sd|_mean|_uv)$", "uV"),
    (r"(EMG_rms_|delta_rms_uv\.|physical_m(in|ax)$)", "uV"),
    (r"_abs$", "uV^2"),
    (r"_rel$", "fraction"),
    (r"(_hz|sfreq)$", "Hz"),
    (r"_per_s$", "1/s"),
    (r"offset_\d+_\d+(_of_median)?$", "log10(uV^2/Hz)"),
    (r"slope_\d+_\d+(_of_median)?$", "exponent"),
    (r"(^|\.)coh_", "coherence"),
    (r"_deg$", "deg"),
    (r"_s$", "s"),
    (r"_min$", "min"),
    (r"(kurtosis|skewness|hjorth_complexity|perm_entropy|ndpac|vector_length)$", "none"),
    (r"^(spectra|band\.spectra)\..*\.(median|p25|p75)$", "uV^2/Hz"),
]

HEADLINE = (
    ("N2 spindle density at C4", "events.spindles.N2.C4.density_per_min"),
    ("N2 spindle duration at C4", "events.spindles.N2.C4.duration_s.median"),
    ("N2 spindle frequency at C4", "events.spindles.N2.C4.frequency_hz.median"),
    ("N2 spindle amplitude at C4 (peak to peak, 1-30 Hz)", "events.spindles.N2.C4.amplitude_uv.median"),
    ("N3 slow-wave density at F4", "events.slow_waves.N3.F4.density_per_min"),
    ("N3 slow-wave peak-to-peak amplitude at F4", "events.slow_waves.N3.F4.amplitude_ptp_uv.median"),
    ("N2 slow-wave density at F4", "events.slow_waves.N2.F4.density_per_min"),
    ("REM eye-movement density", "events.rems.R.density_per_min"),
    ("RMS at C4, wake", "features.W.C4_rms.median"),
    ("RMS at C4, N1", "features.N1.C4_rms.median"),
    ("RMS at C4, N2", "features.N2.C4_rms.median"),
    ("RMS at C4, N3", "features.N3.C4_rms.median"),
    ("RMS at C4, REM", "features.R.C4_rms.median"),
    ("Slope 2-30 Hz at C4, wake", "features.W.C4_slope_2_30.median"),
    ("Slope 2-30 Hz at C4, N1", "features.N1.C4_slope_2_30.median"),
    ("Slope 2-30 Hz at C4, N2", "features.N2.C4_slope_2_30.median"),
    ("Slope 2-30 Hz at C4, N3", "features.N3.C4_slope_2_30.median"),
    ("Slope 2-30 Hz at C4, REM", "features.R.C4_slope_2_30.median"),
    ("Slow drift (below 0.5 Hz) SD at C4, N2", "features.N2.C4_drift_sd.median"),
    ("Slow drift (below 0.5 Hz) SD at C4, N3", "features.N3.C4_drift_sd.median"),
    ("Automatic staging accuracy", "staging.all_scored.accuracy"),
    ("Automatic staging kappa", "staging.all_scored.kappa"),
    ("Total sleep time", "hypnogram.total_sleep_time_min"),
    ("Sleep efficiency", "hypnogram.sleep_efficiency"),
    ("N3 share of sleep", "hypnogram.stage_share_of_tst.N3"),
    ("REM share of sleep", "hypnogram.stage_share_of_tst.R"),
    ("Chin EMG 10-100 Hz without hum, wake", "features.W.EMG_rms_10_100_no_mains.median"),
    ("Chin EMG 10-100 Hz without hum, N2", "features.N2.EMG_rms_10_100_no_mains.median"),
    ("Chin EMG 10-100 Hz without hum, REM", "features.R.EMG_rms_10_100_no_mains.median"),
    ("Band: N3 delta RMS, HB_1 over F4", "band.reference_check.N3.delta_rms_ratio.HB_1/F4"),
    ("Band: N3 delta RMS, HB_1 over F3", "band.reference_check.N3.delta_rms_ratio.HB_1/F3"),
    ("Band: N2 delta RMS, HB_1 over F4", "band.reference_check.N2.delta_rms_ratio.HB_1/F4"),
    ("Band: N2 delta RMS, HB_1 over F3", "band.reference_check.N2.delta_rms_ratio.HB_1/F3"),
    ("Band: N2 delta RMS, HB_2 over HB_1", "band.reference_check.N2.delta_rms_ratio.HB_2/HB_1"),
    ("Band: N2 delta correlation HB_1 with F3", "band.reference_check.N2.delta_correlation.HB_1~F3"),
    ("Band: N2 delta correlation HB_2 with F4", "band.reference_check.N2.delta_correlation.HB_2~F4"),
    ("Band: N2 delta correlation HB_1 with HB_2", "band.reference_check.N2.delta_correlation.HB_1~HB_2"),
    ("Band: clock drift against the lab recorder", "band.time_offset.drift_ms_per_hour"),
)


def unit_for(path: str) -> str:
    base = STAT_ENDING.sub("", path) if not path.startswith(("spectra.", "band.spectra.")) else path
    for pattern, unit in UNIT_RULES:
        if re.search(pattern, base):
            return unit
    return ""


def is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def walk(node, path: str, found: dict) -> None:
    """Sort every leaf of a night summary into scalars, vectors, lists or text."""
    if isinstance(node, dict):
        keys = set(node)
        if keys == {"axis", "values"}:
            found["vectors"][path] = node
        elif keys == {"list"}:
            found["lists"][path] = node["list"]
        else:
            for key, value in node.items():
                walk(value, f"{path}.{key}" if path else str(key), found)
    elif node is None or is_number(node):
        found["scalars"][path] = node
    else:
        found["text"][path] = node


def rounded(value, digits: int = 6):
    if value is None:
        return None
    if isinstance(value, (list, tuple, np.ndarray)):
        return [rounded(v, digits) for v in value]
    number = float(value)
    if not math.isfinite(number):
        return None
    return float(f"{number:.{digits}g}")


def combine(nights: list[dict], summaries: dict) -> dict:
    names = [n["night"] for n in nights]
    found = {}
    for name in names:
        found[name] = {"scalars": {}, "vectors": {}, "lists": {}, "text": {}}
        for section in SECTIONS:
            if section in summaries[name]:
                walk(summaries[name][section], section, found[name])

    def paths(kind: str) -> list[str]:
        seen: dict[str, None] = {}
        for name in names:
            for path in found[name][kind]:
                seen.setdefault(path)
        return list(seen)

    scalars = {}
    for path in paths("scalars"):
        per_night = {name: found[name]["scalars"].get(path) for name in names}
        values = np.array([v for v in per_night.values() if v is not None], dtype=float)
        scalars[path] = {
            "unit": unit_for(path),
            "per_night": {k: rounded(v) for k, v in per_night.items()},
            "n": int(values.size),
            "median": rounded(np.median(values)) if values.size else None,
            "min": rounded(values.min()) if values.size else None,
            "max": rounded(values.max()) if values.size else None,
        }

    vectors = {}
    for path in paths("vectors"):
        axis = None
        per_night = {}
        rows = []
        for name in names:
            entry = found[name]["vectors"].get(path)
            if entry is None:
                per_night[name] = None
                continue
            axis = entry["axis"]
            per_night[name] = rounded(entry["values"])
            row = np.array([np.nan if v is None else v for v in entry["values"]], dtype=float)
            if np.isfinite(row).any():
                rows.append(row)
        if rows:
            stack = np.vstack(rows)
            import warnings

            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                middle, low, high = np.nanmedian(stack, axis=0), np.nanmin(stack, axis=0), np.nanmax(stack, axis=0)
        else:
            middle = low = high = None
        vectors[path] = {
            "unit": unit_for(path),
            "axis": axis,
            "per_night": per_night,
            "n": len(rows),
            "median": rounded(middle),
            "min": rounded(low),
            "max": rounded(high),
        }

    lists = {}
    for path in paths("lists"):
        per_night = {name: found[name]["lists"].get(path) for name in names}
        pooled = np.array([v for values in per_night.values() if values for v in values if v is not None], dtype=float)
        lists[path] = {
            "unit": unit_for(path),
            "per_night": {k: rounded(v) for k, v in per_night.items()},
            "pooled": {
                "n": int(pooled.size),
                "median": rounded(np.median(pooled)) if pooled.size else None,
                "p10": rounded(np.percentile(pooled, 10)) if pooled.size else None,
                "p90": rounded(np.percentile(pooled, 90)) if pooled.size else None,
                "min": rounded(pooled.min()) if pooled.size else None,
                "max": rounded(pooled.max()) if pooled.size else None,
            },
        }

    text = {}
    for path in paths("text"):
        text[path] = {name: found[name]["text"].get(path) for name in names}
    return {"scalars": scalars, "vectors": vectors, "lists": lists, "text": text}


def same_everywhere(summaries: dict, key: str) -> tuple[object, list[str]]:
    """Return the value of `key` in the first summary and the nights that differ."""
    names = list(summaries)
    first = summaries[names[0]].get(key)
    different = [name for name in names[1:] if summaries[name].get(key) != first]
    return first, different


def survey_block(path: Path) -> dict | None:
    """Sleep structure of every night of the dataset, from its scoring alone
    (the table written by survey_nights.py), overall and by age band. It puts
    the few measured nights in the context of all of them."""
    if not path.exists():
        return None
    import pandas as pd

    table = pd.read_csv(path, sep="\t")
    columns = (
        "total_sleep_time_min",
        "sleep_efficiency",
        "sleep_onset_latency_min",
        "wake_after_sleep_onset_min",
        "rem_latency_min",
        "n_awakenings",
        "n_rem_periods",
        "n3_share_of_tst",
        "rem_share_of_tst",
    )

    def describe(part) -> dict:
        out = {"n_nights": int(len(part)), "n_people": int(part["pid"].nunique()), "nights_without_n3": int((part["N3"] == 0).sum())}
        for column in columns:
            values = part[column].dropna().to_numpy(dtype=float)
            out[column] = {
                "median": rounded(np.median(values)),
                "p10": rounded(np.percentile(values, 10)),
                "p90": rounded(np.percentile(values, 90)),
            }
        return out

    bands = (("18 to 27", 0, 28), ("28 to 39", 28, 40), ("40 to 59", 40, 60), ("60 or older", 60, 200))
    return {
        "what": "consensus scoring (stage_hum) of every night of the dataset; no signal was read for this",
        "all": describe(table),
        "by_age": {name: describe(table[(table["age"] >= low) & (table["age"] < high)]) for name, low, high in bands},
        "nights_with_age_missing": int(table["age"].isna().sum()),
    }


def age_band(age: float) -> int:
    return 0 if age < 28 else 1 if age < 40 else 2 if age < 60 else 3


def plot_spectra(reference: dict, nights: list[dict], out_png: Path, channel: str = "C4") -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.lines import Line2D

    ink, secondary, hairline, axis_grey, surface = "#191919", "#666666", "#e7e7e7", "#c2c2c2", "#ffffff"
    # One hue, light to dark, for the ordered age bands.
    ramp = ("#84b9f3", "#338ced", "#1b64be", "#0e3d7e")
    band_names = ("20s", "30s", "45-55", "65 or older")
    stage_titles = {"W": "Wake", "N1": "N1", "N2": "N2", "N3": "N3", "R": "REM"}
    freqs = np.array(reference["axes"]["freqs_hz"])

    plt.rcParams.update({"font.family": "sans-serif", "font.size": 8, "axes.unicode_minus": False})
    figure, axes = plt.subplots(1, 5, figsize=(13.0, 3.9), dpi=110, sharex=True, sharey=True, facecolor=surface)
    for axis, (label, title) in zip(axes, stage_titles.items()):
        entry = reference["vectors"].get(f"spectra.{label}.{channel}.median")
        shown = 0
        if entry:
            for night in nights:
                values = entry["per_night"].get(night["night"])
                if values is None or all(v is None for v in values):
                    continue
                shown += 1
                axis.plot(freqs, np.array(values, dtype=float), color=ramp[age_band(float(night["age"]))], linewidth=1.3, solid_capstyle="round", solid_joinstyle="round")
            if entry["median"] is not None:
                axis.plot(freqs, np.array(entry["median"], dtype=float), color=ink, linewidth=1.6, solid_capstyle="round", solid_joinstyle="round")
        axis.set_xscale("log")
        axis.set_yscale("log")
        axis.set_xlim(0.25, 64)
        axis.set_xticks([0.5, 1, 2, 4, 8, 16, 32, 64])
        axis.set_xticklabels(["0.5", "1", "2", "4", "8", "16", "32", "64"])
        axis.minorticks_off()
        axis.grid(True, which="major", color=hairline, linewidth=0.6)
        axis.set_axisbelow(True)
        axis.set_title(f"{title}  ({shown} night{'' if shown == 1 else 's'})", loc="left", color=ink, fontsize=9)
        axis.tick_params(colors=secondary, length=2, labelsize=7)
        for side in ("top", "right"):
            axis.spines[side].set_visible(False)
        for side in ("left", "bottom"):
            axis.spines[side].set_color(axis_grey)
        axis.set_xlabel("frequency (Hz)", color=secondary)
    axes[0].set_ylabel(f"power spectral density at {channel} (µV²/Hz)", color=secondary)
    handles = [Line2D([0], [0], color=c, linewidth=1.6, label=f"age {n}") for c, n in zip(ramp, band_names)]
    handles.append(Line2D([0], [0], color=ink, linewidth=1.8, label="median of the nights"))
    figure.legend(handles=handles, loc="upper right", bbox_to_anchor=(0.995, 0.995), ncol=5, frameon=False, fontsize=8, labelcolor=secondary, handlelength=1.8, columnspacing=1.4)
    figure.suptitle(
        f"Median spectrum per stage at {channel} against the left mastoid: one line per night",
        x=0.045, y=0.985, ha="left", va="top", color=ink, fontsize=11,
    )
    figure.text(
        0.045, 0.012,
        "Welch, 4-second Hann windows inside each 30-second epoch, median over clean epochs. "
        "The numbers behind this figure are in reference.json under vectors, spectra.<stage>.C4.median.",
        ha="left", va="bottom", color=secondary, fontsize=7,
    )
    figure.subplots_adjust(left=0.045, right=0.995, top=0.86, bottom=0.17, wspace=0.06)
    figure.savefig(out_png, facecolor=surface)
    plt.close(figure)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Combine night summaries into a reference file.")
    parser.add_argument("--nights", type=Path, default=HERE / "nights.tsv")
    parser.add_argument("--summaries", type=Path, default=HERE / "out" / "nights")
    parser.add_argument("--out", type=Path, default=HERE / "out")
    args = parser.parse_args(argv)

    with open(args.nights, encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter="\t"))
    used = [row for row in rows if row.get("use", "").strip().lower() == "yes"]
    not_used = [row for row in rows if row.get("use", "").strip().lower() != "yes"]

    summaries = {}
    for row in used:
        path = args.summaries / f"{row['night']}.summary.json"
        if not path.exists():
            print(f"missing summary for {row['night']}: {path.name}")
            return 1
        summaries[row["night"]] = json.loads(path.read_text(encoding="utf-8"))

    warnings_found = []
    fixed = {}
    for key in ("schema", "settings", "software", "axes", "sfreq_hz"):
        fixed[key], different = same_everywhere(summaries, key)
        if different:
            warnings_found.append(f"{key} differs from the first night in: {', '.join(different)}")

    dataset_path = args.out / "dataset.json"
    dataset = json.loads(dataset_path.read_text(encoding="utf-8")) if dataset_path.exists() else {}

    people = len({row["pid"] for row in used})
    reference = {
        "schema": SCHEMA,
        "title": "Reference measurements of recorded nights of sleep",
        "created": dt.date.today().isoformat(),
        "dataset": dataset,
        "nights": [
            {
                "night": row["night"],
                "person": int(row["pid"]),
                "age": float(row["age"]),
                "sex": row["sex"],
                "eye_channels": row["eye_channels"],
                "why": row["note"],
                "start": summaries[row["night"]]["source"]["start"],
                "duration_s": summaries[row["night"]]["source"]["duration_s"],
                "lab_channels": summaries[row["night"]]["channels"],
            }
            for row in used
        ],
        "n_nights": len(used),
        "n_people": people,
        "not_used": [{"night": row["night"], "age": float(row["age"]), "sex": row["sex"], "why": row["note"]} for row in not_used],
        "night_summary_schema": fixed["schema"],
        "sfreq_hz": fixed["sfreq_hz"],
        "software": fixed["software"],
        "settings": fixed["settings"],
        "axes": fixed["axes"],
        "warnings": warnings_found,
        "all_nights_scoring": survey_block(args.out / "night_survey.tsv"),
        "layout": {
            "scalars": "path -> {unit, per_night, n, median, min, max}; n counts the nights with a value",
            "vectors": "path -> {unit, axis, per_night, n, median, min, max}; element-wise across nights, axis names an entry of axes",
            "lists": "path -> {unit, per_night, pooled}; lists of varying length, pooled over all nights",
            "text": "path -> {night: text, flag or list of notes}",
            "path": "place of the quantity in a night summary, joined with dots",
        },
    }
    reference.update(combine(used, summaries))
    reference["headline"] = {
        label: {"path": path, **{k: reference["scalars"][path][k] for k in ("unit", "n", "median", "min", "max")}}
        for label, path in HEADLINE
        if path in reference["scalars"]
    }

    args.out.mkdir(parents=True, exist_ok=True)
    target = args.out / "reference.json"
    target.write_text(json.dumps(reference, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    figure_path = args.out / "spectra_c4_by_stage.png"
    plot_spectra(reference, used, figure_path)

    no_unit = sorted(p for kind in ("scalars", "vectors", "lists") for p, v in reference[kind].items() if v["unit"] == "")
    print(f"{len(used)} nights from {people} people")
    print(f"scalars {len(reference['scalars'])}, vectors {len(reference['vectors'])}, lists {len(reference['lists'])}, text {len(reference['text'])}")
    if no_unit:
        print(f"{len(no_unit)} quantities have no unit rule, for example: {no_unit[:12]}")
    for line in warnings_found:
        print("WARNING " + line)
    print(f"wrote {target.name} ({target.stat().st_size / 1e6:.2f} MB) and {figure_path.name}")
    print()
    print(f"{'quantity':<52}{'median':>10}{'min':>10}{'max':>10}  n  unit")
    for label, entry in reference["headline"].items():
        def show(v):
            return "-" if v is None else f"{v:.4g}"
        print(f"{label:<52}{show(entry['median']):>10}{show(entry['min']):>10}{show(entry['max']):>10}  {entry['n']}  {entry['unit']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
