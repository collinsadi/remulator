"""A sleeper's recipe holds a name, a seed, a size, a tone of skin, a colour of hair and 253 numbers, and nothing else."""

import json
import re
from pathlib import Path

import numpy as np
import pytest

from remulator_assets import recipes, sites
from remulator_assets.recipes import BadRecipe, Recipe

ENGINE_CAST = Path(__file__).resolve().parents[3] / "packages" / "engine" / "src" / "model" / "cast.ts"


def a_head(seed: int = 5) -> np.ndarray:
    return np.random.default_rng(seed).normal(size=253).astype(np.float32)


def held(**changes: object) -> dict[str, object]:
    made = {"name": "ada", "seed": 5, "circumference": 0.55, "skin": [0.3, 0.2, 0.15], "hair": [0.02, 0.012, 0.008], "identity": [float(one) for one in a_head()]}
    return {**made, **changes}


def put(folder: Path, what: object, name: str = "ada") -> Path:
    path = folder / f"{name}.json"
    path.write_text(what if isinstance(what, str) else json.dumps(what), encoding="utf-8")
    return path


def test_a_recipe_written_is_the_recipe_read(tmp_path):
    recipe = Recipe("ada", 5, 0.55, (0.3, 0.2, 0.15), (0.02, 0.012, 0.008), a_head())
    path = recipes.write(recipe, tmp_path)
    again = recipes.load("ada", tmp_path)
    assert (again.name, again.seed, again.circumference, again.skin, again.hair) == ("ada", 5, 0.55, (0.3, 0.2, 0.15), (0.02, 0.012, 0.008))
    # Every number comes back as the same 32-bit number, from the shortest decimal that says it.
    assert again.identity.dtype == np.float32 and np.array_equal(again.identity, recipe.identity)
    assert recipes.names(tmp_path) == ["ada"]
    assert len(path.read_text(encoding="utf-8")) < 253 * 14


def test_a_recipe_holds_its_six_things_and_nothing_else(tmp_path):
    for what, why in (
        (held(note="anything"), "nothing else"),
        (held(build="athletic"), "nothing else"),
        ({key: value for key, value in held().items() if key != "seed"}, "nothing else"),
        (dict(reversed(held().items())), "in that order"),
        ([held()], "nothing else"),
        ("{", "not JSON"),
        (held(name="eve"), "names itself"),
        (held(seed=-1), "whole number"),
        (held(seed=2.5), "whole number"),
        (held(seed=True), "whole number"),
        (held(seed="5"), "whole number"),
        (held(circumference=58), "m round"),
        (held(circumference="0.58"), "must be a number"),
        (held(skin="deep brown"), "three numbers"),
        (held(skin=[0.3, 0.2]), "three numbers"),
        (held(skin=[0.3, 0.2, "0.1"]), "three numbers"),
        (held(skin=[0.3, 0.2, True]), "three numbers"),
        (held(skin=[0.3, 0.2, 0.0]), "between 0 and 1"),
        (held(skin=[101, 64, 44]), "between 0 and 1"),
        (held(hair="black"), "three numbers"),
        (held(hair=[0.02, 0.01]), "three numbers"),
        (held(hair=[0.02, 0.01, 0.0]), "between 0 and 1"),
        ({key: value for key, value in held().items() if key != "hair"}, "nothing else"),
        (held(identity=held()["identity"][:-1]), "253 numbers"),
        (held(identity=[*held()["identity"][:-1], "a word"]), "253 numbers"),
        (held(identity=[*held()["identity"][:-1], None]), "253 numbers"),
        (held(identity=[*held()["identity"][:-1], True]), "253 numbers"),
        (held(identity="ada"), "253 numbers"),
    ):
        with pytest.raises(BadRecipe, match=why):
            recipes.read(put(tmp_path, what))
    # Not a number in the sense JSON allows, but Python's reader would let it by.
    with pytest.raises(BadRecipe, match="253 numbers"):
        recipes.read(put(tmp_path, json.dumps(held()).replace(str(held()["identity"][0]), "NaN", 1)))


def test_a_name_is_small_letters_and_a_recipe_must_be_there(tmp_path):
    with pytest.raises(BadRecipe, match="small letters"):
        Recipe("Ada", 5, 0.55, (0.3, 0.2, 0.15), (0.02, 0.012, 0.008), a_head())
    with pytest.raises(BadRecipe, match="no recipe for 'eve'. Known: ada"):
        recipes.write(Recipe("ada", 5, 0.55, (0.3, 0.2, 0.15), (0.02, 0.012, 0.008), a_head()), tmp_path)
        recipes.load("eve", tmp_path)
    with pytest.raises(BadRecipe, match="no recipe"):
        recipes.load("../ada", tmp_path)
    assert recipes.names(tmp_path / "nowhere") == []


def test_every_recipe_kept_is_as_the_tool_writes_it(tmp_path):
    """So nothing can ride along in one: a recipe is its six things, in the one way they are written."""
    assert recipes.names(), "no sleeper has a recipe"
    for name in recipes.names():
        recipe = recipes.load(name)
        written = recipes.write(recipe, tmp_path).read_bytes()
        assert written == (recipes.RECIPES_DIR / f"{name}.json").read_bytes(), name


def test_the_numbers_of_a_recipe_are_the_ones_its_seed_gives(sampler):
    """A head is drawn, never fitted: its numbers can be had again from its seed, and from nothing else."""
    for name in recipes.names():
        recipe = recipes.load(name)
        assert np.array_equal(recipe.identity, sampler.identity(recipe.seed)), name


def test_a_recipe_is_for_a_sleeper_of_the_cast_and_agrees_with_it_on_the_size_of_the_head():
    cast = ENGINE_CAST.read_text(encoding="utf-8")
    sizes = {name: float(size) for name, size in re.findall(r"id: '(\w+)'.*?headCircumferenceCm: ([\d.]+)", cast, re.DOTALL)}
    assert len(sizes) == 6
    for name in recipes.names():
        assert name in sizes, name
        assert recipes.load(name).circumference * 100 == pytest.approx(sizes[name], abs=1e-9), name


def test_a_head_made_larger_measures_larger_by_as_much(head, sampler):
    vertices = head.shape(sampler.identity(4)).astype(np.float64)
    frame = sites.measure(head, vertices)
    by = 0.58 / frame.circumference
    larger = sites.measure(head, vertices * by)
    assert abs(by - 1) > 0.005
    assert larger.circumference == pytest.approx(0.58, abs=1e-7)
    assert larger.nasion_to_inion == pytest.approx(frame.nasion_to_inion * by, abs=1e-7)
    assert larger.ear_to_ear == pytest.approx(frame.ear_to_ear * by, abs=1e-7)
    for name in sites.NAMES:
        apart = float(np.abs(larger.sites[name] - frame.sites[name] * by).max())
        if name in sites.BEHIND_EARS:
            # These keep their distance from the ear, which is an electrode's and not the head's.
            assert 1e-6 < apart < sites.CLEAR * abs(by - 1) * 1.5, name
        else:
            assert apart < 1e-7, name
