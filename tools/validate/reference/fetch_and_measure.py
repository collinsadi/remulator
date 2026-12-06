"""Fetch each chosen night, measure it, keep the numbers, delete the recordings.

Usage:
    fetch_and_measure.py [--nights nights.tsv] [--out out/nights] [--raw raw]
                         [--min-free-gb 6] [--only sub-103 sub-9 ...]
                         [--also-unused] [--keep-raw]

For every night marked `use = yes` in the nights file, in order:
  1. skip it if its summary already exists (so the script can be rerun);
  2. check free disk space and stop if it is below the limit;
  3. download the lab recording, the band recording and the small text files
     from the public bucket with plain `curl` (no custom headers);
  4. run measure_night.py, and plot_traces.py for the night marked `traces`;
  5. delete everything that was downloaded for the night;
  6. print one line.

With --also-unused, nights marked `use = no` are measured as well, into a
`rejected` folder next to the output folder, so that the reason for leaving
them out can be checked. They never enter the reference.

At most one night's recordings are on disk at any time. Paths default to
folders next to this script. The dataset's licence line is read from
dataset_description.json on every run and written to <out>/../dataset.json.
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
BUCKET = "https://s3.amazonaws.com/openneuro.org/ds005555"
DATASET = {
    "name": "The Bitbrain Open Access Sleep (BOAS) dataset",
    "accession": "ds005555",
    "version": "1.1.3",
    "doi": "10.18112/openneuro.ds005555.v1.1.3",
    "url": "https://openneuro.org/datasets/ds005555/versions/1.1.3",
    "bucket": BUCKET,
}


def fetch(url: str, target: Path) -> None:
    """Download one file with curl. A partial file never keeps the final name."""
    partial = target.with_name(target.name + ".part")
    subprocess.run(
        ["curl", "--silent", "--show-error", "--fail", "--location", "--retry", "3", "--output", str(partial), url],
        check=True,
    )
    partial.replace(target)


def free_gb(path: Path) -> float:
    return shutil.disk_usage(path).free / 1e9


def show_disk() -> None:
    done = subprocess.run(["df", "-h", "/"], capture_output=True, text=True, check=False)
    lines = done.stdout.strip().splitlines()
    if lines:
        print("[disk] " + lines[-1], flush=True)


def check_licence(raw: Path, out_parent: Path) -> dict:
    """Read the licence line of the dataset and record it."""
    target = raw / "dataset_description.json"
    fetch(f"{BUCKET}/dataset_description.json", target)
    text = target.read_text(encoding="utf-8")
    described = json.loads(text)
    target.unlink()
    line = next((row.strip().rstrip(",") for row in text.splitlines() if '"License"' in row), None)
    record = {
        **DATASET,
        "licence": described.get("License"),
        "licence_line": line,
        "doi_in_file": described.get("DatasetDOI"),
        "name_in_file": described.get("Name"),
        "checked_on": dt.date.today().isoformat(),
    }
    if described.get("License") != "CC0":
        raise SystemExit(f"licence is {described.get('License')!r}, expected 'CC0': stopping")
    if not str(described.get("DatasetDOI", "")).endswith(DATASET["doi"]):
        raise SystemExit(f"dataset DOI is {described.get('DatasetDOI')!r}, expected {DATASET['doi']}: stopping")
    out_parent.mkdir(parents=True, exist_ok=True)
    (out_parent / "dataset.json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    print(f"[licence] {line} (DOI {described.get('DatasetDOI')})", flush=True)
    return record


def read_nights(path: Path) -> list[dict]:
    with open(path, encoding="utf-8", newline="") as handle:
        return [row for row in csv.DictReader(handle, delimiter="\t")]


def measure(night: dict, raw: Path, out: Path, keep_raw: bool) -> str:
    name = night["night"]
    folder = raw / name
    folder.mkdir(parents=True, exist_ok=True)
    stem = f"{name}_task-Sleep_acq-"
    files = {
        "psg_channels": f"{stem}psg_channels.tsv",
        "psg_json": f"{stem}psg_eeg.json",
        "events": f"{stem}psg_events.tsv",
        "band_channels": f"{stem}headband_channels.tsv",
        "band_json": f"{stem}headband_eeg.json",
        "psg": f"{stem}psg_eeg.edf",
        "band": f"{stem}headband_eeg.edf",
    }
    started = time.time()
    try:
        for key, filename in files.items():
            fetch(f"{BUCKET}/{name}/eeg/{filename}", folder / filename)
        megabytes = sum((folder / f).stat().st_size for f in files.values()) / 1e6
        fetched = time.time() - started

        prefix = out / name
        log_path = out / f"{name}.log"
        command = [
            sys.executable,
            str(HERE / "measure_night.py"),
            str(folder / files["psg"]),
            str(folder / files["events"]),
            str(prefix),
            str(folder / files["band"]),
            "--band-json",
            str(folder / files["band_json"]),
            "--channels-tsv",
            str(folder / files["psg_channels"]),
            "--night-id",
            name,
        ]
        with open(log_path, "w", encoding="utf-8") as log:
            done = subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, text=True, check=False)
        if done.returncode != 0:
            tail = log_path.read_text(encoding="utf-8").strip().splitlines()[-1:]
            return f"{name} FAILED in measure_night.py: {' '.join(tail)} (see {log_path.name})"

        if night.get("traces", "").strip().lower() == "yes":
            title = f"Example traces, one night of ds005555 ({name}, {night['age']} {night['sex']})"
            with open(log_path, "a", encoding="utf-8") as log:
                subprocess.run(
                    [
                        sys.executable,
                        str(HERE / "plot_traces.py"),
                        str(folder / files["psg"]),
                        str(folder / files["events"]),
                        str(prefix) + ".epochs.csv.gz",
                        str(out.parent / "example_traces.png"),
                        "--title",
                        title,
                    ],
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    text=True,
                    check=False,
                )

        summary = json.loads((out / f"{name}.summary.json").read_text(encoding="utf-8"))
        quality, night_stats, staging = summary["quality"], summary["hypnogram"], summary["staging"]
        agreement = staging.get("all_scored", {})
        notes = f"; notes: {' | '.join(quality['notes'])}" if quality["notes"] else ""
        return (
            f"{name} ok: {megabytes:.0f} MB fetched in {fetched:.0f} s, measured in {time.time() - started - fetched:.0f} s; "
            f"{quality['n_clean']}/{quality['n_epochs']} clean epochs, sleep {night_stats['total_sleep_time_min']:.0f} min, "
            f"stager accuracy {agreement.get('accuracy')}, kappa {agreement.get('kappa')}{notes}"
        )
    except subprocess.CalledProcessError as error:
        return f"{name} FAILED while downloading: {error}"
    finally:
        if not keep_raw:
            shutil.rmtree(folder, ignore_errors=True)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Fetch, measure and delete each chosen night.")
    parser.add_argument("--nights", type=Path, default=HERE / "nights.tsv")
    parser.add_argument("--out", type=Path, default=HERE / "out" / "nights")
    parser.add_argument("--raw", type=Path, default=HERE / "raw")
    parser.add_argument("--min-free-gb", type=float, default=6.0)
    parser.add_argument("--only", nargs="*", help="measure only these nights")
    parser.add_argument("--also-unused", action="store_true", help="also measure nights marked use = no, into a 'rejected' folder")
    parser.add_argument("--keep-raw", action="store_true", help="leave the downloaded files in place (for debugging)")
    args = parser.parse_args(argv)

    args.out.mkdir(parents=True, exist_ok=True)
    args.raw.mkdir(parents=True, exist_ok=True)
    rejected = args.out.parent / "rejected"
    listed = read_nights(args.nights)
    nights = [dict(n, _out=args.out) for n in listed if n.get("use", "").strip().lower() == "yes"]
    if args.also_unused:
        rejected.mkdir(parents=True, exist_ok=True)
        nights += [dict(n, _out=rejected, traces="no") for n in listed if n.get("use", "").strip().lower() != "yes"]
    if args.only:
        nights = [n for n in nights if n["night"] in set(args.only)]

    show_disk()
    check_licence(args.raw, args.out.parent)
    failures = 0
    for night in nights:
        name = night["night"]
        out = night["_out"]
        if (out / f"{name}.summary.json").exists() and (out / f"{name}.epochs.csv.gz").exists():
            print(f"{name} skipped: already measured", flush=True)
            continue
        # Never more than one night on disk: clear anything left from an earlier run.
        for leftover in args.raw.iterdir():
            if leftover.is_dir():
                shutil.rmtree(leftover, ignore_errors=True)
            else:
                leftover.unlink()
        show_disk()
        if free_gb(args.raw) < args.min_free_gb:
            print(f"stopping: only {free_gb(args.raw):.1f} GB free, the limit is {args.min_free_gb:g} GB", flush=True)
            return 2
        line = measure(night, args.raw, out, args.keep_raw)
        failures += "FAILED" in line
        print(line + ("  [not used in the reference]" if out == rejected else ""), flush=True)

    left = sorted(p.name for p in args.raw.iterdir())
    print(f"[raw] {args.raw.name}/ holds {len(left)} entries after the run: {left}", flush=True)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
