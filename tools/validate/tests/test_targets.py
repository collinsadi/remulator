"""The targets loader and the comparison of a value with a target."""

import datetime as dt
import json
import math

import pytest
from jsonschema import Draft202012Validator

from remulator_validate.targets import SCHEMA_PATH, TargetsError, compare, load_targets

SOURCE = {
    "citation": "Example author, Example title, 2020",
    "where": "Table 1",
    "url": "https://example.org/paper",
    "read": True,
    "date": "2026-01-15",
}
WITHOUT_READ = {name: SOURCE[name] for name in ("citation", "where", "url", "date")}
BETWEEN = {"comparison": "between", "value": None, "range": [5, 7.5]}


def test_a_good_entry_is_loaded(entry, targets_file):
    targets = load_targets(targets_file(entry(note="Measured over the whole night.")))

    assert list(targets) == ["night.example"]
    target = targets["night.example"]
    assert (target.suite, target.metric, target.unit) == ("night", "Example metric", "min")
    assert (target.comparison, target.value, target.range) == (">=", 10.0, None)
    assert target.population == {"age": [20, 30], "sex": "any", "seeds": 5}
    assert target.source.citation == "Example author, Example title, 2020"
    assert target.source.where == "Table 1"
    assert target.source.url == "https://example.org/paper"
    assert target.source.read is True
    assert target.source.date == dt.date(2026, 1, 15)
    assert target.status == "cited"
    assert target.note == "Measured over the whole night."


def test_a_between_entry_is_loaded_with_its_range(entry, targets_file):
    target = load_targets(targets_file(entry(**BETWEEN)))["night.example"]

    assert (target.value, target.range) == (None, (5.0, 7.5))


def test_targets_keep_the_order_of_the_file(entry, targets_file):
    path = targets_file(entry(id="night.b"), entry(id="night.a"), entry(id="night.c"))

    assert list(load_targets(path)) == ["night.b", "night.a", "night.c"]


def test_an_entry_without_a_source_is_rejected_by_name(entry, targets_file):
    path = targets_file(entry(id="night.sourced"), entry(id="night.unsourced", source=None))

    with pytest.raises(TargetsError) as caught:
        load_targets(path)

    message = str(caught.value)
    assert "target 'night.unsourced' (targets[1]): no source" in message
    assert "night.sourced" not in message


def test_a_duplicate_id_is_rejected(entry, targets_file):
    path = targets_file(entry(), entry(suite="lens", metric="Another metric"))

    with pytest.raises(TargetsError) as caught:
        load_targets(path)

    assert "target 'night.example' (targets[1]): duplicate id" in str(caught.value)


def test_between_without_a_range_is_rejected(entry, targets_file):
    path = targets_file(entry(comparison="between", value=None))

    with pytest.raises(TargetsError) as caught:
        load_targets(path)

    message = str(caught.value)
    assert "target 'night.example' (targets[0]): comparison 'between' needs 'range'" in message


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({"comparison": "between"}, "comparison 'between' needs 'range'"),
        ({"comparison": "between"}, "'value' does not go with comparison 'between'"),
        ({"range": [1, 2]}, "'range' does not go with comparison '>='"),
        ({"value": None}, "comparison '>=' needs 'value'"),
        ({**BETWEEN, "range": [7, 5]}, "range low 7 is above high 5"),
        ({**BETWEEN, "range": [5]}, "field range: [5] is too short"),
        ({**BETWEEN, "range": [5, 6, 7]}, "field range: [5, 6, 7] is too long"),
        ({"comparison": ">"}, "field comparison: '>' is not one of"),
        ({"suite": "naps"}, "field suite: 'naps' is not one of"),
        ({"status": "guessed"}, "field status: 'guessed' is not one of"),
        ({"value": "10"}, "field value: '10' is not of type 'number'"),
        ({"value": True}, "field value: True is not of type 'number'"),
        ({"unit": None}, "missing 'unit'"),
        ({"population": None}, "missing 'population'"),
        ({"owner": "someone"}, "'owner' was unexpected"),
        ({"source": WITHOUT_READ}, "field source: missing 'read'"),
        ({"source": {**SOURCE, "read": "yes"}}, "field source.read: 'yes' is not of type"),
        ({"source": {**SOURCE, "date": "15/01/2026"}}, "field source.date: '15/01/2026'"),
        ({"source": {**SOURCE, "date": "2026-02-30"}}, "'2026-02-30' is not a calendar date"),
    ],
)
def test_an_invalid_entry_is_rejected_by_name(entry, targets_file, changes, expected):
    with pytest.raises(TargetsError) as caught:
        load_targets(targets_file(entry(**changes)))

    message = str(caught.value)
    assert expected in message
    assert "target 'night.example' (targets[0])" in message


def test_every_problem_is_reported_at_once(entry, targets_file):
    path = targets_file(entry(id="night.a", source=None), entry(id="night.b", status="guessed"))

    with pytest.raises(TargetsError) as caught:
        load_targets(path)

    message = str(caught.value)
    assert "target 'night.a' (targets[0])" in message
    assert "target 'night.b' (targets[1])" in message


def test_an_entry_without_an_id_is_named_by_its_position(entry, targets_file):
    with pytest.raises(TargetsError) as caught:
        load_targets(targets_file(entry(id=None)))

    assert "target without an id (targets[0]): missing 'id'" in str(caught.value)


def test_a_missing_file_is_reported(tmp_path):
    with pytest.raises(TargetsError, match="cannot read targets file"):
        load_targets(tmp_path / "absent.json")


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("{not json", "is not valid JSON"),
        ('{"version": 1, "targets": [{"value": NaN}]}', "NaN is not a JSON number"),
        ('{"version": 2, "targets": []}', "targets file, field version"),
        ('{"version": 1}', "targets file: missing 'targets'"),
    ],
)
def test_a_malformed_file_is_reported(tmp_path, text, expected):
    path = tmp_path / "targets.json"
    path.write_text(text, encoding="utf-8")

    with pytest.raises(TargetsError) as caught:
        load_targets(path)

    assert expected in str(caught.value)


def test_the_shipped_schema_is_a_valid_draft_2020_12_schema():
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))

    assert schema["$schema"] == "https://json-schema.org/draft/2020-12/schema"
    Draft202012Validator.check_schema(schema)


def test_the_shipped_targets_file_is_valid():
    load_targets()


@pytest.mark.parametrize(
    ("changes", "value", "expected"),
    [
        ({"comparison": ">=", "value": 10}, 10, True),
        ({"comparison": ">=", "value": 10}, 10.5, True),
        ({"comparison": ">=", "value": 10}, 9.99, False),
        ({"comparison": "<=", "value": 10}, 10, True),
        ({"comparison": "<=", "value": 10}, -3, True),
        ({"comparison": "<=", "value": 10}, 10.01, False),
        ({"comparison": "==", "value": 10}, 10.0, True),
        ({"comparison": "==", "value": 10}, 10.01, False),
        ({"comparison": "==", "value": 10}, 9.99, False),
        (BETWEEN, 5, True),
        (BETWEEN, 6.2, True),
        (BETWEEN, 7.5, True),
        (BETWEEN, 4.99, False),
        (BETWEEN, 7.51, False),
    ],
)
def test_compare(make_target, changes, value, expected):
    assert compare(make_target(**changes), value) is expected


@pytest.mark.parametrize("comparison", [">=", "<=", "=="])
def test_nan_never_meets_a_value(make_target, comparison):
    assert compare(make_target(comparison=comparison), math.nan) is False


def test_nan_is_never_inside_a_range(make_target):
    assert compare(make_target(**BETWEEN), math.nan) is False
