# remulator-validate

Validation harness for Remulator, a sleep-EEG simulator.

The simulator's engine exports each simulated night as an EDF+ file with a JSON sidecar of ground
truth. This tool reads those exports, measures them, and prints one table per suite: metric, value,
target, and PASS, FAIL or NOT RUN. It exits non-zero when any row fails.

Seven suites are registered. Five have rows: `night` (the structure of nights, an automatic stager
and its detectors, spectra against real nights, the scoring rules applied twice), `lens` (the head
model, contact, the hardware of each device, a band beside a laboratory), `conditions` (sounds in
the night, and each condition, substance and room held to the signs it is known by), `mechanisms`
(five groups of neurons, each turned down and up, held to what was read of it) and `exports` (the
files). `dreams` and `scoring` have none yet. Every row has a target in `targets.json`.

A row can fail and stay: two rows of `lens` do, and the last entries of `docs/decisions.md` say
why. Suites with timing rows (`lens`, `exports`, `night`) are run with nothing else going on the
machine. `python -m remulator_validate.compass` is a tool of another kind: it trains a classifier
to tell simulated epochs from real ones and writes what it leans on.

## Set up and run

The tool is Python 3.13 in its own uv environment. From the repository root:

```sh
uv sync --project tools/validate
uv run --project tools/validate python -m remulator_validate --suite night
uv run --project tools/validate python -m remulator_validate --suite all --report-dir docs/validation
uv run --project tools/validate pytest tools/validate
```

Always pass `--project`. Without it uv uses the first environment it finds, which can be a `.venv`
in a folder above the repository, and it does so without a warning. The rule also holds inside this
folder: `uv run --project . pytest`.

`uv sync` installs the pinned dependencies and pytest. The second stager is left out because it
pulls in PyTorch; `uv sync --project tools/validate --group second-stager` adds it. That stager,
`gssc` 0.0.9, is under the GNU Affero General Public License (read on its page at pypi.org on
9 December 2026): it is run as a program of its own, nothing here imports it, and none of it is
in the repository or the site.

## Command line

```text
python -m remulator_validate --suite NAME [--targets PATH] [--report-dir DIR] [--quick]
```

- `--suite NAME` runs one suite, or every suite when the name is `all`.
- `--targets PATH` judges against another targets file. The default is `targets.json` in this
  folder.
- `--report-dir DIR` also writes `DIR/<suite>/report.md`: the same table as Markdown, under the
  suite name, the date and the counts.
- `--quick` asks for a short run. Every row is told, and may do less work or not run.

The exit code is `0` when no row failed, `1` when at least one row failed, and `2` when the run
could not start: an unknown suite, an invalid targets file, or a row without a target. Rows that
were not run and suites without rows are not failures; the last line of the output counts them.

## Add a target

A target is one entry in the `targets` list of `targets.json`. The format is described by
`targets.schema.json`, and a file that does not match it is refused.

```json
{
  "id": "night.example_metric",
  "suite": "night",
  "metric": "Example metric",
  "unit": "min",
  "comparison": "between",
  "range": [10, 20],
  "population": { "age": [20, 30], "sex": "any", "seeds": 20 },
  "source": {
    "citation": "Author, Title, Journal, Year",
    "where": "Table 2",
    "url": "https://example.org/paper",
    "read": true,
    "date": "2026-01-15"
  },
  "status": "cited"
}
```

- `id` is unique in the file. The row with the same id is judged against the target.
- `comparison` is `>=`, `<=`, `==` or `between`. The first three take a `value`. `between` takes a
  `range` of `[low, high]` and includes both ends. `==` is exact, so use `between` for a tolerance.
- `population` is free form: age, sex, seeds and whatever else the number depends on.
- `source` is required. An entry without one is rejected with a message that names the entry. `read`
  says whether the source itself was read.
- `status` is `cited` when the number is the one the source gives, and `starting` when it is a first
  number still to be confirmed.
- `note` is optional.

## Add a row

A row is a function in the module of its suite, under `src/remulator_validate/suites/`. It returns
the measured number, or raises `NotRun` with the reason when there is nothing to measure.

```python
from .registry import REGISTRY, NotRun

suite = REGISTRY.suite("night")


@suite.row("night.example_metric", "Example metric")
def example_metric(context):
    if context.quick:
        raise NotRun("left out of a quick run")
    return 14.2  # the measured number
```

The first argument of `suite.row` is the id of the target the number is judged against, so add the
target first: a row without a target stops the run with exit code 2. A row that raises any other
error, or returns something that is not a number (`True` and `False` included), is a FAIL.
