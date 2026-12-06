"""Write the table of a suite as a Markdown report."""

import datetime as dt
from collections.abc import Sequence
from pathlib import Path

from .runner import SuiteResult
from .table import HEADERS, column_widths, count_text, row_cells

REPORT_NAME = "report.md"


def render_report(result: SuiteResult, date: dt.date | None = None) -> str:
    """Return the report text. The clock is read only when no date is given."""
    day = dt.date.today() if date is None else date
    rows = [_escape(row_cells(outcome)) for outcome in result.outcomes]
    # Markdown needs at least three dashes under each header.
    widths = [max(width, 3) for width in column_widths([HEADERS, *rows])]
    rule = ["-" * width for width in widths]
    lines = [
        f"# Validation report: {result.name}",
        "",
        f"- Suite: {result.name}",
        f"- Date: {day.isoformat()}",
        f"- Rows: {len(rows)} ({count_text(result.outcomes)})",
        "",
        *(_line(cells, widths) for cells in (HEADERS, rule, *rows)),
    ]
    if not rows:
        lines += ["", "This suite has no rows yet."]
    if result.unmeasured:
        ids = ", ".join(f"`{target_id}`" for target_id in result.unmeasured)
        lines += ["", f"Targets with no row yet: {ids}"]
    return "\n".join(lines) + "\n"


def write_report(result: SuiteResult, directory: Path, date: dt.date | None = None) -> Path:
    """Write <directory>/<suite>/report.md, creating folders as needed, and return its path."""
    path = Path(directory) / result.name / REPORT_NAME
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(render_report(result, date), encoding="utf-8")
    return path


def _escape(cells: Sequence[str]) -> list[str]:
    """Keep a pipe inside a cell from being read as the end of the cell."""
    return [cell.replace("|", "\\|") for cell in cells]


def _line(cells: Sequence[str], widths: Sequence[int]) -> str:
    padded = (cell.ljust(width) for cell, width in zip(cells, widths, strict=True))
    return "| " + " | ".join(padded) + " |"
