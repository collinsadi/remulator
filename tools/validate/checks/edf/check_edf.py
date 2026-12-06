"""Read an EDF+ or BDF+ file with MNE and with edfio, and compare it with what was written.

    uv run --project tools/validate python tools/validate/checks/edf/check_edf.py <file.edf|file.bdf> [<expected.json>]

The expected content is the JSON that the sample writer leaves beside the file. Without a second
argument it is read from <file>.expected.json. Both readers forgive a good deal, so a third pass
looks at the layout of the bytes themselves. One row is printed for each check, and the exit code
is 1 when any row is FAIL.
"""

import datetime
import json
import re
import sys
import warnings
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np

HEADERS = ("Reader", "Check", "Result", "Detail")
GAP = "  "
TIME_TOLERANCE = 1e-6  # seconds: times are written to the millisecond
HALF_STEP = 0.5 * (1 + 1e-6)  # of a quantization step, with a margin for float arithmetic
# MNE turns these units into volts and leaves the values of every other unit as they are.
MNE_SCALE = {"uV": 1e-6, "mV": 1e-3}
# MNE spells microvolts with a micro sign, and reports a unit it has no name for as "n/a".
MNE_UNIT_NAME = {"uV": "\N{MICRO SIGN}V"}
MNE_NO_NAME = "n/a"
UNKNOWN = "X"  # how the format writes a part of the patient or recording field that is not known

# The widths of the fields of a signal's header, in the order they are stored.
SIGNAL_FIELDS = (16, 80, 8, 8, 8, 8, 8, 80, 8, 32)
# How the format writes numbers in the header: digits, with a dot only when decimals follow.
PLAIN_NUMBER = re.compile(rb"-?\d+(\.\d+)? *")
WHOLE_NUMBER = re.compile(rb"-?\d+ *")
# One entry of an annotation block: a signed onset, a duration after byte 21 if there is one,
# byte 20, the text, byte 20 and byte 0. The format allows a tab or a line break in a text, but
# the writer under test puts no control character there, so none is accepted here.
ENTRY = re.compile(rb"([+-]\d+(?:\.\d+)?)(?:\x15(\d+(?:\.\d+)?))?\x14([^\x00-\x1f]*)\x14\x00")

Annotation = tuple[float, float | None, str]
Outcome = tuple[str, bool, str]  # the name of a check, whether it passed, and what was found


class CannotRead(Exception):
    """The reader has no way to open this kind of file."""


@dataclass(frozen=True)
class Row:
    """The outcome of one check with one reader."""

    reader: str
    check: str
    passed: bool
    detail: str


def wave_values(wave: dict, count: int) -> np.ndarray:
    """Work out the first `count` samples of a wave from its description."""
    n = np.arange(count)
    kind = wave["kind"]
    if kind == "saw":
        return wave["low"] + (wave["high"] - wave["low"]) * (n % wave["period"]) / wave["period"]
    if kind == "square":
        high = n % wave["period"] < wave["period"] / 2
        return np.where(high, wave["high"], wave["low"]).astype(float)
    if kind == "triangle":
        place = n % wave["period"]
        half = wave["period"] / 2
        climb = np.where(place < half, place, wave["period"] - place)
        return wave["low"] + (wave["high"] - wave["low"]) * climb / half
    if kind == "steps":
        return wave["first"] + wave["step"] * (n % wave["count"])
    raise ValueError(f"unknown kind of wave: {kind}")


def step_of(signal: dict) -> float:
    """The physical size of one digital step."""
    digital = signal["digitalMax"] - signal["digitalMin"]
    return abs(signal["physicalMax"] - signal["physicalMin"]) / digital


def first_samples(expected: dict, data: Sequence[np.ndarray]) -> tuple[bool, str]:
    """Compare the first samples of each signal with the values that were stored."""
    worst = 0.0
    for signal, values in zip(expected["signals"], data, strict=True):
        want = np.asarray(signal["first"], dtype=float)
        if len(values) < len(want):
            return False, f"{signal['label']} has {len(values)} samples"
        error = np.max(np.abs(values[: len(want)] - want))
        worst = max(worst, float(error) / step_of(signal))
    count = len(expected["signals"][0]["first"])
    return worst <= HALF_STEP, f"first {count} of each signal, worst error {worst:.3g} of a step"


