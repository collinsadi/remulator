"""The compass: what gives a simulated night away?

A stager that agrees with the truth says a simulated night reads as sleep. It
does not say the night could pass for a real one: a stager forgives a great deal.
The compass asks the harder question. It measures real nights and simulated
nights the same way, epoch by epoch, on a few hundred features, and trains a
classifier to tell them apart within each stage. How well it does is a number
(0.5 is no better than chance, 1 is never wrong); which features it leans on is
the useful part, because each is something to fix.

    uv run --project tools/validate python -m remulator_validate.compass [--quick] [--report-dir DIR]

The real nights' features are in tools/validate/reference/epochs/, made by the
scripts beside them. The simulated nights are matched to them by age and sex and
recorded with the same channels against the same mastoid.
"""

import argparse
import importlib.util
import sys
import warnings
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from . import engine

REFERENCE = Path(__file__).resolve().parents[2] / "reference"
EPOCHS = REFERENCE / "epochs"
STAGES = ("W", "N1", "N2", "N3", "R")

# The device that records as the real nights were recorded: every channel against the left mastoid.
DEVICE = "psg-m1"
# The device's channels, and the name each has in the features.
CHANNELS = {
    "F3-M1": "F3",
    "F4-M1": "F4",
    "C3-M1": "C3",
    "C4-M1": "C4",
    "O1-M1": "O1",
    "O2-M1": "O2",
    "E1-M1": "EOG_L",
    "E2-M1": "EOG_R",
    "Chin": "EMG",
}
# Columns that say what an epoch is, not how it looks.
NOT_FEATURES = {"epoch", "onset_s", "stage", "stage_label", "flag_unscored", "flag_amplitude", "flag_flat", "artifact", "stage_auto", "night", "real"}


