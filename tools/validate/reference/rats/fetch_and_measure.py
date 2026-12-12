"""Fetch each chosen day of a laboratory rat, measure it, keep the numbers, delete the recording.

Usage (from tools/validate, with the validation package's Python):
    uv run --project . python reference/rats/fetch_and_measure.py [--days days.tsv] [--out DIR] [--raw DIR]
                                                                  [--min-free-gb 6] [--keep-raw]

It measures with `remulator_validate.rat_measure`, the code that measures a simulated rat's day.

In order:
  1. read the dataset's record on Zenodo, and stop unless its licence is CC BY 4.0;
  2. download the table of manual scores, check it against the record's checksum, and write each
     recorded day's shares of wake, NREM and REM in the light and in the dark to <out>/survey.json;
  3. for every day marked `use = yes` in the days file whose measurements are not yet in <out>:
     check free disk space, download its EDF file, check it against the record's checksum, read it,
     measure it, write <out>/<day>.json, and delete the file;
  4. delete the table of scores.

A file already in the download folder is used if its checksum is the record's. At most one day's
recording is on disk at a time, and the download folder is empty when the script ends. Downloads are
plain HTTPS requests to Zenodo with no custom headers.
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

import mne

from remulator_validate import rat_measure

HERE = Path(__file__).resolve().parent
RECORD = "https://zenodo.org/api/records/5227351"
SCORES = "manual_scoring_all_rats.csv"
CODES = {"0": "W", "1": "NREM", "2": "REM"}
LIGHT_EPOCHS = 12 * 3600 // rat_measure.EPOCH


def fetch(url: str, target: Path) -> None:
    """Download one file with curl. A partial file never keeps the final name."""
    partial = target.with_name(target.name + ".part")
    subprocess.run(
        ["curl", "--silent", "--show-error", "--fail", "--location", "--retry", "3", "--output", str(partial), url],
        check=True,
    )
    partial.replace(target)


def md5(path: Path) -> str:
    digest = hashlib.md5()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def fetched(record: dict, name: str, raw: Path) -> Path:
    """One of the record's files in the download folder, checked against the record's checksum."""
    entry = next(f for f in record["files"] if f["key"] == name)
    want = entry["checksum"].removeprefix("md5:")
    target = raw / name
    if not (target.exists() and md5(target) == want):
        fetch(entry["links"]["self"], target)
    got = md5(target)
    if got != want:
        target.unlink()
        sys.exit(f"{name}: checksum {got}, the record gives {want}")
    return target


def header(path: Path) -> dict:
    """The EDF header's start, and each signal's label and the largest value its range keeps."""
    with path.open("rb") as file:
        head = file.read(256)
        count = int(head[252:256])
        signals = file.read(256 * count)

    def column(offset: int, width: int) -> list[str]:
        return [signals[offset + i * width : offset + (i + 1) * width].decode("latin-1").strip() for i in range(count)]

    labels = column(0, 16)
    units = column(16 * count + 80 * count, 8)
    maxima = column(16 * count + 80 * count + 8 * count + 8 * count, 8)
    return {
        "start": f"{head[168:176].decode('latin-1')} {head[176:184].decode('latin-1')}",
        "signals": [{"label": label, "unit": unit, "max": float(top)} for label, unit, top in zip(labels, units, maxima, strict=True)],
    }


def measure(path: Path, stages: list[str], picks: dict[str, str]) -> dict:
    """One day's measurements, from the channels the days file names for its frontal and parietal EEG and its EMG."""
    head = header(path)
    labels = [s["label"] for s in head["signals"]]
    for label in picks.values():
        if label not in labels:
            raise SystemExit(f"{path.name}: no channel {label!r} among {labels}")
    for label in picks.values():
        unit = next(s["unit"] for s in head["signals"] if s["label"] == label)
        if unit.lower() not in ("uv", "µv"):
            raise SystemExit(f"{path.name}: {label} is in {unit}, not microvolts")
    raw = mne.io.read_raw_edf(path, preload=False, verbose="error")
    rate = int(round(raw.info["sfreq"]))
    data = {name: raw.get_data(picks=[label])[0] * 1e6 for name, label in picks.items()}
    rail = min(s["max"] for s in head["signals"] if s["label"] in picks.values())
    out = rat_measure.measure_day(data["frontal"], data["parietal"], data["neck"], rate, stages, rail=rail)
    return {"start": head["start"], "rate": rate, "channels": picks, "rail": rail, "measured": out}


