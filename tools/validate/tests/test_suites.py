"""The registry of suites."""

import json

import pytest

from remulator_validate.suites import ALL, REGISTRY, SUITE_NAMES, Registry, Row, RunContext
from remulator_validate.targets import SCHEMA_PATH


def test_the_nine_suites_are_registered_in_order():
    assert SUITE_NAMES == ("night", "lens", "conditions", "mechanisms", "dreams", "scoring", "exports", "sensors", "rat")
    assert REGISTRY.names() == SUITE_NAMES


def test_the_schema_allows_exactly_the_registered_suites():
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))

    assert schema["$defs"]["target"]["properties"]["suite"]["enum"] == list(SUITE_NAMES)


def test_a_new_suite_has_no_rows():
    assert Registry().register("night").rows == ()


def test_a_decorated_function_becomes_a_row():
    suite = Registry().register("night")

    @suite.row("night.example", "Example metric")
    def example(context):
        return 3.0

    (row,) = suite.rows
    assert (row.id, row.metric) == ("night.example", "Example metric")
    assert row.measure is example
    assert row.measure(RunContext()) == 3.0


def test_rows_keep_the_order_they_were_added_in():
    suite = Registry().register("night")
    for name in ("night.b", "night.a", "night.c"):
        suite.add(Row(name, "Example metric", lambda context: 1.0))

    assert [row.id for row in suite.rows] == ["night.b", "night.a", "night.c"]


def test_a_row_id_is_used_once_in_a_registry():
    registry = Registry(["night", "lens"])
    registry.suite("night").add(Row("shared.id", "First", lambda context: 1.0))

    with pytest.raises(ValueError, match=r"row id 'shared\.id' is already registered"):
        registry.suite("lens").add(Row("shared.id", "Second", lambda context: 2.0))


def test_a_suite_name_is_registered_once():
    with pytest.raises(ValueError, match="suite 'night' is already registered"):
        Registry(["night"]).register("night")


def test_the_word_for_every_suite_cannot_name_one():
    with pytest.raises(ValueError, match="'all' selects every suite and cannot name one"):
        Registry().register(ALL)


def test_an_unknown_suite_is_a_lookup_error():
    with pytest.raises(LookupError, match="unknown suite 'nonsense'; registered: night, lens"):
        Registry(["night", "lens"]).suite("nonsense")