def _features_module() -> Any:
    """The module that measures a night, shared with the reference scripts."""
    spec = importlib.util.spec_from_file_location("reference_features", REFERENCE / "features.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules["reference_features"] = module
    spec.loader.exec_module(module)
    return module


def real_nights() -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    """Every clean epoch of the real nights, and who each night belongs to."""
    from . import reference

    people = [night for night in reference.load()["nights"] if (EPOCHS / f"{night['night']}.csv.gz").exists()]
    tables = []
    for person in people:
        table = pd.read_csv(EPOCHS / f"{person['night']}.csv.gz")
        tables.append(table.assign(night=person["night"]))
    if not tables:
        raise FileNotFoundError(f"no per-epoch features of real nights in {EPOCHS}")
    return pd.concat(tables, ignore_index=True), people


def simulated_night(seed: int, age: int, sex: str) -> pd.DataFrame:
    """One simulated night, measured as the real ones were."""
    import mne

    features = _features_module()
    with engine.recorded_night(seed, age, sex, tuple(CHANNELS), device=DEVICE) as (path, truth), warnings.catch_warnings():
        warnings.simplefilter("ignore")
        raw = mne.io.read_raw_edf(path, preload=True, verbose="error")
        data = {}
        for name in raw.ch_names:
            for label, generic in CHANNELS.items():
                if name.endswith(label) or (label == "Chin" and "chin" in name.lower()):
                    data[generic] = raw.get_data(picks=[name])[0] * 1e6
        hypnogram = np.array([STAGES.index(stage) for stage in truth["stages"]])
        table = features.epoch_features(data, float(raw.info["sfreq"]), hypnogram)
    return table.assign(night=f"sim-{seed}")


def gather(quick: bool) -> pd.DataFrame:
    """Real and simulated epochs in one table, with `real` 1 or 0."""
    real, people = real_nights()
    real = real.assign(real=1)
    chosen = people[:3] if quick else people
    simulated = []
    for k, person in enumerate(chosen):
        sex = "female" if person["sex"] == "F" else "male"
        simulated.append(simulated_night(2000 + k, int(round(person["age"])), sex))
    fake = pd.concat(simulated, ignore_index=True).assign(real=0)
    both = pd.concat([real[real["night"].isin([person["night"] for person in chosen])], fake], ignore_index=True)
    return both[~both["artifact"].astype(bool)]


def judge(table: pd.DataFrame, stage: str) -> dict[str, Any] | None:
    """Train a classifier to tell real from simulated epochs of one stage.

    Whole nights are held out in turn, so the classifier is never tested on a night it has seen.
    """
    import lightgbm
    from sklearn.metrics import roc_auc_score
    from sklearn.model_selection import GroupKFold

    rows = table[table["stage_label"] == stage]
    columns = [name for name in rows.columns if name not in NOT_FEATURES and rows[name].dtype != object]
    # A feature that one side does not have at all would decide everything and teach nothing.
    columns = [name for name in columns if rows.loc[rows["real"] == 1, name].notna().mean() > 0.9 and rows.loc[rows["real"] == 0, name].notna().mean() > 0.9]
    nights = rows["night"].to_numpy()
    y = rows["real"].to_numpy()
    if len(set(nights[y == 1])) < 2 or len(set(nights[y == 0])) < 2 or min((y == 1).sum(), (y == 0).sum()) < 30:
        return None
    x = rows[columns].replace([np.inf, -np.inf], np.nan)
    folds = min(4, len(set(nights[y == 1])), len(set(nights[y == 0])))
    scores = np.full(len(y), np.nan)
    gains = np.zeros(len(columns))
    for train, test in GroupKFold(n_splits=folds).split(x, y, nights):
        if len(set(y[train])) < 2:
            continue
        model = lightgbm.LGBMClassifier(n_estimators=150, max_depth=3, learning_rate=0.08, subsample=0.8, colsample_bytree=0.5, verbose=-1, random_state=0)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            model.fit(x.iloc[train], y[train])
            scores[test] = model.predict_proba(x.iloc[test])[:, 1]
        gains += model.booster_.feature_importance(importance_type="gain")
    seen = ~np.isnan(scores)
    if len(set(y[seen])) < 2:
        return None
    order = np.argsort(gains)[::-1][:12]
    leading = []
    for index in order:
        name = columns[index]
        real = rows.loc[rows["real"] == 1, name]
        fake = rows.loc[rows["real"] == 0, name]
        spread = real.quantile(0.75) - real.quantile(0.25)
        leading.append(
            {
                "feature": name,
                "share": float(gains[index] / gains.sum()) if gains.sum() else 0.0,
                "real": float(real.median()),
                "simulated": float(fake.median()),
                # How far the simulated median lies from the real one, in spreads of the real nights.
                "apart": float((fake.median() - real.median()) / spread) if spread else float("nan"),
            }
        )
    return {
        "stage": stage,
        "auc": float(roc_auc_score(y[seen], scores[seen])),
        "real_epochs": int((y == 1).sum()),
        "simulated_epochs": int((y == 0).sum()),
        "features": len(columns),
        "leading": leading,
    }


def report(results: list[dict[str, Any]], quick: bool) -> str:
    """The findings as a page."""
    lines = [
        "# The compass: what gives a simulated night away",
        "",
        "Real nights and simulated nights are measured the same way, epoch by epoch, and a classifier is trained to tell them apart",
        "within each stage. Whole nights are held out in turn. A score of 0.5 means it can do no better than chance; 1 means it is",
        "never wrong. The features it leans on most are listed with their medians in real and simulated epochs: each is something",
        "the simulation does differently from a real night, and the first place to look.",
        "",
        "The real nights are those of `tools/validate/reference/`. The simulated nights match them in age and sex and are recorded",
        "with the same channels against the same mastoid, with the recorder's own filters.",
        "",
        "Run: `uv run --project tools/validate python -m remulator_validate.compass --report-dir docs/validation/compass`"
        + (" (this page is from a quick run on three nights of each kind)." if quick else "."),
        "",
        "| Stage | Score (area under the curve) | Real epochs | Simulated epochs | Features |",
        "| --- | --- | --- | --- | --- |",
    ]
    for result in results:
        lines.append(f"| {result['stage']} | {result['auc']:.3f} | {result['real_epochs']} | {result['simulated_epochs']} | {result['features']} |")
    for result in results:
        lines += ["", f"## {result['stage']}: what the classifier leans on", "", "| Feature | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |", "| --- | --- | --- | --- | --- |"]
        for row in result["leading"]:
            lines.append(f"| `{row['feature']}` | {row['share']:.0%} | {row['real']:.4g} | {row['simulated']:.4g} | {row['apart']:+.1f} |")
    lines.append("")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--quick", action="store_true", help="three nights of each kind")
    parser.add_argument("--report-dir", type=Path, help="where to write the page")
    arguments = parser.parse_args(argv)
    table = gather(arguments.quick)
    results = [result for result in (judge(table, stage) for stage in STAGES) if result is not None]
    page = report(results, arguments.quick)
    print(page)
    if arguments.report_dir is not None:
        arguments.report_dir.mkdir(parents=True, exist_ok=True)
        (arguments.report_dir / "report.md").write_text(page, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
