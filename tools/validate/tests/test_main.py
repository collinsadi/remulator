"""The command line: what is printed and which exit code is returned."""

import subprocess
import sys

import pytest

from remulator_validate.__main__ import main
from remulator_validate.suites import NotRun, Registry, Row


def registry_with(*rows, name="night"):
    """Return a registry whose only suite is a fake one holding the given rows."""
    registry = Registry()
    suite = registry.register(name)
    for row in rows:
        suite.add(row)
    return registry


def example_row(measure):
    """A row judged against the entry the fixtures build: at least 10 min."""
    return Row("night.example", "Example metric", measure)


def test_a_passing_row_exits_0(entry, targets_file, capsys):
    registry = registry_with(example_row(lambda context: 12))

    code = main(["--suite", "night", "--targets", str(targets_file(entry()))], registry)

    out = capsys.readouterr().out
    assert code == 0
    assert out.splitlines()[0] == "Suite: night"
    assert "Example metric (min)  12     >= 10   PASS" in out
    assert "Rows: 1 passed, 0 failed, 0 not run. Suites with no rows: 0 of 1." in out


def test_a_failing_row_exits_1(entry, targets_file, capsys):
    registry = registry_with(example_row(lambda context: 9))

    code = main(["--suite", "night", "--targets", str(targets_file(entry()))], registry)

    out = capsys.readouterr().out
    assert code == 1
    assert "Example metric (min)  9      >= 10   FAIL" in out
    assert "Rows: 0 passed, 1 failed, 0 not run." in out


def test_a_row_that_is_not_run_exits_0_and_is_counted(entry, targets_file, capsys):
    def measure(context):
        raise NotRun("no export to read")

    registry = registry_with(example_row(measure))

    code = main(["--suite", "night", "--targets", str(targets_file(entry()))], registry)

    out = capsys.readouterr().out
    assert code == 0
    assert "Example metric (min)  -      >= 10   NOT RUN (no export to read)" in out
    assert "Rows: 0 passed, 0 failed, 1 not run." in out


def test_an_empty_suite_exits_0_and_is_counted(targets_file, capsys):
    code = main(["--suite", "night", "--targets", str(targets_file())], registry_with())

    out = capsys.readouterr().out
    assert code == 0
    assert "(no rows yet)" in out
    assert "Rows: 0 passed, 0 failed, 0 not run. Suites with no rows: 1 of 1." in out


def test_an_unknown_suite_exits_2_and_lists_the_valid_names(capsys):
    code = main(["--suite", "nonsense"], Registry(["night", "lens"]))

    captured = capsys.readouterr()
    assert code == 2
    assert captured.out == ""
    assert captured.err == "error: unknown suite 'nonsense'. Valid names: night, lens, all\n"


def test_all_runs_every_suite_in_order(entry, targets_file, capsys):
    registry = registry_with(example_row(lambda context: 12))
    registry.register("lens")

    code = main(["--suite", "all", "--targets", str(targets_file(entry()))], registry)

    out = capsys.readouterr().out
    assert code == 0
    assert out.index("Suite: night") < out.index("Suite: lens")
    assert "Rows: 1 passed, 0 failed, 0 not run. Suites with no rows: 1 of 2." in out


def test_all_exits_1_when_any_suite_has_a_failing_row(entry, targets_file, capsys):
    registry = registry_with(example_row(lambda context: 12))
    registry.register("lens").add(Row("lens.example", "Example metric", lambda context: 9))
    targets = targets_file(entry(), entry(id="lens.example", suite="lens"))

    code = main(["--suite", "all", "--targets", str(targets)], registry)

    assert code == 1
    assert "Rows: 1 passed, 1 failed, 0 not run." in capsys.readouterr().out


def test_a_row_that_raises_fails_and_the_rows_after_it_still_run(entry, targets_file, capsys):
    def broken(context):
        raise ValueError("bad\nepoch")

    registry = registry_with(
        Row("night.broken", "Broken metric", broken),
        example_row(lambda context: 12),
    )
    targets = targets_file(entry(id="night.broken"), entry())

    code = main(["--suite", "night", "--targets", str(targets)], registry)

    captured = capsys.readouterr()
    assert code == 1
    assert "FAIL (ValueError: bad epoch)" in captured.out
    assert "Rows: 1 passed, 1 failed, 0 not run." in captured.out
    assert "Row 'night.broken' raised:" in captured.err
    assert "Traceback" in captured.err


