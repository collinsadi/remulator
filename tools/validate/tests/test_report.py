"""The Markdown report."""

import datetime as dt

from remulator_validate.report import render_report, write_report
from remulator_validate.runner import Result, RowOutcome, SuiteResult

DAY = dt.date(2025, 3, 9)

EXPECTED = """\
# Validation report: night

- Suite: night
- Date: 2025-03-09
- Rows: 3 (1 passed, 1 failed, 1 not run)

| Metric                    | Value | Target      | Result                      |
| ------------------------- | ----- | ----------- | --------------------------- |
| Short (min)               | 12    | >= 10       | PASS                        |
| A much longer metric name | 0.75  | 0.25 to 0.5 | FAIL                        |
| Third (%)                 | -     | <= 5        | NOT RUN (no export to read) |
"""

EXPECTED_EMPTY = """\
# Validation report: lens

- Suite: lens
- Date: 2025-03-09
- Rows: 0 (0 passed, 0 failed, 0 not run)

| Metric | Value | Target | Result |
| ------ | ----- | ------ | ------ |

This suite has no rows yet.
"""


def test_the_report_has_the_suite_the_given_date_the_counts_and_the_table(three_outcomes):
    assert render_report(SuiteResult("night", three_outcomes), DAY) == EXPECTED


def test_the_report_of_a_suite_without_rows_says_so():
    assert render_report(SuiteResult("lens", ()), DAY) == EXPECTED_EMPTY


def test_the_clock_is_read_only_when_no_date_is_given(three_outcomes):
    before = dt.date.today()
    text = render_report(SuiteResult("night", three_outcomes))
    after = dt.date.today()

    assert text.splitlines()[3] in {f"- Date: {before.isoformat()}", f"- Date: {after.isoformat()}"}


def test_a_pipe_in_a_cell_does_not_end_the_cell(make_target):
    outcome = RowOutcome(
        "night.example", "Example metric", make_target(), Result.NOT_RUN, reason="a | b"
    )

    text = render_report(SuiteResult("night", (outcome,)), DAY)

    assert "| NOT RUN (a \\| b) |" in text


def test_targets_that_no_row_measures_are_named(three_outcomes):
    result = SuiteResult("night", three_outcomes, unmeasured=("night.waiting", "night.later"))

    text = render_report(result, DAY)

    assert text.endswith("\nTargets with no row yet: `night.waiting`, `night.later`\n")


def test_the_report_is_written_into_a_folder_named_after_the_suite(three_outcomes, tmp_path):
    directory = tmp_path / "not" / "there" / "yet"

    path = write_report(SuiteResult("night", three_outcomes), directory, DAY)

    assert path == directory / "night" / "report.md"
    assert path.read_text(encoding="utf-8") == EXPECTED


def test_a_new_report_replaces_the_old_one(three_outcomes, tmp_path):
    write_report(SuiteResult("night", three_outcomes), tmp_path, DAY)

    path = write_report(SuiteResult("night", ()), tmp_path, DAY)

    assert "This suite has no rows yet." in path.read_text(encoding="utf-8")
    assert [entry.name for entry in (tmp_path / "night").iterdir()] == ["report.md"]
