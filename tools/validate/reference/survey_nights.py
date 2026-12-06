"""Survey every night of ds005555 from its small text files, to choose nights.

Usage:
    survey_nights.py <work_dir> <out.tsv> [--fetch]

With --fetch the small text files are first downloaded into <work_dir> with
plain `curl`: participants.tsv and, per night, the lab recording's channel list
and its scoring (about 4 MB in all). No signal file is opened or downloaded.
The work folder can be deleted once the table is written.

The table has one row per night: person, age, sex, which channels the lab
recording lists, the number of epochs of each stage code in the consensus
scoring, a few sleep statistics, and how often the dataset's own automatic
scoring agrees with the consensus.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

import numpy as np
import pandas as pd

import features as ft

BUCKET = "https://s3.amazonaws.com/openneuro.org/ds005555"
EEG = ["PSG_F3", "PSG_F4", "PSG_C3", "PSG_C4", "PSG_O1", "PSG_O2"]


def fetch(url: str, target: Path) -> None:
    if target.exists():
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["curl", "--silent", "--show-error", "--fail", "--location", "--output", str(target), url], check=True)


def fetch_small_files(work: Path) -> None:
    fetch(f"{BUCKET}/participants.tsv", work / "participants.tsv")
    people = pd.read_csv(work / "participants.tsv", sep="\t")
    for night in people["participant_id"]:
        stem = f"{BUCKET}/{night}/eeg/{night}_task-Sleep_acq-psg_"
        fetch(stem + "channels.tsv", work / "channels" / f"{night}_psg_channels.tsv")
        fetch(stem + "events.tsv", work / "events" / f"{night}_psg_events.tsv")


def survey(work: Path) -> pd.DataFrame:
    people = pd.read_csv(work / "participants.tsv", sep="\t", na_values=["n/a"])
    rows = []
    for _, person in people.iterrows():
        night = person["participant_id"]
        channels = pd.read_csv(work / "channels" / f"{night}_psg_channels.tsv", sep="\t")
        names = list(channels["name"])
        events = pd.read_csv(work / "events" / f"{night}_psg_events.tsv", sep="\t")
        stage = events["stage_hum"].to_numpy()
        onset = events["onset"].to_numpy()
        counts = {int(k): int(v) for k, v in zip(*np.unique(stage, return_counts=True))}
        stats = ft.hypnogram_stats(stage)
        both = "PSG_EOGL" in names and "PSG_EOGR" in names
        rows.append(
            {
                "night": night,
                "pid": int(person["pid"]),
                "age": person["age"],
                "sex": person["sex"],
                "bmi": person["bmi"],
                "six_eeg": all(n in names for n in EEG),
                "eye_channels": "two" if both else ("one" if "PSG_EOG" in names else "none"),
                "chin_emg": "PSG_EMG" in names,
                "units": ",".join(sorted(set(channels["units"].astype(str)))),
                "sfreq": ",".join(sorted(set(channels["sampling_frequency"].astype(str)))),
                "n_epochs": len(stage),
                "contiguous": bool(np.all(np.diff(onset) == 30)) and onset[0] == 0,
                "first_code": int(stage[0]),
                "last_code": int(stage[-1]),
                "W": counts.get(0, 0),
                "N1": counts.get(1, 0),
                "N2": counts.get(2, 0),
                "N3": counts.get(3, 0),
                "R": counts.get(4, 0),
                "disconnected_8": counts.get(8, 0),
                "other_codes": sum(v for k, v in counts.items() if k not in (0, 1, 2, 3, 4, 8)),
                "time_in_bed_min": stats["time_in_bed_min"],
                "sleep_onset_latency_min": stats["sleep_onset_latency_min"],
                "total_sleep_time_min": stats["total_sleep_time_min"],
                "wake_after_sleep_onset_min": stats["wake_after_sleep_onset_min"],
                "sleep_efficiency": round(stats["sleep_efficiency"], 4),
                "rem_latency_min": stats["rem_latency_min"],
                "n_awakenings": stats["n_awakenings"],
                "n_rem_periods": stats["n_rem_periods"],
                "n3_share_of_tst": None if stats["stage_share_of_tst"]["N3"] is None else round(stats["stage_share_of_tst"]["N3"], 4),
                "rem_share_of_tst": None if stats["stage_share_of_tst"]["R"] is None else round(stats["stage_share_of_tst"]["R"], 4),
                "auto_agrees": round(float(np.mean(events["stage_ai"].to_numpy() == stage)), 3),
            }
        )
    return pd.DataFrame(rows)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Tabulate every night of ds005555 from its text files.")
    parser.add_argument("work_dir", type=Path)
    parser.add_argument("out_tsv", type=Path)
    parser.add_argument("--fetch", action="store_true", help="download the small text files first")
    args = parser.parse_args(argv)
    if args.fetch:
        fetch_small_files(args.work_dir)
    table = survey(args.work_dir)
    args.out_tsv.parent.mkdir(parents=True, exist_ok=True)
    table.to_csv(args.out_tsv, sep="\t", index=False)
    asleep = table[["N1", "N2", "N3", "R"]].sum(axis=1)
    print(f"{len(table)} nights from {table['pid'].nunique()} people written to {args.out_tsv.name}")
    print(f"eye channels: {table['eye_channels'].value_counts().to_dict()}; six EEG channels in {int(table['six_eeg'].sum())} nights; chin EMG in {int(table['chin_emg'].sum())}")
    print(f"nights with no N3 at all: {int((table['N3'] == 0).sum())}; nights that do not start in wake: {int((table['first_code'] != 0).sum())}")
    print(f"median N3 share of sleep {np.median(table['N3'] / asleep):.3f}, median REM share {np.median(table['R'] / asleep):.3f}, median sleep time {np.median(table['total_sleep_time_min']):.0f} min")
    return 0


if __name__ == "__main__":
    sys.exit(main())
