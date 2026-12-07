"""The outside inputs of the head, fetched and checked, as paths and as loaded objects."""

import functools
from pathlib import Path

from . import gnm
from .fetch import fetch, unpacked
from .lock import load_lock

# Where the sampler's weights sit inside the add-on's source.
_SAMPLER_FILE = Path("addon") / "data" / "semantic_sampler.npz"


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
