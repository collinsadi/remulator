"""What the tests share. A test that needs the head model, its sampler or MakeHuman's figure takes it
from here, and is skipped where the inputs have not been fetched: nothing in the tests asks the network."""

import pytest

from remulator_assets import gnm, makehuman
from remulator_assets.lock import load_lock
from remulator_assets.paths import CACHE_DIR


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """No test asks the network: one that tries is told so, and fails."""

    def refuse(*_args, **_kwargs):
        raise AssertionError("a test asked the network for something")

    monkeypatch.setattr("urllib.request.urlopen", refuse)


def _fetched() -> bool:
    sources = load_lock()
    model = CACHE_DIR / sources["gnm-head"].file
    unpacked = CACHE_DIR / f"genome-{sources['genome'].sha256[:12]}" / ".unpacked"
    return model.exists() and unpacked.exists()


def _or_skip() -> None:
    if not _fetched():
        pytest.skip("the head model has not been fetched: npm run assets -- fetch gnm-head genome")


@pytest.fixture(scope="session")
def head() -> gnm.Head:
    _or_skip()
    from remulator_assets import inputs

    return inputs.head()


@pytest.fixture(scope="session")
def sampler() -> gnm.Sampler:
    _or_skip()
    from remulator_assets import inputs

    return inputs.sampler()


@pytest.fixture(scope="session")
def figure() -> makehuman.Figure:
    sources = load_lock()
    if not (CACHE_DIR / f"mpfb-{sources['mpfb'].sha256[:12]}" / ".unpacked").exists():
        pytest.skip("MakeHuman's figure has not been fetched and unpacked: npm run assets -- fetch mpfb, then build a body")
    from remulator_assets import inputs

    return inputs.figure()


@pytest.fixture(scope="session")
def sam(head, figure, sampler):
    """Sam worked out whole: the recipe, the head, and the body under it."""
    from remulator_assets import bodies, inputs, sleepers

    try:
        inputs.garment(bodies.SUIT)
    except FileNotFoundError:
        pytest.skip("MakeHuman's clothes have not been fetched: npm run assets -- fetch makehuman-system-assets")
    return sleepers.worked_out("sam")