def every_sample(expected: dict, data: Sequence[np.ndarray]) -> tuple[bool, str]:
    """Compare every sample of each signal with its wave, cut off at the physical range."""
    worst = 0.0
    total = 0
    for signal, values in zip(expected["signals"], data, strict=True):
        count = signal["rate"] * expected["records"]
        if len(values) != count:
            return False, f"{signal['label']} has {len(values)} samples, not {count}"
        low, high = sorted((signal["physicalMin"], signal["physicalMax"]))
        want = np.clip(wave_values(signal["wave"], count), low, high)
        worst = max(worst, float(np.max(np.abs(values - want))) / step_of(signal))
        total += count
    return worst <= HALF_STEP, f"{total} samples, worst error {worst:.3g} of a step"


def same_annotations(
    expected: dict, found: Sequence[Annotation], *, keeps_none: bool
) -> tuple[bool, str]:
    """Compare onset, duration and text of every annotation.

    A reader that cannot say "no duration" gives 0 instead: `keeps_none` is False for it.
    """

    def in_order(item: Annotation) -> tuple[float, float, str]:
        return (round(item[0], 6), -1.0 if item[1] is None else item[1], item[2])

    def written(item: dict) -> Annotation:
        duration = item["duration"]
        if duration is None and not keeps_none:
            duration = 0.0
        return (item["onset"], duration, item["text"])

    want = sorted((written(item) for item in expected["annotations"]), key=in_order)
    if len(found) != len(want):
        return False, f"{len(found)} found, {len(want)} written"
    for got, wanted in zip(sorted(found, key=in_order), want, strict=True):
        same = abs(got[0] - wanted[0]) <= TIME_TOLERANCE and got[2] == wanted[2]
        if got[1] is None or wanted[1] is None:
            same = same and got[1] is None and wanted[1] is None
        else:
            same = same and abs(got[1] - wanted[1]) <= TIME_TOLERANCE
        if not same:
            return False, f"found {got!r}, written {wanted!r}"
    return True, f"{len(want)} of {len(want)}: onset, duration and text"


def listed(values: Sequence[object]) -> str:
    return ", ".join(str(value) for value in values)


def wanted_of(expected: dict, part: str, keys: Sequence[str]) -> list:
    return [expected[part][key] for key in keys]


def mne_names(unit: str) -> tuple[str, ...]:
    """What MNE may call a unit."""
    if unit in MNE_SCALE:
        return (MNE_UNIT_NAME.get(unit, unit),)
    return (unit, MNE_NO_NAME)


def check_mne(path: Path, expected: dict) -> list[Outcome]:
    """Read the file with MNE: once whole, and once for each signal alone."""
    import mne

    read = mne.io.read_raw_bdf if expected["format"] == "bdf" else mne.io.read_raw_edf
    signals = expected["signals"]
    labels = [signal["label"] for signal in signals]
    rates = [signal["rate"] for signal in signals]
    raw = read(path, preload=True, verbose="error")
    # With every signal loaded, MNE brings the slower ones up to the highest rate. Read alone,
    # a signal keeps its own rate and its own samples.
    alone = [read(path, include=[label], preload=True, verbose="error") for label in labels]
    data = [
        one.get_data()[0] / MNE_SCALE.get(signal["unit"], 1.0)
        for one, signal in zip(alone, signals, strict=True)
    ]

    outcomes: list[Outcome] = [("labels", raw.ch_names == labels, listed(raw.ch_names))]

    found_rates = [one.info["sfreq"] for one in alone]
    together = expected["records"] * max(rates)
    rates_ok = found_rates == rates and raw.info["sfreq"] == max(rates) and raw.n_times == together
    hertz = listed([f"{rate:g}" for rate in found_rates])
    outcomes.append(("rates", rates_ok, f"{hertz} Hz; {raw.n_times} samples when read together"))

    names = getattr(raw, "_orig_units", {})
    units = [names.get(label, "?") for label in labels]
    units_ok = all(
        unit in mne_names(signal["unit"]) for unit, signal in zip(units, signals, strict=True)
    )
    outcomes.append(("units", units_ok, listed(units)))

    outcomes.append(("samples", *first_samples(expected, data)))
    outcomes.append(("every sample", *every_sample(expected, data)))

    found = raw.annotations
    annotations = [
        (float(onset), float(duration), str(text))
        for onset, duration, text in zip(
            found.onset, found.duration, found.description, strict=True
        )
    ]
    outcomes.append(("annotations", *same_annotations(expected, annotations, keeps_none=False)))

    start = raw.info["meas_date"].replace(tzinfo=None)
    start_ok = start == datetime.datetime.fromisoformat(expected["start"])
    outcomes.append(("start", start_ok, start.isoformat()))

    # MNE splits the name at its underscores and leaves out a birthdate that is not known.
    subject = raw.info["subject_info"]
    names_kept = [
        subject[key] for key in ("first_name", "middle_name", "last_name") if key in subject
    ]
    sex = {1: "M", 2: "F"}.get(subject.get("sex"), UNKNOWN)
    birthday = str(subject.get("birthday", UNKNOWN))
    patient = [subject.get("his_id"), sex, birthday, "_".join(names_kept)]
    patient_ok = patient == wanted_of(expected, "patient", ("code", "sex", "birthdate", "name"))
    outcomes.append(("patient", patient_ok, listed(patient)))
    return outcomes


