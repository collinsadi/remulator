"""Who a sleeper is, read from the engine's own cast."""

import pytest

from remulator_assets import cast, recipes
from remulator_assets.cast import NotInTheCast


def test_the_cast_is_read_from_the_engines_file():
    sleepers = cast.read()
    assert list(sleepers) == ["maya", "sam", "noa", "leo", "ada", "kai"]
    sam = sleepers["sam"]
    assert (sam.age, sam.sex, sam.bmi, sam.head) == (31.0, "male", 24.0, 0.58)
    assert {one.sex for one in sleepers.values()} == {"female", "male"}
    # Grown sleepers, of sizes people have.
    assert all(18 <= one.age <= 85 and 16 < one.bmi < 40 and 0.5 < one.head < 0.65 for one in sleepers.values())
    assert cast.who("leo").bmi == 31.0
    with pytest.raises(NotInTheCast, match="has no 'tom'"):
        cast.who("tom")


def test_every_recipe_is_for_a_sleeper_of_the_cast():
    for name in recipes.names():
        assert cast.who(name).head == recipes.load(name).circumference


def test_a_cast_that_does_not_say_enough_is_refused(tmp_path):
    path = tmp_path / "cast.ts"
    path.write_text("export const CAST = [{ id: 'ann', profile: { age: 40, sex: 'female', bmi: 22 } }];\n", encoding="utf-8")
    with pytest.raises(NotInTheCast, match="head of 'ann'"):
        cast.read(path)
    path.write_text("export const CAST = [];\n", encoding="utf-8")
    with pytest.raises(NotInTheCast, match="names no sleeper"):
        cast.read(path)
    # What one sleeper lacks is not taken from the next.
    path.write_text(
        "[{ id: 'ann', profile: { age: 40, sex: 'female', headCircumferenceCm: 55 } },\n"
        " { id: 'bo', profile: { age: 50, sex: 'male', headCircumferenceCm: 58, bmi: 26 } }]\n",
        encoding="utf-8",
    )
    with pytest.raises(NotInTheCast, match="bmi of 'ann'"):
        cast.read(path)
