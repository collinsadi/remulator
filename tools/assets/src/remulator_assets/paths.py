"""Where the tool keeps things. Everything it writes stays inside its own folder."""

from pathlib import Path

# The tool's own folder: this file sits in <folder>/src/remulator_assets/.
TOOL_DIR = Path(__file__).resolve().parents[2]
LOCK_PATH = TOOL_DIR / "sources.lock.json"

# None of these is committed.
CACHE_DIR = TOOL_DIR / "cache"  # downloads, and the package cache of the Blender environment
WORK_DIR = TOOL_DIR / "work"  # .blend files and bakes of the asset in flight
OUT_DIR = TOOL_DIR / "out"  # built files: glTF, textures, posters
BLENDER_ENV = TOOL_DIR / ".venv-blender"  # the environment that holds Blender
