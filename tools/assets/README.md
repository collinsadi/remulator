# remulator-assets

Builds the 3D assets of Remulator, a sleep-EEG simulator: the sleepers, their hair, the rooms and
the bands. Every model is made by script from a recipe, so there is no hand-made file to keep.

## What is here, and what is not

- **Committed:** the scripts, the recipes, and two lock files. `sources.lock.json` names every
  outside input (its address, version, size, hash and licence). `uv.lock` pins the Python
  packages.
- **Not committed:** downloads (`cache/`), the Blender environment (`.venv-blender/`), working
  files such as `.blend` files and bakes (`work/`), and what is built (`out/`).

Nothing is fetched that the lock file does not name, and nothing is used whose bytes do not match
it. Only licences that allow a public commercial site are accepted for an input: CC0, Apache-2.0,
MIT, BSD, and CC BY with credit. Blender is a tool of the build, run and never copied in.

## Set up and run

Python 3.13 in its own uv environment. From the repository root:

```sh
uv run --project tools/assets pytest -q tools/assets/tests        # the tests: no Blender, no network
uv run --project tools/assets python -m remulator_assets sources  # what the lock file holds
uv run --project tools/assets python -m remulator_assets fetch NAME
uv run --project tools/assets python -m remulator_assets doctor
```

Always pass `--project`. `npm run assets -- doctor` is the same thing, shorter.

A command that needs Blender is run again in an environment of its own, `.venv-blender`, which is
made the first time one is asked for. Blender comes as the `bpy` package: a download of 245 MB that
unpacks to about 0.7 GB, all of it inside this folder. `doctor` shows that it runs, that Cycles can
use the graphics processor, that a bake works, and how much room is left on the disk.

Every fetch and every bake checks the free space first and stops if it would leave less than
5 GiB.

## Licences

The scripts here are under the repository's licence. They import `bpy`, which is under the GNU
General Public License, version 3 or later: Blender is run by them, and none of its code is copied
into this repository. What Blender produces is not under its licence.
