"""The real epochs that Real or Remulator shows beside the engine's, cut from one night of the BOAS dataset.

Usage:
    excerpts.py [--night sub-103] [--raw raw] [--out ../../../app/public/real] [--keep-raw]

  1. Reads the dataset's description and stops unless its licence is CC0 and its DOI is that of
     version 1.1.3.
  2. Downloads the night's laboratory recording and its scoring, unless they are in the raw folder
     already.
  3. Picks four epochs of 30 seconds of each stage, as the dataset's scorers scored them, at random
     with a fixed seed, among those in which none of the six channels is flat or at the limits of
     its range (the rule of `features.channel_faults`). Never the first epoch or the last.
  4. Writes them for the site: `epochs.json`, what they are and where they come from, and
     `epochs.bin`, their samples as 16-bit integers of a tenth of a microvolt, little-endian,
     epoch by epoch, channel by channel. Each channel is taken through the filters the engine's
     copy of this laboratory gives it, worked out as the engine works them out and run from the
     start of the night: a high-pass at 0.15 Hz on the head, for the recording keeps each
     electrode's standing offset, and on the chin a high-pass at 10 Hz and a notch at the mains.
  5. Deletes what was downloaded.

Only these twenty epochs of six channels are kept: the dataset is CC0, and its credit is given
wherever they are shown.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from pathlib import Path

import numpy as np
from scipy import signal

HERE = Path(__file__).resolve().parent
# Run in isolation (`python -I`), this folder is not on the path: its neighbours are imported from it by name.
sys.path.insert(0, str(HERE))

import features as ft  # noqa: E402
from fetch_and_measure import BUCKET, DATASET, fetch, free_gb, show_disk  # noqa: E402

# Each channel as the engine's laboratory names it, and as the dataset's recording does.
CHANNELS = (
    ("F4-M1", "PSG_F4"),
    ("C4-M1", "PSG_C4"),
    ("O2-M1", "PSG_O2"),
    ("E1-M1", "PSG_EOGL"),
    ("E2-M1", "PSG_EOGR"),
    ("Chin", "PSG_EMG"),
)
STAGES = {0: "W", 1: "N1", 2: "N2", 3: "N3", 4: "R"}
PER_STAGE = 4
SEED = 103
RATE = 256
SECONDS = 30
STEP_UV = 0.1
MAINS_HZ = 50
# The corners of the high-pass of the engine's copy of this laboratory (`packages/engine/src/devices/psg-m1.json`).
HEAD_HIGH_PASS_HZ = 0.15
CHIN_HIGH_PASS_HZ = 10


def high_pass(hz: float, rate: float) -> tuple[float, float, float, float, float]:
    """The engine's high-pass as its lens chooses it, of order 1 below 1 Hz and of order 2 above, as `packages/engine/src/lens/filters.ts` works it out."""
    k = math.tan(math.pi * hz / rate)
    if hz < 1:
        norm = 1 / (1 + k)
        return (norm, -norm, 0.0, (k - 1) * norm, 0.0)
    damping = 2 * math.cos(math.pi / 4)
    norm = 1 / (1 + damping * k + k * k)
    return (norm, -2 * norm, norm, 2 * (k * k - 1) * norm, (1 - damping * k + k * k) * norm)


def notch(hz: float, rate: float, sharpness: float = 30) -> tuple[float, float, float, float, float]:
    """The engine's notch, as `packages/engine/src/lens/filters.ts` works it out."""
    turn = 2 * math.pi * hz / rate
    alpha = math.sin(turn) / (2 * sharpness)
    norm = 1 / (1 + alpha)
    middle = -2 * math.cos(turn) * norm
    return (norm, middle, norm, middle, (1 - alpha) * norm)


def shown(label: str, x_uv: np.ndarray, rate: float, mains_hz: float) -> np.ndarray:
    """A channel through the filters the engine's laboratory gives it, in turn, looking only back in time, from rest."""
    chain = (high_pass(CHIN_HIGH_PASS_HZ, rate), notch(mains_hz, rate)) if label == "Chin" else (high_pass(HEAD_HIGH_PASS_HZ, rate),)
    sections = np.array([[b0, b1, b2, 1.0, a1, a2] for b0, b1, b2, a1, a2 in chain])
    return signal.sosfilt(sections, np.asarray(x_uv, dtype=np.float64))


def pick(stages: np.ndarray, faulty: np.ndarray, per_stage: int = PER_STAGE, seed: int = SEED) -> list[tuple[str, int]]:
    """Four epochs of each stage, at random among those with no faulty channel, never the first or the last; in the night's order within a stage."""
    rng = np.random.default_rng(seed)
    chosen = []
    for code, name in STAGES.items():
        candidates = [i for i in range(1, len(stages) - 1) if stages[i] == code and not faulty[i]]
        if len(candidates) < per_stage:
            raise SystemExit(f"only {len(candidates)} usable epochs of {name}: {per_stage} are needed")
        chosen += [(name, int(i)) for i in sorted(rng.choice(candidates, size=per_stage, replace=False))]
    return chosen


def check_licence(raw: Path) -> dict:
    """The dataset's own description: CC0, and the version whose DOI is recorded, or nothing is cut."""
    target = raw / "dataset_description.json"
    fetch(f"{BUCKET}/dataset_description.json", target)
    described = json.loads(target.read_text(encoding="utf-8"))
    target.unlink()
    if described.get("License") != "CC0":
        raise SystemExit(f"licence is {described.get('License')!r}, expected 'CC0': stopping")
    if not str(described.get("DatasetDOI", "")).endswith(DATASET["doi"]):
        raise SystemExit(f"dataset DOI is {described.get('DatasetDOI')!r}, expected {DATASET['doi']}: stopping")
    print(f"[licence] CC0 (DOI {described.get('DatasetDOI')})", flush=True)
    return described


