"""Render the rows of a suite as a plain-text table."""

import math
from collections import Counter
from collections.abc import Sequence

from .runner import Result, RowOutcome
from .targets import Target

HEADERS = ("Metric", "Value", "Target", "Result")
NO_ROWS = "(no rows yet)"
NO_VALUE = "-"  # shown in the Value column when nothing was measured
GAP = "  "  # between columns


def format_number(number: float) -> str:
    """Format a number compactly: whole numbers without a decimal point."""
    if math.isfinite(number) and number == int(number) and abs(number) < 1e15:
        return str(int(number))
    return f"{number:.6g}"


def format_target(target: Target) -> str:
    """Describe a target as it appears in the Target column."""
    if target.comparison == "between":
        low, high = target.range
        return f"{format_number(low)} to {format_number(high)}"
    return f"{target.comparison} {format_number(target.value)}"


def row_cells(outcome: RowOutcome) -> tuple[str, ...]:
    """Return the cells of one row, in the order of HEADERS."""
    unit = outcome.target.unit
    metric = f"{outcome.metric} ({unit})" if unit else outcome.metric
    value = NO_VALUE if outcome.value is None else format_number(outcome.value)
    result = f"{outcome.result} ({outcome.reason})" if outcome.reason else str(outcome.result)
    cells = (metric, value, format_target(outcome.target), result)
    # A cell stays on one line, whatever a reason or a metric name contains.
    return tuple(" ".join(cell.split()) for cell in cells)


def column_widths(lines: Sequence[Sequence[str]]) -> list[int]:
    """Return the width of each column: that of its longest cell."""
    return [max(len(cell) for cell in column) for column in zip(*lines, strict=True)]


def render_table(outcomes: Sequence[RowOutcome]) -> str:
    """Return the table as text. Without rows it is the header and a line saying so."""
    rows = [row_cells(outcome) for outcome in outcomes]
    widths = column_widths([HEADERS, *rows])
    rule = ["-" * width for width in widths]
    lines = [_line(cells, widths) for cells in (HEADERS, rule, *rows)]
    if not rows:
        lines.append(NO_ROWS)
    return "\n".join(lines)


def count_text(outcomes: Sequence[RowOutcome]) -> str:
    """Count the results, for example '2 passed, 0 failed, 1 not run'."""
    counts = Counter(outcome.result for outcome in outcomes)
    passed, failed, not_run = counts[Result.PASS], counts[Result.FAIL], counts[Result.NOT_RUN]
    return f"{passed} passed, {failed} failed, {not_run} not run"


def _line(cells: Sequence[str], widths: Sequence[int]) -> str:
    padded = (cell.ljust(width) for cell, width in zip(cells, widths, strict=True))
    return GAP.join(padded).rstrip()
