"""Measuring the rows of a suite and judging them against their targets."""

import numpy as np
import pytest

from remulator_validate.runner import HarnessError, Result, check_rows, run_suite
from remulator_validate.suites import NotRun, Row, RunContext

PLAIN_RUN = RunContext()


def run_one(measure, target, context=PLAIN_RUN):
    """Run a suite of one row and return that row's outcome."""
    rows = [Row(target.id, "Example metric", measure)]
    (outcome,) = run_suite("night", rows, {target.id: target}, context).outcomes
    return outcome


def test_a_value_that_meets_its_target_passes(make_target):
    outcome = run_one(lambda context: 12, make_target())

    assert (outcome.result, outcome.value, outcome.reason) == (Result.PASS, 12.0, None)
    assert (outcome.id, outcome.metric) == ("night.example", "Example metric")


def test_a_value_that_misses_its_target_fails(make_target):
    outcome = run_one(lambda context: 9.5, make_target())

    assert (outcome.result, outcome.value, outcome.reason) == (Result.FAIL, 9.5, None)


def test_a_row_that_raises_not_run_is_not_run_and_keeps_the_reason(make_target):
    def measure(context):
        raise NotRun("no export to read")

    outcome = run_one(measure, make_target())

    assert (outcome.result, outcome.value) == (Result.NOT_RUN, None)
    assert outcome.reason == "no export to read"


def test_a_row_that_raises_anything_else_fails_and_keeps_the_error(make_target):
    def measure(context):
        raise ZeroDivisionError("no epochs")

    outcome = run_one(measure, make_target())

    assert (outcome.result, outcome.value) == (Result.FAIL, None)
    assert outcome.reason == "ZeroDivisionError: no epochs"
    assert isinstance(outcome.error, ZeroDivisionError)


@pytest.mark.parametrize("returned", [None, "12", [12.0], True, np.True_])
def test_a_row_that_does_not_return_a_number_fails(make_target, returned):
    outcome = run_one(lambda context: returned, make_target())

    assert (outcome.result, outcome.value) == (Result.FAIL, None)
    assert outcome.reason == f"returned {type(returned).__name__}, not a number"


@pytest.mark.parametrize("returned", [12, 12.5, np.int64(12), np.float32(12.5)])
def test_python_and_numpy_numbers_are_measured_values(make_target, returned):
    outcome = run_one(lambda context: returned, make_target())

    assert (outcome.result, outcome.value) == (Result.PASS, float(returned))
    assert type(outcome.value) is float


def test_a_nan_fails(make_target):
    outcome = run_one(lambda context: float("nan"), make_target())

    assert outcome.result is Result.FAIL


def test_the_run_context_reaches_the_row(make_target):
    seen = []
    context = RunContext(quick=True)

    run_one(lambda received: seen.append(received) or 12, make_target(), context)

    assert seen == [context]


def test_rows_run_in_order_and_one_failure_does_not_stop_the_rest(make_target):
    targets = {name: make_target(id=name) for name in ("night.a", "night.b", "night.c")}

    def broken(context):
        raise RuntimeError("broken")

    rows = [
        Row("night.a", "First", broken),
        Row("night.b", "Second", lambda context: 9),
        Row("night.c", "Third", lambda context: 12),
    ]

    result = run_suite("night", rows, targets, RunContext())

    assert result.name == "night"
    assert [(outcome.id, outcome.result) for outcome in result.outcomes] == [
        ("night.a", Result.FAIL),
        ("night.b", Result.FAIL),
        ("night.c", Result.PASS),
    ]


def test_a_row_without_a_target_stops_the_suite_before_it_runs():
    calls = []
    rows = [Row("night.untargeted", "Example metric", lambda context: calls.append(1) or 1.0)]

    assert check_rows("night", rows, {}) == [
        "row 'night.untargeted' of suite 'night' has no target with that id"
    ]
    with pytest.raises(HarnessError, match=r"row 'night\.untargeted' of suite 'night'"):
        run_suite("night", rows, {}, RunContext())
    assert calls == []


def test_a_row_cannot_be_judged_against_the_target_of_another_suite(make_target):
    targets = {"lens.example": make_target(id="lens.example", suite="lens")}
    rows = [Row("lens.example", "Example metric", lambda context: 12)]

    assert check_rows("lens", rows, targets) == []
    assert check_rows("night", rows, targets) == [
        "row 'lens.example' of suite 'night' has a target that belongs to suite 'lens'"
    ]


def test_targets_of_the_suite_that_no_row_measures_are_listed(make_target):
    targets = {
        "night.measured": make_target(id="night.measured"),
        "night.waiting": make_target(id="night.waiting"),
        "lens.other": make_target(id="lens.other", suite="lens"),
    }
    rows = [Row("night.measured", "Example metric", lambda context: 12)]

    result = run_suite("night", rows, targets, RunContext())

    assert result.unmeasured == ("night.waiting",)