def test_a_row_without_a_target_exits_2_before_any_row_runs(entry, targets_file, capsys):
    calls = []
    registry = registry_with(
        example_row(lambda context: calls.append("measured") or 12),
        Row("night.untargeted", "Example metric", lambda context: 1.0),
    )

    code = main(["--suite", "night", "--targets", str(targets_file(entry()))], registry)

    captured = capsys.readouterr()
    assert code == 2
    assert captured.out == ""
    assert "row 'night.untargeted' of suite 'night' has no target with that id" in captured.err
    assert calls == []


def test_an_invalid_targets_file_exits_2(entry, targets_file, capsys):
    registry = registry_with(example_row(lambda context: 12))

    code = main(["--suite", "night", "--targets", str(targets_file(entry(source=None)))], registry)

    captured = capsys.readouterr()
    assert code == 2
    assert captured.out == ""
    assert "target 'night.example' (targets[0]): no source" in captured.err


def test_quick_is_handed_to_the_rows(entry, targets_file, capsys):
    def measure(context):
        if context.quick:
            raise NotRun("left out of a quick run")
        return 12

    arguments = ["--suite", "night", "--targets", str(targets_file(entry()))]

    assert main(arguments, registry_with(example_row(measure))) == 0
    assert "PASS" in capsys.readouterr().out
    assert main([*arguments, "--quick"], registry_with(example_row(measure))) == 0
    assert "NOT RUN (left out of a quick run)" in capsys.readouterr().out


def test_targets_that_no_row_measures_are_listed(entry, targets_file, capsys):
    registry = registry_with(example_row(lambda context: 12))
    targets = targets_file(entry(), entry(id="night.waiting"), entry(id="night.later"))

    code = main(["--suite", "night", "--targets", str(targets)], registry)

    assert code == 0
    assert "Targets with no row yet: night.waiting, night.later" in capsys.readouterr().out


def test_report_dir_gets_one_report_per_suite(entry, targets_file, tmp_path, capsys):
    registry = registry_with(example_row(lambda context: 12))
    registry.register("lens")
    reports = tmp_path / "reports"
    arguments = ["--suite", "all", "--targets", str(targets_file(entry()))]

    code = main([*arguments, "--report-dir", str(reports)], registry)

    out = capsys.readouterr().out
    night = reports / "night" / "report.md"
    lens = reports / "lens" / "report.md"
    assert code == 0
    assert f"Report: {night}" in out
    assert f"Report: {lens}" in out
    assert "| Example metric (min) | 12    | >= 10  | PASS   |" in night.read_text(encoding="utf-8")
    assert "This suite has no rows yet." in lens.read_text(encoding="utf-8")


def test_no_report_is_written_unless_asked(entry, targets_file, tmp_path, capsys):
    registry = registry_with(example_row(lambda context: 12))

    main(["--suite", "night", "--targets", str(targets_file(entry()))], registry)

    assert "Report:" not in capsys.readouterr().out
    assert [path.name for path in tmp_path.iterdir()] == ["targets.json"]


def test_the_suite_argument_is_required(capsys):
    with pytest.raises(SystemExit) as caught:
        main([], Registry(["night"]))

    assert caught.value.code == 2
    assert "--suite" in capsys.readouterr().err


def test_the_module_runs_as_a_program_with_the_real_registry():
    completed = subprocess.run(
        [sys.executable, "-m", "remulator_validate", "--suite", "nonsense"],
        capture_output=True,
        text=True,
        timeout=120,
    )

    assert completed.returncode == 2
    assert completed.stdout == ""
    assert (
        "error: unknown suite 'nonsense'. "
        "Valid names: night, lens, conditions, mechanisms, dreams, scoring, exports, sensors, rat, all\n"
    ) in completed.stderr
