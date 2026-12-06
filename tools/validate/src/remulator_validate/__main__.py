"""Command line: run suites, print one table per suite, set the exit code.

Exit codes: 0 when no row fails, 1 when any row fails, 2 when the run cannot
start (unknown suite, invalid targets file, or a row without a target).
"""

import argparse
import sys
import traceback
from collections.abc import Sequence
from pathlib import Path

from . import report, runner, table
from .suites import ALL, REGISTRY, Registry, RunContext
from .targets import TargetsError, load_targets

EXIT_OK = 0
EXIT_FAILED = 1
EXIT_USAGE = 2


def main(argv: Sequence[str] | None = None, registry: Registry | None = None) -> int:
    """Run the command line and return the exit code."""
    registry = REGISTRY if registry is None else registry
    choices = (*registry.names(), ALL)
    args = _parser(choices).parse_args(argv)

    if args.suite == ALL:
        names = registry.names()
    elif args.suite in registry.names():
        names = (args.suite,)
    else:
        return _refuse(f"unknown suite '{args.suite}'. Valid names: {', '.join(choices)}")

    try:
        targets = load_targets(args.targets)
    except TargetsError as error:
        return _refuse(str(error))

    # Checked for every suite before any row runs, so a slow run cannot end in a setup error.
    problems = [
        problem
        for name in names
        for problem in runner.check_rows(name, registry.suite(name).rows, targets)
    ]
    if problems:
        return _refuse(*problems)

    context = RunContext(quick=args.quick)
    results = []
    for name in names:
        result = runner.run_suite(name, registry.suite(name).rows, targets, context)
        results.append(result)
        _print_suite(result)
        if args.report_dir is not None:
            print(f"Report: {report.write_report(result, args.report_dir)}")
        print(flush=True)

    outcomes = [outcome for result in results for outcome in result.outcomes]
    empty = sum(1 for result in results if not result.outcomes)
    print(f"Rows: {table.count_text(outcomes)}. Suites with no rows: {empty} of {len(results)}.")
    failed = any(outcome.result is runner.Result.FAIL for outcome in outcomes)
    return EXIT_FAILED if failed else EXIT_OK


def _parser(choices: Sequence[str]) -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m remulator_validate",
        description="Run validation suites and print one table per suite: "
        "metric, value, target and result.",
    )
    parser.add_argument(
        "--suite", required=True, metavar="NAME", help=f"one of: {', '.join(choices)}"
    )
    parser.add_argument(
        "--targets",
        type=Path,
        metavar="PATH",
        help="targets file to judge against (default: the targets.json of this tool)",
    )
    parser.add_argument(
        "--report-dir",
        type=Path,
        metavar="DIR",
        help="also write DIR/<suite>/report.md for each suite that is run",
    )
    parser.add_argument(
        "--quick",
        action="store_true",
        help="ask for a short run; a row may then do less work or not run",
    )
    return parser


def _refuse(*messages: str) -> int:
    """Report why the run cannot start and return the exit code for that."""
    for message in messages:
        print(f"error: {message}", file=sys.stderr)
    return EXIT_USAGE


def _print_suite(result: runner.SuiteResult) -> None:
    print(f"Suite: {result.name}")
    print(table.render_table(result.outcomes))
    if result.unmeasured:
        print(f"Targets with no row yet: {', '.join(result.unmeasured)}")
    # A row that raised keeps its place in the table; its traceback goes to stderr.
    sys.stdout.flush()
    for outcome in result.outcomes:
        if outcome.error is not None:
            print(f"Row '{outcome.id}' raised:", file=sys.stderr)
            traceback.print_exception(outcome.error, file=sys.stderr)


if __name__ == "__main__":
    sys.exit(main())
