"""A sleeper's recipe: the numbers of a head and the seed they were drawn from.

A recipe is all that is kept of a sleeper's head: a name, the seed, how far round the finished
head is to be, the tone of its skin and the colour of its hair as three numbers each, and the 253
numbers the seed gave. It holds no word about the sleeper. Who a sleeper is (an age, a sex, a way
of sleeping) is the engine's to say, in its cast, and nothing here adds to it.
"""

import json
import math
import re
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from .paths import TOOL_DIR

RECIPES_DIR = TOOL_DIR / "recipes" / "sleepers"
# What a recipe holds, and nothing else.
KEYS = ("name", "seed", "circumference", "skin", "hair", "identity")
IDENTITY_NUMBERS = 253
# How far round a grown head may be, in metres.
SMALLEST, LARGEST = 0.50, 0.65


class BadRecipe(ValueError):
    """A recipe that holds what it should not, or lacks what it should hold."""


@dataclass(frozen=True)
class Recipe:
    name: str
    seed: int
    circumference: float  # round the finished head through Fpz, T7, Oz and T8, in metres
    skin: tuple[float, float, float]  # what the skin itself reflects of red, green and blue, in linear light: each from 0 to 1
    hair: tuple[float, float, float]  # what a hair reflects, likewise
    identity: np.ndarray  # (253,) the numbers the seed gave

    def __post_init__(self) -> None:
        if not re.fullmatch(r"[a-z]+", self.name):
            raise BadRecipe(f"a recipe's name is small letters only, not '{self.name}'")
        if isinstance(self.seed, bool) or not isinstance(self.seed, int) or self.seed < 0:
            raise BadRecipe(f"{self.name}: a seed is a whole number from 0 up, not {self.seed!r}")
        if isinstance(self.circumference, bool) or not isinstance(self.circumference, int | float):
            raise BadRecipe(f"{self.name}: how far round the head is must be a number, not {self.circumference!r}")
        if not SMALLEST <= self.circumference <= LARGEST:
            raise BadRecipe(f"{self.name}: a head is {SMALLEST} to {LARGEST} m round, not {self.circumference}")
        for what, tone in (("a skin's tone", self.skin), ("a hair's colour", self.hair)):
            if not isinstance(tone, tuple) or len(tone) != 3 or any(isinstance(one, bool) or not isinstance(one, int | float) for one in tone):
                raise BadRecipe(f"{self.name}: {what} is three numbers")
            if not all(0.0 < one < 1.0 for one in tone):
                raise BadRecipe(f"{self.name}: each number of {what} lies between 0 and 1, not {tone}")
        if self.identity.shape != (IDENTITY_NUMBERS,) or not np.isfinite(self.identity).all():
            raise BadRecipe(f"{self.name}: a head is {IDENTITY_NUMBERS} numbers")


def read(path: Path) -> Recipe:
    """Read a recipe, and refuse one that holds anything but its six things."""
    try:
        held = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise BadRecipe(f"{path.name} is not JSON: {error}") from error
    if not isinstance(held, dict) or tuple(held) != KEYS:
        raise BadRecipe(f"{path.name} must hold {', '.join(KEYS)}, in that order, and nothing else")
    if held["name"] != path.stem:
        raise BadRecipe(f"{path.name} names itself '{held['name']}'")
    numbers = held["identity"]
    if not isinstance(numbers, list) or any(isinstance(one, bool) or not isinstance(one, int | float) for one in numbers):
        raise BadRecipe(f"{path.name}: a head is {IDENTITY_NUMBERS} numbers")
    for what, key in (("a skin's tone", "skin"), ("a hair's colour", "hair")):
        if not isinstance(held[key], list):
            raise BadRecipe(f"{path.name}: {what} is three numbers")
    return Recipe(held["name"], held["seed"], held["circumference"], tuple(held["skin"]), tuple(held["hair"]), np.asarray(numbers, dtype=np.float32))


def load(name: str, folder: Path = RECIPES_DIR) -> Recipe:
    path = folder / f"{name}.json"
    if not re.fullmatch(r"[a-z]+", name) or not path.is_file():
        known = ", ".join(names(folder)) or "none"
        raise BadRecipe(f"there is no recipe for '{name}'. Known: {known}.")
    return read(path)


def names(folder: Path = RECIPES_DIR) -> list[str]:
    return sorted(path.stem for path in folder.glob("*.json")) if folder.is_dir() else []


def write(recipe: Recipe, folder: Path = RECIPES_DIR) -> Path:
    """Write a recipe, each number as short as says it exactly."""
    folder.mkdir(parents=True, exist_ok=True)
    # The shortest decimal that gives back the same 32-bit number.
    numbers = ", ".join(str(np.float32(one)) for one in recipe.identity)
    if "nan" in numbers or "inf" in numbers or not math.isfinite(recipe.circumference):
        raise BadRecipe(f"{recipe.name}: a recipe holds numbers")
    path = folder / f"{recipe.name}.json"
    path.write_text(
        f'{{\n  "name": {json.dumps(recipe.name)},\n  "seed": {recipe.seed},\n  "circumference": {recipe.circumference!r},\n'
        f'  "skin": [{", ".join(repr(float(one)) for one in recipe.skin)}],\n'
        f'  "hair": [{", ".join(repr(float(one)) for one in recipe.hair)}],\n  "identity": [{numbers}]\n}}\n',
        encoding="utf-8",
    )
    return path
