"""The suites and the registry that holds them."""

# Importing a suite module adds its rows to the registry.
from . import conditions, dreams, exports, lens, mechanisms, night, rat, scoring, sensors
from .registry import ALL, REGISTRY, SUITE_NAMES, NotRun, Registry, Row, RunContext, Suite

__all__ = [
    "ALL",
    "REGISTRY",
    "SUITE_NAMES",
    "NotRun",
    "Registry",
    "Row",
    "RunContext",
    "Suite",
    "conditions",
    "dreams",
    "exports",
    "lens",
    "mechanisms",
    "night",
    "rat",
    "scoring",
    "sensors",
]
