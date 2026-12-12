"""Combine the measured days of laboratory rats into rats.json, the numbers kept beside this script.

Usage (from tools/validate, with the validation package's Python):
    uv run --project . python reference/rats/combine.py [--days days.tsv] [--out DIR]

Reads what fetch_and_measure.py wrote: each day's measurements, the shares of every recorded day,
and the record's licence. Every number is rounded to five significant figures. For each quantity it
keeps the value of each day, and their median, least and greatest.
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import math
from pathlib import Path
from typing import Any

import numpy as np

from remulator_validate import rat_measure

HERE = Path(__file__).resolve().parent
TARGET = HERE / "rats.json"


def rounded(x: float) -> float:
    if x == 0 or not math.isfinite(x):
        return x
    return float(f"{x:.5g}")


def spread(values: dict[str, float]) -> dict[str, Any]:
    numbers = list(values.values())
    return {
        "days": {day: rounded(v) for day, v in values.items()},
        "median": rounded(float(np.median(numbers))),
        "least": rounded(min(numbers)),
        "greatest": rounded(max(numbers)),
    }


def flatten(measured: dict[str, Any]) -> dict[str, float]:
    """Each day's measurements as one number a key: emg.<class>, alike.<class>, bands.<class>.<channel>.<band>."""
    out = {f"emg.{name}": value for name, value in measured["emg"].items()}
    out.update({f"alike.{name}": value for name, value in measured["alike"].items()})
    out.update({f"epochs.{name}": float(value) for name, value in measured["epochs"].items()})
    for name, channels in measured["bands"].items():
        for channel, bands in channels.items():
            out.update({f"bands.{name}.{channel}.{band}": value for band, value in bands.items()})
    if "emg_moving" in measured:
        out["emg.moving"] = measured["emg_moving"]
    out.update({f"heart.{key}": value for key, value in measured.get("heart", {}).items()})
    out["broken"] = float(measured["broken"])
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--days", type=Path, default=HERE / "days.tsv")
    parser.add_argument("--out", type=Path, default=HERE.parent / "out" / "rats")
    args = parser.parse_args()
    with args.days.open(newline="", encoding="utf-8") as file:
        chosen = [row["day"] for row in csv.DictReader(file, delimiter="\t") if row["use"] == "yes"]
    days = {day: json.loads((args.out / f"{day}.json").read_text(encoding="utf-8")) for day in chosen}
    dataset = json.loads((args.out / "dataset.json").read_text(encoding="utf-8"))
    survey = json.loads((args.out / "survey.json").read_text(encoding="utf-8"))

    held = {day: rat_measure.held(result["measured"]) for day, result in days.items()}
    flat = {day: flatten(result["measured"]) for day, result in days.items()}
    keys = sorted(set.intersection(*(set(values) for values in flat.values())))
    measures = {key: spread({day: values[key] for day, values in flat.items()}) for key in keys}

    first = next(iter(days.values()))["measured"]
    spectra: dict[str, Any] = {"frequencies": [rounded(f) for f in first["frequencies"]]}
    for name in first["spectra"]:
        for channel in ("frontal", "parietal"):
            rows = np.array([result["measured"]["spectra"][name][channel] for result in days.values()])
            spectra[f"{name}.{channel}"] = {
                "days": {day: [rounded(v) for v in row] for day, row in zip(days, rows, strict=True)},
                "median": [rounded(v) for v in np.median(rows, axis=0)],
            }

    shares = {key: spread({day: values[key] for day, values in survey.items()}) for key in next(iter(survey.values()))}
    for entry in shares.values():
        entry.pop("days")
        entry["count"] = len(survey)

    out = {
        "schema": "rat-reference-1",
        "title": "Reference measurements of recorded days of laboratory rats",
        "created": dt.date.today().isoformat(),
        "dataset": {
            "name": dataset["title"],
            "authors": "Ellen JG, Dash MB",
            "doi": dataset["doi"],
            "url": f"https://doi.org/{dataset['doi']}",
            "licence": dataset["licence"],
            "licence_read": dataset["read"],
            "paper": "Ellen JG, Dash MB. 2021. An artificial neural network for automated behavioral state classification in rats. PeerJ 9:e12127",
        },
        "measured_with": "remulator_validate.rat_measure",
        "days": {
            day: {"file": result["file"], "bytes": result["bytes"], "start": result["start"], "rate": result["rate"], "channels": result["channels"]}
            for day, result in days.items()
        },
        "held": {
            key: {"what": what, "unit": unit, **spread({day: values[key] for day, values in held.items()})}
            for key, (what, unit) in rat_measure.HELD.items()
        },
        "measures": measures,
        "spectra": spectra,
        "shares": shares,
    }
    TARGET.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{TARGET.name}: {len(measures)} measures over {len(days)} days, shares of {len(survey)} days")


if __name__ == "__main__":
    main()