def check_edfio(path: Path, expected: dict) -> list[Outcome]:
    """Read the file with edfio, which keeps every signal at its own rate."""
    import edfio

    if expected["format"] == "bdf":
        if not hasattr(edfio, "read_bdf"):
            raise CannotRead(f"edfio {edfio.__version__} reads EDF only")
        edf = edfio.read_bdf(path)
    else:
        edf = edfio.read_edf(path)
    signals = expected["signals"]
    found = edf.signals
    data = [signal.data for signal in found]

    labels = [signal.label for signal in found]
    labels_ok = labels == [signal["label"] for signal in signals]
    outcomes: list[Outcome] = [("labels", labels_ok, listed(labels))]

    rates = [signal.sampling_frequency for signal in found]
    hertz = listed([f"{rate:g}" for rate in rates])
    outcomes.append(("rates", rates == [signal["rate"] for signal in signals], f"{hertz} Hz"))

    units = [signal.physical_dimension for signal in found]
    outcomes.append(("units", units == [signal["unit"] for signal in signals], listed(units)))

    keys = ("physicalMin", "physicalMax", "digitalMin", "digitalMax")
    ranges = [(*signal.physical_range, *signal.digital_range) for signal in found]
    ranges_ok = ranges == [tuple(signal[key] for key in keys) for signal in signals]
    physical = listed([f"{low:g} to {high:g}" for low, high, _, _ in ranges])
    digital = f"{ranges[0][2]} to {ranges[0][3]}"
    outcomes.append(("ranges", ranges_ok, f"physical {physical}; digital {digital}"))

    outcomes.append(("samples", *first_samples(expected, data)))
    outcomes.append(("every sample", *every_sample(expected, data)))

    annotations = [(a.onset, a.duration, a.text) for a in edf.annotations]
    outcomes.append(("annotations", *same_annotations(expected, annotations, keeps_none=True)))

    start = datetime.datetime.combine(edf.startdate, edf.starttime)
    start_ok = (
        start == datetime.datetime.fromisoformat(expected["start"])
        and edf.recording.startdate == start.date()
    )
    outcomes.append(("start", start_ok, start.isoformat()))

    try:
        birthdate = str(edf.patient.birthdate)
    except edfio.AnonymizedDateError:
        birthdate = UNKNOWN
    patient = [edf.patient.code, edf.patient.sex, birthdate, edf.patient.name]
    patient_ok = patient == wanted_of(expected, "patient", ("code", "sex", "birthdate", "name"))
    outcomes.append(("patient", patient_ok, listed(patient)))

    recording = [
        edf.recording.hospital_administration_code,
        edf.recording.investigator_technician_code,
        edf.recording.equipment_code,
    ]
    wanted = wanted_of(expected, "recording", ("admin", "technician", "equipment"))
    outcomes.append(("recording", recording == wanted, listed(recording)))

    records_ok = (
        edf.reserved == f"{expected['format'].upper()}+C"
        and edf.is_continuous
        and edf.num_data_records == expected["records"]
        and edf.data_record_duration == 1
    )
    gaps = "continuous" if edf.is_continuous else "with gaps"
    length = f"{edf.num_data_records} records of {edf.data_record_duration:g} s"
    outcomes.append(("records", records_ok, f"{edf.reserved}, {length}, {gaps}"))
    return outcomes


def block_entries(block: bytes) -> list[tuple[bytes, bytes | None, str]]:
    """Split one annotation block into its entries: onset, duration if any, and text.

    Raises ValueError when the block is not a run of whole entries followed by zeros only.
    """
    entries = []
    at = 0
    while at < len(block) and block[at] != 0:
        entry = ENTRY.match(block, at)
        if entry is None:
            raise ValueError(f"no entry at byte {at}")
        entries.append((entry[1], entry[2], entry[3].decode("utf-8")))
        at = entry.end()
    if any(block[at:]):
        raise ValueError("bytes other than zero after the last entry")
    return entries


