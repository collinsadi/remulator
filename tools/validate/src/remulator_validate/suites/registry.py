"""Registry of suites: each suite is a named, ordered list of rows."""

from collections.abc import Callable, Iterable
from dataclasses import dataclass

# The suites of this tool, in the order they are run and listed.
SUITE_NAMES = ("night", "lens", "conditions", "mechanisms", "dreams", "scoring", "exports", "sensors", "rat")

# Reserved on the command line to select every suite.
ALL = "all"


class NotRun(Exception):
    """Raised by a row that cannot be measured in this run; carries the reason."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass(frozen=True)
class RunContext:
    """What a row is told about the current run."""

    # Set by --quick. A row may use it to do less work, or to raise NotRun.
    quick: bool = False


# A row's measurement: takes the run context, returns the measured number.
Measure = Callable[[RunContext], float]


@dataclass(frozen=True)
class Row:
    """One line of a suite's table: a metric and the function that measures it."""

    id: str  # also the id of the target the value is judged against
    metric: str
    measure: Measure


class Suite:
    """A named, ordered list of rows."""

    def __init__(self, name: str, used_ids: set[str]) -> None:
        self.name = name
        self._rows: list[Row] = []
        # Shared by every suite of one registry, so that a row id is used once.
        self._used_ids = used_ids

    @property
    def rows(self) -> tuple[Row, ...]:
        return tuple(self._rows)

    def add(self, row: Row) -> None:
        """Append a row. Its id must be new to the whole registry."""
        if row.id in self._used_ids:
            raise ValueError(f"row id '{row.id}' is already registered")
        self._used_ids.add(row.id)
        self._rows.append(row)

    def row(self, id: str, metric: str) -> Callable[[Measure], Measure]:
        """Decorator that registers a function as the measurement of a new row."""

        def register(measure: Measure) -> Measure:
            self.add(Row(id, metric, measure))
            return measure

        return register


class Registry:
    """Suites by name, in the order they were registered."""

    def __init__(self, names: Iterable[str] = ()) -> None:
        self._suites: dict[str, Suite] = {}
        self._used_ids: set[str] = set()
        for name in names:
            self.register(name)

    def register(self, name: str) -> Suite:
        """Add an empty suite and return it."""
        if name == ALL:
            raise ValueError(f"'{ALL}' selects every suite and cannot name one")
        if name in self._suites:
            raise ValueError(f"suite '{name}' is already registered")
        suite = Suite(name, self._used_ids)
        self._suites[name] = suite
        return suite

    def names(self) -> tuple[str, ...]:
        return tuple(self._suites)

    def suite(self, name: str) -> Suite:
        """Return a registered suite."""
        if name not in self._suites:
            raise LookupError(f"unknown suite '{name}'; registered: {', '.join(self._suites)}")
        return self._suites[name]


# The registry the command line uses. Each suite module adds its rows to it.
REGISTRY = Registry(SUITE_NAMES)
