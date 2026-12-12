"""Read a scoring kit back: every night with MNE, and the answers against the nights.

    npm run kit -- --out <folder>
    uv run --project tools/validate python tools/validate/checks/kit/check_kit.py <folder>

One row is printed for each check, and the exit code is 1 when any row is FAIL.
"""

import csv
import sys
import warnings
from collections import Counter
from pathlib import Path

import mne
import numpy as np

STAGES = ("W", "N1", "N2", "N3", "R")
PER_STAGE = 8
LIGHTS = {"Lights off", "Lights on"}


def rows_of(path: Path) -> list[dict[str, str]]:
    with path.open(newline="", encoding="utf-8") as file:
        return list(csv.DictReader(file))


def check(folder: Path) -> list[tuple[str, bool, str]]:
    found: list[tuple[str, bool, str]] = []

    def row(name: str, passed: bool, detail: str) -> None:
        found.append((name, passed, detail))

    nights = sorted((folder / "nights").glob("*.edf"))
    row("Three nights", [path.stem for path in nights] == ["night-1", "night-2", "night-3"], ", ".join(path.name for path in nights))
    stages_of: dict[str, list[dict[str, str]]] = {}
    for path in nights:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            raw = mne.io.read_raw_edf(path, preload=False, verbose="error")
        seconds = raw.n_times / raw.info["sfreq"]
        row(f"{path.name} reads in MNE", len(raw.ch_names) == 19, f"{len(raw.ch_names)} channels, {seconds / 3600:.2f} h")
        notes = set(raw.annotations.description)
        row(f"{path.name} holds nothing scored", notes == LIGHTS, ", ".join(sorted(notes)))
        # The first minute, loaded on its own: the laboratory's channels are sampled at more than one rate.
        minute = raw.copy().crop(tmax=60, include_tmax=False).load_data(verbose="error").get_data()
        row(f"{path.name} gives samples", bool(np.isfinite(minute).all() and np.ptp(minute, axis=1).min() >= 0), f"{minute.shape[1]} samples a channel in a minute")
        stages = rows_of(folder / "answers" / f"{path.stem}.stages.csv")
        stages_of[path.stem] = stages
        whole = round(seconds / 30)
        row(f"{path.stem}.stages.csv covers the night", abs(len(stages) - whole) <= 1 and {one["stage"] for one in stages} <= set(STAGES), f"{len(stages)} epochs; the recording holds {whole}")
        annotations = rows_of(folder / "answers" / f"{path.stem}.annotations.csv")
        staged = [one for one in annotations if one["text"].startswith("Sleep stage ")]
        row(f"{path.stem}.annotations.csv holds the stages", len(staged) == len(stages), f"{len(staged)} stages, {len(annotations)} notes in all")
        row(f"{path.stem}.truth.json is there", (folder / "answers" / f"{path.stem}.truth.json").stat().st_size > 1000, "")

    epochs = rows_of(folder / "answers" / "epochs.csv")
    counted = Counter(one["stage"] for one in epochs)
    row("Blind set: the same number of each stage", counted == Counter({stage: PER_STAGE for stage in STAGES}), ", ".join(f"{stage} {counted[stage]}" for stage in STAGES))
    agree = all(stages_of[one["file"]][int(one["epoch"]) - 1]["stage"] == one["stage"] for one in epochs if one["file"] in stages_of)
    row("Blind set: each stage is its night's", agree and all(one["file"] in stages_of for one in epochs), f"{len(epochs)} epochs")
    page = (folder / "epochs" / "epochs.html").read_text(encoding="utf-8")
    row("Blind set: a page for each epoch", page.count("<section data-epoch=") == len(epochs) and "<script" not in page.lower(), f"{page.count('<svg ')} drawings, {len(page) / 1048576:.1f} MB")
    named = rows_of(folder / "answers" / "nights.csv")
    row("Who slept, and what they had", [one["file"] for one in named] == [path.stem for path in nights], ", ".join(f"{one['sleeper']}: {one['condition']}" for one in named))
    text = (folder / "instructions.txt").read_text(encoding="utf-8")
    row("Instructions", "not a diagnostic tool" in text and all(path.name in text for path in nights), f"{len(text.splitlines())} lines")
    return found


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    found = check(Path(sys.argv[1]))
    width = max(len(name) for name, _, _ in found)
    for name, passed, detail in found:
        print(f"{name.ljust(width)}  {'PASS' if passed else 'FAIL'}  {detail}")
    return 0 if all(passed for _, passed, _ in found) else 1


if __name__ == "__main__":
    sys.exit(main())
