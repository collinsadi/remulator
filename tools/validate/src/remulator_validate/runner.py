"""Measure the rows of a suite and judge each against its target."""

import numbers
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from enum import StrEnum

from .suites import NotRun, Row, RunContext
from .targets import Target, compare


class Result(StrEnum):
    """The three things that can happen to a row."""

    PASS = "PASS"
    FAIL = "FAIL"
    NOT_RUN = "NOT RUN"


class HarnessError(Exception):
    """The rows of a suite and the targets file do not fit together."""


@dataclass(frozen=True)
class RowOutcome:
    """What happened to one row."""

    id: str
    metric: str
    target: Target
    result: Result
    value: float | None = None  # None when nothing comparable was measured
    reason: str | None = None  # why the row was not run, or failed without a value
    error: Exception | None = None  # unexpected error from the row, kept for its traceback


@dataclass(frozen=True)
class SuiteResult:
    """The outcome of every row of one suite."""

    name: str
    outcomes: tuple[RowOutcome, ...]
    unmeasured: tuple[str, ...] = ()  # ids of the suite's targets that no row measures


def check_rows(suite: str, rows: Sequence[Row], targets: Mapping[str, Target]) -> list[str]:
    """List what stops rows from being judged. Empty when every row has its target."""
    problems = (_mismatch(suite, row, targets) for row in rows)
    return [problem for problem in problems if problem]


def run_suite(
    suite: str, rows: Sequence[Row], targets: Mapping[str, Target], context: RunContext
) -> SuiteResult:
    """Measure every row and judge it against the target with the same id.

    A row that raises NotRun is NOT RUN. A row that raises anything else, or
    returns something other than a number, is a FAIL: it is not a PASS, and it
    must not hide the rows after it.
    """
    problems = check_rows(suite, rows, targets)
    if problems:
        raise HarnessError("; ".join(problems))
    outcomes = tuple(_run_row(row, targets[row.id], context) for row in rows)
    measured = {row.id for row in rows}
    unmeasured = tuple(
        target.id
        for target in targets.values()
        if target.suite == suite and target.id not in measured
    )
    return SuiteResult(suite, outcomes, unmeasured)


def _mismatch(suite: str, row: Row, targets: Mapping[str, Target]) -> str | None:
    """Say why a row cannot be judged, or return None when it can."""
    target = targets.get(row.id)
    if target is None:
        return f"row '{row.id}' of suite '{suite}' has no target with that id"
    if target.suite == suite:
        return None
    return f"row '{row.id}' of suite '{suite}' has a target that belongs to suite '{target.suite}'"


def _run_row(row: Row, target: Target, context: RunContext) -> RowOutcome:
    try:
        measured = row.measure(context)
    except NotRun as not_run:
        return RowOutcome(row.id, row.metric, target, Result.NOT_RUN, reason=not_run.reason)
    except Exception as error:
        reason = f"{type(error).__name__}: {error}"
        return RowOutcome(row.id, row.metric, target, Result.FAIL, reason=reason, error=error)
    # A yes or no is not a measurement: it would be judged as 1 or 0 without anyone asking.
    if isinstance(measured, bool) or not isinstance(measured, numbers.Real):
        reason = f"returned {type(measured).__name__}, not a number"
        return RowOutcome(row.id, row.metric, target, Result.FAIL, reason=reason)
    value = float(measured)
    result = Result.PASS if compare(target, value) else Result.FAIL
    return RowOutcome(row.id, row.metric, target, result, value=value)
