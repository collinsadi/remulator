"""Command line of the asset build.

    python -m remulator_assets fetch NAME [NAME ...]    download inputs named in the lock file
    python -m remulator_assets sources                  list what the lock file holds
    python -m remulator_assets doctor                   show that Blender runs here, and how much room is left
    python -m remulator_assets head-spike [--seed N]    build the model's middle head, or a sampled one, write it as glTF, check it
    python -m remulator_assets candidates 1-18          the heads of a run of seeds, side by side in one file, to choose from

A command that needs Blender is run again in an environment of its own, which is made the first
time one is asked for: Blender is 0.7 GB, and nothing else here should have to carry it.
"""

import argparse
import importlib.util
import os
import shutil
import subprocess
import sys
from collections.abc import Sequence

from . import disk
from .fetch import FetchError, fetch
from .lock import LockError, load_lock
from .paths import BLENDER_ENV, CACHE_DIR, TOOL_DIR

EXIT_OK = 0
EXIT_FAILED = 1
EXIT_USAGE = 2

# Commands that import Blender.
NEEDS_BLENDER = frozenset({"doctor", "head-spike", "candidates"})


def main(argv: Sequence[str] | None = None) -> int:
    arguments = list(sys.argv[1:] if argv is None else argv)
    parser = argparse.ArgumentParser(prog="remulator_assets", description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    fetching = commands.add_parser("fetch", help="download inputs named in the lock file, and check them")
    fetching.add_argument("names", nargs="+")
    commands.add_parser("sources", help="list what the lock file holds")
    commands.add_parser("doctor", help="show that Blender runs here, and how much room is left")
    spike = commands.add_parser("head-spike", help="build a head of the model, write it as glTF, and check what was written")
    spike.add_argument("--seed", type=int, help="a head the sampler draws from this seed, in place of the model's middle head")
    sheet = commands.add_parser("candidates", help="the heads of a run of seeds, side by side in one file, to choose from by eye")
    sheet.add_argument("seeds", help="the seeds: 7, 1-18 or 3,9,40-42")
    sheet.add_argument("--spread", type=float, default=1.0, help="how far from the middle of its kind a head may fall (1: as heads are)")
    sheet.add_argument("--name", default="sheet", help="the file is out/candidates/NAME.glb")
    args = parser.parse_args(arguments)

    try:
        sources = load_lock()
    except LockError as error:
        print(error, file=sys.stderr)
        return EXIT_USAGE

    if args.command in NEEDS_BLENDER and importlib.util.find_spec("bpy") is None:
        return _with_blender(arguments, sources["bpy"].bytes if "bpy" in sources else 0)

    try:
        if args.command == "fetch":
            for name in args.names:
                path = fetch(name, sources)
                print(f"{name}: {path.relative_to(TOOL_DIR)} ({path.stat().st_size} bytes, hash as locked)")
            return EXIT_OK
        if args.command == "sources":
            for source in sources.values():
                print(f"{source.name:12s} {source.version:10s} {source.licence:18s} {source.role:6s} {source.bytes / 1e6:8.1f} MB  {source.what}")
            return EXIT_OK
        if args.command == "doctor":
            from .doctor import report

            return report()
        if args.command == "head-spike":
            from .spike import run

            return run(args.seed)
        if args.command == "candidates":
            from .candidates import run, seeds_of

            return run(seeds_of(args.seeds), args.spread, args.name)
    except (FetchError, disk.NoRoom, ValueError) as error:
        print(error, file=sys.stderr)
        return EXIT_FAILED
    return EXIT_USAGE


def _with_blender(arguments: Sequence[str], wheel_bytes: int) -> int:
    """Run the same command in the environment that holds Blender, making that environment if it is not there."""
    uv = shutil.which("uv")
    if uv is None:
        print("uv is needed to make the environment that holds Blender, and was not found.", file=sys.stderr)
        return EXIT_USAGE
    if not BLENDER_ENV.exists():
        try:
            # The wheel unpacks to about three times its size.
            disk.require_room(4 * wheel_bytes, "Installing Blender as a Python module")
        except disk.NoRoom as error:
            print(error, file=sys.stderr)
            return EXIT_FAILED
    # Both the environment and the packages it is made from stay inside this tool's folder.
    environment = {**os.environ, "UV_PROJECT_ENVIRONMENT": str(BLENDER_ENV), "UV_CACHE_DIR": str(CACHE_DIR / "uv")}
    command = [uv, "run", "--project", str(TOOL_DIR), "--group", "blender", "python", "-m", "remulator_assets", *arguments]
    return subprocess.run(command, env=environment, check=False).returncode


if __name__ == "__main__":
    raise SystemExit(main())
