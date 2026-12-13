"""Command line of the asset build.

    python -m remulator_assets fetch NAME [NAME ...]    download inputs named in the lock file
    python -m remulator_assets sources                  list what the lock file holds
    python -m remulator_assets pin URL                  read a file the lock file does not name yet, and say its size and hash
    python -m remulator_assets doctor                   show that Blender runs here, and how much room is left
    python -m remulator_assets head                     build the model's middle head, write it as glTF, check it
    python -m remulator_assets head --seed N            the same for the head a seed gives
    python -m remulator_assets head NAME                the same for a sleeper's head, from its recipe
    python -m remulator_assets sleeper NAME             build a whole sleeper: that head on a body of the sleeper's build, dressed
    python -m remulator_assets poses NAME               work the sleeper's poses out again, and write them beside its file
    python -m remulator_assets bed NAME                 work the sleeper's bed out again: a mattress, a pillow and a duvet for each way of lying
    python -m remulator_assets candidates 1-18          the heads of a run of seeds, side by side in one file, to choose from
    python -m remulator_assets rat                      build the laboratory rat from dm_control's rodent: its skin, its joints, its poses
    python -m remulator_assets keep NAME --seed N --circumference 0.58 --skin 0.13,0.05,0.025 --hair 0.012,0.008,0.006
                                                        write a sleeper's recipe: the numbers a seed gives, the head's size,
                                                        and what its skin and its hair reflect of red, green and blue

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
from .fetch import FetchError, fetch, pin
from .lock import LockError, load_lock
from .cast import NotInTheCast
from .makehuman import NotAFigure
from .recipes import BadRecipe
from .paths import BLENDER_ENV, CACHE_DIR, TOOL_DIR

EXIT_OK = 0
EXIT_FAILED = 1
EXIT_USAGE = 2

# Commands that import Blender.
NEEDS_BLENDER = frozenset({"doctor", "head", "sleeper", "bed", "candidates"})


def main(argv: Sequence[str] | None = None) -> int:
    arguments = list(sys.argv[1:] if argv is None else argv)
    parser = argparse.ArgumentParser(prog="remulator_assets", description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    fetching = commands.add_parser("fetch", help="download inputs named in the lock file, and check them")
    fetching.add_argument("names", nargs="+")
    commands.add_parser("sources", help="list what the lock file holds")
    pinning = commands.add_parser("pin", help="read a file the lock file does not name yet into the cache, and say its size and hash")
    pinning.add_argument("url")
    pinning.add_argument("--as", dest="name", help="the name to keep the file under, where the address ends in too little of one")
    pinning.add_argument("--most-mb", type=int, default=1024, help="stop, and keep nothing, if the file is larger than this")
    commands.add_parser("doctor", help="show that Blender runs here, and how much room is left")
    one = commands.add_parser("head", help="build a head, write it as glTF, and check what was written")
    one.add_argument("name", nargs="?", help="a sleeper, by the name of its recipe. With no name and no seed: the model's middle head")
    one.add_argument("--seed", type=int, help="the head this seed gives")
    whole = commands.add_parser("sleeper", help="build a whole sleeper of the cast: its head on a body of its build, dressed")
    whole.add_argument("name", help="a sleeper, by the name of its recipe")
    posing = commands.add_parser("poses", help="work a sleeper's poses out again and write them beside its file")
    posing.add_argument("name", help="a sleeper, by the name of its recipe")
    bedding = commands.add_parser("bed", help="work a sleeper's bed out again and write it beside its file")
    bedding.add_argument("name", help="a sleeper, by the name of its recipe")
    kept = commands.add_parser("keep", help="write a sleeper's recipe: the numbers a seed gives, and the size the head is to be")
    kept.add_argument("name")
    kept.add_argument("--seed", type=int, required=True)
    kept.add_argument("--circumference", type=float, required=True, help="round the finished head, in metres")
    kept.add_argument("--skin", required=True, help="what the skin reflects of red, green and blue, in linear light: three numbers from 0 to 1")
    kept.add_argument("--hair", required=True, help="what a hair reflects, likewise")
    sheet = commands.add_parser("candidates", help="the heads of a run of seeds, side by side in one file, to choose from by eye")
    sheet.add_argument("seeds", help="the seeds: 7, 1-18 or 3,9,40-42")
    sheet.add_argument("--spread", type=float, default=1.0, help="how far from the middle of its kind a head may fall (1: as heads are)")
    sheet.add_argument("--name", default="sheet", help="the file is out/candidates/NAME.glb")
    commands.add_parser("rat", help="build the laboratory rat from dm_control's rodent, and write it as a sleeper")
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
        if args.command == "pin":
            path, size, digest = pin(args.url, most=args.most_mb << 20, name=args.name)
            print(f"{path.relative_to(TOOL_DIR)}: {size} bytes")
            print(f"sha256 {digest}")
            print("It is used once the lock file names it with this size and this hash.")
            return EXIT_OK
        if args.command == "sources":
            for source in sources.values():
                print(f"{source.name:12s} {source.version:10s} {source.licence:18s} {source.role:6s} {source.bytes / 1e6:8.1f} MB  {source.what}")
            return EXIT_OK
        if args.command == "doctor":
            from .doctor import report

            return report()
        if args.command == "head":
            from . import heads

            if args.name and args.seed is not None:
                print("A head is a sleeper's or a seed's, not both.", file=sys.stderr)
                return EXIT_USAGE
            return heads.of_sleeper(args.name) if args.name else heads.middle() if args.seed is None else heads.of_seed(args.seed)
        if args.command == "sleeper":
            from . import sleepers

            return sleepers.of(args.name)
        if args.command == "poses":
            from . import sleepers

            return sleepers.only_poses(args.name)
        if args.command == "bed":
            from . import sleepers

            return sleepers.only_bed(args.name)
        if args.command == "keep":
            from . import heads

            skin, hair = (tuple(float(one) for one in text.split(",")) for text in (args.skin, args.hair))
            return heads.keep(args.name, args.seed, args.circumference, skin, hair)
        if args.command == "rat":
            from .paths import OUT_DIR
            from .rodent import build

            written = build(fetch("rodent", sources), fetch("rodent-skin", sources), OUT_DIR / "sleepers" / "rat")
            for path in written:
                print(f"{path.relative_to(TOOL_DIR)}: {path.stat().st_size} bytes")
            return EXIT_OK
        if args.command == "candidates":
            from .candidates import run, seeds_of

            return run(seeds_of(args.seeds), args.spread, args.name)
    except (FetchError, disk.NoRoom, BadRecipe, NotInTheCast, NotAFigure, FileNotFoundError, ValueError) as error:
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
