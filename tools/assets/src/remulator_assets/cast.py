"""Who a sleeper is, as the engine has it.

The engine's cast says how old each sleeper is, of which sex, how heavy for their height and how
far round the head. A body is built for those and for nothing else, and they are read from the
engine's own file, so that the body drawn is the body simulated.
"""

import re
from dataclasses import dataclass
from pathlib import Path

from .paths import TOOL_DIR

ENGINE_CAST = TOOL_DIR.parents[1] / "packages" / "engine" / "src" / "model" / "cast.ts"
_FIELDS = {"age": r"age: ([\d.]+)", "sex": r"sex: '(female|male)'", "head": r"headCircumferenceCm: ([\d.]+)", "bmi": r"bmi: ([\d.]+)"}


class NotInTheCast(ValueError):
    """The engine's cast has no such sleeper, or does not say of one what a body is built from."""


@dataclass(frozen=True)
class Who:
    name: str
    age: float  # years
    sex: str  # 'female' or 'male'
    bmi: float  # kilograms over metres squared
    head: float  # round the head, in metres


def read(path: Path = ENGINE_CAST) -> dict[str, Who]:
    """Every sleeper of the cast, by the name the engine knows it by."""
    text = path.read_text(encoding="utf-8")
    cast: dict[str, Who] = {}
    # Each sleeper's entry runs from its name to the next one's.
    starts = list(re.finditer(r"\bid: '(\w+)'", text))
    for place, start in enumerate(starts):
        entry = text[start.end() : starts[place + 1].start() if place + 1 < len(starts) else len(text)]
        found = {field: re.search(pattern, entry) for field, pattern in _FIELDS.items()}
        missing = [field for field, match in found.items() if match is None]
        if missing:
            raise NotInTheCast(f"the cast does not give the {' or the '.join(missing)} of '{start[1]}'")
        cast[start[1]] = Who(start[1], float(found["age"][1]), found["sex"][1], float(found["bmi"][1]), float(found["head"][1]) / 100)
    if not cast:
        raise NotInTheCast(f"{path.name} names no sleeper")
    return cast


def who(name: str, path: Path = ENGINE_CAST) -> Who:
    cast = read(path)
    if name not in cast:
        raise NotInTheCast(f"the cast has no '{name}'. It has: {', '.join(cast)}.")
    return cast[name]
