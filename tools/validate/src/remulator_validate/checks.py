"""Run one of the check scripts in tools/validate/checks/ and read its verdicts.

A check script prints a table and exits non-zero when a line fails. A suite row
runs it with the interpreter that runs the suite and counts the lines.
"""

import re
import subprocess
import sys
from pathlib import Path

from .suites.registry import NotRun

CHECKS = Path(__file__).resolve().parents[2] / "checks"


def run(script: str, *arguments: str) -> str:
    """Run a check script and return everything it printed."""
    done = subprocess.run([sys.executable, str(CHECKS / script), *arguments], capture_output=True, text=True, check=False)
    printed = done.stdout + done.stderr
    if "Node 24 or later must be on the PATH" in printed:
        raise NotRun("Node is not on the PATH")
    if done.returncode not in (0, 1):
        raise RuntimeError(f"{script} did not run: {printed.strip()[-400:]}")
    return printed


def _counts(printed: str) -> tuple[int, int]:
    """Lines that pass and lines that fail. A script that sums up says so itself; otherwise the table is counted."""
    summed = re.search(r"(\d+) passed, (\d+) failed", printed)
    if summed:
        return int(summed.group(1)), int(summed.group(2))
    # A verdict ends each line of the table; a last line that is nothing but a verdict is the whole check's.
    lines = [line.rstrip() for line in printed.splitlines()]
    table = [line for line in lines if line not in ("PASS", "FAIL")]
    return sum(1 for line in table if line.endswith(" PASS")), sum(1 for line in table if line.endswith(" FAIL"))


def passed(printed: str) -> int:
    """How many lines of a check pass."""
    return _counts(printed)[0]


def failed(printed: str) -> int:
    """How many lines of a check fail."""
    return _counts(printed)[1]


def judged(printed: str) -> list[str]:
    """The lines of a check's table that carry a verdict, without the ones given for information only."""
    return [line for line in printed.splitlines() if line.rstrip().endswith((" PASS", " FAIL"))]
