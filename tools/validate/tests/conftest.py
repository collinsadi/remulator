"""Builders shared by the tests."""

import json

import pytest

from remulator_validate.runner import Result, RowOutcome
from remulator_validate.targets import load_targets


@pytest.fixture
def entry():
    """Build a valid entry of a targets file. A keyword set to None removes that field."""

    def build(**changes):
        fields = {
            "id": "night.example",
            "suite": "night",
            "metric": "Example metric",
            "unit": "min",
            "comparison": ">=",
            "value": 10,
            "population": {"age": [20, 30], "sex": "any", "seeds": 5},
            "source": {
                "citation": "Example author, Example title, 2020",
                "where": "Table 1",
                "url": "https://example.org/paper",
                "read": True,
                "date": "2026-01-15",
            },
            "status": "cited",
        }
        fields.update(changes)
        return {name: value for name, value in fields.items() if value is not None}

    return build


@pytest.fixture
def targets_file(tmp_path):
    """Write entries to a targets file and return its path."""

    def write(*entries):
        path = tmp_path / "targets.json"
        document = {"version": 1, "targets": list(entries)}
        path.write_text(json.dumps(document), encoding="utf-8")
        return path

    return write


@pytest.fixture
def make_target(entry, targets_file):
    """Build a Target the way the loader does, from the fields of an entry."""

    def build(**changes):
        fields = entry(**changes)
        return load_targets(targets_file(fields))[fields["id"]]

    return build


@pytest.fixture
def three_outcomes(make_target):
    """One row of each result, with cells of different lengths."""
    at_least = make_target()
    within = make_target(comparison="between", value=None, range=[0.25, 0.5], unit="")
    at_most = make_target(comparison="<=", value=5, unit="%")
    return (
        RowOutcome("night.a", "Short", at_least, Result.PASS, value=12.0),
        RowOutcome("night.b", "A much longer metric name", within, Result.FAIL, value=0.75),
        RowOutcome("night.c", "Third", at_most, Result.NOT_RUN, reason="no export to read"),
    )