def survey(table: Path) -> dict[str, dict[str, float]]:
    """Each recorded day's shares of wake, NREM and REM in the light (its first 12 hours) and the dark."""
    with table.open(newline="", encoding="utf-8-sig") as file:
        rows = list(csv.reader(file))
    names = [name.strip("'") for name in rows[1]]
    out = {}
    for c, name in enumerate(names):
        if not name:
            continue
        codes = [row[c] for row in rows[2:]]
        shares = {}
        for phase, part in (("light", codes[:LIGHT_EPOCHS]), ("dark", codes[LIGHT_EPOCHS:])):
            for code, stage in CODES.items():
                shares[f"{phase}_{stage}"] = part.count(code) / len(part)
        out[name] = shares
    return out


def stages_of(table: Path, day: str) -> list[str]:
    with table.open(newline="", encoding="utf-8-sig") as file:
        rows = list(csv.reader(file))
    column = [name.strip("'") for name in rows[1]].index(day)
    return [CODES[row[column]] for row in rows[2:]]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--days", type=Path, default=HERE / "days.tsv")
    parser.add_argument("--out", type=Path, default=HERE.parent / "out" / "rats")
    parser.add_argument("--raw", type=Path, default=HERE.parent / "raw" / "rats")
    parser.add_argument("--min-free-gb", type=float, default=6.0)
    parser.add_argument("--keep-raw", action="store_true", help="keep the downloads (to measure them again)")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    args.raw.mkdir(parents=True, exist_ok=True)

    listing = args.raw / "record.json"
    fetch(RECORD, listing)
    record = json.loads(listing.read_text(encoding="utf-8"))
    listing.unlink()
    licence = record["metadata"]["license"]["id"]
    if licence != "cc-by-4.0":
        sys.exit(f"the record's licence is {licence}, not cc-by-4.0: stopping")
    (args.out / "dataset.json").write_text(
        json.dumps(
            {
                "title": record["metadata"]["title"],
                "doi": record["doi"],
                "licence": licence,
                "read": dt.date.today().isoformat(),
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    table = fetched(record, SCORES, args.raw)
    (args.out / "survey.json").write_text(json.dumps(survey(table), indent=2) + "\n", encoding="utf-8")

    with args.days.open(newline="", encoding="utf-8") as file:
        days = [row for row in csv.DictReader(file, delimiter="\t") if row["use"] == "yes"]
    for row in days:
        day = row["day"]
        target = args.out / f"{day}.json"
        if target.exists():
            print(f"{day}: measured already")
            continue
        free = shutil.disk_usage(args.raw).free / 1e9
        if free < args.min_free_gb:
            sys.exit(f"only {free:.1f} GB free: stopping before {day}")
        path = fetched(record, f"{day}.edf", args.raw)
        picks = {name: row[name] for name in ("frontal", "parietal", "neck")}
        result = {"day": day, "file": path.name, "bytes": path.stat().st_size, "sites": row["sites"], **measure(path, stages_of(table, day), picks)}
        if not args.keep_raw:
            path.unlink()
        target.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        epochs = result["measured"]["epochs"]
        print(f"{day}: {sum(epochs.values())} epochs kept, {result['measured']['broken']} broken; {result['channels']}")
    if not args.keep_raw:
        table.unlink()


if __name__ == "__main__":
    main()
