"""Load the targets file and check it against its schema.

A target says what a measured value is judged against and where that number
comes from. An entry without a source is rejected.
"""

import datetime as dt
import json
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError

# The tool's own folder: this file sits in <folder>/src/remulator_validate/.
TOOL_DIR = Path(__file__).resolve().parents[2]
DEFAULT_TARGETS_PATH = TOOL_DIR / "targets.json"
SCHEMA_PATH = TOOL_DIR / "targets.schema.json"


class TargetsError(ValueError):
    """The targets file is missing, unreadable or invalid."""


@dataclass(frozen=True)
class Source:
    """Where a target's number comes from."""

    citation: str
    where: str  # table, figure or page
    url: str
    read: bool  # whether the source itself was read
    date: dt.date


@dataclass(frozen=True)
class Target:
    """What a measured value is judged against."""

    id: str
    suite: str
    metric: str
    unit: str
    comparison: str
    value: float | None  # set for >=, <= and ==
    range: tuple[float, float] | None  # set for between: (low, high)
    population: Mapping[str, Any]
    source: Source
    status: str
    note: str | None = None


def compare(target: Target, value: float) -> bool:
    """Return True when the measured value meets the target.

    Both ends of a range count as inside it. A NaN never meets a target.
    """
    if target.comparison == "between":
        low, high = target.range
        return bool(low <= value <= high)
    if target.comparison == ">=":
        return bool(value >= target.value)
    if target.comparison == "<=":
        return bool(value <= target.value)
    if target.comparison == "==":
        return bool(value == target.value)
    raise ValueError(f"unknown comparison '{target.comparison}'")


def load_targets(path: Path | None = None) -> dict[str, Target]:
    """Read a targets file and return its targets by id, in file order.

    Without a path, the targets.json of this tool is read. Raises TargetsError,
    naming every offending entry, when the file does not match the schema, an
    id is used twice, a range is the wrong way round or a date does not exist.
    """
    path = DEFAULT_TARGETS_PATH if path is None else Path(path)
    document = _read_json(path, "targets file")
    schema = _read_json(SCHEMA_PATH, "targets schema")

    problems = [
        problem
        for error in Draft202012Validator(schema).iter_errors(document)
        for problem in _describe(error, document)
    ]
    if not problems:
        problems = _check_entries(document["targets"])
    if problems:
        # One schema rule can report the same thing more than once.
        unique = dict.fromkeys(problems)
        lines = [f"{path} is not a valid targets file:", *(f"  - {problem}" for problem in unique)]
        raise TargetsError("\n".join(lines))
    return {entry["id"]: _to_target(entry) for entry in document["targets"]}


def _read_json(path: Path, what: str) -> Any:
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as error:
        raise TargetsError(f"cannot read {what} {path}: {error.strerror or error}") from error
    try:
        return json.loads(text, parse_constant=_reject_constant)
    except ValueError as error:
        raise TargetsError(f"{what} {path} is not valid JSON: {error}") from error


def _reject_constant(name: str) -> None:
    """Refuse NaN and Infinity, which Python reads but JSON does not define."""
    raise ValueError(f"{name} is not a JSON number")


def _entry_label(entry: Any, index: int) -> str:
    """Name an entry by its id and its position in the file."""
    ident = entry.get("id") if isinstance(entry, dict) else None
    if isinstance(ident, str) and ident:
        return f"target '{ident}' (targets[{index}])"
    return f"target without an id (targets[{index}])"


def _describe(error: ValidationError, document: Any) -> list[str]:
    """Turn one schema violation into sentences that name the entry."""
    path = list(error.absolute_path)
    in_entry = len(path) >= 2 and path[0] == "targets"
    entry = document["targets"][path[1]] if in_entry else None
    label = _entry_label(entry, path[1]) if in_entry else "targets file"
    fields = path[2:] if in_entry else path
    place = f"{label}, field {'.'.join(str(field) for field in fields)}" if fields else label

    if error.validator == "required":
        missing = [name for name in error.validator_value if name not in error.instance]
        return [f"{place}: {_missing(name, error.instance)}" for name in missing]
    if error.schema is False and in_entry:
        # Only the comparison rules use a false schema: they rule out "value"
        # with between, and "range" with every other comparison.
        comparison = entry.get("comparison")
        name, other = ("value", "range") if comparison == "between" else ("range", "value")
        problem = f"'{name}' does not go with comparison '{comparison}'; give '{other}' instead"
        return [f"{label}: {problem}"]
    return [f"{place}: {error.message}"]


def _missing(name: str, instance: Mapping[str, Any]) -> str:
    """Say that a required field is absent, and why it is required."""
    if name == "source":
        return "no source; every target must name where its number comes from"
    if name in ("value", "range"):
        return f"comparison '{instance.get('comparison')}' needs '{name}'"
    return f"missing '{name}'"


def _check_entries(entries: list[dict[str, Any]]) -> list[str]:
    """Check what the schema cannot express: unique ids, ordered ranges, real dates."""
    problems = []
    first_use: dict[str, int] = {}
    for index, entry in enumerate(entries):
        label = _entry_label(entry, index)
        ident = entry["id"]
        if ident in first_use:
            problems.append(f"{label}: duplicate id, already used by targets[{first_use[ident]}]")
        else:
            first_use[ident] = index
        if "range" in entry:
            low, high = entry["range"]
            if low > high:
                problems.append(f"{label}: range low {low} is above high {high}")
        date = entry["source"]["date"]
        try:
            dt.date.fromisoformat(date)
        except ValueError:
            problems.append(f"{label}, field source.date: '{date}' is not a calendar date")
    return problems


def _to_target(entry: Mapping[str, Any]) -> Target:
    source = entry["source"]
    limits = entry.get("range")
    return Target(
        id=entry["id"],
        suite=entry["suite"],
        metric=entry["metric"],
        unit=entry["unit"],
        comparison=entry["comparison"],
        value=float(entry["value"]) if "value" in entry else None,
        range=(float(limits[0]), float(limits[1])) if limits else None,
        population=entry["population"],
        source=Source(
            citation=source["citation"],
            where=source["where"],
            url=source["url"],
            read=source["read"],
            date=dt.date.fromisoformat(source["date"]),
        ),
        status=entry["status"],
        note=entry.get("note"),
    )