def read_stages(path: Path, epochs: int) -> np.ndarray:
    """The stage the dataset's scorers gave each epoch, by its place in the night; -1 where none is given."""
    stages = np.full(epochs, -1, dtype=int)
    with open(path, encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            onset = float(row["onset"])
            index = int(round(onset / SECONDS))
            if abs(index * SECONDS - onset) > 1e-6 or float(row["duration"]) != SECONDS:
                raise SystemExit(f"an epoch that is not on the grid of 30 seconds: {row}")
            if 0 <= index < epochs:
                stages[index] = int(float(row["stage_hum"]))
    return stages


def who(night: str) -> dict:
    with open(HERE / "nights.tsv", encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            if row["night"] == night:
                return {"age": int(row["age"]), "sex": {"F": "female", "M": "male"}[row["sex"]]}
    raise SystemExit(f"{night} is not in nights.tsv")


def forget(raw: Path, filenames) -> None:
    """Deletes the night's own files, and the folder if nothing else is in it: anything else there is left."""
    for filename in filenames:
        (raw / filename).unlink(missing_ok=True)
    try:
        raw.rmdir()
    except OSError:
        pass


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Cut the real epochs that Real or Remulator shows.")
    parser.add_argument("--night", default="sub-103")
    parser.add_argument("--raw", type=Path, default=HERE / "raw")
    parser.add_argument("--out", type=Path, default=HERE.parents[2] / "app" / "public" / "real")
    parser.add_argument("--min-free-gb", type=float, default=6.0)
    parser.add_argument("--keep-raw", action="store_true", help="leave the downloaded files in place")
    args = parser.parse_args(argv)

    import mne

    args.raw.mkdir(parents=True, exist_ok=True)
    show_disk()
    if free_gb(args.raw) < args.min_free_gb:
        print(f"stopping: only {free_gb(args.raw):.1f} GB free, the limit is {args.min_free_gb:g} GB", flush=True)
        return 2
    check_licence(args.raw)
    stem = f"{args.night}_task-Sleep_acq-psg_"
    files = {"recording": f"{stem}eeg.edf", "scoring": f"{stem}events.tsv"}
    for filename in files.values():
        if not (args.raw / filename).exists():
            fetch(f"{BUCKET}/{args.night}/eeg/{filename}", args.raw / filename)

    raw = mne.io.read_raw_edf(args.raw / files["recording"], include=[name for _, name in CHANNELS], preload=True, verbose="error")
    if raw.info["sfreq"] != RATE:
        raise SystemExit(f"the recording is sampled at {raw.info['sfreq']} Hz, not {RATE}")
    per_epoch = RATE * SECONDS
    epochs = raw.n_times // per_epoch
    data = {label: raw.get_data(picks=[name])[0] * 1e6 for label, name in CHANNELS}
    stages = read_stages(args.raw / files["scoring"], epochs)
    faulty = np.zeros(epochs, dtype=bool)
    for label, x in data.items():
        faulty |= ft.channel_faults(x, RATE, epochs)[2]
    chosen = pick(stages, faulty)
    data = {label: shown(label, x, RATE, MAINS_HZ) for label, x in data.items()}

    samples = np.zeros((len(chosen), len(CHANNELS), per_epoch), dtype="<i2")
    clipped = 0
    for row, (_, epoch) in enumerate(chosen):
        for column, (label, _) in enumerate(CHANNELS):
            steps = np.round(data[label][epoch * per_epoch : (epoch + 1) * per_epoch] / STEP_UV)
            clipped += int(np.count_nonzero(np.abs(steps) > 32767))
            samples[row, column] = np.clip(steps, -32767, 32767)
    if clipped:
        raise SystemExit(f"{clipped} samples lie beyond what 16 bits of a tenth of a microvolt hold")

    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "epochs.bin").write_bytes(samples.tobytes())
    described = {
        "about": "Epochs of 30 seconds of one night of sleep recorded in a sleep laboratory, shown by Real or Remulator beside the engine's.",
        "source": {key: DATASET[key] for key in ("name", "accession", "version", "doi", "url")} | {"licence": "CC0"},
        "night": {"id": args.night, **who(args.night)},
        "rate": RATE,
        "seconds": SECONDS,
        "microvoltsPerStep": STEP_UV,
        "channels": [label for label, _ in CHANNELS],
        "filters": (
            f"Each channel through the filters of the engine's copy of this laboratory, run from the start of the night: a high-pass at "
            f"{HEAD_HIGH_PASS_HZ} Hz on the head; on the chin a high-pass at {CHIN_HIGH_PASS_HZ} Hz and a notch at {MAINS_HZ} Hz."
        ),
        "file": "epochs.bin",
        "epochs": [{"stage": stage, "epoch": epoch} for stage, epoch in chosen],
    }
    (args.out / "epochs.json").write_text(json.dumps(described, indent=2) + "\n", encoding="utf-8")

    print(f"{'stage':<6}{'epoch':>6}" + "".join(f"{label:>16}" for label, _ in CHANNELS), flush=True)
    for row, (stage, epoch) in enumerate(chosen):
        cells = []
        for column in range(len(CHANNELS)):
            x = samples[row, column] * STEP_UV
            cells.append(f"{x.mean():>7.1f} {np.ptp(x):>7.1f}")
        print(f"{stage:<6}{epoch:>6}" + "".join(f"{cell:>16}" for cell in cells), flush=True)
    print(f"[out] {(args.out / 'epochs.bin').stat().st_size} bytes of samples; the mean and the swing of each channel, in microvolts", flush=True)

    if not args.keep_raw:
        forget(args.raw, files.values())
        print(f"[raw] the recording and its scoring deleted from {args.raw.name}/", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
