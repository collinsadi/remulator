"""The outside inputs of a sleeper, fetched and checked, as paths and as loaded objects."""

import functools
from pathlib import Path

from . import clothes, gnm, makehuman
from .fetch import fetch, unpacked
from .lock import load_lock

# Where the sampler's weights sit inside the add-on's source.
_SAMPLER_FILE = Path("addon") / "data" / "semantic_sampler.npz"
# Where MakeHuman's data sits inside the source of the add-on that carries it.
_FIGURE_FOLDER = Path("src") / "mpfb" / "data"


def head_path() -> Path:
    return fetch("gnm-head", load_lock())


def sampler_path() -> Path:
    """The sampler's weights: the one file of the add-on that is used. None of the add-on's code is run."""
    folder = unpacked("genome", load_lock())
    found = [top / _SAMPLER_FILE for top in folder.iterdir() if (top / _SAMPLER_FILE).is_file()]
    if len(found) != 1:
        raise FileNotFoundError(f"the add-on's source holds {len(found)} files of sampler weights where one was expected")
    return found[0]


@functools.cache
def head() -> gnm.Head:
    return gnm.load_head(head_path())


@functools.cache
def sampler() -> gnm.Sampler:
    return gnm.Sampler(sampler_path())


def figure_path() -> Path:
    """MakeHuman's folder of data: the one part of its add-on that is used. None of the add-on's code is run."""
    folder = unpacked("mpfb", load_lock())
    found = [top / _FIGURE_FOLDER for top in folder.iterdir() if (top / _FIGURE_FOLDER / "3dobjs").is_dir()]
    if len(found) != 1:
        raise FileNotFoundError(f"the add-on's source holds {len(found)} folders of data where one was expected")
    return found[0]


@functools.cache
def figure() -> makehuman.Figure:
    return makehuman.load(figure_path())


@functools.cache
def garment(name: str) -> clothes.Garment:
    """A garment of MakeHuman's pack of clothes, by the name of its folder."""
    folder = unpacked("makehuman-system-assets", load_lock()) / "clothes" / name
    if not folder.is_dir():
        raise FileNotFoundError(f"MakeHuman's clothes hold no '{name}'")
    return clothes.load(folder, figure())