def check_bytes(path: Path, expected: dict) -> list[Outcome]:
    """Look at the bytes themselves, for what the two readers let through."""
    raw = path.read_bytes()
    wide = expected["format"] == "bdf"
    name = b"BDF" if wide else b"EDF"
    sample = 3 if wide else 2
    length = int(raw[184:192])
    records = int(raw[236:244])
    signals = int(raw[252:256])
    columns = []
    at = 256
    for width in SIGNAL_FIELDS:
        columns.append([raw[at + width * i : at + width * (i + 1)] for i in range(signals)])
        at += width * signals
    labels, _, _, low, high, digital_low, digital_high, _, counts, _ = columns
    record = sum(int(count) for count in counts) * sample

    whole = (*digital_low, *digital_high, *counts)
    checks = {
        "version": raw[:8] == (b"\xffBIOSEMI" if wide else b"0".ljust(8)),
        "printable ASCII": all(32 <= byte <= 126 for byte in raw[1 if wide else 0 : length]),
        "physical ranges": all(PLAIN_NUMBER.fullmatch(field) for field in (*low, *high)),
        "whole numbers": all(WHOLE_NUMBER.fullmatch(field) for field in whole),
        "length of the header": length == at == 256 * (signals + 1),
        "mark of a continuous file": raw[192:236] == (name + b"+C").ljust(44),
        "records of one second": raw[244:252] == b"1".ljust(8),
        "annotation signal": labels[-1] == (name + b" Annotations").ljust(16),
        "number of records": records == expected["records"],
        "length of the file": len(raw) == length + records * record,
    }
    wrong = [what for what, right in checks.items() if not right]
    sizes = f"{length} bytes, then {records} records of {record}; ASCII and plain numbers"
    outcomes: list[Outcome] = [("header", not wrong, f"wrong: {listed(wrong)}" if wrong else sizes)]

    room = int(counts[-1]) * sample
    found = 0
    problem = None
    for index in range(records):
        end = length + (index + 1) * record
        try:
            entries = block_entries(raw[end - room : end])
        except ValueError as error:
            problem = f"record {index}: {error}"
            break
        if not entries or entries[0] != (b"+%d" % index, None, ""):
            problem = f"record {index} does not open with its own start time"
            break
        found += len(entries) - 1
    if problem is None and found != len(expected["annotations"]):
        problem = f"{found} annotations, not {len(expected['annotations'])}"
    opened = f"every record opens with its start time; {found} annotations; zeros after the last"
    outcomes.append(("annotations", problem is None, problem or opened))
    return outcomes


def run(
    reader: str, check: Callable[[Path, dict], list[Outcome]], path: Path, expected: dict
) -> tuple[list[Row], list[str]]:
    """Run the checks of one reader, and keep what the reader warned about.

    A reader that fails on the file gives one failed row instead of stopping the run.
    """
    notes = []
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        try:
            outcomes = check(path, expected)
        except CannotRead as reason:
            outcomes = []
            notes.append(f"{reader} was left out: {reason}")
        except Exception as error:
            outcomes = [("reads the file", False, f"{type(error).__name__}: {error}")]
    rows = [Row(reader, name, bool(passed), detail) for name, passed, detail in outcomes]
    return rows, notes + [f"{reader} warned: {warning.message}" for warning in caught]


def render(rows: Sequence[Row]) -> str:
    """Lay the rows out as a plain-text table."""
    cells = [
        (row.reader, row.check, "PASS" if row.passed else "FAIL", " ".join(row.detail.split()))
        for row in rows
    ]
    lines = [HEADERS, *cells]
    widths = [max(len(line[column]) for line in lines) for column in range(len(HEADERS))]
    lines.insert(1, tuple("-" * width for width in widths))
    return "\n".join(
        GAP.join(cell.ljust(width) for cell, width in zip(line, widths, strict=True)).rstrip()
        for line in lines
    )


def main(arguments: Sequence[str]) -> int:
    if not 1 <= len(arguments) <= 2:
        print(__doc__)
        return 2
    path = Path(arguments[0])
    beside = path.with_name(path.name + ".expected.json")
    expected_path = Path(arguments[1]) if len(arguments) == 2 else beside
    expected = json.loads(expected_path.read_text(encoding="utf-8"))

    rows: list[Row] = []
    notes: list[str] = []
    for reader, check in (("mne", check_mne), ("edfio", check_edfio), ("bytes", check_bytes)):
        found, noted = run(reader, check, path, expected)
        rows.extend(found)
        notes.extend(noted)

    failed = sum(not row.passed for row in rows)
    print(f"{path.name} ({expected['format'].upper()}+)")
    print(render(rows))
    print(f"{len(rows) - failed} passed, {failed} failed")
    for note in notes:
        print(f"Note: {note}")
    return 1 if failed or not rows else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
