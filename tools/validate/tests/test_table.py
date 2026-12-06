"""The plain-text table."""

import math

import pytest

from remulator_validate.runner import Result, RowOutcome
from remulator_validate.table import (
    HEADERS,
    count_text,
    format_number,
    format_target,
    render_table,
    row_cells,
)

EXPECTED = """\
Metric                     Value  Target       Result
-------------------------  -----  -----------  ---------------------------
Short (min)                12     >= 10        PASS
A much longer metric name  0.75   0.25 to 0.5  FAIL
Third (%)                  -      <= 5         NOT RUN (no export to read)"""

EXPECTED_EMPTY = """\
Metric  Value  Target  Result
------  -----  ------  ------
(no rows yet)"""


def test_the_table_shows_one_line_per_row_under_the_four_headers(three_outcomes):
    assert render_table(three_outcomes) == EXPECTED


def test_every_column_starts_at_the_same_place_on_every_line(three_outcomes):
    header, rule, *rows = render_table(three_outcomes).splitlines()
    starts = [header.index(name) for name in HEADERS]

    assert starts == sorted(starts)
    for line, outcome in zip(rows, three_outcomes, strict=True):
        for start, cell in zip(starts, row_cells(outcome), strict=True):
            assert line[start:].startswith(cell)
            assert start == 0 or line[start - 2 : start] == "  "
    # The rule under the header marks the full width of each column.
    assert [index for index in starts if rule[index] == "-"] == starts
    assert len(rule) == max(len(line) for line in (header, *rows))


def test_the_three_results_are_spelled_out(three_outcomes):
    header, _, *rows = render_table(three_outcomes).splitlines()
    start = header.index("Result")

    assert [line[start:] for line in rows] == ["PASS", "FAIL", "NOT RUN (no export to read)"]


def test_no_line_ends_in_spaces(three_outcomes):
    for line in render_table(three_outcomes).splitlines():
        assert line == line.rstrip()


def test_a_suite_without_rows_prints_the_header_and_says_so():
    assert render_table([]) == EXPECTED_EMPTY


def test_a_reason_is_kept_on_one_line(make_target):
    outcome = RowOutcome(
        "night.example",
        "Example metric",
        make_target(),
        Result.FAIL,
        reason="ValueError: first line\n  second line",
    )

    assert row_cells(outcome)[-1] == "FAIL (ValueError: first line second line)"
    assert len(render_table([outcome]).splitlines()) == 3


def test_a_metric_without_a_unit_has_no_brackets(make_target):
    outcome = RowOutcome("night.example", "Example metric", make_target(unit=""), Result.PASS, 12.0)

    assert row_cells(outcome)[0] == "Example metric"


@pytest.mark.parametrize(
    ("number", "expected"),
    [
        (12.0, "12"),
        (-3.0, "-3"),
        (0.0, "0"),
        (0.75, "0.75"),
        (1 / 3, "0.333333"),
        (72.456789, "72.4568"),
        (7372800.0, "7372800"),
        (1e-05, "1e-05"),
        (math.nan, "nan"),
        (math.inf, "inf"),
    ],
)
def test_numbers_are_formatted_compactly(number, expected):
    assert format_number(number) == expected


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({"comparison": ">=", "value": 10}, ">= 10"),
        ({"comparison": "<=", "value": 0.5}, "<= 0.5"),
        ({"comparison": "==", "value": 0}, "== 0"),
        ({"comparison": "between", "value": None, "range": [0.25, 0.5]}, "0.25 to 0.5"),
    ],
)
def test_a_target_is_described_by_its_comparison(make_target, changes, expected):
    assert format_target(make_target(**changes)) == expected


def test_results_are_counted(three_outcomes):
    assert count_text(three_outcomes) == "1 passed, 1 failed, 1 not run"
    assert count_text([]) == "0 passed, 0 failed, 0 not run"
